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

test('grades: only the subject teacher enters scores, range checked, weighted report and rank', async () => {
  const w = await setup();
  const a1 = await w.call('POST', '/classes/' + w.cA + '/assessments', { subject_id: w.math, term_id: w.term, title: 'Quiz 1', kind: 'quiz', max_score: 10, weight: 20, held_on: '2026-10-01' }, w.t1.tok);
  assert.equal(a1.status, 200, JSON.stringify(a1.json));
  const a2 = (await w.call('POST', '/classes/' + w.cA + '/assessments', { subject_id: w.math, term_id: w.term, title: 'Final', kind: 'final', max_score: 100, weight: 80, held_on: '2026-12-10' }, w.t1.tok)).json.id;
  // other teacher cannot create for math in class A, and cannot see class B's students
  assert.equal((await w.call('POST', '/classes/' + w.cA + '/assessments', { subject_id: w.math, term_id: w.term, title: 'x', kind: 'quiz', max_score: 10, weight: 5, held_on: '2026-10-01' }, w.t2.tok)).status, 403);
  assert.equal((await w.call('PUT', '/assessments/' + a1.json.id + '/scores', { scores: [{ student_id: w.kids[0], score: 5 }] }, w.t2.tok)).status, 403);
  assert.equal((await w.call('PUT', '/assessments/' + a1.json.id + '/scores', { scores: [{ student_id: w.kids[0], score: 11 }] }, w.t1.tok)).status, 400, 'above max');
  assert.equal((await w.call('PUT', '/assessments/' + a1.json.id + '/scores', { scores: [{ student_id: w.kids[0], score: -1 }] }, w.t1.tok)).status, 400);
  assert.equal((await w.call('PUT', '/assessments/' + a1.json.id + '/scores', { scores: [{ student_id: 9999, score: 1 }] }, w.t1.tok)).status, 400, 'not in class');
  await w.call('PUT', '/assessments/' + a1.json.id + '/scores', { scores: [{ student_id: w.kids[0], score: 10 }, { student_id: w.kids[1], score: 5 }] }, w.t1.tok);
  await w.call('PUT', '/assessments/' + a2 + '/scores', { scores: [{ student_id: w.kids[0], score: 90 }, { student_id: w.kids[1], score: 60 }] }, w.t1.tok);
  // update is an upsert
  await w.call('PUT', '/assessments/' + a1.json.id + '/scores', { scores: [{ student_id: w.kids[1], score: 6 }] }, w.t1.tok);
  const r = (await w.call('GET', '/students/' + w.kids[0] + '/report', null, w.T)).json;
  // (10/10*20 + 90/100*80) / 100 = 92
  assert.equal(r.report.subjects[0].percent, 92); assert.equal(r.report.letter, 'A'); assert.equal(r.report.class_rank, 1); assert.equal(r.report.ranked_of, 2);
  const r2 = (await w.call('GET', '/students/' + w.kids[1] + '/report', null, w.T)).json;
  assert.equal(r2.report.subjects[0].percent, 60); assert.equal(r2.report.class_rank, 2);
});

test('report card visibility: parent sees own child only; unrelated teacher gets 404', async () => {
  const w = await setup();
  await w.call('POST', '/students/' + w.kids[0] + '/guardians', { full_name: 'P', phone: '1', username: 'par1', password: 'password-1' }, w.T);
  const tp = (await w.call('POST', '/login', { username: 'par1', password: 'password-1' })).json.token;
  assert.equal((await w.call('GET', '/students/' + w.kids[0] + '/report', null, tp)).status, 200);
  assert.equal((await w.call('GET', '/students/' + w.kids[1] + '/report', null, tp)).status, 404);
  const other = (await w.call('POST', '/users', { name: 'x', username: 'teach3', password: 'password-1', role: 'teacher', branch_id: w.b }, w.T)).json;
  const to = (await w.call('POST', '/login', { username: 'teach3', password: 'password-1' })).json.token;
  assert.equal((await w.call('GET', '/students/' + w.kids[0] + '/report', null, to)).status, 404);
  assert.equal((await w.call('GET', '/classes/' + w.cA + '/assessments', null, to)).status, 404);
});

test('homework: subject teacher posts, parents notified, past due refused, status upsert', async () => {
  const w = await setup();
  await w.call('POST', '/students/' + w.kids[0] + '/guardians', { full_name: 'P', phone: '1', username: 'par1', password: 'password-1' }, w.T);
  const tp = (await w.call('POST', '/login', { username: 'par1', password: 'password-1' })).json.token;
  const due = new Date(Date.now() + 3 * 86400e3).toISOString().slice(0, 10);
  assert.equal((await w.call('POST', '/classes/' + w.cA + '/homework', { subject_id: w.math, title: 'Ex 4', due_on: '2020-01-01' }, w.t1.tok)).status, 400);
  assert.equal((await w.call('POST', '/classes/' + w.cA + '/homework', { subject_id: w.math, title: 'Ex 4', due_on: due }, w.t2.tok)).status, 403);
  const h = (await w.call('POST', '/classes/' + w.cA + '/homework', { subject_id: w.math, title: 'Ex 4', due_on: due }, w.t1.tok)).json.id;
  assert.equal((await w.call('GET', '/notifications', null, tp)).json.unread, 1);
  assert.equal((await w.call('GET', '/classes/' + w.cA + '/homework', null, tp)).json.homework.length, 1);
  assert.equal((await w.call('GET', '/classes/' + w.cB + '/homework', null, tp)).status, 404);
  assert.equal((await w.call('PUT', '/homework/' + h + '/status', { student_id: w.kids[0], status: 'missing' }, w.t1.tok)).status, 200);
  assert.equal((await w.call('PUT', '/homework/' + h + '/status', { student_id: w.kids[0], status: 'done' }, w.t1.tok)).status, 200);
});

test('timetable: no double booking of a teacher, class slot is replaced, branch admin only', async () => {
  const w = await setup();
  assert.equal((await w.call('PUT', '/classes/' + w.cA + '/timetable', { weekday: 0, period: 1, subject_id: w.math }, w.t1.tok)).status, 403);
  assert.equal((await w.call('PUT', '/classes/' + w.cA + '/timetable', { weekday: 0, period: 1, subject_id: w.math }, w.T)).status, 200);
  // teacher 2 teaches math in B, same period is fine for a different teacher, but t1 is busy in A
  assert.equal((await w.call('PUT', '/classes/' + w.cB + '/timetable', { weekday: 0, period: 1, subject_id: w.math }, w.T)).status, 200);
  await w.call('PUT', '/classes/' + w.cA + '/subjects/' + w.sci, { teacher_id: w.t2.id }, w.T);
  const clash = await w.call('PUT', '/classes/' + w.cA + '/timetable', { weekday: 0, period: 1, subject_id: w.sci }, w.T);
  assert.equal(clash.status, 409);
  assert.equal((await w.call('PUT', '/classes/' + w.cA + '/timetable', { weekday: 99, period: 1, subject_id: w.math }, w.T)).status, 400);
  assert.equal((await w.call('GET', '/my/timetable', null, w.t1.tok)).json.slots.length, 1);
  assert.equal((await w.call('PUT', '/classes/' + w.cA + '/timetable', { weekday: 0, period: 1, clear: true }, w.T)).status, 200);
  assert.equal((await w.call('GET', '/classes/' + w.cA + '/timetable', null, w.T)).json.slots.length, 0);
});
