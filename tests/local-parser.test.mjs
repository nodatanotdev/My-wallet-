import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const parser = require('../source/local-parser.js');
const cases = JSON.parse(fs.readFileSync(new URL('./fixtures/parser-cases.json', import.meta.url), 'utf8'));

test('parser dataset covers at least 80 Indonesian variations', () => {
  assert.ok(cases.length >= 80, `expected >=80 cases, got ${cases.length}`);
  for (const [index, item] of cases.entries()) {
    const result = parser.parse(item.text);
    const label = `case ${index + 1}: ${item.text}`;
    assert.equal(result.type, item.type, `${label} type`);
    assert.equal(result.action, item.action, `${label} action`);
    assert.equal(result.person, item.person, `${label} person`);
    assert.equal(result.amount, item.amount, `${label} amount`);
    if (item.category) assert.equal(result.category, item.category, `${label} category`);
    if (item.wallet) assert.equal(result.wallet, item.wallet, `${label} wallet`);
    assert.equal(Boolean(result.error), Boolean(item.error), `${label} error fallback`);
    for (const key of ['type', 'action', 'person', 'amount', 'category', 'wallet', 'payment_method', 'note', 'title', 'confidence']) {
      assert.ok(Object.prototype.hasOwnProperty.call(result, key), `${label} missing ${key}`);
    }
  }
});

test('amount parser accepts rupiah separators, units, and local slang', () => {
  const amounts = new Map([
    ['15rb', 15000], ['15 ribu', 15000], ['15k', 15000],
    ['1,5jt', 1500000], ['1.5 jt', 1500000], ['2,5 juta', 2500000],
    ['Rp15.000', 15000], ['15.000,00', 15000], ['15,000.00', 15000],
    ['1.500.000', 1500000], ['1.500rb', 1500000],
    ['goceng', 5000], ['ceban', 10000], ['noban', 20000], ['gocap', 50000], ['cepek', 100000],
    ['seratus ribu', 100000], ['lima ratus ribu', 500000]
  ]);
  for (const [input, expected] of amounts) assert.equal(parser.parseAmount(input), expected, input);
  assert.equal(parser.parseAmount('nominal tidak terbaca'), 0, 'must not invent an amount');
  assert.equal(parser.parseAmount('Rp15abc'), 0, 'must not backtrack into a partial amount');
  assert.equal(parser.parseAmount('15rbxyz'), 0, 'must reject an invalid unit suffix');
});

test('subject direction distinguishes debt from receivable', () => {
  assert.deepEqual(
    (({ type, action, person }) => ({ type, action, person }))(parser.parse('saya pinjam ke Budi 100rb')),
    { type: 'debt', action: 'new', person: 'Budi' }
  );
  assert.deepEqual(
    (({ type, action, person }) => ({ type, action, person }))(parser.parse('Budi pinjam ke saya 100rb')),
    { type: 'receivable', action: 'new', person: 'Budi' }
  );
  assert.equal(parser.parse('Budi pinjamkan uang ke saya 100rb').type, 'debt');
  assert.equal(parser.parse('saya pinjamkan uang ke Budi 100rb').type, 'receivable');
});

test('settlement direction and top-up context are explicit', () => {
  const debt = parser.parse('bayar utang ke Budi 100rb');
  const receivable = parser.parse('Budi bayar utang ke saya 100rb');
  assert.equal(debt.type, 'debt');
  assert.equal(debt.action, 'settlement');
  assert.equal(receivable.type, 'receivable');
  assert.equal(receivable.action, 'settlement');
  assert.equal(parser.parse('isi saldo 100rb').type, 'income');
  assert.equal(parser.parse('top up dompet 50rb').type, 'income');
  assert.equal(parser.parse('isi pulsa 50rb').type, 'expense');
  assert.equal(parser.parse('top up token listrik 100rb').type, 'expense');
  assert.equal(parser.parse('top up DANA 100rb').type, 'income');
  assert.equal(parser.parse('Budi pinjam 50rb besok dibayar').action, 'new');
  const due = parser.parse('utang Budi jatuh tempo besok dibayar 50rb');
  assert.equal(due.type, 'receivable');
  assert.equal(due.action, 'new');
  assert.equal(parser.parse('utang Budi jatuh tempo besok sudah dibayar 50rb').action, 'settlement');
  assert.equal(parser.parse('utang Budi belum dibayar 50rb').action, 'new');
  assert.equal(parser.parse('utang Budi akan dibayar 50rb').action, 'new');
  assert.equal(parser.parse('saya akan bayar utang 100rb').action, 'new');
  assert.equal(parser.parse('Budi belum bayar utang 100rb').type, 'receivable');
});

test('missing create amount is an error while settlement may omit it', () => {
  const missing = parser.parse('beli nasi');
  assert.equal(missing.amount, 0);
  assert.ok(missing.error);
  const settlement = parser.parse('bayar utang ke Budi');
  assert.equal(settlement.amount, 0);
  assert.equal(settlement.action, 'settlement');
  assert.equal(settlement.error, undefined);
});
