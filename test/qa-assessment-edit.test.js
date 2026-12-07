'use strict';
// A wrong assessment used to be permanent: no edit, no delete. A maximum typed as 20 instead of 100
// forced a second assessment and lost the scores already entered.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

async function setup(w) {
  const s1 = await w.student('أحمد سيد');
  const asm = (await w.call('POST', '/classes/' + w.cls + '/assessments', { subject_id: w.subject, term_id: w.term, title: 'Quiz', kind: 'quiz', max_score: 20, weight: 100, held_on: '2026-10-01' }, w.TE)).json.id;
  await w.call('PUT', '/assessments/' + asm + '/scores', { scores: [{ student_id: s1, score: 15 }] }, w.TE);
  return { s1, asm };
}

test('the maximum can be corrected and the scores stay', async () => {
  const w = await world();
  const { s1, asm } = await setup(w);
  const r = await w.call('PATCH', '/assessments/' + asm, { max_score: 100, title: 'اختبار أكتوبر' }, w.TE);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const a = (await w.call('GET', '/assessments/' + asm, null, w.TE)).json;
  assert.equal(a.assessment.max_score, 100);
  assert.equal(a.assessment.title, 'اختبار أكتوبر');
  assert.equal(a.roster.find((x) => x.student_id === s1).score, 15);
  const rep = (await w.call('GET', '/students/' + s1 + '/report', null, w.A)).json.report;
  assert.equal(rep.overall, 15, '15 of 100 is 15 percent now');
});

test('the maximum cannot drop below a score already entered', async () => {
  const w = await world();
  const { asm } = await setup(w);
  const r = await w.call('PATCH', '/assessments/' + asm, { max_score: 10 }, w.TE);
  assert.equal(r.status, 409);
  assert.match(r.json.error, /score of 15/);
});

test('a wrong assessment can be removed with its scores', async () => {
  const w = await world();
  const { s1, asm } = await setup(w);
  const r = await w.call('DELETE', '/assessments/' + asm, null, w.TE);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((await w.call('GET', '/assessments/' + asm, null, w.TE)).status, 404);
  assert.equal((await w.call('GET', '/students/' + s1 + '/report', null, w.A)).json.report.overall, null);
});

test('a teacher from another class cannot touch it', async () => {
  const w = await world();
  const { asm } = await setup(w);
  const other = await w.call('POST', '/classes', { year_id: w.year, grade_id: w.grade, name: 'B', capacity: 10, branch_id: w.b }, w.A);
  assert.equal(other.status, 200);
  const noTeach = await w.call('PATCH', '/assessments/' + asm, { title: 'x' }, w.F);
  assert.equal(noTeach.status, 403);
});
