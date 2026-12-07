'use strict';
// A report card that prints "rank 2 of 1" is wrong on its face. A student who has left the class
// is not in the active roster the rank is counted from, so their own average was left out.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

test('rank never exceeds the number of students ranked, even after a withdrawal', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const s2 = await w.student('منى فتحي');
  const asm = (await w.call('POST', '/classes/' + w.cls + '/assessments', { subject_id: w.subject, term_id: w.term, title: 'Quiz 1', kind: 'quiz', max_score: 10, weight: 100, held_on: '2026-10-01' }, w.TE)).json.id;
  await w.call('PUT', '/assessments/' + asm + '/scores', { scores: [{ student_id: s1, score: 9 }, { student_id: s2, score: 5 }] }, w.TE);

  const before = (await w.call('GET', '/students/' + s2 + '/report', null, w.A)).json.report;
  assert.equal(before.class_rank, 2);
  assert.equal(before.ranked_of, 2);

  await w.call('POST', '/students/' + s2 + '/status', { status: 'withdrawn' }, w.A);
  const after = (await w.call('GET', '/students/' + s2 + '/report', null, w.A)).json.report;
  assert.ok(after.class_rank <= after.ranked_of, 'rank ' + after.class_rank + ' of ' + after.ranked_of);
  assert.equal(after.ranked_of, 2);
});

test('an active student is still ranked inside the class', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const s2 = await w.student('منى فتحي');
  const asm = (await w.call('POST', '/classes/' + w.cls + '/assessments', { subject_id: w.subject, term_id: w.term, title: 'Quiz 1', kind: 'quiz', max_score: 10, weight: 100, held_on: '2026-10-01' }, w.TE)).json.id;
  await w.call('PUT', '/assessments/' + asm + '/scores', { scores: [{ student_id: s1, score: 4 }, { student_id: s2, score: 7 }] }, w.TE);
  const r = (await w.call('GET', '/students/' + s1 + '/report', null, w.A)).json.report;
  assert.equal(r.class_rank, 2);
  assert.equal(r.ranked_of, 2);
});
