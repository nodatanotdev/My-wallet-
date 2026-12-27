/*
 * Pure SheetJS workbook helpers for MyWallet imports.
 * The caller supplies the locally vendored XLSX global; no network is used.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MyWalletXlsxImport = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const HEADER_MAP = {
    id: 'id', id_transaksi: 'id',
    type: 'type', tipe: 'type', transaction_type: 'type', tipe_transaksi: 'type',
    action: 'action', aksi: 'action',
    amount: 'amount', nominal: 'amount', jumlah: 'amount', nilai: 'amount', value: 'amount',
    category: 'category', kategori: 'category',
    note: 'note', catatan: 'note', keterangan: 'note', deskripsi: 'note', title: 'note', judul: 'note',
    party: 'party', pihak: 'party', person: 'party', nama: 'party', nama_pihak: 'party', orang: 'party',
    status: 'status', status_transaksi: 'status',
    dueDate: 'dueDate', due_date: 'dueDate', duedate: 'dueDate', jatuh_tempo: 'dueDate', tempo: 'dueDate',
    createdAt: 'createdAt', created_at: 'createdAt', createdat: 'createdAt', tanggal: 'createdAt', date: 'createdAt', tanggal_transaksi: 'createdAt',
    settledAt: 'settledAt', settled_at: 'settledAt', settledat: 'settledAt', tanggal_lunas: 'settledAt',
    accountType: 'accountType', account_type: 'accountType', accounttype: 'accountType', tipe_akun: 'accountType',
    accountName: 'accountName', account_name: 'accountName', accountname: 'accountName', bankName: 'accountName', bank_name: 'accountName', bankname: 'accountName', nama_akun: 'accountName',
    account: 'account', akun: 'account', wallet: 'account', payment_method: 'account', paymentMethod: 'account', paymentmethod: 'account', payment_method_name: 'account'
  };

  function normalizeHeader(value) {
    return String(value == null ? '' : value)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  function canonicalHeader(value) {
    const normalized = normalizeHeader(value);
    if (HEADER_MAP[normalized]) return HEADER_MAP[normalized];
    // Also accept camelCase headers after normalization (dueDate -> duedate).
    const compact = normalized.replace(/_/g, '');
    const entry = Object.entries(HEADER_MAP).find(([key]) => key.replace(/_/g, '') === compact);
    return entry ? entry[1] : '';
  }

  function normalizeType(value) {
    const type = normalizeHeader(value);
    const aliases = {
      income: 'income', pemasukan: 'income', pemasukan_uang: 'income', masuk: 'income',
      expense: 'expense', pengeluaran: 'expense', keluar: 'expense',
      debt: 'debt', utang: 'debt', hutang: 'debt', pinjaman: 'debt',
      receivable: 'receivable', piutang: 'receivable', pinjaman_piutang: 'receivable'
    };
    return aliases[type] || '';
  }

  function normalizeStatus(value) {
    const status = normalizeHeader(value);
    if (['paid', 'lunas', 'settled', 'settlement', 'dilunasi', 'terbayar'].includes(status)) return 'paid';
    if (['unpaid', 'belum_lunas', 'new', 'aktif', 'active'].includes(status)) return 'unpaid';
    return '';
  }

  function mapRow(row) {
    const raw = {};
    for (const [header, value] of Object.entries(row || {})) {
      const key = canonicalHeader(header);
      if (key) raw[key] = value == null ? '' : value;
    }
    if (raw.type) raw.type = normalizeType(raw.type);
    if (raw.status) raw.status = normalizeStatus(raw.status) || raw.status;
    if (raw.action) {
      const action = normalizeHeader(raw.action);
      if (['settle', 'settlement', 'lunas', 'paid'].includes(action)) raw.status = 'paid';
      else if (['new', 'create'].includes(action)) raw.status = 'unpaid';
    }
    // The public parser uses person/wallet/payment_method. Accept those names
    // in spreadsheets too, while preserving the internal account fields.
    if (!raw.party && raw.person) raw.party = raw.person;
    if (!raw.account && (raw.wallet || raw.payment_method)) raw.account = raw.wallet || raw.payment_method;
    return raw;
  }

  function readWorkbook(data, XLSX) {
    if (!XLSX || typeof XLSX.read !== 'function') throw new Error('Library XLSX belum tersedia.');
    if (!data) throw new Error('Berkas spreadsheet kosong.');
    const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
    return XLSX.read(bytes, { type: 'array', cellDates: true });
  }

  function workbookToRawTransactions(workbook, XLSX) {
    if (!workbook || !Array.isArray(workbook.SheetNames) || !workbook.Sheets) throw new Error('Spreadsheet tidak dapat dibaca.');
    const sheetName = workbook.SheetNames.find((name) => /^(transaksi|transactions)$/i.test(name.trim())) || workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) throw new Error('Lembar spreadsheet kosong.');
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false, blankrows: true });
    if (matrix.length < 2) throw new Error('Spreadsheet harus memiliki judul kolom dan minimal satu baris data.');

    let headerIndex = -1;
    let headers = [];
    for (let i = 0; i < matrix.length; i++) {
      const normalized = matrix[i].map(canonicalHeader);
      if (normalized.includes('type') && normalized.includes('amount')) {
        headerIndex = i;
        headers = normalized;
        break;
      }
    }
    if (headerIndex < 0) throw new Error('Kolom wajib "type/tipe" dan "amount/nominal" tidak ditemukan.');

    const output = [];
    for (let i = headerIndex + 1; i < matrix.length; i++) {
      const cells = matrix[i];
      if (!cells.some((cell) => String(cell == null ? '' : cell).trim() !== '')) continue;
      const row = {};
      headers.forEach((header, column) => {
        if (header) row[header] = cells[column] == null ? '' : cells[column];
      });
      output.push({ rowNumber: i + 1, raw: mapRow(row) });
    }
    if (!output.length) throw new Error('Spreadsheet tidak berisi baris transaksi.');
    return output;
  }

  return { readWorkbook, workbookToRawTransactions, mapRow, normalizeType, normalizeStatus, canonicalHeader };
});
