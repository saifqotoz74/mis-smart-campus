'use strict';
// An invoice raised by mistake stayed in the totals forever, because a discount cannot take it
// below what is paid. Voiding is allowed only while nothing has been paid against it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, addDays, today } = require('./qa-helper');

async function invoice(w) {
  const s1 = await w.student('أحمد سيد');
  const plan = (await w.call('POST', '/fee-plans', { year_id: w.year, grade_id: w.grade, name: 'Tuition', amount: 6000, due_on: addDays(today(), -10), branch_id: w.b }, w.F)).json.id;
  await w.call('POST', '/fee-plans/' + plan + '/generate', {}, w.F);
  return (await w.call('GET', '/invoices?student_id=' + s1, null, w.F)).json.invoices[0];
}

test('an unpaid invoice can be voided and leaves the totals', async () => {
  const w = await world();
  const inv = await invoice(w);
  const before = (await w.call('GET', '/finance/summary', null, w.F)).json;
  assert.equal(before.outstanding_cents, 600000);
  const r = await w.call('DELETE', '/invoices/' + inv.id, null, w.F);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const after = (await w.call('GET', '/finance/summary', null, w.F)).json;
  assert.equal(after.outstanding_cents, 0);
  assert.equal((await w.call('GET', '/invoices/' + inv.id, null, w.F)).status, 404);
});

test('an invoice with a payment on it cannot be voided', async () => {
  const w = await world();
  const inv = await invoice(w);
  await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 500, method: 'cash', paid_on: today() }, w.F);
  const r = await w.call('DELETE', '/invoices/' + inv.id, null, w.F);
  assert.equal(r.status, 409);
  assert.match(r.json.error, /Refund/);
  assert.equal((await w.call('GET', '/invoices/' + inv.id, null, w.F)).status, 200);
});

test('voiding takes the installment plan with it', async () => {
  const w = await world();
  const inv = await invoice(w);
  const split = await w.call('POST', '/invoices/' + inv.id + '/installments', { count: 3, interval_days: 30, first_due: addDays(today(), 5) }, w.F);
  assert.equal(split.status, 200);
  const r = await w.call('DELETE', '/invoices/' + inv.id, null, w.F);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((await w.call('GET', '/invoices/' + inv.id + '/installments', null, w.F)).status, 404);
  assert.equal((await w.call('GET', '/finance/installments', null, w.F)).json.plans, 0);
});

test('a teacher cannot void an invoice', async () => {
  const w = await world();
  const inv = await invoice(w);
  assert.equal((await w.call('DELETE', '/invoices/' + inv.id, null, w.TE)).status, 403);
});
