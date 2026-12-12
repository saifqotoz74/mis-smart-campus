'use strict';
// A school hands out report cards for a whole class at once. The API could only answer for one
// student at a time, so the office copied numbers by hand or left the app.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

async function classWithMarks(w) {
  const s1 = await w.student('أحمد سيد');
  const s2 = await w.student('منى فتحي');
  const asm = (await w.call('POST', '/classes/' + w.cls + '/assessments', { subject_id: w.subject, term_id: w.term, title: 'Quiz', kind: 'quiz', max_score: 10, weight: 100, held_on: '2026-10-01' }, w.TE)).json.id;
  await w.call('PUT', '/assessments/' + asm + '/scores', { scores: [{ student_id: s1, score: 9 }, { student_id: s2, score: 5 }] }, w.TE);
  return { s1, s2 };
}

test('one class, one term, one row per student, a column pair per subject', async () => {
  const w = await world();
  await classWithMarks(w);
  const r = await w.call('GET', '/classes/' + w.cls + '/report-cards', null, w.A);
  assert.equal(r.status, 200, String(r.text).slice(0, 200));
  const lines = String(r.text).replace(/^\uFEFF/, '').trim().split('\r\n');
  assert.equal(lines.length, 3, 'header and two students');
  assert.match(lines[0], /student_no,full_name,Science %,Science letter,overall,letter,class_rank,ranked_of,attendance_rate/);
  const ahmed = lines.find((l) => l.includes('أحمد سيد'));
  const mona = lines.find((l) => l.includes('منى فتحي'));
  assert.match(ahmed, /,90,A,90,A,1,2,/);
  assert.match(mona, /,50,F,50,F,2,2,/);
  assert.equal(lines[0].split(',').length, 9, 'one pair of columns per subject, then the totals');
});

test('a year with no terms says so instead of returning an empty file', async () => {
  const w = await world();
  const emptyYear = (await w.call('POST', '/years', { name: '2027-28', starts_on: '2027-09-01', ends_on: '2028-06-30', branch_id: w.b }, w.A)).json.id;
  const cls = (await w.call('POST', '/classes', { year_id: emptyYear, grade_id: w.grade, name: 'Z', capacity: 10, branch_id: w.b }, w.A)).json.id;
  const r = await w.call('GET', '/classes/' + cls + '/report-cards', null, w.A);
  assert.equal(r.status, 409);
  assert.match(r.json.error, /no terms/);
});

test('a family role cannot pull the class report cards', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  await w.call('POST', '/students/' + s1 + '/guardians', { full_name: 'والد', phone: '0100', username: 'parent1', password: 'password-1' }, w.A);
  const P = (await w.call('POST', '/login', { username: 'parent1', password: 'password-1' })).json.token;
  assert.equal((await w.call('GET', '/classes/' + w.cls + '/report-cards', null, P)).status, 403);
});

test('a teacher gets their own class and 404 for another', async () => {
  const w = await world();
  await classWithMarks(w);
  const own = await w.call('GET', '/classes/' + w.cls + '/report-cards', null, w.TE);
  assert.equal(own.status, 200);
  const other = (await w.call('POST', '/classes', { year_id: w.year, grade_id: w.grade, name: 'Q', capacity: 10, branch_id: w.b }, w.A)).json.id;
  assert.equal((await w.call('GET', '/classes/' + other + '/report-cards', null, w.TE)).status, 404);
});
