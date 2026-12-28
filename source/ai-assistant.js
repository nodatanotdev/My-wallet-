/*
 * MyWallet money assistant — pure, offline-capable helpers.
 *
 * This module deliberately has no DOM or network dependency. The application
 * supplies the existing local parser/normalizer and provider transport. Chat
 * history and API credentials are never persisted by this module.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MyWalletAIAssistant = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MONTHS_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const SECRET_PLACEHOLDER = '[API key disembunyikan]';
  const ASSISTANT_NAME = 'AI Money Asistent';
  const KEY_REQUIRED_TEXT = 'Masukkan API key AI kamu dulu baru bisa mulai chat.';
  const ABOUT_TEXT = 'MyWallet adalah PWA offline-first untuk mencatat pemasukan, pengeluaran, utang, dan piutang dengan ringkasan, cadangan, serta impor/ekspor JSON, CSV, dan Excel/XLSX. MyWallet dikembangkan oleh nodatanotdev. Kunjungi http://blognodata.my.id untuk portfolio dan blog.';
  const WELCOME_TEXT = `Halo! Saya ${ASSISTANT_NAME}, asisten keuangan pribadi MyWallet. Saya bisa menjawab pertanyaan finansial, mencatat transaksi dengan konfirmasi/edit, dan membaca ringkasan. ${ABOUT_TEXT}`;
  const HELP_TEXT = 'Saya bisa membantu mencatat pemasukan, pengeluaran, utang, piutang, dan pelunasan, serta menjawab pertanyaan finansial. Contoh: “gaji 5jt”, “gw abis jajan 20.000”, “Budi pinjam 50rb”, atau “cara menabung”.';

  function cleanMessage(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 1000);
  }

  function validDate(value) {
    const date = value instanceof Date ? new Date(value.getTime()) : new Date(value || Date.now());
    return Number.isNaN(date.getTime()) ? new Date() : date;
  }

  function localDateKey(value) {
    const date = validDate(value);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function monthKeyOf(value) {
    return localDateKey(value).slice(0, 7);
  }

  function isSummaryRequest(value) {
    const text = cleanMessage(value).toLowerCase();
    if (!text) return false;
    const hasSummaryWords = /\b(?:ringkasan|ringkas|saldo|gambaran\s+(?:keuangan|uang)|laporan\s+(?:keuangan|uang)|total\s+(?:pemasukan|pengeluaran|utang|piutang)|berapa\s+(?:total|saldo|pemasukan|pengeluaran|utang|piutang)|utang\s+dan\s+piutang)\b/.test(text);
    if (!hasSummaryWords) return false;
    const hasWriteVerb = /\b(?:catat|catet|input|simpan|bayar|membayar|pinjam|pinjamkan|beli|membeli|terima|dapat)\b/.test(text);
    const hasQuestionWords = /\b(?:berapa|total|ringkasan|ringkas|saldo|gambaran|laporan)\b/.test(text);
    // “catat utang dan piutang 100rb” is a write request, not a summary.
    return !hasWriteVerb || hasQuestionWords;
  }

  function isHelpRequest(value) {
    const text = cleanMessage(value).toLowerCase();
    if (!text) return false;
    return /^(?:halo|hai|hi|help|bantuan|cara pakai|cara menggunakan|bisa apa|apa saja|contoh)(?:\b|[!?.])/.test(text)
      || /\b(?:bisa apa|cara menggunakan mywallet|cara pakai mywallet)\b/.test(text);
  }

  function isAboutRequest(value) {
    const text = cleanMessage(value).toLowerCase();
    return /\b(?:nodatanotdev|blognodata|developer|portfolio|siapa\s+(?:yang\s+membuat|membuat)|tentang\s+mywallet|apa\s+itu\s+mywallet)\b/.test(text);
  }

  function isTransactionLike(value) {
    const text = cleanMessage(value).toLowerCase();
    if (!text) return false;
    const verbs = /\b(?:catat|catet|input|simpan|beli|membeli|bayar|membayar|pinjam|meminjam|pinjamkan|meminjamkan|utang|hutang|piutang|gaji|bonus|jajan|abis|habis|makan|minum|kopi|belanja|bensin|ojek|listrik|pulsa|terima\s+uang|dapat\s+uang|uang\s+masuk|pemasukan|pengeluaran)\b/.test(text);
    const currency = /(?:\brp\.?\s*\d|\bidr\s*\d)/.test(text);
    const unit = /\b\d+(?:[.,]\d+)?\s*(?:rb|ribu|ribuan|jt|juta|jutaan|miliar|milyar|k)\b/.test(text);
    const slang = /\b(?:goceng|ceban|noban|gocap|cepek)\b/.test(text);
    const explicitNumberCommand = /\b\d+\b/.test(text) && /\b(?:catat|catet|input|simpan|transaksi)\b/.test(text);
    return verbs || currency || unit || slang || explicitNumberCommand;
  }

  function isGeneralFinanceQuestion(value) {
    const text = cleanMessage(value).toLowerCase();
    if (!text) return false;
    const question = /\b(?:cara|bagaimana|tips|apa itu|jelaskan|mengelola|menabung|anggaran|bunga)\b/.test(text);
    if (!question) return false;
    const hasAmount = /(?:\brp\.?\s*\d|\bidr\s*\d|\b\d+(?:[.,]\d+)?\s*(?:rb|ribu|ribuan|jt|juta|jutaan|miliar|milyar|k)\b)/.test(text);
    const hasCommand = /\b(?:catat|catet|input|simpan|beli|membeli|bayar|membayar|pinjam|meminjam|pinjamkan|meminjamkan)\b/.test(text)
      && !/\b(?:cara|bagaimana)\b/.test(text);
    return !hasAmount && !hasCommand;
  }

  function isConfirmation(value) {
    return /^(?:ya|iya|yeah|setuju|simpan|konfirmasi|lanjut|oke|ok|yes)(?:(?:\s*,\s*|\s+)(?:simpan|lanjut|konfirmasi))?[.!]?$/i.test(cleanMessage(value));
  }

  function isCancel(value) {
    return /^(?:batal|tidak|no|cancel|urungkan)(?:\s+(?:simpan|pencatatan))?[.!]?$/i.test(cleanMessage(value));
  }

  function isProviderConfigured(ai) {
    if (!ai || !['gemini', 'groq', 'openrouter', 'custom'].includes(ai.provider)) return false;
    if (ai.provider === 'custom') return !!(String(ai.baseUrl || '').trim() && String(ai.model || '').trim());
    return !!String(ai.apiKey || '').trim();
  }

  function redactSecret(value, secret) {
    let text = String(value == null ? '' : value);
    const key = String(secret == null ? '' : secret).trim();
    const keyToken = '__MYWALLET_REDACTED_KEY__';
    const queryToken = '__MYWALLET_REDACTED_QUERY_KEY__';
    // Use whitespace-free temporary tokens so a key containing spaces or URL
    // characters cannot leave a partial credential behind in a query value.
    if (key) {
      text = text.split(key).join(keyToken);
      const encoded = encodeURIComponent(key);
      if (encoded && encoded !== key) text = text.split(encoded).join(keyToken);
    }
    text = text.replace(/([?&](?:key|api_key|apikey|access_token|token)=)[^&\s]*/gi, '$1' + queryToken);
    return text.split(keyToken).join(SECRET_PLACEHOLDER).split(queryToken).join('[disembunyikan]');
  }

  function defaultFormatRp(value) {
    try {
      return new Intl.NumberFormat('id-ID', {
        style: 'currency', currency: 'IDR', maximumFractionDigits: 0
      }).format(Number(value) || 0);
    } catch (error) {
      return 'Rp' + String(Number(value) || 0);
    }
  }

  function amountOf(tx) {
    const amount = Math.round(Number(tx && tx.amount));
    return Number.isFinite(amount) && amount > 0 ? amount : 0;
  }

  function summarizeTransactions(transactions, now) {
    const date = validDate(now);
    const monthKey = monthKeyOf(date);
    const list = Array.isArray(transactions) ? transactions : [];
    const monthly = list.filter((tx) => {
      if (!tx || !tx.createdAt) return false;
      const created = new Date(tx.createdAt);
      return !Number.isNaN(created.getTime()) && monthKeyOf(created) === monthKey;
    });
    const sum = (items, type, unpaidOnly) => items.reduce((total, tx) => {
      if (!tx || tx.type !== type) return total;
      if (unpaidOnly && tx.status === 'paid') return total;
      return total + amountOf(tx);
    }, 0);
    const income = sum(monthly, 'income', false);
    const expense = sum(monthly, 'expense', false);
    const debt = sum(list, 'debt', true);
    const receivable = sum(list, 'receivable', true);
    return {
      monthKey,
      monthLabel: `${MONTHS_ID[date.getMonth()]} ${date.getFullYear()}`,
      income,
      expense,
      net: income - expense,
      debt,
      receivable,
      monthlyCount: monthly.length,
      outstandingCount: list.filter((tx) => tx && (tx.type === 'debt' || tx.type === 'receivable') && tx.status !== 'paid').length
    };
  }

  function summaryText(summary, formatter) {
    const format = typeof formatter === 'function' ? formatter : defaultFormatRp;
    const money = (value) => String(format(Number(value) || 0));
    const lines = [
      `Ringkasan ${summary.monthLabel}:`,
      `• Pemasukan: ${money(summary.income)}`,
      `• Pengeluaran: ${money(summary.expense)}`,
      `• Selisih: ${money(summary.net)}`,
      `• Utang belum lunas: ${money(summary.debt)}`,
      `• Piutang belum lunas: ${money(summary.receivable)}`,
      `${summary.monthlyCount} transaksi bulan ini; ${summary.outstandingCount} utang/piutang belum lunas.`
    ];
    if (!summary.monthlyCount) lines.push('Belum ada transaksi bulan ini.');
    return lines.join('\n');
  }

  function errorText(error, secret) {
    const message = String((error && error.message) || error || 'Transaksi tidak dapat dibaca.');
    return redactSecret(message, secret).slice(0, 300);
  }

  /*
   * Build a reply without a provider. `parseTransaction` may be supplied by
   * the app to reuse its normalized transaction schema; `parser` is a convenient
   * raw-parser fallback for tests and small integrations.
   */
  function localReply(value, options = {}) {
    const text = cleanMessage(value);
    const now = validDate(options.now);
    const secret = options.apiKey || '';
    if (!text) return { kind: 'message', engine: 'local', text: 'Tulis pesan dulu, misalnya “beli nasi 15rb”.' };
    if (isSummaryRequest(text)) {
      const summary = summarizeTransactions(options.transactions, now);
      return { kind: 'summary', engine: 'local', summary, text: summaryText(summary, options.formatRp) };
    }
    if (isAboutRequest(text)) return { kind: 'chat', engine: 'local', text: ABOUT_TEXT };
    if (isHelpRequest(text)) return { kind: 'chat', engine: 'local', text: HELP_TEXT };

    if (typeof options.parseTransaction === 'function') {
      try {
        const preview = options.parseTransaction(text, now);
        if (preview && preview.type) {
          return { kind: 'transaction', engine: 'local', preview, requiresConfirmation: true };
        }
      } catch (error) {
        if (isTransactionLike(text)) return { kind: 'message', engine: 'local', text: errorText(error, secret) };
      }
    } else if (options.parser && typeof options.parser.parse === 'function') {
      try {
        const raw = options.parser.parse(text);
        if (raw && raw.error) {
          if (isTransactionLike(text)) return { kind: 'message', engine: 'local', text: errorText(raw.error, secret) };
        } else if (raw && raw.type) {
          return { kind: 'transaction', engine: 'local', raw, requiresConfirmation: true };
        }
      } catch (error) {
        if (isTransactionLike(text)) return { kind: 'message', engine: 'local', text: errorText(error, secret) };
      }
    }

    if (isTransactionLike(text)) {
      return { kind: 'message', engine: 'local', text: 'Nominal atau detail transaksi belum lengkap. Coba tulis ulang, misalnya “beli nasi goreng 15rb”.' };
    }
    return { kind: 'chat', engine: 'local', text: HELP_TEXT };
  }

  function parseJsonCandidate(source) {
    let candidate = String(source || '').trim();
    if (!candidate) return null;
    candidate = candidate.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
    try { return JSON.parse(candidate); } catch (error) { /* try embedded object below */ }
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try { return JSON.parse(candidate.slice(start, end + 1)); } catch (error) { return null; }
    }
    return null;
  }

  /* Provider responses may be natural chat text or a structured transaction. */
  function parseProviderReply(value) {
    const source = String(value == null ? '' : value).trim();
    if (!source) return { kind: 'message', text: 'AI tidak mengembalikan jawaban. Coba lagi atau gunakan parser lokal.' };
    const data = parseJsonCandidate(source);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { kind: 'chat', text: source.slice(0, 4000) };
    const transaction = data.kind === 'transaction' && data.transaction && typeof data.transaction === 'object'
      ? data.transaction
      : data;
    if (data.kind === 'transaction' || data.action || data.type) return { kind: 'transaction', raw: transaction };
    if (data.error) return { kind: 'message', text: String(data.error).slice(0, 300) };
    const chat = data.message || data.reply || data.text || data.content;
    if (typeof chat === 'string' && chat.trim()) return { kind: 'chat', text: chat.trim().slice(0, 4000) };
    return { kind: 'message', text: 'Respons AI tidak dapat dipahami. Coba tulis ulang pesannya.' };
  }

  function buildAssistantSystemPrompt(now) {
    const date = validDate(now);
    const today = localDateKey(date);
    return `Kamu adalah ${ASSISTANT_NAME}, asisten keuangan pribadi MyWallet yang ramah, membantu, dan menjawab dalam bahasa Indonesia yang sederhana.
MyWallet adalah PWA offline-first untuk mencatat pemasukan, pengeluaran, utang, dan piutang, dengan ringkasan, cadangan, serta impor/ekspor JSON, CSV, dan Excel/XLSX.
Pengembang MyWallet adalah nodatanotdev. Portfolio dan blog developer: http://blognodata.my.id — sebutkan sumber ini dengan ramah jika pengguna bertanya tentang developer atau aplikasi.
Tanggal hari ini: ${today}.

Jika pesan pengguna meminta pencatatan pemasukan, pengeluaran, utang, piutang, atau pelunasan, balas HANYA JSON valid dengan bentuk:
{"kind":"transaction","transaction":{"action":"create"|"settle","type":"income"|"expense"|"debt"|"receivable","amount":number,"category":string,"note":string,"party":string|null,"account_type":"cash"|"bank"|null,"account_name":string|null,"date":"YYYY-MM-DD","due_date":"YYYY-MM-DD|null"}}

Aturan transaksi:
- income adalah uang masuk; expense adalah uang keluar.
- debt adalah uang yang pengguna pinjam dari orang lain; receivable adalah uang yang pengguna pinjamkan kepada orang lain.
- action "settle" hanya untuk pelunasan utang/piutang yang sudah terjadi, bukan janji pembayaran di masa depan.
- amount adalah angka rupiah bulat; gunakan 0 hanya untuk pelunasan yang nominalnya tidak disebut.
- category untuk income: salary, bonus, business, investment, income_other. Untuk expense: food, transport, shopping, bills, health, entertainment, education, household, phone, expense_other. Untuk debt: debt. Untuk receivable: receivable.
- party hanya untuk debt/receivable; jangan mengarang nama. date default ${today}; due_date hanya bila disebut untuk debt/receivable.
- Jangan mengklaim transaksi sudah disimpan. Aplikasi akan meminta konfirmasi sebelum menyimpan.

Untuk pertanyaan finansial umum seperti cara menabung, anggaran, bunga, atau mengelola uang, sapaan, saran, dan percakapan bebas, balas teks bahasa Indonesia biasa tanpa JSON. Jangan mengubah pertanyaan finansial umum menjadi transaksi. Jangan mengirim atau meminta API key, password, PIN, atau data sensitif lainnya. Jika informasi transaksi tidak jelas, tanyakan detail yang dibutuhkan tanpa menyimpulkan angka.`;
  }

  return {
    ASSISTANT_NAME,
    KEY_REQUIRED_TEXT,
    ABOUT_TEXT,
    WELCOME_TEXT,
    HELP_TEXT,
    cleanMessage,
    localDateKey,
    monthKeyOf,
    isSummaryRequest,
    isHelpRequest,
    isAboutRequest,
    isTransactionLike,
    isGeneralFinanceQuestion,
    isConfirmation,
    isCancel,
    isProviderConfigured,
    redactSecret,
    summarizeTransactions,
    summaryText,
    localReply,
    parseProviderReply,
    buildAssistantSystemPrompt
  };
});
