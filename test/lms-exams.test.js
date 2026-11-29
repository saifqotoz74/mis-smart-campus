'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

async function setup() {
  const db = createSqlite();
  const app = createApp(db, { secret: 'test-secret-test-secret', setupKey: '' });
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
  return { db, call, T, b, y, term, math, sci, cA, cB, t1, t2, kids };
}


async function login(w, kid, name) { await w.call('POST', '/students/' + kid + '/login', { username: name, password: 'password-1' }, w.T); return (await w.call('POST', '/login', { username: name, password: 'password-1' })).json.token; }

test('Exams: timer, shuffle, attempts, written answers', async () => {
  const w = await setup();
  const ali = await login(w, w.kids[0], 'ali');
  const c = (await w.call('POST', '/lms/courses', { class_id: w.cA, subject_id: w.math, title: 'Exam course' }, w.t1.tok)).json.id;
  await w.call('POST', '/lms/courses/' + c + '/lessons', { title: 'L1', kind: 'text', body: 'Hello' }, w.t1.tok);
  assert.equal((await w.call('PUT', '/lms/courses/' + c, { status: 'published' }, w.t1.tok)).status, 200);
  const qs = [
    { text: 'Q1', options: ['a', 'b', 'c', 'd'], correct_index: 2, points: 2 },
    { text: 'Q2', options: ['x', 'y', 'z'], correct_index: 0 },
    { kind: 'written', text: 'Explain fractions', points: 4, model_answer: 'part of a whole' }
  ];
  let r = await w.call('POST', '/lms/courses/' + c + '/quizzes', { title: 'Exam', pass_pct: 50, questions: qs, time_limit_min: 30, shuffle: true, max_attempts: 2, show_answers: false }, w.t1.tok);
  assert.equal(r.status, 200); const z = r.json.id;
  // students cannot read questions without starting; teacher sees settings and answers
  r = await w.call('GET', '/lms/quizzes/' + z, null, ali);
  assert.equal(r.json.questions.length, 0); assert.equal(r.json.quiz.time_limit_min, 30); assert.equal(r.json.quiz.has_written, true);
  r = await w.call('GET', '/lms/quizzes/' + z, null, w.t1.tok);
  assert.equal(r.json.questions[0].correct_index, 2);
  // attempt without a run is refused
  r = await w.call('POST', '/lms/quizzes/' + z + '/attempt', { answers: {} }, ali); assert.equal(r.status, 400);
  // start: no correct answers leak, deadline set, same run returned if reopened
  r = await w.call('POST', '/lms/quizzes/' + z + '/start', {}, ali); assert.equal(r.status, 200);
  const run = r.json; assert.ok(run.deadline); assert.equal(run.questions.length, 3);
  assert.ok(!JSON.stringify(run).includes('correct_index'));
  const again = (await w.call('POST', '/lms/quizzes/' + z + '/start', {}, ali)).json; assert.equal(again.run_id, run.run_id);
  assert.deepEqual(again.questions.map((q) => q.id), run.questions.map((q) => q.id));
  // answer the right options by TEXT as displayed (shuffled order)
  const ans = {};
  for (const q of run.questions) {
    if (q.kind === 'written') ans[q.id] = 'It is a part of a whole.';
    else ans[q.id] = q.options.indexOf(q.text === 'Q1' ? 'c' : 'x');
  }
  r = await w.call('POST', '/lms/quizzes/' + z + '/attempt', { run_id: run.run_id, answers: ans }, ali);
  assert.equal(r.status, 200); assert.equal(r.json.pending, true); assert.equal(r.json.late, false);
  assert.equal(r.json.points, 3, 'mc scored through the shuffle map'); assert.equal(r.json.passed, false);
  assert.equal(r.json.review.find((x) => x.kind === 'mc').correct_index, null, 'answers hidden');
  const aid = r.json.attempt_id;
  r = await w.call('POST', '/lms/quizzes/' + z + '/attempt', { run_id: run.run_id, answers: ans }, ali); assert.equal(r.status, 409, 'run used once');
  // teacher grading
  r = await w.call('GET', '/lms/quizzes/' + z + '/grading', null, w.t1.tok);
  assert.equal(r.json.pending, 1); assert.equal(r.json.answers[0].full_name, 'Ali');
  const wq = r.json.answers[0].question_id;
  r = await w.call('PUT', '/lms/attempts/' + aid + '/written/' + wq, { score: 9 }, w.t1.tok); assert.equal(r.status, 400, 'above max points');
  r = await w.call('PUT', '/lms/attempts/' + aid + '/written/' + wq, { score: 4, feedback: 'Good' }, ali); assert.equal(r.status, 403);
  r = await w.call('PUT', '/lms/attempts/' + aid + '/written/' + wq, { score: 4, feedback: 'Good' }, w.t1.tok);
  assert.equal(r.json.pending, false); assert.equal(r.json.pct, 100);
  r = await w.call('GET', '/lms/quizzes/' + z, null, ali);
  assert.equal(r.json.attempts[0].passed, 1); assert.equal(r.json.attempts[0].pending, 0);
  // another teacher cannot grade
  r = await w.call('PUT', '/lms/attempts/' + aid + '/written/' + wq, { score: 1 }, w.t2.tok); assert.equal(r.status, 403);
  // max attempts: 2 runs allowed, third refused
  r = await w.call('POST', '/lms/quizzes/' + z + '/start', {}, ali); assert.equal(r.status, 200);
  await w.db.query('UPDATE lms_runs SET deadline = ? WHERE id = ?', [new Date(Date.now() - 120000).toISOString(), r.json.run_id]);
  r = await w.call('POST', '/lms/quizzes/' + z + '/start', {}, ali);
  assert.equal(r.status, 409, 'expired unsubmitted run still counts');
  // late submit scores zero (second quiz, 1 minute limit)
  const z2 = (await w.call('POST', '/lms/courses/' + c + '/quizzes', { title: 'Timed', questions: [qs[0]], time_limit_min: 1 }, w.t1.tok)).json.id;
  const run2 = (await w.call('POST', '/lms/quizzes/' + z2 + '/start', {}, ali)).json;
  await w.db.query('UPDATE lms_runs SET deadline = ? WHERE id = ?', [new Date(Date.now() - 120000).toISOString(), run2.run_id]);
  const q1 = run2.questions[0];
  r = await w.call('POST', '/lms/quizzes/' + z2 + '/attempt', { run_id: run2.run_id, answers: { [q1.id]: q1.options.indexOf('c') } }, ali);
  assert.equal(r.json.late, true); assert.equal(r.json.pct, 0);
  // settings can change; plain quiz still works without a run
  r = await w.call('PUT', '/lms/quizzes/' + z2 + '/settings', { time_limit_min: 0 }, w.t1.tok); assert.equal(r.status, 200);
  r = await w.call('GET', '/lms/quizzes/' + z2, null, ali); assert.equal(r.json.questions.length, 1);
});
