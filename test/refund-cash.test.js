'use strict';
// Refund cash reports and certificate school name.
// Approved refunds lower invoices.paid_cents; cash reports built from the payments table must subtract them from the refunds table.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

async function setup() {
  const db = createSqlite();
  const app = createApp(db, { secret: 'test-secret-test-secret', setupKey: '' });
  const call = (method, path, body, token, query) => app.handle({ method, path: '/api/v1' + path, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} });
  const T = (await call('POST', '/setup', { name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh' })).json.token;
  const b = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const y = (await call('POST', '/years', { name: '2026-27', starts_on: '2026-09-01', ends_on: '2027-06-30', branch_id: b }, T)).json.id;
  const g = (await call('POST', '/grades', { name: 'G5', branch_id: b }, T)).json.id;
  const c = (await call('POST', '/classes', { name: 'A', year_id: y, grade_id: g, capacity: 10, branch_id: b }, T)).json.id;
  const kid = (await call('POST', '/students', { full_name: 'Ali', dob: '2016-01-01', gender: 'male', class_id: c, branch_id: b }, T)).json.id;
  await call('POST', '/users', { name: 'fin1', username: 'fin1', password: 'password-1', role: 'finance', branch_id: b }, T);
  const F = (await call('POST', '/login', { username: 'fin1', password: 'password-1' })).json.token;
  return { call, T, b, y, g, c, kid, F };
}

test('refunds: cash reports subtract approved refunds and show the refunded amount', async () => {
  const w = await setup();
  const fp = (await w.call('POST', '/fee-plans', { name: 'Tuition', year_id: w.y, grade_id: w.g, amount: 1000, due_on: '2027-01-15', branch_id: w.b }, w.T)).json.id;
  await w.call('POST', '/fee-plans/' + fp + '/generate', {}, w.T);
  const inv = (await w.call('GET', '/invoices', null, w.T, { branch_id: w.b })).json.invoices[0].id;
  assert.equal((await w.call('POST', '/invoices/' + inv + '/payments', { amount: 300 }, w.F)).status, 200);
  const rq = await w.call('POST', '/approvals', { kind: 'refund', invoice_id: inv, amount: 100, reason: 'Left school' }, w.F);
  assert.equal(rq.status, 200);
  assert.equal((await w.call('POST', '/approvals/' + rq.json.id + '/decide', { decision: 'approved' }, w.T)).status, 200);

  const sum = (await w.call('GET', '/finance/summary', null, w.T, { branch_id: w.b })).json;
  assert.equal(sum.collected_cents, 20000, 'summary collected is net of the refund');
  assert.equal(sum.refunded_cents, 10000, 'summary shows the refunded amount');
  assert.equal(sum.outstanding_cents, 100000 - 20000);

  const thisMonth = new Date().toISOString().slice(0, 7);
  const bf = (await w.call('GET', '/bi/finance', null, w.F, { branch_id: w.b })).json;
  const mrow = bf.months.find((m) => m.month === thisMonth);
  assert.ok(mrow, 'current month row exists');
  assert.equal(mrow.collected_cents, 20000, 'bi/finance collections net of refund');
  assert.equal(mrow.refunded_cents, 10000, 'bi/finance shows the refund');
  assert.equal(mrow.net_cents, 20000 - mrow.payroll_cents);

  const ex = (await w.call('GET', '/bi/executive', null, w.T, { branch_id: w.b })).json;
  const crow = ex.collections_by_month.find((m) => m.month === thisMonth);
  assert.equal(crow.cents, 20000, 'bi/executive collections net of refund');
  assert.equal(crow.refunded_cents, 10000);
  assert.equal(ex.today.collections_7d_cents, 20000, 'weekly collections net of refund');

  // A rejected refund changes nothing.
  const rq2 = await w.call('POST', '/approvals', { kind: 'refund', invoice_id: inv, amount: 50, reason: 'x' }, w.F);
  await w.call('POST', '/approvals/' + rq2.json.id + '/decide', { decision: 'rejected', note: 'no' }, w.T);
  const sum2 = (await w.call('GET', '/finance/summary', null, w.T, { branch_id: w.b })).json;
  assert.equal(sum2.collected_cents, 20000);
  assert.equal(sum2.refunded_cents, 10000);
});

test('certificates carry the branch name, not a hardcoded school', async () => {
  const w = await setup();
  const ev = (await w.call('POST', '/events', { title: 'Science fair', held_on: '2999-01-01', capacity: 5, branch_id: w.b }, w.T)).json.id;
  assert.equal((await w.call('POST', '/events/' + ev + '/register', { student_id: w.kid }, w.T)).status, 200);
  await w.call('POST', '/students/' + w.kid + '/guardians', { full_name: 'Parent One', phone: '0501', username: 'parent1', password: 'password-1' }, w.T);
  const P = (await w.call('POST', '/login', { username: 'parent1', password: 'password-1' })).json.token;
  const mine = (await w.call('GET', '/my/events', null, P)).json.children[0].events[0];
  assert.equal((await w.call('POST', '/events/' + ev + '/checkin', { token: mine.token }, w.T)).status, 200);
  const staff = (await w.call('GET', '/events/' + ev + '/certificate/' + w.kid, null, w.T)).json.certificate;
  assert.equal(staff.school, 'Riyadh', 'staff certificate uses the branch name');
  const parent = (await w.call('GET', '/my/events/' + ev + '/certificate/' + w.kid, null, P)).json.certificate;
  assert.equal(parent.school, 'Riyadh', 'parent certificate uses the branch name');
});
