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

  function detectDelimiter(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const firstLine = lines.find((line) => line.trim() !== '') || '';
    const candidates = [',', ';', '\t', '|'];
    let best = ',';
    let bestCount = 0;
    for (const delimiter of candidates) {
      let count = 0;
      let quoted = false;
      for (let i = 0; i < firstLine.length; i++) {
        const ch = firstLine[i];
        if (ch === '"') {
          if (quoted && firstLine[i + 1] === '"') i++;
          else quoted = !quoted;
        } else if (!quoted && ch === delimiter) count++;
      }
      if (count > bestCount) {
        best = delimiter;
        bestCount = count;
      }
    }
    return best;
  }

  function parseDelimited(text) {
    let src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    let delimiter = detectDelimiter(src);
    const firstBreak = src.search(/[\r\n]/);
    const firstLine = firstBreak < 0 ? src : src.slice(0, firstBreak);
    const sep = firstLine.match(/^\s*sep=(.)\s*$/i);
    if (sep) delimiter = sep[1];

    const rows = [];
    let row = [], cur = '', inQuotes = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQuotes) {
        if (ch === '"') {
          if (src[i + 1] === '"') { cur += '"'; i++; }
          else inQuotes = false;
        } else cur += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === delimiter) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && src[i + 1] === '\n') i++;
        row.push(cur); cur = ''; rows.push(row); row = [];
      } else cur += ch;
    }
    if (inQuotes) throw new Error('CSV memiliki tanda kutip yang tidak lengkap.');
    if (cur.length || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((cells) => cells.some((cell) => String(cell).trim() !== ''));
  }

  function rowsToRawTransactions(matrix, label = 'Spreadsheet') {
    if (!Array.isArray(matrix) || matrix.length < 2) {
      throw new Error(`${label} harus memiliki judul kolom dan minimal satu baris data.`);
    }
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
    if (headerIndex < 0) {
      throw new Error(`Kolom wajib "type/tipe" dan "amount/nominal" tidak ditemukan di ${label}.`);
    }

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
    if (!output.length) throw new Error(`${label} tidak berisi baris transaksi.`);
    return output;
  }

  function delimitedToRawTransactions(text) {
    return rowsToRawTransactions(parseDelimited(text), 'CSV');
  }

  const EXPORT_COLUMNS = [
    'id', 'type', 'category', 'amount', 'note', 'party', 'status',
    'dueDate', 'createdAt', 'settledAt', 'accountType', 'accountName'
  ];

  function transactionsToWorkbook(transactions, XLSX) {
    if (!XLSX || !XLSX.utils || typeof XLSX.utils.aoa_to_sheet !== 'function') {
      throw new Error('Library XLSX belum tersedia.');
    }
    const rows = [EXPORT_COLUMNS];
    (Array.isArray(transactions) ? transactions : []).forEach((tx) => {
      rows.push(EXPORT_COLUMNS.map((column) => tx && tx[column] != null ? tx[column] : ''));
    });
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet['!cols'] = EXPORT_COLUMNS.map((column, index) => ({ wch: index === 4 ? 36 : Math.max(12, column.length + 2) }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Transaksi');
    return workbook;
  }

  function workbookToRawTransactions(workbook, XLSX) {
    if (!workbook || !Array.isArray(workbook.SheetNames) || !workbook.Sheets) throw new Error('Spreadsheet tidak dapat dibaca.');
    const sheetName = workbook.SheetNames.find((name) => /^(transaksi|transactions)$/i.test(name.trim())) || workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) throw new Error('Lembar spreadsheet kosong.');
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false, blankrows: true });
    return rowsToRawTransactions(matrix);
  }

  return {
    readWorkbook, workbookToRawTransactions, delimitedToRawTransactions, parseDelimited,
    transactionsToWorkbook, EXPORT_COLUMNS, mapRow, normalizeType, normalizeStatus, canonicalHeader
  };
});
