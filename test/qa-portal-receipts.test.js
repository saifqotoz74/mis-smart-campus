'use strict';
// A family that paid had no paper for it: the portal listed the invoices and nothing about the money
// already handed over. Each payment now comes with the receipt the office prints.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, addDays, today } = require('./qa-helper');

test('the portal carries each payment, so the family can print its receipt', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const plan = (await w.call('POST', '/fee-plans', { year_id: w.year, grade_id: w.grade, name: 'Tuition', amount: 6000, due_on: addDays(today(), -10), branch_id: w.b }, w.F)).json.id;
  await w.call('POST', '/fee-plans/' + plan + '/generate', {}, w.F);
  const inv = (await w.call('GET', '/invoices?student_id=' + s1, null, w.F)).json.invoices[0];
  const pay = await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 500, method: 'cash', paid_on: today() }, w.F);
  await w.call('POST', '/students/' + s1 + '/guardians', { full_name: 'والد', phone: '0100', username: 'parent1', password: 'password-1' }, w.A);
  const P = (await w.call('POST', '/login', { username: 'parent1', password: 'password-1' })).json.token;
  const portal = await w.call('GET', '/portal', null, P);
  const child = portal.json.children[0];
  assert.equal(child.invoices[0].payments.length, 1);
  assert.equal(child.invoices[0].payments[0].amount_cents, 50000);
  assert.equal(child.invoices[0].payments[0].id, pay.json.payment_id);
  // And that id is the one the receipt route takes.
  const rec = await w.call('GET', '/my/receipts/' + child.invoices[0].payments[0].id, null, P);
  assert.equal(rec.status, 200);
  assert.match(String(rec.text), /Balance after this payment/);
});
