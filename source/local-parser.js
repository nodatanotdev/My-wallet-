/*
 * MyWallet local Indonesian transaction parser.
 * No network, API key, or runtime dependency is required.
 *
 * Public result shape:
 * { type, action, person, amount, category, wallet, payment_method, note, title, confidence }
 * Debt/receivable use action "new" or "settlement"; income/expense use action null.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MyWalletLocalParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_AMOUNT = 9999999999999;
  const SELF_WORDS = new Set(['saya', 'aku', 'gue', 'gw']);
  const HONORIFICS = new Set(['si', 'pak', 'bu', 'bapak', 'ibu', 'mas', 'mbak', 'kak']);
  const MONTHS = 'januari|jan|februari|feb|maret|mar|april|apr|mei|juni|jun|juli|jul|agustus|agu|agt|ags|september|sep|sept|oktober|okt|november|nov|nop|desember|des';
  const BASE_BORROW = 'pinjam|minjam|pinjem|minjem|meminjam|meminjem';
  const LEND_BORROW = 'pinjamkan|meminjamkan|minjemin|pinjemin|minjamin|dipinjamkan|dipinjemin|dipinjami|meminjami|dipinjamin';
  const PASSIVE_BORROW = 'dipinjam|dipinjem|dipinjamkan|dipinjemin|dipinjami|meminjami|dipinjamin';
  const BORROW_VERBS = `${LEND_BORROW}|${PASSIVE_BORROW}|${BASE_BORROW}`;
  const PAY_VERBS = 'bayar|bayarin|membayar|lunasi|melunasi|melunaskan|lunasin|cicil|mencicil|setor|balikin|mengembalikan|kembalikan|tagih|menagih';
  const RECEIVED_VERBS = 'terima|menerima|diterima|dapat|mendapat';
  const SUBJECT_VERBS = `${BORROW_VERBS}|utang|hutang|berutang|ngutang|pinjaman|${PAY_VERBS}|${RECEIVED_VERBS}|transfer|mentransfer|punya|memiliki`;
  const NON_SUBJECT_WORDS = new Set([
    ...PAY_VERBS.split('|'), ...RECEIVED_VERBS.split('|'), ...BORROW_VERBS.split('|'),
    'utang', 'hutang', 'berutang', 'ngutang', 'pinjaman', 'pelunasan', 'pembayaran',
    'cicilan', 'lunas', 'dibayar', 'terbayar', 'transfer', 'mentransfer', 'punya', 'memiliki'
  ]);
  const NAME_STOP = new Set((
    'saya aku gue gw kamu kau dia beliau mereka kami kita si sang para sebagai seorang sebuah seseorang ini itu ' +
    'tadi kemarin besok lusa nanti sekarang barusan hari pagi siang sore malam jam pukul tanggal tgl minggu bulan tahun depan lalu lagi sudah udah telah ' +
    'mau ingin pengen pingin akan baru saja masih belum tidak gak ga nggak enggak bukan jangan tolong coba minta mohon buat untuk bagi dengan dan atau yang di ke dari kepada sama oleh atas nama ' +
    'sebesar senilai sekitar kira rp rupiah idr ribu rb jutaan juta jt miliar milyar persen lunas dibayar bayar bayarin membayar melunasi lunasi cicil mencicil setor terima menerima tagih menagih ' +
    'balikin mengembalikan kembalikan utang hutang utangnya hutangnya berutang ngutang piutang pinjaman pinjamannya pinjam minjam pinjem minjem meminjam meminjem pinjamkan meminjamkan minjemin pinjemin minjamin ' +
    'dipinjam dipinjem dipinjamkan dipinjemin dipinjami meminjami dipinjamin meminjami uang duit cash tunai qris debit kredit transfer gopay ovo dana shopeepay linkaja dompet digital rekening secara pakai pake via lewat ' +
    'bikin karena soalnya tapi kalau kalo jika biar supaya agar punya ambil ngambil kasih memberi beri minjem nih deh dong sih kok ya kan pun nya kah lah besoknya tanggalnya tglnya jamnya tempo jatuh sesuai jadwal waktu plan rencana pengin'
  ).split(/\s+/).filter(Boolean));

  const SLANG_AMOUNTS = {
    goceng: 5000,
    ceban: 10000,
    noban: 20000,
    gocap: 50000,
    cepek: 100000
  };

  const WALLET_ALIASES = [
    { name: 'ShopeePay', aliases: ['shopeepay', 'shopee pay'] },
    { name: 'GoPay', aliases: ['gopay', 'go pay'] },
    { name: 'DANA', aliases: ['dana'] },
    { name: 'OVO', aliases: ['ovo'] },
    { name: 'LinkAja', aliases: ['linkaja', 'link aja'] },
    { name: 'QRIS', aliases: ['qris'] },
    { name: 'Bank Jago', aliases: ['bank jago', 'jago'] },
    { name: 'Bank Neo', aliases: ['bank neo', 'neo'] },
    { name: 'Aladin Bank', aliases: ['aladin bank', 'aladin'] },
    { name: 'SeaBank', aliases: ['seabank', 'sea bank'] },
    { name: 'CIMB Niaga', aliases: ['cimb niaga', 'cimb'] },
    { name: 'BCA', aliases: ['bca'] },
    { name: 'Mandiri', aliases: ['mandiri'] },
    { name: 'BNI', aliases: ['bni'] },
    { name: 'BRI', aliases: ['bri'] },
    { name: 'BTN', aliases: ['btn'] },
    { name: 'Danamon', aliases: ['danamon'] },
    { name: 'Permata', aliases: ['permata'] },
    { name: 'OCBC', aliases: ['ocbc'] },
    { name: 'BSI', aliases: ['bsi'] },
    { name: 'Jenius', aliases: ['jenius'] }
  ];

  function normalizeText(value) {
    return String(value == null ? '' : value)
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function capFirst(value) {
    const text = String(value || '');
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
  }

  function titleName(value) {
    return String(value || '').split(/\s+/).filter(Boolean).map(capFirst).join(' ');
  }

  function isSelfName(value) {
    const tokens = normalizeText(value).split(/\s+/).filter((token) => token && !HONORIFICS.has(token));
    return tokens.length > 0 && tokens.every((token) => SELF_WORDS.has(token));
  }

  function maskDatesAndTimes(low) {
    return low
      .replace(new RegExp(`\\b\\d{1,2}\\s+(?:${MONTHS})(?:\\s+\\d{4})?\\b`, 'g'), ' ')
      .replace(/\b\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?\b/g, ' ')
      .replace(new RegExp(`\\b(?:tanggal|tgl\\.?)\\s*\\d{1,2}(?:\\s+(?:${MONTHS})(?:\\s+\\d{4})?)?\\b`, 'g'), ' ')
      .replace(/\b(?:jam|pukul)\s*\d{1,2}(?:[.:]\d{2})?\b/g, ' ')
      .replace(/\b\d{1,2}:\d{2}\b/g, ' ')
      .replace(/\b\d{1,2}\s+(?:hari|minggu|bulan)\s+(?:lalu|lagi)\b/g, ' ');
  }

  function numericValue(numberText, unit) {
    let valueText = String(numberText || '').trim();
    const u = String(unit || '').toLowerCase();
    if (!valueText) return NaN;

    const bothSeparators = valueText.includes('.') && valueText.includes(',');
    const lastDot = valueText.lastIndexOf('.');
    const lastComma = valueText.lastIndexOf(',');
    if (bothSeparators) {
      // The right-most separator is the decimal separator; the other one
      // groups thousands (15.000,00 and 15,000.00).
      if (lastComma > lastDot) valueText = valueText.replace(/\./g, '').replace(',', '.');
      else valueText = valueText.replace(/,/g, '');
    } else if (valueText.includes('.') || valueText.includes(',')) {
      const separator = valueText.includes('.') ? '.' : ',';
      const parts = valueText.split(separator);
      const grouped = parts.length > 2 || (parts.length === 2 && parts[0].length >= 1 && parts[0].length <= 3 && parts[1].length === 3);
      // With a unit, 1.500 rb means 1,500 thousand; without a unit the
      // same notation is the usual Indonesian thousands format too.
      valueText = grouped ? parts.join('') : parts.join('.');
    }

    let value = Number(valueText);
    if (!Number.isFinite(value)) return NaN;
    if (['rb', 'ribu', 'ribuan', 'k'].includes(u)) value *= 1000;
    else if (['jt', 'juta', 'jutaan'].includes(u)) value *= 1000000;
    else if (['m', 'miliar', 'milyar'].includes(u)) value *= 1000000000;
    return Math.round(value);
  }

  function extractWordAmount(low) {
    const digits = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10 };
    const tokens = low.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
    let total = 0;
    let current = 0;
    let foundMultiplier = false;
    let best = 0;
    const flush = () => {
      if (foundMultiplier && total + current > best) best = total + current;
      total = 0;
      current = 0;
      foundMultiplier = false;
    };
    for (const token of tokens) {
      if (Object.prototype.hasOwnProperty.call(digits, token)) {
        current += digits[token];
      } else if (token === 'sebelas') {
        current += 11;
      } else if (token === 'seratus') {
        current = (current || 1) * 100;
        foundMultiplier = true;
      } else if (token === 'ratus') {
        current = (current || 1) * 100;
        foundMultiplier = true;
      } else if (token === 'seribu') {
        total += (current || 1) * 1000;
        current = 0;
        foundMultiplier = true;
      } else if (token === 'ribu') {
        total += (current || 1) * 1000;
        current = 0;
        foundMultiplier = true;
      } else if (token === 'sejuta') {
        total += (current || 1) * 1000000;
        current = 0;
        foundMultiplier = true;
      } else if (token === 'juta') {
        total += (current || 1) * 1000000;
        current = 0;
        foundMultiplier = true;
      } else if (token === 'semiliar' || token === 'semilyar') {
        total += (current || 1) * 1000000000;
        current = 0;
        foundMultiplier = true;
      } else if (token === 'miliar' || token === 'milyar') {
        total += (current || 1) * 1000000000;
        current = 0;
        foundMultiplier = true;
      } else if (token === 'setengah') {
        current += 0.5;
      } else {
        flush();
      }
    }
    flush();
    return best > 0 && best <= MAX_AMOUNT ? Math.round(best) : 0;
  }

  function hasMalformedNumericToken(low) {
    // Do not let a regular expression backtrack and read only the first digit
    // of a malformed token such as "Rp15abc" or "15rbxyz".
    const validUnits = new Set(['rb', 'ribu', 'ribuan', 'k', 'jt', 'juta', 'jutaan', 'm', 'miliar', 'milyar']);
    const re = /(?:^|[^a-z0-9])(?:rp\.?|idr)?\s*\d+(?:[.,]\d+)*([a-z]+)/gi;
    let match;
    while ((match = re.exec(low)) !== null) {
      if (!validUnits.has(match[1].toLowerCase())) return true;
    }
    return false;
  }

  function parseAmount(input) {
    const original = String(input == null ? '' : input);
    let low = normalizeText(original);
    if (!low || hasMalformedNumericToken(low)) return 0;
    // Accept the commonly written spaced slang forms as well as the compact
    // forms (go cen/ce ban/no ban/go cap/ce pek).
    low = low
      .replace(/\bgo\s*-?\s*cen\b/g, 'goceng')
      .replace(/\bce\s*-?\s*ban\b/g, 'ceban')
      .replace(/\bno\s*-?\s*ban\b/g, 'noban')
      .replace(/\bgo\s*-?\s*cap\b/g, 'gocap')
      .replace(/\bce\s*-?\s*pek\b/g, 'cepek');
    const masked = maskDatesAndTimes(low);
    const candidates = [];
    const push = (value, priority, index, raw) => {
      if (Number.isFinite(value) && value > 0 && value <= MAX_AMOUNT) {
        candidates.push({ value: Math.round(value), priority, index, raw });
      }
    };
    let match;

    for (const [word, value] of Object.entries(SLANG_AMOUNTS)) {
      const re = new RegExp(`\\b${word}\\b`, 'g');
      while ((match = re.exec(masked)) !== null) push(value, 7, match.index, match[0]);
    }

    const unitSource = 'ribuan|ribu|rb|jutaan|juta|jt|miliar|milyar|m|k';
    const currencyRe = new RegExp(`\\b(?:rp\\.?|idr)\\s*(\\d+(?:[.,]\\d+)*)\\s*(${unitSource})?(?![a-z])`, 'gi');
    while ((match = currencyRe.exec(masked)) !== null) {
      push(numericValue(match[1], match[2]), 6, match.index, match[0]);
    }
    const unitRe = new RegExp(`(?:^|[^a-z0-9])(\\d+(?:[.,]\\d+)*)\\s*(${unitSource})(?![a-z])`, 'gi');
    while ((match = unitRe.exec(masked)) !== null) {
      push(numericValue(match[1], match[2]), 5, match.index, match[0]);
    }
    const groupedRe = /\b\d{1,3}(?:[.,]\d{3})+\b/g;
    while ((match = groupedRe.exec(masked)) !== null) {
      push(numericValue(match[0], ''), 4, match.index, match[0]);
    }
    const decimalRe = /\b\d+[.,]\d{1,2}\b/g;
    while ((match = decimalRe.exec(masked)) !== null) {
      push(numericValue(match[0], ''), 3, match.index, match[0]);
    }
    const plainRe = /\b\d+\b/g;
    while ((match = plainRe.exec(masked)) !== null) {
      push(numericValue(match[0], ''), 1, match.index, match[0]);
    }

    if (candidates.length) {
      candidates.sort((a, b) => b.priority - a.priority || a.index - b.index || b.value - a.value);
      return candidates[0].value;
    }
    return extractWordAmount(masked);
  }

  function cleanName(value) {
    const tokens = normalizeText(value).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
    const result = [];
    for (const token of tokens) {
      if (/\d/.test(token) || (NAME_STOP.has(token) && !SELF_WORDS.has(token)) || Object.prototype.hasOwnProperty.call(SLANG_AMOUNTS, token)) {
        if (result.length) break;
        continue;
      }
      if (HONORIFICS.has(token) && result.length === 0) continue;
      result.push(token);
      if (result.length >= 3) break;
    }
    return titleName(result.join(' '));
  }

  function afterAnchor(low, anchor) {
    const match = anchor.exec(low);
    if (!match) return '';
    return cleanName(low.slice(match.index + match[0].length));
  }

  function subjectInfo(low) {
    // Capture only the subject immediately before a known transaction verb.
    // Longer verb alternatives come first so pinjamkan is not read as pinjam.
    const re = new RegExp(`^\\s*(?:(?:tolong|catat|catet|note|input|simpan)\\s+)*(?:(?:si|pak|bu|bapak|ibu|mas|mbak|kak)\\s+)?([a-z][a-z'-]*(?:\\s+[a-z][a-z'-]*){0,2}?)\\s+(?:(?:sudah|udah|mau|ingin|pengen|lagi|baru|akan|sedang|belum|tidak|gak|ga|nggak)\\s+)*(${SUBJECT_VERBS})\\b`);
    const match = re.exec(low);
    if (!match) return null;
    const rawSubject = normalizeText(match[1]);
    if (NON_SUBJECT_WORDS.has(rawSubject.split(/\s+/)[0])) return null;
    const name = cleanName(rawSubject);
    return { name, verb: match[2], index: match.index, self: isSelfName(name) };
  }

  function personFromAnchors(low, type, action, subject) {
    const self = new RegExp('(?:saya|aku|gue|gw)');
    const otherAnchor = /\b(?:dari|kepada|ke|sama|oleh|atas\s+nama)\b/;
    let person = '';

    if (type === 'debt') {
      // For my debt, the counterparty is commonly after dari/ke. If another
      // person is the lender, use that subject instead of the recipient "saya".
      if (subject && !subject.self && isReceivedVerb(subject.verb)) person = subject.name;
      else if (subject && !subject.self && /^(?:pinjamkan|meminjamkan|minjemin|pinjemin|minjamin|dipinjamkan|dipinjemin|dipinjami|meminjami|dipinjamin)$/.test(subject.verb)) {
        person = subject.name;
      } else {
        person = afterAnchor(low, /\b(?:dari|kepada|ke|sama|oleh)\s+/);
      }
      if (!person || isSelfName(person)) {
        person = afterAnchor(low, /\b(?:dari|kepada|oleh)\s+/);
      }
      if (!person) person = afterAnchor(low, /\b(?:utang|hutang|pinjaman)\s+/);
      if (!person && subject) person = afterAnchor(low, new RegExp(`\\b${subject.verb}\\s+`));
      if (!person && subject && !subject.self) person = subject.name;
    } else {
      // For my receivable, the borrower is usually the subject, or the person
      // after ke/dari when I am the one lending.
      if (subject && !subject.self && /^(?:pinjam|minjam|pinjem|minjem|meminjam|meminjem|utang|hutang|berutang|ngutang|pinjaman|bayar|bayarin|membayar|lunasi|melunasi|melunaskan|lunasin|terima|menerima|diterima|transfer|mentransfer|punya|memiliki)$/.test(subject.verb)) {
        person = subject.name;
      }
      if (!person) person = afterAnchor(low, /\b(?:dari|kepada|ke|sama|oleh)\s+/);
      if (!person || isSelfName(person)) {
        person = afterAnchor(low, /\b(?:dari|kepada|oleh)\s+/);
      }
      if (!person) person = afterAnchor(low, /\b(?:piutang|utang|hutang|pinjaman)\s+/);
      if (!person && subject && !subject.self) person = subject.name;
    }

    if (isSelfName(person)) person = '';
    // Do not turn a wallet, amount, or a preposition into a person's name.
    if (!person || /^(?:cash|tunai|dana|gopay|ovo|bca|mandiri|bni|bri|btn)$/i.test(person)) person = '';
    return person || null;
  }

  function extractWallet(low) {
    const explicit = (alias) => new RegExp(`\\b(?:pakai|pake|via|lewat|dari|ke|kepada|dengan|rekening|bank|akun|dompet|top\\s*up|topup|isi)\\s+(?:bank\\s+)?${alias}(?![a-z])`).test(low);
    if (/\b(?:cash|tunai|kas|uang\s+tunai)\b/.test(low)) return { name: 'Cash', specified: true };
    for (const wallet of WALLET_ALIASES) {
      for (const alias of wallet.aliases) {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
        if (explicit(escaped)) return { name: wallet.name, specified: true };
      }
    }
    // Preserve the legacy generic account fallback for phrases such as
    // "bayar lewat bank" and "transfer dari rekening".
    if (/\b(?:bank|rekening|akun)\b/.test(low)) return { name: 'Bank', specified: true };
    return { name: 'Cash', specified: false };
  }

  function hasAny(low, source) {
    return new RegExp(`\\b(?:${source})\\b`).test(low);
  }

  function isLendVerb(verb) {
    return /^(?:pinjamkan|meminjamkan|minjemin|pinjemin|minjamin|dipinjamkan|dipinjemin)$/.test(verb);
  }
  function isPassiveVerb(verb) {
    return /^(?:dipinjam|dipinjem|dipinjamkan|dipinjemin|dipinjami|meminjami|dipinjamin)$/.test(verb);
  }
  function isPayVerb(verb) {
    return new RegExp(`^(?:${PAY_VERBS})$`).test(verb);
  }
  function isReceivedVerb(verb) {
    return new RegExp(`^(?:${RECEIVED_VERBS})$`).test(verb);
  }

  function hasNegatedPayment(low) {
    return /\b(?:belum|tidak|gak|ga|nggak)\s+(?:(?:sudah|udah|telah|baru|lagi|akan|pernah)\s+)*(?:bayar|bayarin|membayar|lunasi|melunasi|melunaskan|lunasin|cicil|mencicil|setor|balikin|mengembalikan|kembalikan|dibayar|lunas|terbayar|dilunasi|terlunasi|diterima)\b/.test(low);
  }

  function hasFuturePayment(low) {
    return hasAny(low, 'besok|lusa|minggu\\s+depan|bulan\\s+depan|tahun\\s+depan|jatuh\\s+tempo|akan|mau|ingin|pengen');
  }

  function detectSettlement(low, futureOverride) {
    const debtWord = hasAny(low, 'utang|utangnya|hutang|hutangnya|berutang|ngutang|piutang|pinjaman|pinjamannya|piutangnya');
    const borrowWord = hasAny(low, BORROW_VERBS);
    const payWord = hasAny(low, `${PAY_VERBS}|${RECEIVED_VERBS}|pelunasan|pembayaran|cicilan|lunas|dibayar|terbayar|dilunasi|terlunasi`);
    if (!payWord || (!debtWord && !borrowWord && !hasAny(low, 'pelunasan|pembayaran|cicilan'))) return null;
    // A due date or a negative statement is not evidence of a completed
    // settlement. Keep these as new debt/receivable records instead.
    if (hasNegatedPayment(low)) return null;

    const subject = subjectInfo(low);
    const otherSubject = !!(subject && subject.name && !subject.self);
    const selfSubject = !!(subject && subject.name && subject.self);
    const startsPay = /^(?:(?:tolong|catat|catet|note|input|simpan)\s+)*(?:bayar|bayarin|membayar|lunasi|melunasi|melunaskan|lunasin|cicil|mencicil|setor|balikin|mengembalikan|kembalikan)\b/.test(low);
    const selfPay = startsPay || (selfSubject && isPayVerb(subject.verb));
    const otherPay = otherSubject && (isPayVerb(subject.verb) || hasAny(low, PAY_VERBS));
    const otherReceive = otherSubject && isReceivedVerb(subject.verb);
    const received = hasAny(low, RECEIVED_VERBS) && !selfPay && !otherReceive;
    const completed = hasAny(low, 'sudah|udah|telah|lunas|terbayar|dilunasi|terlunasi|diterima');
    const futureDue = futureOverride === true || hasFuturePayment(low);
    const selfMarker = hasAny(low, 'utang\\s+(?:saya|aku|gue|gw)|hutang\\s+(?:saya|aku|gue|gw)|utangku|hutangku|pinjamanku');

    // "Budi pinjam 50rb besok dibayar" describes a due date, not a settled
    // transaction. A completed payment word is needed to override that rule.
    if (futureDue && !completed && (hasFuturePayment(low) || (!selfPay && !received))) return null;

    if (hasAny(low, 'piutang')) return 'receivable';
    if (otherReceive) return 'debt';
    if (received) return 'receivable';
    if (otherPay || (otherSubject && completed && (debtWord || borrowWord))) return 'receivable';
    if (otherSubject && hasAny(low, 'pelunasan|pembayaran|cicilan')) return 'receivable';

    // "utang Budi sudah dibayar/lunas" is my receivable, while "utang saya"
    // remains my debt. This check must precede the default debt fallback.
    if (!selfMarker && /\b(?:utang|hutang|pinjaman)(?:nya)?\s+(?!saya\b|aku\b|gue\b|gw\b)[a-z]{2,}[^.]*\b(?:dibayar|lunas|terbayar|dilunasi|terlunasi)\b/.test(low)) return 'receivable';
    if (selfPay || selfMarker || !otherSubject) return 'debt';
    if (otherSubject && (debtWord || borrowWord)) return 'receivable';
    return null;
  }

  function detectPartyType(low) {
    const settlement = detectSettlement(low);
    if (settlement) return { type: settlement, action: 'settlement' };

    const subject = subjectInfo(low);
    const otherSubject = !!(subject && subject.name && !subject.self);
    const selfSubject = !!(subject && subject.name && subject.self);
    if (otherSubject && isPayVerb(subject.verb) && (hasNegatedPayment(low) || hasFuturePayment(low))) {
      return { type: 'receivable', action: 'new' };
    }
    const hasPiutang = hasAny(low, 'piutang|piutangnya');
    if (hasPiutang) return { type: 'receivable', action: 'new' };

    if (subject && hasAny(subject.verb, BORROW_VERBS)) {
      if (isPassiveVerb(subject.verb)) return { type: subject.self ? 'debt' : 'receivable', action: 'new' };
      if (isLendVerb(subject.verb)) {
        if (subject.self) return { type: 'receivable', action: 'new' };
        return { type: /\b(?:ke|kepada)\s+(?:saya|aku|gue|gw)\b/.test(low) ? 'debt' : 'receivable', action: 'new' };
      }
      return { type: subject.self ? 'debt' : 'receivable', action: 'new' };
    }

    // Passive constructions without a captured subject.
    if (hasAny(low, PASSIVE_BORROW)) {
      if (/\b(?:saya|aku|gue|gw)\s+(?:dipinjam|dipinjem|dipinjamkan|dipinjemin|dipinjami|meminjami|dipinjamin)\b/.test(low)) return { type: 'debt', action: 'new' };
      if (/\b(?:dipinjam|dipinjem|dipinjamkan|dipinjemin|dipinjami|meminjami|dipinjamin)\b[^.]*\b(?:dari|oleh)\s+(?:saya|aku|gue|gw)\b/.test(low)) return { type: 'receivable', action: 'new' };
      return { type: 'debt', action: 'new' };
    }

    // A lending verb with another subject usually means that person lent to
    // me; "saya pinjamkan ..." is the opposite direction.
    if (hasAny(low, LEND_BORROW)) {
      if (/\b(?:saya|aku|gue|gw)\s+(?:pinjamkan|meminjamkan|minjemin|pinjemin|minjamin)\b/.test(low)) return { type: 'receivable', action: 'new' };
      if (/\b(?:pinjamkan|meminjamkan|minjemin|pinjemin|minjamin)\b[^.]*\b(?:ke|kepada)\s+(?:saya|aku|gue|gw)\b/.test(low)) return { type: 'debt', action: 'new' };
      if (otherSubject) return { type: 'receivable', action: 'new' };
      return { type: 'receivable', action: 'new' };
    }

    // Explicit debt/loan nouns. "utang ke Budi" is my debt; "piutang" and
    // another person's loan are receivables.
    if (hasAny(low, 'utang|utangnya|hutang|hutangnya|berutang|ngutang|pinjaman|pinjamannya')) {
      const selfMarker = hasAny(low, 'utang\\s+(?:saya|aku|gue|gw)|hutang\\s+(?:saya|aku|gue|gw)|utangku|hutangku|pinjamanku');
      const otherDebtOwner = /\b(?:utang|hutang)(?:nya)?\s+(?!ke\b|dari\b|kepada\b|saya\b|aku\b|gue\b|gw\b)[a-z]{2,}/.test(low);
      if (otherDebtOwner && !selfMarker) return { type: 'receivable', action: 'new' };
      if (otherSubject && hasAny(subject.verb, 'utang|utangnya|hutang|hutangnya|berutang|ngutang|pinjaman|punya|memiliki')) return { type: 'receivable', action: 'new' };
      if (selfSubject && hasAny(subject.verb, 'utang|utangnya|hutang|hutangnya|berutang|ngutang|pinjaman|punya|memiliki')) return { type: 'debt', action: 'new' };
      if (/\bpinjaman\s+(?:ke|kepada)\s+(?!saya\b|aku\b|gue\b|gw\b)[a-z]/.test(low)) return { type: 'receivable', action: 'new' };
      if (/\bpinjaman\s+(?:dari)\s+(?!saya\b|aku\b|gue\b|gw\b)[a-z]/.test(low)) return { type: 'debt', action: 'new' };
      if (/\bpinjaman\s+(?!dari\b|ke\b|kepada\b)[a-z]{2,}/.test(low)) return { type: 'receivable', action: 'new' };
      return { type: 'debt', action: 'new' };
    }

    // Bare borrow verbs: an explicit other subject means that person borrows
    // from me; otherwise the casual imperative/self input means my debt.
    if (hasAny(low, BASE_BORROW)) {
      if (otherSubject) return { type: 'receivable', action: 'new' };
      if (/\b(?:pinjam|minjam|pinjem|minjem|meminjam|meminjem)\b[^.]*\b(?:dari|ke|kepada)\s+(?:saya|aku|gue|gw)\b/.test(low)) return { type: 'receivable', action: 'new' };
      return { type: 'debt', action: 'new' };
    }
    return null;
  }

  function detectTopUpContext(low) {
    const topUp = hasAny(low, 'isi|top\\s*up|topup');
    if (!topUp) return null;
    if (hasAny(low, 'pulsa|kuota|token\\s+listrik|token|listrik|game')) return 'expense';
    const walletAlias = WALLET_ALIASES.some((wallet) => wallet.aliases.some((alias) => {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      return new RegExp(`\\b${escaped}(?![a-z])`).test(low);
    }));
    // Adding balance to a wallet/account is an incoming balance in the
    // existing parser semantics; buying credit, data, electricity, or games
    // remains an expense (handled above).
    if (hasAny(low, 'saldo|rekening|dompet|digital|bank|akun') || walletAlias) return 'income';
    return null;
  }

  function keywordScore(low, source) {
    const re = new RegExp(`\\b(?:${source})\\b`, 'g');
    const matches = low.match(re) || [];
    return { score: matches.length, index: matches.length ? low.search(re) : Infinity };
  }

  function detectOrdinaryType(low) {
    const topUp = detectTopUpContext(low);
    if (topUp) return topUp;

    // Direction of an ordinary transfer/payment is independent of debt words.
    // "Budi transfer … ke saya" is incoming; "Budi terima … dari saya" is
    // outgoing. Debt/settlement phrases have already been handled above.
    const selfReceiver = '(?:saya|aku|gue|gw)';
    const incoming = new RegExp(`\\b(?:transfer|tf|bayar|bayarin|membayar)\\b[^.]*\\b(?:ke|kepada)\\s+${selfReceiver}\\b`);
    if (incoming.test(low) && !/^\\s*(?:saya|aku|gue|gw)\\b/.test(low)) return 'income';
    const subject = subjectInfo(low);
    if (subject && subject.name && !subject.self && new RegExp(`\\bdari\\s+${selfReceiver}\\b`).test(low)
      && (isPayVerb(subject.verb) || isReceivedVerb(subject.verb) || /^(?:transfer|mentransfer)$/.test(subject.verb))) return 'expense';

    const incomeSource = 'gaji|gajian|upah|honor|thr|tht|bonus|insentif|komisi|dividen|bunga|profit|keuntungan|penjualan|omzet|omset|jual|terjual|freelance|freelancer|proyek|project|klien|orderan|order|cashback|refund|reimburse|hadiah|menang|undian|hibah|saweran|kiriman|transferan|setoran|pemasukan|pendapatan|income|dapat\\s+uang|terima\\s+uang|masuk\\s+uang|uang\\s+masuk|transfer\\s+(?:dari|masuk)|tf\\s+masuk|dibayar\\s+klien|bayaran\\s+proyek|fee|uang\\s+keluar';
    const expenseSource = 'beli|membeli|bayar|membayar|belanja|pengeluaran|keluar|makan|sarapan|jajan|minum|kopi|ngopi|parkir|bensin|ojek|ojol|gojek|grab|taksi|tol|kereta|krl|mrt|bus|angkot|tiket|listrik|pln|pdam|internet|wifi|pulsa|paket\\s+data|kuota|sewa|kos|kontrakan|langganan|top\\s*up|topup|isi\\s+(?:pulsa|bensin|token)|potong\\s+rambut|cukur|obat|dokter|rumah\\s+sakit|apotek|nonton|bioskop|film|game|hiburan|donasi|sumbangan|servis|service|perbaikan|ongkir|administrasi|admin|denda|pajak|asuransi|bpjs|iuran|gym|kursus|les|buku|spp|ukt|kirim\\s+uang|transfer\\s+ke';
    const income = keywordScore(low, incomeSource);
    const expense = keywordScore(low, expenseSource);
    if (income.score && expense.score) return income.index < expense.index ? 'income' : 'expense';
    if (income.score) return 'income';
    if (expense.score) return 'expense';
    if (hasAny(low, 'dapat|dapet|terima|nerima|masuk|memasukkan|dibayar|dibayarin|pemasukan|pendapatan')) return 'income';
    return 'expense';
  }

  function detectCategory(low, type) {
    if (type === 'debt') return 'debt';
    if (type === 'receivable') return 'receivable';
    const groups = type === 'income' ? [
      ['salary', 'gaji|gajian|upah|honor|fee|dibayar\\s+klien|bayaran\\s+proyek'],
      ['bonus', 'bonus|thr|tht|insentif|komisi|hadiah|menang|undian|cashback|hibah|saweran'],
      ['business', 'jual|terjual|penjualan|omzet|omset|usaha|dagang|freelance|freelancer|proyek|project|klien|order|jasa|warung|toko'],
      ['investment', 'dividen|bunga|saham|reksadana|deposito|profit|keuntungan|investasi|kupon|return|crypto']
    ] : [
      ['food', 'makan|sarapan|nasi|goreng|bakso|mie|ayam|sate|kopi|ngopi|minum|teh|jajan|snack|roti|kue|resto|restoran|cafe|warung|gofood|grabfood|shopeefood|food|minuman|boba|pizza|burger|sushi|martabak|soto|gado|pecel|rawon|rendang|donat|buah|sayur|beras|galon|aqua|air\\s+mineral'],
      ['transport', 'ojek|ojol|gojek|grab|taksi|taxi|bensin|pertalite|pertamax|shell|parkir|tol|kereta|krl|mrt|lrt|bus|angkot|transjakarta|tiket|pesawat|travel|ongkir|ongkos|kurir|pengiriman|servis\\s+motor|service\\s+motor|servis\\s+mobil|service\\s+mobil|bengkel|oli|tambal\\s+ban'],
      ['health', 'obat|dokter|rumah\\s+sakit|apotek|vitamin|cek\\s+darah|lab|gigi|kesehatan|terapi|fisioterapi|masker|tes\\s+kesehatan|medical'],
      ['bills', 'listrik|pln|token|pdam|internet|wifi|indihome|bpjs|asuransi|sewa|kos|kontrakan|kost|pajak|iuran|gas|lpg|tv\\s+kabel|langganan|tagihan|utilitas|kpr|hipotek'],
      ['phone', 'pulsa|paket\\s+data|kuota|voucher|telkomsel|indosat|axis|by\\.u|smartfren|perpanjang\\s+paket'],
      ['entertainment', 'nonton|bioskop|film|netflix|spotify|youtube|disney|game|karaoke|konser|liburan|wisata|rekreasi|hiburan|steam|playstation|mainan'],
      ['education', 'buku|kursus|les|kuliah|sekolah|spp|ukt|seminar|pelatihan|workshop|alat\\s+tulis|fotokopi|print|skripsi|bimbel|ujian'],
      ['household', 'sabun|detergen|sampo|shampoo|pasta\\s+gigi|tisu|tissue|perabot|dapur|kebersihan|perbaikan|servis\\s+rumah|service\\s+rumah|renovasi|cat|laundry|setrika|sapu|pel|ember|disinfektan|pembersih'],
      ['shopping', 'belanja|baju|sepatu|celana|tas|elektronik|hp|handphone|laptop|komputer|tokopedia|shopee|lazada|blibli|kaos|jaket|aksesoris|skincare|kosmetik|parfum|makeup|furniture|beli']
    ];
    let best = null;
    let bestScore = 0;
    for (const [id, source] of groups) {
      const result = keywordScore(low, source);
      if (result.score > bestScore) { best = id; bestScore = result.score; }
    }
    if (best) return best;
    return type === 'income' ? 'income_other' : 'expense_other';
  }

  function makeNote(original) {
    let note = String(original || '').replace(/\s+/g, ' ').trim();
    note = note.replace(/^(?:tolong\s+|please\s+)?(?:catat|catet|note|noted|input|simpan)\s+/i, '');
    note = note.replace(/[.!?]+$/g, '').trim();
    if (note.length > 140) note = note.slice(0, 137).trim() + '…';
    return capFirst(note);
  }

  function parse(input) {
    const original = String(input == null ? '' : input).replace(/\s+/g, ' ').trim();
    if (!original) {
      return { type: 'expense', action: null, person: null, amount: 0, category: 'expense_other', wallet: 'Cash', payment_method: 'Cash', note: '', title: '', confidence: 0, error: 'Tulis dulu transaksinya.' };
    }
    const low = normalizeText(original);
    const party = detectPartyType(low);
    const type = party ? party.type : detectOrdinaryType(low);
    const action = party ? party.action : null;
    const amount = parseAmount(low);
    const category = detectCategory(low, type);
    const wallet = extractWallet(low);
    const isParty = type === 'debt' || type === 'receivable';
    const person = isParty ? personFromAnchors(low, type, action, subjectInfo(low)) : null;
    const note = makeNote(original);
    const missingAmount = action !== 'settlement' && amount <= 0;
    const confidence = missingAmount ? 0.2 : action === 'settlement' && amount <= 0 ? 0.65 : amount > 0 && party ? 0.94 : 0.88;
    const result = {
      type,
      action,
      person,
      amount,
      category,
      wallet: wallet.name,
      payment_method: wallet.name,
      note,
      title: note,
      confidence
    };
    if (missingAmount) result.error = 'Nominal tidak terbaca. Sebutkan jumlahnya, misalnya 15rb atau Rp15.000.';
    return result;
  }

  return {
    parse,
    parseAmount,
    normalizeText,
    detectType: (input) => {
      const low = normalizeText(input);
      const party = detectPartyType(low);
      return party ? party.type : detectOrdinaryType(low);
    },
    detectSettlement: (input, hasFuture) => {
      const type = detectSettlement(normalizeText(input), hasFuture);
      return type ? { type } : null;
    }
  };
});
