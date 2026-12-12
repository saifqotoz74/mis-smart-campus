'use strict';
// A fee plan with a wrong amount used to be permanent. Correcting it must re-price the invoices
// nobody has paid yet, and must refuse to guess once money or a discount is on one of them.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, addDays, today } = require('./qa-helper');

async function withPlan(w) {
  const s1 = await w.student('أحمد سيد');
  const plan = (await w.call('POST', '/fee-plans', { year_id: w.year, grade_id: w.grade, name: 'Tuition', amount: 6000, due_on: '2026-10-01', branch_id: w.b }, w.F)).json.id;
  await w.call('POST', '/fee-plans/' + plan + '/generate', {}, w.F);
  const inv = (await w.call('GET', '/invoices?student_id=' + s1, null, w.F)).json.invoices[0];
  return { s1, plan, inv };
}

test('correcting the amount re-prices the invoices nobody has paid', async () => {
  const w = await world();
  const { plan, inv } = await withPlan(w);
  assert.equal(inv.amount_cents, 600000);
  const r = await w.call('PATCH', '/fee-plans/' + plan, { amount: 5500 }, w.F);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.invoices_repriced, 1);
  const after = (await w.call('GET', '/invoices/' + inv.id, null, w.F)).json.invoice;
  assert.equal(after.amount_cents, 550000);
  const plans = (await w.call('GET', '/fee-plans', null, w.F)).json.plans;
  assert.equal(plans[0].amount_cents, 550000);
});

test('a plan whose invoice carries a payment refuses the new amount but takes a new name', async () => {
  const w = await world();
  const { plan, inv } = await withPlan(w);
  await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 1000, method: 'cash', paid_on: today() }, w.F);
  const bad = await w.call('PATCH', '/fee-plans/' + plan, { amount: 7000 }, w.F);
  assert.equal(bad.status, 409);
  assert.match(bad.json.error, /already carry a payment/);
  const name = await w.call('PATCH', '/fee-plans/' + plan, { name: 'Tuition, term 1' }, w.F);
  assert.equal(name.status, 200, JSON.stringify(name.json));
  const after = (await w.call('GET', '/invoices/' + inv.id, null, w.F)).json.invoice;
  assert.equal(after.amount_cents, 600000, 'the amount did not move');
  assert.equal(after.description, 'Tuition, term 1');
});

test('a plan with invoices cannot be removed, an unused one can', async () => {
  const w = await world();
  const { plan } = await withPlan(w);
  const blocked = await w.call('DELETE', '/fee-plans/' + plan, null, w.F);
  assert.equal(blocked.status, 409);
  const unused = (await w.call('POST', '/fee-plans', { year_id: w.year, grade_id: w.grade, name: 'Bus', amount: 900, due_on: addDays(today(), 10), branch_id: w.b }, w.F)).json.id;
  const ok = await w.call('DELETE', '/fee-plans/' + unused, null, w.F);
  assert.equal(ok.status, 200);
  assert.equal((await w.call('GET', '/fee-plans', null, w.F)).json.plans.length, 1);
});

test('a teacher cannot correct a fee plan', async () => {
  const w = await world();
  const { plan } = await withPlan(w);
  const r = await w.call('PATCH', '/fee-plans/' + plan, { amount: 1 }, w.TE);
  assert.equal(r.status, 403);
});
