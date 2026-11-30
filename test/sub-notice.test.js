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


test('Absence notifies parents of the class once', async () => {
  const w = await setup();
  await w.call('POST', '/users', { name: 'teach3', username: 'teach3', password: 'password-1', role: 'teacher', branch_id: w.b }, w.T);
  await w.call('PUT', '/classes/' + w.cA + '/load', { loads: [{ subject_id: w.math, periods: 5 }] }, w.T);
  await w.call('POST', '/classes/' + w.cA + '/timetable/generate', {}, w.T);
  const g = await w.call('POST', '/students/' + w.kids[0] + '/guardians', { full_name: 'Dad', phone: '0100', username: 'dad1', password: 'password-1' }, w.T);
  assert.equal(g.status, 200);
  const P = (await w.call('POST', '/login', { username: 'dad1', password: 'password-1' })).json.token;
  const slots = (await w.call('GET', '/classes/' + w.cA + '/timetable', null, w.T)).json.slots;
  let date = null;
  for (let i = 0; i < 7 && !date; i++) { const x = new Date(Date.parse('2026-09-06T00:00:00Z') + i * 86400e3); if (slots.some((s) => s.teacher_id === w.t1.id && s.weekday === x.getUTCDay())) date = x.toISOString().slice(0, 10); }
  const r = await w.call('POST', '/timetable/absences', { teacher_id: w.t1.id, on_date: date }, w.T);
  assert.equal(r.status, 200);
  const n = (await w.call('GET', '/notifications', null, P)).json.notifications.filter((x) => x.kind === 'timetable');
  assert.equal(n.length, 1);
  assert.match(n[0].body, /teach1 is away on/);
});
