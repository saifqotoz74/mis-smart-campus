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

test('refund: the refund row is written first; if the total cannot be updated the row survives, the answer says so, and boot repairs the total', async () => {
  const w = await world();
  const inv = await invoice(w);
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 300, method: 'cash' }, w.F)).status, 200);
  const rq = await w.call('POST', '/approvals', { kind: 'refund', invoice_id: inv.id, amount: 100, reason: 'Left school' }, w.F);
  assert.equal(rq.status, 200, JSON.stringify(rq.json));
  await w.db.query("CREATE TRIGGER no_total BEFORE UPDATE OF paid_cents ON invoices BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  const r = await w.call('POST', '/approvals/' + rq.json.id + '/decide', { decision: 'approved' }, w.T);
  assert.equal(r.status, 500);
  assert.match(r.json.error, /may be wrong/);
  assert.match(r.json.error, /disk full/);
  assert.equal((await w.db.query('SELECT COUNT(*) n FROM refunds')).rows[0].n, 1, 'the refund has no record');
  assert.equal(await paid(w, inv.id), 30000, 'the total should be stale (still before the refund)');
  await w.db.query('DROP TRIGGER no_total');
  await reboot(w);
  assert.equal(await paid(w, inv.id), 20000);
});

test('refund: a refund above what the rows show was paid is refused and leaves no row', async () => {
  const w = await world();
  const inv = await invoice(w);
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 100, method: 'cash' }, w.F)).status, 200);
  const rq = await w.call('POST', '/approvals', { kind: 'refund', invoice_id: inv.id, amount: 100, reason: 'x' }, w.F);
  await w.db.query('DELETE FROM payments');
  const r = await w.call('POST', '/approvals/' + rq.json.id + '/decide', { decision: 'approved' }, w.T);
  assert.equal(r.status, 409);
  assert.equal((await w.db.query('SELECT COUNT(*) n FROM refunds')).rows[0].n, 0);
});

test('repair never touches a copy marked lost, even with an open loan, and says what it changes', async () => {
  const w = await world();
  const s = await w.student('Sara');
  const bk = await w.call('POST', '/books', { title: 'Dune', author: 'Herbert', branch_id: w.b }, w.T);
  await w.call('POST', '/books/' + bk.json.id + '/copies', { count: 1, branch_id: w.b }, w.T);
  const copy = (await w.db.query('SELECT * FROM book_copies')).rows[0];
  assert.equal((await w.call('POST', '/loans/checkout', { barcode: copy.barcode, student_id: s }, w.T)).status, 200);
  await w.db.query("UPDATE book_copies SET status = 'lost' WHERE id = ?", [copy.id]);
  await reboot(w);
  assert.equal((await w.db.query('SELECT status FROM book_copies WHERE id = ?', [copy.id])).rows[0].status, 'lost');
});

test('boot repair: an invoice with a stored total and no payment rows (imported data) is reported and left alone; a repair is written to the audit log', async () => {
  const w = await world();
  const inv = await invoice(w);
  await w.db.query('UPDATE invoices SET paid_cents = 5000 WHERE id = ?', [inv.id]);
  await reboot(w);
  assert.equal(await paid(w, inv.id), 5000, 'an imported balance was zeroed');
  await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 100, method: 'cash' }, w.F);
  await w.db.query('UPDATE invoices SET paid_cents = 0 WHERE id = ?', [inv.id]);
  await reboot(w);
  assert.equal(await paid(w, inv.id), 10000);
  const a = (await w.db.query("SELECT entity, entity_id, detail FROM audit WHERE action = 'repair'")).rows;
  assert.equal(a.length, 1);
  assert.equal(a[0].entity_id, inv.id);
});

test('a refused repair is written to the audit log once with its reason, not once per boot', async () => {
  const w = await world();
  const inv = await invoice(w);
  await w.db.query('UPDATE invoices SET paid_cents = 5000 WHERE id = ?', [inv.id]);
  await reboot(w); await reboot(w); await reboot(w);
  const a = (await w.db.query("SELECT entity_id, detail FROM audit WHERE action = 'repair_refused'")).rows;
  assert.equal(a.length, 1, JSON.stringify(a));
  assert.equal(a[0].entity_id, inv.id);
  assert.match(a[0].detail, /no payment rows/);
});

test('a refund whose total fails to update still has its approval in the audit log and the requester told', async () => {
  const w = await world();
  const inv = await invoice(w);
  await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 300, method: 'cash' }, w.F);
  const rq = await w.call('POST', '/approvals', { kind: 'refund', invoice_id: inv.id, amount: 100, reason: 'Left school' }, w.F);
  await w.db.query("CREATE TRIGGER no_total BEFORE UPDATE OF paid_cents ON invoices BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  assert.equal((await w.call('POST', '/approvals/' + rq.json.id + '/decide', { decision: 'approved' }, w.T)).status, 500);
  assert.equal((await w.db.query("SELECT COUNT(*) n FROM audit WHERE action = 'decide_refund'")).rows[0].n, 1, 'the approval has no audit row');
  assert.equal((await w.db.query("SELECT COUNT(*) n FROM notifications WHERE kind = 'approval' AND title = 'Request approved'")).rows[0].n, 1, 'the requester was not told');
});

test('the duplicate-open-loans check query finds two open loans on one copy and nothing otherwise', async () => {
  const fs = require('node:fs');
  const sql = fs.readFileSync(require('node:path').join(__dirname, '..', 'docs', 'check-duplicate-open-loans.sql'), 'utf8').split('\n').filter((l) => !l.startsWith('--')).join('\n').trim().replace(/;$/, '');
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(':memory:');
  d.exec('CREATE TABLE loans (id INTEGER PRIMARY KEY, copy_id INT, student_id INT, returned_on TEXT)');
  d.exec("INSERT INTO loans VALUES (1,7,1,NULL),(2,7,2,NULL),(3,8,1,NULL),(4,9,1,'2026-01-01'),(5,9,2,NULL)");
  const rows = d.prepare(sql).all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].copy_id, 7);
});
