'use strict';
// A dashboard that calls an invoice "overdue" while the finance page calls it "on plan" is two
// answers to one question. An invoice with an installment plan is overdue by its installments only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, addDays, today } = require('./qa-helper');

test('dashboard overdue agrees with the finance summary for an invoice on an installment plan', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const plan = (await w.call('POST', '/fee-plans', { year_id: w.year, grade_id: w.grade, name: 'Tuition', amount: 6000, due_on: addDays(today(), -30), branch_id: w.b }, w.F)).json.id;
  await w.call('POST', '/fee-plans/' + plan + '/generate', {}, w.F);
  const inv = (await w.call('GET', '/invoices?student_id=' + s1, null, w.F)).json.invoices[0];
  assert.equal(inv.state, 'overdue');
  const split = await w.call('POST', '/invoices/' + inv.id + '/installments', { count: 3, interval_days: 30, first_due: addDays(today(), 5) }, w.F);
  assert.equal(split.status, 200, JSON.stringify(split.json));

  const dash = (await w.call('GET', '/dashboard', null, w.A)).json;
  const sum = (await w.call('GET', '/finance/summary', null, w.F)).json;
  assert.equal(dash.fees_overdue_cents, sum.overdue_cents);
  assert.equal(dash.fees_overdue_cents, 0, 'nothing is due yet, so nothing is overdue');
  assert.equal(dash.fees_outstanding_cents, sum.outstanding_cents);
});

test('an installment due today is open, not overdue, on either page', async () => {
  const w = await world();
  const s1 = await w.student('منى فتحي');
  const plan = (await w.call('POST', '/fee-plans', { year_id: w.year, grade_id: w.grade, name: 'Tuition', amount: 6000, due_on: addDays(today(), -30), branch_id: w.b }, w.F)).json.id;
  await w.call('POST', '/fee-plans/' + plan + '/generate', {}, w.F);
  const inv = (await w.call('GET', '/invoices?student_id=' + s1, null, w.F)).json.invoices[0];
  await w.call('POST', '/invoices/' + inv.id + '/installments', { count: 2, interval_days: 30, first_due: today() }, w.F);
  const dash = (await w.call('GET', '/dashboard', null, w.A)).json;
  const sum = (await w.call('GET', '/finance/summary', null, w.F)).json;
  assert.equal(dash.fees_overdue_cents, sum.overdue_cents);
  assert.equal(dash.fees_overdue_cents, 0, 'due today is not yet overdue');
  assert.equal(dash.fees_outstanding_cents, 600000);
});
