'use strict';
// paid_cents and a copy's "loaned" status are caches over the payments and the open loans. The record is
// written first and the cache is recomputed from it, so a failure between the two leaves a record with a
// stale cache (visible, and repaired), never a cache with no record.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');
const { createApp } = require('../lib/app');

async function invoice(w) {
  await w.student('Sara');
  const plan = await w.call('POST', '/fee-plans', { name: 'Tuition', amount: 1000, due_on: '2026-10-01', grade_id: w.grade, year_id: w.year, branch_id: w.b }, w.A);
  await w.call('POST', '/fee-plans/' + plan.json.id + '/generate', {}, w.A);
  return (await w.call('GET', '/invoices', null, w.F)).json.invoices[0];
}
const paid = async (w, id) => (await w.db.query('SELECT paid_cents FROM invoices WHERE id = ?', [id])).rows[0].paid_cents;
const reboot = (w) => createApp(w.db, { secret: 'test-secret-test-secret', setupKey: 'KEY' }).handle({ method: 'GET', path: '/api/v1/health', headers: {} });

test('payment: if the total cannot be updated the payment row survives, the answer says the balance may be wrong, and boot repairs it', async () => {
  const w = await world();
  const inv = await invoice(w);
  await w.db.query("CREATE TRIGGER no_total BEFORE UPDATE OF paid_cents ON invoices BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  const r = await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 100, method: 'cash' }, w.F);
  assert.equal(r.status, 500);
  assert.match(r.json.error, /may be wrong/);
  assert.match(r.json.error, /disk full/, 'the original cause is lost');
  assert.equal((await w.db.query('SELECT COUNT(*) n FROM payments')).rows[0].n, 1, 'the payment has no record');
  assert.equal(await paid(w, inv.id), 0, 'the total should be stale here');
  await w.db.query('DROP TRIGGER no_total');
  await reboot(w);
  assert.equal(await paid(w, inv.id), 10000, 'boot did not repair the total from the payments');
});

test('payment: two payments at once end with a total equal to both rows', async () => {
  const w = await world();
  const inv = await invoice(w);
  const [a, b] = await Promise.all([30, 45].map((amount) => w.call('POST', '/invoices/' + inv.id + '/payments', { amount, method: 'cash' }, w.F)));
  assert.equal(a.status + b.status, 400);
  assert.equal(await paid(w, inv.id), 7500);
});

test('payment: more than the balance is refused and leaves no row; a refund keeps the total right', async () => {
  const w = await world();
  const inv = await invoice(w);
  const r = await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 5000, method: 'cash' }, w.F);
  assert.equal(r.status, 409);
  assert.equal((await w.db.query('SELECT COUNT(*) n FROM payments')).rows[0].n, 0);
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 100, method: 'cash' }, w.F)).status, 200);
  await w.db.query("INSERT INTO refunds(invoice_id,request_id,amount_cents,refunded_on,approved_by,created_at) VALUES (?,NULL,2500,'2026-10-02',1,'x')", [inv.id]);
  await reboot(w);
  assert.equal(await paid(w, inv.id), 7500, 'a refund must come off the recomputed total');
});

test('loan: if the copy cannot be marked the loan row survives, the answer says so, and boot repairs the copy', async () => {
  const w = await world();
  const s = await w.student('Sara');
  const bk = await w.call('POST', '/books', { title: 'Dune', author: 'Herbert', branch_id: w.b }, w.T);
  await w.call('POST', '/books/' + bk.json.id + '/copies', { count: 1, branch_id: w.b }, w.T);
  const copy = (await w.db.query('SELECT * FROM book_copies')).rows[0];
  await w.db.query("CREATE TRIGGER no_mark BEFORE UPDATE OF status ON book_copies BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  const r = await w.call('POST', '/loans/checkout', { barcode: copy.barcode, student_id: s }, w.T);
  assert.equal(r.status, 500);
  assert.match(r.json.error, /may still show as available/);
  assert.match(r.json.error, /disk full/);
  assert.equal((await w.db.query('SELECT COUNT(*) n FROM loans WHERE returned_on IS NULL')).rows[0].n, 1);
  await w.db.query('DROP TRIGGER no_mark');
  await reboot(w);
  assert.equal((await w.db.query('SELECT status FROM book_copies WHERE id = ?', [copy.id])).rows[0].status, 'loaned');
});
