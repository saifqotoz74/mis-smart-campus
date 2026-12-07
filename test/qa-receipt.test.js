'use strict';
// A payment was a row on a screen. The family had no paper for money it had paid and the office
// retyped the figures by hand. The receipt is a document only: it prints a payment that already
// exists and changes nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, addDays, today } = require('./qa-helper');

// The document comes back as text/csv, the same shape the exports use.
const val = (text, field) => ((String(text).replace(/^\uFEFF/, '').split('\r\n').find((l) => l.startsWith(field + ',')) || '').split(',')[1] || '').trim();

async function invoice(w, studentId) {
  const plan = (await w.call('POST', '/fee-plans', { year_id: w.year, grade_id: w.grade, name: 'Tuition', amount: 6000, due_on: addDays(today(), -10), branch_id: w.b }, w.F)).json.id;
  await w.call('POST', '/fee-plans/' + plan + '/generate', {}, w.F);
  return (await w.call('GET', '/invoices?student_id=' + studentId, null, w.F)).json.invoices[0];
}

test('a receipt prints the payment, the student and the balance left', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const inv = await invoice(w, s1);
  const pay = await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 500, method: 'cash', paid_on: today() }, w.F);
  assert.equal(pay.status, 200, JSON.stringify(pay.json));
  const r = await w.call('GET', '/payments/' + pay.json.payment_id + '/receipt', null, w.F);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const csv = String(r.text);
  assert.match(r.headers['content-type'], /text\/csv/);
  assert.match(r.headers['content-disposition'], /receipt-R-000001\.csv/);
  assert.match(csv, /Receipt no/);
  assert.equal(val(csv, 'Receipt no'), 'R-000001');
  assert.equal(val(csv, 'Student'), 'أحمد سيد (CAI-00001)');
  assert.equal(val(csv, 'Amount paid'), '500.00');
  assert.equal(val(csv, 'Method'), 'cash');
  assert.equal(val(csv, 'School'), 'Cairo');
  assert.equal(val(csv, 'Invoice total'), '6000.00');
  assert.equal(val(csv, 'Balance after this payment'), '5500.00');
});

test('a back-dated payment shows the balance on its own day', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const inv = await invoice(w, s1);
  const early = await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 1000, method: 'cash', paid_on: addDays(today(), -20) }, w.F);
  await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 500, method: 'card', paid_on: today() }, w.F);
  const r = await w.call('GET', '/payments/' + early.json.payment_id + '/receipt', null, w.F);
  assert.equal(r.status, 200);
  assert.equal(val(r.text, 'Paid to date'), '1000.00');
  assert.equal(val(r.text, 'Balance after this payment'), '5000.00');
  assert.equal(val(r.text, 'Date'), addDays(today(), -20));
});

test('another branch cannot open the receipt', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const inv = await invoice(w, s1);
  const pay = await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 500, method: 'cash', paid_on: today() }, w.F);
  const b2 = (await w.call('POST', '/branches', { code: 'ALX', name: 'Alexandria', city: 'Alexandria' }, w.T)).json.id;
  await w.call('POST', '/users', { name: 'finance2', username: 'finance2', password: 'password-1', role: 'finance', branch_id: b2 }, w.T);
  const F2 = (await w.call('POST', '/login', { username: 'finance2', password: 'password-1' })).json.token;
  assert.equal((await w.call('GET', '/payments/' + pay.json.payment_id + '/receipt', null, F2)).status, 404);
});

test('a parent prints the receipt for a payment on their own child only', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const s2 = await w.student('منى حسن');
  const inv = await invoice(w, s1);
  const pay = await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 500, method: 'cash', paid_on: today() }, w.F);
  await w.call('POST', '/students/' + s1 + '/guardians', { full_name: 'والد', phone: '0100', username: 'parent1', password: 'password-1' }, w.A);
  await w.call('POST', '/students/' + s2 + '/guardians', { full_name: 'والدة', phone: '0101', username: 'parent2', password: 'password-1' }, w.A);
  const P1 = (await w.call('POST', '/login', { username: 'parent1', password: 'password-1' })).json.token;
  const P2 = (await w.call('POST', '/login', { username: 'parent2', password: 'password-1' })).json.token;
  const ok = await w.call('GET', '/my/receipts/' + pay.json.payment_id, null, P1);
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(val(ok.text, 'Student'), 'أحمد سيد (CAI-00001)');
  assert.equal((await w.call('GET', '/my/receipts/' + pay.json.payment_id, null, P2)).status, 404);
  assert.equal((await w.call('GET', '/payments/' + pay.json.payment_id + '/receipt', null, P1)).status, 403);
});

test('a teacher cannot open a receipt', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const inv = await invoice(w, s1);
  const pay = await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 500, method: 'cash', paid_on: today() }, w.F);
  assert.equal((await w.call('GET', '/payments/' + pay.json.payment_id + '/receipt', null, w.TE)).status, 403);
});
