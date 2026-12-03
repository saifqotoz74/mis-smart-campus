'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

async function setup() {
  const db = createSqlite();
  const app = createApp(db, { secret: 'test-secret-test-secret', setupKey: '', cronSecret: 'cron-test-secret' });
  const call = (method, path, body, token, query) => app.handle({ method, path: '/api/v1' + path, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} });
  const T = (await call('POST', '/setup', { name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh' })).json.token;
  const b = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const y = (await call('POST', '/years', { name: '2026-27', starts_on: '2026-09-01', ends_on: '2027-06-30', branch_id: b }, T)).json.id;
  const term = (await call('POST', '/years/' + y + '/terms', { name: 'Term 1', starts_on: '2026-09-01', ends_on: '2026-12-31' }, T)).json.id;
  const g = (await call('POST', '/grades', { name: 'G5', branch_id: b }, T)).json.id;
  const mk = async (role, u) => { const r = await call('POST', '/users', { name: u, username: u, password: 'password-1', role, branch_id: b }, T); const tok = (await call('POST', '/login', { username: u, password: 'password-1' })).json.token; return { id: r.json.id, tok }; };
  const t1 = await mk('teacher', 'teach1'), t2 = await mk('teacher', 'teach2');
  const math = (await call('POST', '/subjects', { code: 'MATH', name: 'Math', branch_id: b }, T)).json.id;
  const sci = (await call('POST', '/subjects', { code: 'SCI', name: 'Science', branch_id: b }, T)).json.id;
  const mkc = async (n) => (await call('POST', '/classes', { name: n, year_id: y, grade_id: g, capacity: 10, branch_id: b }, T)).json.id;
  const cA = await mkc('A'), cB = await mkc('B');
  await call('PUT', '/classes/' + cA + '/subjects/' + math, { teacher_id: t1.id }, T);
  await call('PUT', '/classes/' + cA + '/subjects/' + sci, { teacher_id: t2.id }, T);
  await call('PUT', '/classes/' + cB + '/subjects/' + math, { teacher_id: t2.id }, T);
  const kids = [];
  for (const n of ['Ali', 'Bana', 'Cara']) kids.push((await call('POST', '/students', { full_name: n, dob: '2016-01-01', gender: 'male', class_id: cA, branch_id: b }, T)).json.id);
  return { db, call, T, b, y, term, math, sci, cA, cB, t1, t2, kids };
}


async function login(w, kid, name) { await w.call('POST', '/students/' + kid + '/login', { username: name, password: 'password-1' }, w.T); return (await w.call('POST', '/login', { username: name, password: 'password-1' })).json.token; }

test('Fees: installments, scholarships, reminders', async () => {
  const w = await setup();
  const fin = await (async () => { const r = await w.call('POST', '/users', { name: 'fin', username: 'fin', password: 'password-1', role: 'finance', branch_id: w.b }, w.T); return (await w.call('POST', '/login', { username: 'fin', password: 'password-1' })).json.token; })();
  await w.call('POST', '/students/' + w.kids[0] + '/guardians', { full_name: 'Parent', phone: '1', username: 'par1', password: 'password-1' }, w.T);
  const par = (await w.call('POST', '/login', { username: 'par1', password: 'password-1' })).json.token;
  const today = new Date().toISOString().slice(0, 10);
  const plus = (n) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);
  const plan = (await w.call('POST', '/fee-plans', { name: 'Tuition', year_id: w.y, grade_id: (await w.call('GET', '/grades', null, w.T)).json.grades[0].id, amount: 1000, due_on: plus(60), branch_id: w.b }, w.T)).json.id;
  // scholarship rules
  let r = await w.call('POST', '/scholarships', { name: 'Merit 20', kind: 'percent', value: 20, branch_id: w.b }, fin); assert.equal(r.status, 403, 'finance cannot create types');
  r = await w.call('POST', '/scholarships', { name: 'Merit 20', kind: 'percent', value: 120, branch_id: w.b }, w.T); assert.equal(r.status, 400);
  const sch = (await w.call('POST', '/scholarships', { name: 'Merit 20', kind: 'percent', value: 20, branch_id: w.b }, w.T)).json.id;
  const fixed = (await w.call('POST', '/scholarships', { name: 'Hardship', kind: 'fixed', value: 50, branch_id: w.b }, w.T)).json.id;
  assert.equal((await w.call('POST', '/scholarships', { name: 'merit 20', kind: 'fixed', value: 5, branch_id: w.b }, w.T)).status, 409);
  r = await w.call('POST', '/students/' + w.kids[0] + '/scholarships', { scholarship_id: sch }, fin); assert.equal(r.status, 403, 'finance cannot grant');
  assert.equal((await w.call('POST', '/students/' + w.kids[0] + '/scholarships', { scholarship_id: sch }, w.T)).status, 200);
  assert.equal((await w.call('POST', '/students/' + w.kids[0] + '/scholarships', { scholarship_id: sch }, w.T)).status, 409);
  await w.call('POST', '/students/' + w.kids[0] + '/scholarships', { scholarship_id: fixed }, w.T);
  // invoices pick up the discount on generation: 20% of 1000 + 50 = 250
  r = await w.call('POST', '/fee-plans/' + plan + '/generate', {}, fin); assert.equal(r.json.created, 3); assert.equal(r.json.scholarship_discounts, 1);
  let inv = (await w.call('GET', '/invoices', null, fin, { student_id: w.kids[0] })).json.invoices[0];
  assert.equal(inv.discount_cents, 25000); assert.equal(inv.balance_cents, 75000);
  const plain = (await w.call('GET', '/invoices', null, fin, { student_id: w.kids[1] })).json.invoices[0];
  assert.equal(plain.discount_cents, 0);
  // installments: 750 into 4 = 187.50 each, last absorbs rounding
  r = await w.call('POST', '/invoices/' + inv.id + '/installments', { count: 4, first_due: plus(-10) }, fin); assert.equal(r.status, 400, 'first due not in the past');
  r = await w.call('POST', '/invoices/' + inv.id + '/installments', { count: 1, first_due: plus(5) }, fin); assert.equal(r.status, 400);
  r = await w.call('POST', '/invoices/' + inv.id + '/installments', { count: 4, first_due: plus(2), interval_days: 30 }, fin); assert.equal(r.status, 200);
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/installments', { count: 3, first_due: plus(2) }, fin)).status, 409, 'one plan only');
  r = await w.call('GET', '/invoices/' + inv.id + '/installments', null, fin);
  assert.deepEqual(r.json.installments.map((x) => x.amount_cents), [18750, 18750, 18750, 18750]);
  assert.equal(r.json.installments.reduce((t, x) => t + x.amount_cents, 0), 75000);
  // discount edits are blocked while a plan exists
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/discount', { amount: 100 }, w.T)).status, 409);
  // payments fill installments oldest first: 200 pays #1 and 12.50 of #2
  await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 200, method: 'cash' }, fin);
  r = await w.call('GET', '/invoices/' + inv.id + '/installments', null, fin);
  assert.deepEqual(r.json.installments.map((x) => x.state), ['paid', 'partial', 'open', 'open']); assert.equal(r.json.installments[1].balance_cents, 17500);
  // reminders: #2 is not due within 3 days (due in 32 days) but #1 is paid, so nobody is reminded; make #2 due tomorrow
  r = await w.call('GET', '/cron/installments', null, 'cron-test-secret'); assert.equal(r.json.reminded, 0);
  await w.db.query('UPDATE invoice_installments SET due_on = ? WHERE invoice_id = ? AND seq = 2', [plus(1), inv.id]);
  r = await w.call('GET', '/cron/installments', null, 'cron-test-secret'); assert.equal(r.json.reminded, 1, 'parent told once');
  r = await w.call('GET', '/cron/installments', null, 'cron-test-secret'); assert.equal(r.json.reminded, 0, 'not twice');
  const notes = (await w.call('GET', '/notifications', null, par)).json;
  assert.ok(JSON.stringify(notes).includes('installment'));
  // overdue installment is counted, invoice-level overdue is not double counted
  await w.db.query('UPDATE invoice_installments SET due_on = ? WHERE invoice_id = ? AND seq = 2', [plus(-3), inv.id]);
  r = await w.call('GET', '/finance/installments', null, fin); assert.equal(r.json.overdue_cents, 17500); assert.equal(r.json.late[0].seq, 2);
  r = await w.call('GET', '/finance/summary', null, fin); assert.equal(r.json.overdue_cents, 17500);
  r = await w.call('GET', '/cron/installments', null, 'cron-test-secret'); assert.equal(r.json.reminded, 1, 'overdue notice is separate');
  // removing the plan works and the scholarship can be revoked
  assert.equal((await w.call('DELETE', '/invoices/' + inv.id + '/installments', null, fin)).status, 200);
  assert.equal((await w.call('DELETE', '/students/' + w.kids[0] + '/scholarships/' + fixed, null, fin)).status, 403);
  assert.equal((await w.call('DELETE', '/students/' + w.kids[0] + '/scholarships/' + fixed, null, w.T)).status, 200);
  // a teacher sees no money
  assert.equal((await w.call('GET', '/scholarships', null, w.t1.tok)).status, 403);
});
