import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const XLSX = require('../source/vendor/xlsx.full.min.js');
const importer = require('../source/xlsx-import.js');

function workbookWith(rows, sheetName = 'Transaksi') {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheetName);
  return workbook;
}

test('SheetJS reads a local XLSX ArrayBuffer and maps Indonesian headers', () => {
  const workbook = workbookWith([
    ['tipe', 'nominal', 'kategori', 'catatan', 'pihak', 'status', 'paymentMethod', 'action'],
    ['pemasukan', '5jt', 'Gaji', 'Gaji bulanan', '', '', 'DANA', 'new'],
    ['utang', '100rb', 'Pinjaman', 'Pinjam uang', 'Budi', 'belum lunas', 'Cash', 'new'],
    ['piutang', '50.000', 'Piutang', 'Pelunasan', 'Rina', 'lunas', 'Cash', 'settlement']
  ]);
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  const read = importer.readWorkbook(bytes, XLSX);
  const rows = importer.workbookToRawTransactions(read, XLSX);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => row.rowNumber), [2, 3, 4]);
  assert.equal(rows[0].raw.type, 'income');
  assert.equal(rows[0].raw.amount, '5jt');
  assert.equal(rows[0].raw.note, 'Gaji bulanan');
  assert.equal(rows[0].raw.account, 'DANA');
  assert.equal(rows[1].raw.type, 'debt');
  assert.equal(rows[1].raw.party, 'Budi');
  assert.equal(rows[2].raw.type, 'receivable');
  assert.equal(rows[2].raw.status, 'paid');
});

test('workbook helper accepts wallet/person aliases and finds a header below a title', () => {
  const workbook = workbookWith([
    ['Laporan transaksi MyWallet'],
    [],
    ['type', 'amount', 'person', 'wallet'],
    ['receivable', 'goceng', 'Budi', 'GoPay']
  ]);
  const rows = importer.workbookToRawTransactions(workbook, XLSX);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].rowNumber, 4);
  assert.equal(rows[0].raw.party, 'Budi');
  assert.equal(rows[0].raw.account, 'GoPay');
});

test('workbook helper rejects missing required columns and empty workbooks', () => {
  assert.throws(() => importer.workbookToRawTransactions(workbookWith([['note'], ['test']]), XLSX), /type\/tipe/);
  assert.throws(() => importer.workbookToRawTransactions(workbookWith([]), XLSX), /judul kolom/);
});

test('row mapper preserves internal fields and normalizes settlement actions', () => {
  const row = importer.mapRow({
    type: 'debt', amount: '100rb', person: 'Andi', payment_method: 'BCA',
    action: 'settlement', dueDate: '2026-12-30'
  });
  assert.equal(row.type, 'debt');
  assert.equal(row.party, 'Andi');
  assert.equal(row.account, 'BCA');
  assert.equal(row.status, 'paid');
  assert.equal(row.dueDate, '2026-12-30');
});

test('CSV helper accepts Indonesian headers, semicolon delimiter, and sep directive', () => {
  const rows = importer.delimitedToRawTransactions(
    '\uFEFFsep=;\r\ntipe;nominal;kategori;catatan;pihak\r\n' +
    'expense;15000;makan;"nasi, goreng";\r\n' +
    'receivable;100rb;piutang;Pelunasan;Budi\r\n'
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].rowNumber, 3);
  assert.equal(rows[0].raw.type, 'expense');
  assert.equal(rows[0].raw.amount, '15000');
  assert.equal(rows[0].raw.note, 'nasi, goreng');
  assert.equal(rows[1].rowNumber, 4);
  assert.equal(rows[1].raw.party, 'Budi');
});

test('CSV helper preserves quoted cells and rejects unclosed quotes', () => {
  const rows = importer.delimitedToRawTransactions(
    'type,amount,note\nexpense,15000,"nasi, goreng"\nexpense,20000,"baris 1\nbaris ""dua"""\n'
  );
  assert.equal(rows[0].raw.note, 'nasi, goreng');
  assert.equal(rows[1].raw.note, 'baris 1\nbaris "dua"');
  assert.throws(
    () => importer.delimitedToRawTransactions('type,amount,note\nexpense,15000,"rusak\n'),
    /tanda kutip/
  );
});

test('workbook export helper creates XLSX bytes that round-trip through import', () => {
  const transaction = {
    id: 'tx-1', type: 'expense', category: 'food', amount: 15000,
    note: 'Nasi, goreng', party: '', status: null, dueDate: null,
    createdAt: '2026-12-27T10:00:00.000Z', settledAt: null,
    accountType: 'cash', accountName: 'Cash'
  };
  const workbook = importer.transactionsToWorkbook([transaction], XLSX);
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  const rows = importer.workbookToRawTransactions(importer.readWorkbook(bytes, XLSX), XLSX);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].raw.id, 'tx-1');
  assert.equal(Number(rows[0].raw.amount), 15000);
  assert.equal(rows[0].raw.note, 'Nasi, goreng');
  assert.equal(rows[0].raw.accountType, 'cash');
  assert.equal(rows[0].raw.accountName, 'Cash');
});
