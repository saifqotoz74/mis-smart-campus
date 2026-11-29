'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

async function setup() {
  const app = createApp(createSqlite(), { secret: 'test-secret-test-secret', setupKey: '' });
  const call = (method, path, body, token, query) => app.handle({ method, path: '/api/v1' + path, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} });
  const T = (await call('POST', '/setup', { name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh' })).json.token;
  const b = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const y = (await call('POST', '/years', { name: '2026-27', starts_on: '2026-09-01', ends_on: '2027-06-30', branch_id: b }, T)).json.id;
  const term = (await call('POST', '/years/' + y + '/terms', { name: 'Term 1', starts_on: '2026-09-01', ends_on: '2026-12-31' }, T)).json.id;
  const g = (await call('POST', '/grades', { name: 'G5', branch_id: b }, T)).json.id;
  const mk = async (role, u) => { const r = await call('POST', '/users', { name: u, username: u, password: 'password-1', role, branch_id: b }, T); const tok = (await call('POST', '/login', { username: u, password: 'password-1' })).json.token; return { id: r.json.id, tok }; };
  const t1 = await mk('teacher', 'teach1'), t2 = await mk('teacher', 'teach2');
  const math = (await call('POST', '/subjects', { code: 'MATH', name: 'Math', branch_id: b }, T)).json.id;
  const sci = (await call('POST', '/subjects', { code: 'SCI', name: 'Science', branch_id: b }, T)).json.id;
  const mkc = async (n) => (await call('POST', '/classes', { name: n, year_id: y, grade_id: g, capacity: 10, branch_id: b }, T)).json.id;
  const cA = await mkc('A'), cB = await mkc('B');
  await call('PUT', '/classes/' + cA + '/subjects/' + math, { teacher_id: t1.id }, T);
  await call('PUT', '/classes/' + cA + '/subjects/' + sci, { teacher_id: t2.id }, T);
  await call('PUT', '/classes/' + cB + '/subjects/' + math, { teacher_id: t2.id }, T);
  const kids = [];
  for (const n of ['Ali', 'Bana', 'Cara']) kids.push((await call('POST', '/students', { full_name: n, dob: '2016-01-01', gender: 'male', class_id: cA, branch_id: b }, T)).json.id);
  return { call, T, b, y, term, math, sci, cA, cB, t1, t2, kids };
}

const Q = (w, text, correct, extra) => w.call('POST', '/questions', Object.assign({ subject_id: w.math, text, options: ['3', '4', '5', '6'], correct_index: correct }, extra), w.t1.tok);

test('question bank validation, branch and subject rules', async () => {
  const w = await setup();
  assert.equal((await Q(w, '2+2?', 1)).status, 200);
  assert.equal((await Q(w, 'x', 9)).status, 400, 'correct index out of range');
  assert.equal((await Q(w, 'x', 0, { options: ['a'] })).status, 400, 'needs 2 options');
  assert.equal((await Q(w, 'x', 0, { options: ['a', 'A'] })).status, 400, 'duplicate options');
  assert.equal((await Q(w, 'x', 0, { points: 0 })).status, 400);
  const sci = await w.call('POST', '/questions', { subject_id: w.sci, text: 'x', options: ['a', 'b'], correct_index: 0 }, w.t1.tok);
  assert.equal(sci.status, 403, 'teacher 1 does not teach science');
  const list = (await w.call('GET', '/questions', null, w.t1.tok)).json.questions;
  assert.equal(list.length, 1); assert.equal(list[0].correct_index, 1);
});

test('exam: paper locked once open, auto-marking, teacher entry, analysis, scores written', async () => {
  const w = await setup();
  const q1 = (await Q(w, '2+2?', 1, { points: 2 })).json.id, q2 = (await Q(w, '3+3?', 3, { points: 2 })).json.id, q3 = (await Q(w, '1+1?', 0)).json.id;
  const sciQ = (await w.call('POST', '/questions', { subject_id: w.sci, text: 's', options: ['a', 'b'], correct_index: 0 }, w.t2.tok)).json.id;
  const a = (await w.call('POST', '/classes/' + w.cA + '/assessments', { subject_id: w.math, term_id: w.term, title: 'Quiz', kind: 'quiz', max_score: 10, weight: 20, held_on: '2026-10-01' }, w.t1.tok)).json.id;
  assert.equal((await w.call('PUT', '/assessments/' + a + '/exam', { question_ids: [q1, sciQ] }, w.t1.tok)).status, 400, 'other subject refused');
  assert.equal((await w.call('POST', '/assessments/' + a + '/exam/status', { status: 'open' }, w.t1.tok)).status, 400, 'no paper yet');
  assert.equal((await w.call('PUT', '/assessments/' + a + '/exam', { question_ids: [q1, q2, q3] }, w.t2.tok)).status, 403, 'other teacher');
  assert.equal((await w.call('PUT', '/assessments/' + a + '/exam', { question_ids: [q1, q2, q3] }, w.t1.tok)).status, 200);
  assert.equal((await w.call('POST', '/assessments/' + a + '/exam/answers', { entries: [] }, w.t1.tok)).status, 409, 'draft cannot be marked');
  assert.equal((await w.call('POST', '/assessments/' + a + '/exam/status', { status: 'open' }, w.t1.tok)).status, 200);
  assert.equal((await w.call('PUT', '/assessments/' + a + '/exam', { question_ids: [q1] }, w.t1.tok)).status, 409, 'locked');
  // total points 5, max score 10: Ali gets q1+q2 right = 4/5 -> 8
  const m = await w.call('POST', '/assessments/' + a + '/exam/answers', { entries: [{ student_id: w.kids[0], answers: { [q1]: 1, [q2]: 3, [q3]: 2 } }, { student_id: w.kids[1], answers: { [q1]: 0 } }] }, w.t1.tok);
  assert.equal(m.status, 200, JSON.stringify(m.json));
  assert.equal(m.json.marked[0].score, 8); assert.equal(m.json.marked[1].score, 0);
  assert.equal((await w.call('POST', '/assessments/' + a + '/exam/answers', { entries: [{ student_id: w.kids[0], answers: { [q1]: 7 } }] }, w.t1.tok)).status, 400);
  const roster = (await w.call('GET', '/assessments/' + a, null, w.t1.tok)).json.roster;
  assert.equal(roster.find((r) => r.student_id === w.kids[0]).score, 8);
  const an = (await w.call('GET', '/assessments/' + a + '/exam/analysis', null, w.t1.tok)).json;
  assert.equal(an.attempts, 2); assert.equal(an.questions.find((q) => q.question_id === q1).correct_percent, 50);
  assert.equal(an.questions.find((q) => q.question_id === q3).correct_percent, 0); assert.ok(an.questions.find((q) => q.question_id === q3).flag);
  // question used in an exam is archived, not deleted
  assert.equal((await w.call('DELETE', '/questions/' + q1, null, w.t1.tok)).json.archived, true);
});

test('student sits an online exam once, never sees answers, others cannot', async () => {
  const w = await setup();
  const q1 = (await Q(w, '2+2?', 1)).json.id, q2 = (await Q(w, '3+3?', 3)).json.id;
  const a = (await w.call('POST', '/classes/' + w.cA + '/assessments', { subject_id: w.math, term_id: w.term, title: 'Quiz', kind: 'quiz', max_score: 20, weight: 20, held_on: '2026-10-01' }, w.t1.tok)).json.id;
  await w.call('PUT', '/assessments/' + a + '/exam', { question_ids: [q1, q2] }, w.t1.tok);
  await w.call('POST', '/students/' + w.kids[0] + '/login', { username: 'ali', password: 'password-1' }, w.T);
  await w.call('POST', '/students/' + w.kids[2] + '/login', { username: 'cara', password: 'password-1' }, w.T);
  const ali = (await w.call('POST', '/login', { username: 'ali', password: 'password-1' })).json.token;
  assert.equal((await w.call('GET', '/my/exams/' + a, null, ali)).status, 404, 'not open yet');
  await w.call('POST', '/assessments/' + a + '/exam/status', { status: 'open' }, w.t1.tok);
  assert.equal((await w.call('GET', '/my/exams', null, ali)).json.exams.length, 1);
  const paper = (await w.call('GET', '/my/exams/' + a, null, ali)).json;
  assert.equal(paper.questions.length, 2); assert.ok(!JSON.stringify(paper).includes('correct_index'));
  assert.equal((await w.call('GET', '/my/exams', null, w.t1.tok)).status, 403, 'teachers are not students');
  assert.equal((await w.call('POST', '/my/exams/' + a + '/submit', { answers: { [q1]: 99 } }, ali)).status, 400);
  const r = await w.call('POST', '/my/exams/' + a + '/submit', { answers: { [q1]: 1, [q2]: 0 } }, ali);
  assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.score, 10);
  assert.equal((await w.call('POST', '/my/exams/' + a + '/submit', { answers: { [q1]: 1, [q2]: 3 } }, ali)).status, 409, 'once only');
  assert.equal((await w.call('GET', '/my/exams/' + a, null, ali)).json.submitted, true);
  // a student in another class cannot open it
  const bk = (await w.call('POST', '/students', { full_name: 'Dan', dob: '2016-01-01', gender: 'male', class_id: w.cB, branch_id: w.b }, w.T)).json.id;
  await w.call('POST', '/students/' + bk + '/login', { username: 'dan', password: 'password-1' }, w.T);
  const dan = (await w.call('POST', '/login', { username: 'dan', password: 'password-1' })).json.token;
  assert.equal((await w.call('GET', '/my/exams/' + a, null, dan)).status, 404);
  const cara = (await w.call('POST', '/login', { username: 'cara', password: 'password-1' })).json.token;
  assert.equal((await w.call('GET', '/my/exams/' + a, null, cara)).status, 200);
});
