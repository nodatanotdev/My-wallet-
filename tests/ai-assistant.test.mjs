import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const assistant = require('../source/ai-assistant.js');
const parser = require('../source/local-parser.js');
const now = new Date(2026, 11, 27, 12, 0, 0);

function iso(year, month, day, hour = 12) {
  return new Date(year, month, day, hour, 0, 0).toISOString();
}

test('provider mode requires the existing credentials and never needs a second key', () => {
  assert.equal(assistant.isProviderConfigured({ provider: 'local', apiKey: '' }), false);
  assert.equal(assistant.isProviderConfigured({ provider: 'gemini', apiKey: '' }), false);
  assert.equal(assistant.isProviderConfigured({ provider: 'gemini', apiKey: 'existing-key' }), true);
  assert.equal(assistant.isProviderConfigured({ provider: 'custom', baseUrl: '', model: 'model' }), false);
  assert.equal(assistant.isProviderConfigured({ provider: 'custom', baseUrl: 'https://ai.test/v1', model: 'model' }), true);
});

test('local fallback parses all supported transaction directions without a key', () => {
  const cases = [
    ['gaji 5jt', 'income', null, 5000000],
    ['beli nasi goreng 15rb', 'expense', null, 15000],
    ['saya pinjam 100rb dari Andi', 'debt', 'new', 100000],
    ['Budi pinjam 50rb', 'receivable', 'new', 50000],
    ['bayar utang ke Budi 100rb', 'debt', 'settlement', 100000],
    ['Budi bayar utang ke saya 100rb', 'receivable', 'settlement', 100000]
  ];
  for (const [message, type, action, amount] of cases) {
    const reply = assistant.localReply(message, { parser, now });
    assert.equal(reply.kind, 'transaction', message);
    assert.equal(reply.raw.type, type, message);
    assert.equal(reply.raw.action, action, message);
    assert.equal(reply.raw.amount, amount, message);
    assert.equal(reply.requiresConfirmation, true, `${message} must wait for confirmation`);
    assert.equal(JSON.stringify(reply).includes('apiKey'), false);
  }
});

test('local messages explain missing details and general chat without inventing a transaction', () => {
  const missing = assistant.localReply('beli nasi', { parser, now });
  assert.equal(missing.kind, 'message');
  assert.equal(missing.preview, undefined);
  assert.match(missing.text, /Nominal/i);

  const greeting = assistant.localReply('halo', { parser, now });
  assert.equal(greeting.kind, 'chat');
  assert.match(greeting.text, /pemasukan/);

  const empty = assistant.localReply('', { parser, now });
  assert.equal(empty.kind, 'message');
  assert.match(empty.text, /Tulis pesan/);
});

test('summary is calculated locally for the current month and outstanding loans', () => {
  const transactions = [
    { type: 'income', amount: 1000000, createdAt: iso(2026, 11, 5) },
    { type: 'expense', amount: 250000, createdAt: iso(2026, 11, 10) },
    { type: 'income', amount: 999999, createdAt: iso(2026, 10, 5) },
    { type: 'debt', amount: 500000, status: 'unpaid', createdAt: iso(2026, 10, 1) },
    { type: 'receivable', amount: 200000, status: 'unpaid', createdAt: iso(2026, 10, 2) },
    { type: 'receivable', amount: 100000, status: 'paid', createdAt: iso(2026, 10, 3) }
  ];
  const reply = assistant.localReply('ringkasan bulan ini', { parser, transactions, now });
  assert.equal(reply.kind, 'summary');
  assert.equal(reply.summary.monthKey, '2026-12');
  assert.equal(reply.summary.income, 1000000);
  assert.equal(reply.summary.expense, 250000);
  assert.equal(reply.summary.net, 750000);
  assert.equal(reply.summary.debt, 500000);
  assert.equal(reply.summary.receivable, 200000);
  assert.equal(reply.summary.monthlyCount, 2);
  assert.equal(reply.summary.outstandingCount, 2);
  assert.match(reply.text, /Desember 2026/);
  assert.match(reply.text, /Utang belum lunas/);
});

test('transaction replies require confirmation and do not mutate the transaction list', () => {
  const transactions = [{ id: 'existing', type: 'expense', amount: 10000, createdAt: iso(2026, 11, 1) }];
  const before = JSON.stringify(transactions);
  const reply = assistant.localReply('beli kopi 12rb', { parser, transactions, now });
  assert.equal(reply.kind, 'transaction');
  assert.equal(reply.requiresConfirmation, true);
  assert.equal(JSON.stringify(transactions), before);
  assert.equal(assistant.isConfirmation('ya, simpan'), true);
  assert.equal(assistant.isConfirmation('batal'), false);
  assert.equal(assistant.isCancel('batal'), true);
});

test('provider chat text remains text while structured transaction replies are recognized', () => {
  const chat = assistant.parseProviderReply('Halo! Saya bisa membantu merapikan catatanmu.');
  assert.equal(chat.kind, 'chat');
  assert.match(chat.text, /Halo/);

  const structured = assistant.parseProviderReply('```json\n{"kind":"transaction","transaction":{"action":"create","type":"expense","amount":15000,"category":"food"}}\n```');
  assert.equal(structured.kind, 'transaction');
  assert.equal(structured.raw.amount, 15000);
  assert.equal(structured.raw.type, 'expense');

  const error = assistant.parseProviderReply('{"error":"Nominal tidak terbaca"}');
  assert.equal(error.kind, 'message');
  assert.match(error.text, /Nominal/);
});

test('API keys are redacted from messages, errors, and endpoint query strings', () => {
  const key = 'sk-existing-secret-123';
  const input = `Gagal memakai ${key}; endpoint https://ai.test/v1?key=${key}&model=test; encoded=${encodeURIComponent(key)}`;
  const redacted = assistant.redactSecret(input, key);
  assert.equal(redacted.includes(key), false);
  assert.equal(redacted.includes(encodeURIComponent(key)), false);
  assert.match(redacted, /\[disembunyikan\]/);
  assert.match(redacted, /\[API key disembunyikan\]/);
});

test('assistant markup exposes accessible chat and explicit confirmation controls', () => {
  const html = fs.readFileSync(new URL('../source/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="ai-assistant-root"/);
  assert.match(html, /id="ai-assistant-panel"[^>]*role="dialog"/);
  assert.match(html, /aria-modal="false"/);
  assert.match(html, /role="log" aria-live="polite"/);
  assert.match(html, /for="ai-assistant-input"/);
  assert.match(html, /data-action="ai-assistant-confirm"/);
  assert.match(html, /data-action="ai-assistant-cancel"/);
  assert.match(html, /apiKey = ''/);
});

test('mobile, keyboard, reduced-motion, and PWA cache contracts are present', () => {
  const css = fs.readFileSync(new URL('../source/design.css', import.meta.url), 'utf8');
  const viewport = fs.readFileSync(new URL('../source/viewport.js', import.meta.url), 'utf8');
  const sw = fs.readFileSync(new URL('../source/service-worker.js', import.meta.url), 'utf8');
  assert.match(css, /\.ai-assistant-panel/);
  assert.match(css, /@media \(max-width: 1023px\)/);
  assert.match(css, /100dvh/);
  assert.match(css, /env\(safe-area-inset-bottom/);
  assert.match(css, /html\.keyboard-open \.ai-assistant-panel/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /prefers-reduced-transparency: reduce/);
  assert.match(viewport, /ai-assistant-input/);
  assert.match(sw, /20261227-31/);
  assert.match(sw, /ai-assistant\.js\?v=20261227-31/);
});

test('provider transport has a separate free-chat text path', () => {
  const html = fs.readFileSync(new URL('../source/index.html', import.meta.url), 'utf8');
  assert.match(html, /async function callProviderText/);
  assert.match(html, /responseFormat: 'text'/);
  assert.match(html, /opts\.responseFormat !== 'text'/);
  assert.match(html, /async function callGeminiRaw/);
  assert.match(html, /parseJsonLoose\(text\)/);
});

test('AI Money Asistent includes developer knowledge and the blog invitation', () => {
  assert.equal(assistant.ASSISTANT_NAME, 'AI Money Asistent');
  assert.match(assistant.KEY_REQUIRED_TEXT, /API key AI/i);
  assert.match(assistant.ABOUT_TEXT, /nodatanotdev/);
  assert.match(assistant.ABOUT_TEXT, /MyWallet/);
  assert.match(assistant.ABOUT_TEXT, /http:\/\/blognodata\.my\.id/);
  assert.equal(assistant.isAboutRequest('Siapa developer MyWallet?'), true);
  const reply = assistant.localReply('Siapa developer MyWallet?', { parser, now });
  assert.equal(reply.kind, 'chat');
  assert.match(reply.text, /nodatanotdev/);
  assert.match(assistant.buildAssistantSystemPrompt(now), /blognodata\.my\.id/);
  assert.match(assistant.buildAssistantSystemPrompt(now), /pertanyaan finansial umum/i);
  assert.equal(assistant.isGeneralFinanceQuestion('Cara menabung yang sederhana?'), true);
  assert.equal(assistant.isGeneralFinanceQuestion('Bagaimana cara membayar utang?'), true);
  assert.equal(assistant.isGeneralFinanceQuestion('Catat beli nasi 15rb'), false);
});

test('the conversational jajan example becomes a confirmation-ready expense', () => {
  const raw = parser.parse('gw abis jajan 20.000');
  assert.equal(raw.type, 'expense');
  assert.equal(raw.amount, 20000);
  assert.equal(raw.category, 'food');
  const reply = assistant.localReply('gw abis jajan 20.000', { parser, now });
  assert.equal(reply.kind, 'transaction');
  assert.equal(reply.requiresConfirmation, true);
  assert.equal(reply.raw.amount, 20000);
});

test('redesign exposes split panes, drag, voice, inline edit, and the API-key gate', () => {
  const html = fs.readFileSync(new URL('../source/index.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../source/design.css', import.meta.url), 'utf8');
  assert.match(html, /AI Money Asistent/);
  assert.match(html, /ai-assistant-split/);
  assert.match(html, />Pertanyaan</);
  assert.match(html, />Jawaban</);
  assert.match(html, /data-action="ai-assistant-mic"/);
  assert.match(html, /data-action="ai-assistant-edit-preview"/);
  assert.match(html, /data-ai-edit="amount"/);
  assert.match(html, /data-action="ai-assistant-settings"/);
  assert.match(html, /if \(!assistantConfigured\(\)\)/);
  assert.match(html, /KEY_REQUIRED_TEXT/);
  assert.match(html, /http:\/\/blognodata\.my\.id/);
  assert.match(html, /function beginAssistantDrag/);
  assert.match(html, /function startAssistantVoice/);
  assert.match(css, /grid-template-columns: minmax\(0, \.94fr\)/);
  assert.match(css, /\.ai-assistant-bubble\.is-dragging/);
});
