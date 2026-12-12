'use strict';
// A staff account's own work writes rows that name who did it. Those columns reference users(id) and a
// staff id is negative, so the insert failed with a foreign key error: the nurse could not log a visit
// or a vaccine, the librarian could not lend a book, and the accounts clerk's payment answered 500
// after it had already moved the invoice's balance.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

async function staff(w, role) {
  assert.equal((await w.call('POST', '/staff-accounts', { name: role, username: role, password: 'password-1', role, branch_id: w.b }, w.T)).status, 200);
  return (await w.call('POST', '/login', { username: role, password: 'password-1' })).json.token;
}
const rows = async (w, sql, args = []) => (await w.db.query(sql, args)).rows;

test('the accounts clerk records a payment: 200, one payment row, the balance moves once', async () => {
  const w = await world();
  const s = await w.student('Sara');
  const plan = await w.call('POST', '/fee-plans', { name: 'Tuition', amount: 1000, due_on: '2026-10-01', grade_id: w.grade, year_id: w.year, branch_id: w.b }, w.A);
  assert.equal(plan.status, 200, JSON.stringify(plan.json));
  assert.equal((await w.call('POST', '/fee-plans/' + plan.json.id + '/generate', {}, w.A)).status, 200);
  const AC = await staff(w, 'accounts');
  const inv = (await w.call('GET', '/invoices', null, AC)).json.invoices[0];
  const r = await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 100, method: 'cash' }, AC);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const after = (await w.call('GET', '/invoices/' + inv.id, null, AC)).json;
  assert.equal(after.payments.length, 1, 'the payment has no row');
  assert.equal(after.invoice.balance_cents, inv.balance_cents - 10000);
  assert.equal(after.invoice.paid_cents, 10000);
  const audit = await rows(w, "SELECT user_id FROM audit WHERE action = 'payment'");
  assert.ok(audit[0].user_id < 0, 'the audit log names the clerk');
  assert.ok(s);
});

test('a payment that cannot be written leaves the invoice as it was', async () => {
  const w = await world();
  await w.student('Sara');
  const plan = await w.call('POST', '/fee-plans', { name: 'Tuition', amount: 1000, due_on: '2026-10-01', grade_id: w.grade, year_id: w.year, branch_id: w.b }, w.A);
  await w.call('POST', '/fee-plans/' + plan.json.id + '/generate', {}, w.A);
  const inv = (await w.call('GET', '/invoices', null, w.A)).json.invoices[0];
  await w.db.query('DROP TABLE payments');
  const r = await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 100, method: 'cash' }, w.A);
  assert.equal(r.status, 500);
  const [row] = await rows(w, 'SELECT paid_cents FROM invoices WHERE id = ?', [inv.id]);
  assert.equal(row.paid_cents, 0, 'the balance moved with no payment behind it');
});

test('the nurse logs a visit and a vaccine', async () => {
  const w = await world();
  const s = await w.student('Sara');
  const N = await staff(w, 'nurse');
  const v = await w.call('POST', '/clinic/visits', { student_id: s, complaint: 'headache', action: 'rest', outcome: 'sent_home' }, N);
  assert.equal(v.status, 200, JSON.stringify(v.json));
  const vac = await w.call('POST', '/clinic/vaccines', { name: 'MMR', due_age_months: 12 }, N);
  assert.equal(vac.status, 200, JSON.stringify(vac.json));
  const g = await w.call('POST', '/clinic/students/' + s + '/vaccinate', { vaccine_id: vac.json.id, given_on: new Date().toISOString().slice(0, 10) }, N);
  assert.equal(g.status, 200, JSON.stringify(g.json));
  assert.equal((await rows(w, 'SELECT id FROM clinic_visits')).length, 1);
  assert.equal((await rows(w, 'SELECT student_id FROM vaccinations')).length, 1);
});

test('the librarian lends a book and takes it back', async () => {
  const w = await world();
  const s = await w.student('Sara');
  const L = await staff(w, 'librarian');
  const bk = await w.call('POST', '/books', { title: 'Dune', author: 'Herbert', branch_id: w.b }, L);
  assert.equal((await w.call('POST', '/books/' + bk.json.id + '/copies', { count: 1, branch_id: w.b }, L)).status, 200);
  const [{ barcode }] = await rows(w, 'SELECT barcode FROM book_copies');
  const out = await w.call('POST', '/loans/checkout', { barcode, student_id: s }, L);
  assert.equal(out.status, 200, JSON.stringify(out.json));
  assert.equal((await w.call('POST', '/loans/return', { barcode }, L)).status, 200);
});

test('a staff account registering its phone gets a plain answer, not a 500', async () => {
  const w = await world();
  const N = await staff(w, 'nurse');
  const r = await w.call('POST', '/devices', { token: 'abcdefghij1234567890', platform: 'android' }, N);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.registered, false);
  assert.equal((await rows(w, 'SELECT id FROM device_tokens')).length, 0);
});

test('who took the money and who logged the visit is still named on every artifact that shows it, for staff and users', async () => {
  const w = await world();
  const s = await w.student('Sara');
  const plan = await w.call('POST', '/fee-plans', { name: 'Tuition', amount: 1000, due_on: '2026-10-01', grade_id: w.grade, year_id: w.year, branch_id: w.b }, w.A);
  await w.call('POST', '/fee-plans/' + plan.json.id + '/generate', {}, w.A);
  const AC = await staff(w, 'accounts');
  const inv = (await w.call('GET', '/invoices', null, AC)).json.invoices[0];
  const staffPay = (await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 100, method: 'cash' }, AC)).json.payment_id;
  const userPay = (await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 50, method: 'cash' }, w.F)).json.payment_id;
  const list = (await w.call('GET', '/invoices/' + inv.id, null, AC)).json.payments;
  assert.equal(list.find((p) => p.id === staffPay).received_by_name, 'accounts', 'invoice page: the staff payment has no name');
  assert.equal(list.find((p) => p.id === userPay).received_by_name, 'finance1', 'invoice page: a user payment lost its name');
  for (const [id, name] of [[staffPay, 'accounts'], [userPay, 'finance1']]) {
    const r = await w.call('GET', '/payments/' + id + '/receipt', null, AC);
    assert.equal(r.status, 200);
    const csv = r.text || r.json.csv || '';
    assert.match(csv, new RegExp('Received by,' + name), 'the receipt for payment ' + id + ' has no receiver');
  }
  const N = await staff(w, 'nurse');
  assert.equal((await w.call('POST', '/clinic/visits', { student_id: s, complaint: 'x', action: 'rest', outcome: 'sent_home' }, N)).status, 200);
  const file = await w.call('GET', '/clinic/students/' + s, null, N);
  assert.equal(file.json.visits[0].by, 'nurse', 'the student file shows no recorder');
});

test('two-step verification: a staff account is refused plainly (403) on setup, enable and disable, where it used to 500; a user still gets 200', async () => {
  const { createSqlite } = require('../lib/db-sqlite');
  const { createApp } = require('../lib/app');
  const app = createApp(createSqlite(), { secret: 'test-secret-test-secret', setupKey: 'KEY', mfaKey: 'm'.repeat(40) });
  const call = (m, p, b, t) => app.handle({ method: m, path: '/api/v1' + p, body: b, query: {}, headers: t ? { authorization: 'Bearer ' + t } : {} });
  const T = (await call('POST', '/setup', { setup_key: 'KEY', name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'CAI', branch_name: 'Cairo' })).json.token;
  const b = (await call('GET', '/branches', null, T)).json.branches[0].id;
  await call('POST', '/staff-accounts', { name: 'nurse', username: 'nurse', password: 'password-1', role: 'nurse', branch_id: b }, T);
  const N = (await call('POST', '/login', { username: 'nurse', password: 'password-1' })).json.token;
  for (const [p, body] of [['/mfa/setup', {}], ['/mfa/enable', { code: '123456' }], ['/mfa/disable', { password: 'password-1', code: '123456' }]]) {
    const r = await call('POST', p, body, N);
    assert.equal(r.status, 403, p + ' ' + JSON.stringify(r.json));
    assert.match(r.json.error, /staff accounts/);
  }
  assert.equal((await call('POST', '/mfa/setup', {}, T)).status, 200);
});

test('the accounts clerk is the one who takes the money, and is refused a refund request with a plain 403 (a request needs a users row), not a 500', async () => {
  const w = await world();
  await w.student('Sara');
  const plan = await w.call('POST', '/fee-plans', { name: 'Tuition', amount: 1000, due_on: '2026-10-01', grade_id: w.grade, year_id: w.year, branch_id: w.b }, w.A);
  await w.call('POST', '/fee-plans/' + plan.json.id + '/generate', {}, w.A);
  const AC = await staff(w, 'accounts');
  const inv = (await w.call('GET', '/invoices', null, AC)).json.invoices[0];
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 100, method: 'cash' }, AC)).status, 200);
  const r = await w.call('POST', '/approvals', { kind: 'refund', invoice_id: inv.id, amount: 20, reason: 'Overpaid' }, AC);
  assert.equal(r.status, 403, JSON.stringify(r.json));
  assert.equal(r.json.error, 'Refund requests are filed by a finance user or an administrator. Ask one of them to file it for you.');
  const g = await w.call('POST', '/approvals', { kind: 'grade_change', amount: 1 }, AC);
  assert.equal(g.status, 403);
  assert.equal(g.json.error, 'Score changes are asked for by a teacher or an administrator. Ask one of them to ask for it.');
  const t = await w.call('POST', '/approvals', { kind: 'refund', invoice_id: inv.id, amount: 20, reason: 'x' }, w.TE);
  assert.equal(t.status, 403, 'a teacher must still be refused');
});
