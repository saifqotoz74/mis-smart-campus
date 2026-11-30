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

test('teacher portal: lesson plans and grading queue', async () => {
  const w = await setup();
  const ali = await login(w, w.kids[0], 'ali');
  const plan = { class_id: w.cA, subject_id: w.math, week_of: '2026-10-07', topic: 'Fractions' };
  assert.equal((await w.call('POST', '/lesson-plans', { ...plan, class_id: w.cB }, w.t1.tok)).status, 403, 'not my class');
  const c = await w.call('POST', '/lesson-plans', plan, w.t1.tok);
  assert.equal(c.status, 200); assert.equal(c.json.week_of, '2026-10-04', 'week starts Sunday');
  assert.equal((await w.call('POST', '/lesson-plans', plan, w.t1.tok)).status, 409, 'one per week');
  assert.equal((await w.call('POST', '/lesson-plans/' + c.json.id + '/review', { decision: 'approved' }, w.t1.tok)).status, 403);
  assert.equal((await w.call('POST', '/lesson-plans/' + c.json.id + '/review', { decision: 'approved' }, w.T)).status, 409, 'not submitted');
  assert.equal((await w.call('POST', '/lesson-plans/' + c.json.id + '/submit', {}, w.t2.tok)).status, 404, 'other teacher');
  assert.equal((await w.call('POST', '/lesson-plans/' + c.json.id + '/submit', {}, w.t1.tok)).status, 200);
  assert.equal((await w.call('PUT', '/lesson-plans/' + c.json.id, { topic: 'x' }, w.t1.tok)).status, 409, 'locked while submitted');
  assert.equal((await w.call('POST', '/lesson-plans/' + c.json.id + '/review', { decision: 'returned' }, w.T)).status, 400, 'needs a note');
  assert.equal((await w.call('POST', '/lesson-plans/' + c.json.id + '/review', { decision: 'returned', note: 'Add objectives' }, w.T)).status, 200);
  assert.equal((await w.call('PUT', '/lesson-plans/' + c.json.id, { objectives: 'Add fractions' }, w.t1.tok)).status, 200);
  await w.call('POST', '/lesson-plans/' + c.json.id + '/submit', {}, w.t1.tok);
  assert.equal((await w.call('POST', '/lesson-plans/' + c.json.id + '/review', { decision: 'approved' }, w.T)).status, 200);
  assert.equal((await w.call('GET', '/lesson-plans', null, w.t2.tok)).json.plans.length, 0, 'teachers see only their own');
  const all = (await w.call('GET', '/lesson-plans', null, w.T, { status: 'approved' })).json.plans;
  assert.equal(all.length, 1); assert.equal(all[0].teacher_name, 'teach1');
  // queue
  const tomorrow = new Date(Date.now() + 86400e3).toISOString().slice(0, 10);
  const hw = (await w.call('POST', '/classes/' + w.cA + '/homework', { title: 'Sheet 1', subject_id: w.math, due_on: tomorrow }, w.t1.tok)).json.id;
  assert.equal((await w.call('POST', '/my/homework/' + hw + '/submit', { body: 'my answer' }, ali)).status, 200);
  const q1 = (await w.call('GET', '/teacher/queue', null, w.t1.tok)).json;
  assert.equal(q1.homework.length, 1); assert.equal(q1.total, 1);
  assert.equal((await w.call('GET', '/teacher/queue', null, w.t2.tok)).json.total, 0, 'other teacher sees none');
  assert.equal((await w.call('GET', '/teacher/queue', null, w.T)).json.homework.length, 1, 'admin sees all');
});
