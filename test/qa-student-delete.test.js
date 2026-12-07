'use strict';
// A child typed in by mistake used to be permanent: the only exit was a status change, so the typo
// kept a student number and a row in every list and export. Deleting is allowed only with no records.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, addDays, today } = require('./qa-helper');

test('a student with nothing on file can be removed', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const r = await w.call('DELETE', '/students/' + s1, null, w.A);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((await w.call('GET', '/students', null, w.A)).json.students.length, 0);
  assert.equal((await w.call('GET', '/dashboard', null, w.A)).json.students, 0);
  assert.equal((await w.call('GET', '/students/' + s1, null, w.A)).status, 404);
});

test('a student with attendance cannot be removed', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  await w.call('PUT', '/classes/' + w.cls + '/attendance', { day: today() >= '2026-09-01' && today() <= '2027-06-30' ? today() : '2026-11-02', marks: [{ student_id: s1, status: 'present' }] }, w.TE);
  const r = await w.call('DELETE', '/students/' + s1, null, w.A);
  assert.equal(r.status, 409);
  assert.match(r.json.error, /withdrawn/);
});

test('a student with an invoice cannot be removed', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const plan = (await w.call('POST', '/fee-plans', { year_id: w.year, grade_id: w.grade, name: 'Tuition', amount: 6000, due_on: addDays(today(), -5), branch_id: w.b }, w.F)).json.id;
  await w.call('POST', '/fee-plans/' + plan + '/generate', {}, w.F);
  const r = await w.call('DELETE', '/students/' + s1, null, w.A);
  assert.equal(r.status, 409);
  assert.match(r.json.error, /invoices 1/);
});

test('a student with a mark cannot be removed', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const asm = (await w.call('POST', '/classes/' + w.cls + '/assessments', { subject_id: w.subject, term_id: w.term, title: 'Quiz', kind: 'quiz', max_score: 10, weight: 10, held_on: '2026-10-01' }, w.TE)).json.id;
  await w.call('PUT', '/assessments/' + asm + '/scores', { scores: [{ student_id: s1, score: 5 }] }, w.TE);
  const r = await w.call('DELETE', '/students/' + s1, null, w.A);
  assert.equal(r.status, 409);
  assert.match(r.json.error, /marks 1/);
});

test('a teacher cannot remove a student', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  assert.equal((await w.call('DELETE', '/students/' + s1, null, w.TE)).status, 403);
});
