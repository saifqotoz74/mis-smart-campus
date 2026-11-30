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

test('bus driver login: own route only, notifies parents', async () => {
  const w = await setup();
  const route = (await w.call('POST', '/transport/routes', { name: 'North', plate: 'ABC 123', capacity: 10, branch_id: w.b }, w.T)).json.id;
  const route2 = (await w.call('POST', '/transport/routes', { name: 'South', plate: 'XYZ 1', capacity: 10, branch_id: w.b }, w.T)).json.id;
  const stop = (await w.call('POST', '/transport/routes/' + route + '/stops', { name: 'Main St', seq: 1, pickup_time: '06:50' }, w.T)).json.id;
  await w.call('POST', '/transport/riders', { student_id: w.kids[0], route_id: route, stop_id: stop }, w.T);
  await w.call('POST', '/students/' + w.kids[0] + '/guardians', { full_name: 'Mum', phone: '1', username: 'mum1', password: 'password-1' }, w.T);
  assert.equal((await w.call('POST', '/transport/routes/' + route + '/driver', { name: 'Hassan', username: 'hassan', password: 'short' }, w.T)).status, 400);
  assert.equal((await w.call('POST', '/transport/routes/' + route + '/driver', { name: 'Hassan', username: 'hassan', password: 'bus-pass-123' }, w.t1.tok)).status, 403, 'teachers cannot create drivers');
  assert.equal((await w.call('POST', '/transport/routes/' + route + '/driver', { name: 'Hassan', username: 'hassan', password: 'bus-pass-123' }, w.T)).status, 200);
  assert.equal((await w.call('POST', '/transport/routes/' + route2 + '/driver', { name: 'Other', username: 'hassan', password: 'bus-pass-123' }, w.T)).status, 409, 'username unique');
  assert.equal((await w.call('POST', '/driver/login', { username: 'hassan', password: 'wrong-pass-1' })).status, 401);
  const tok = (await w.call('POST', '/driver/login', { username: 'hassan', password: 'bus-pass-123' })).json.token;
  assert.ok(tok);
  assert.equal((await w.call('GET', '/driver/route')).status, 401, 'no token');
  assert.equal((await w.call('GET', '/driver/route', null, w.T)).status, 401, 'a staff token is not a driver token');
  assert.equal((await w.call('GET', '/students', null, tok)).status, 401, 'driver token opens nothing else');
  const r = (await w.call('GET', '/driver/route', null, tok)).json;
  assert.equal(r.riders.length, 1); assert.equal(r.route.name, 'North');
  assert.equal((await w.call('POST', '/driver/log', { student_id: w.kids[1], kind: 'boarded' }, tok)).status, 404, 'not on this bus');
  assert.equal((await w.call('POST', '/driver/log', { student_id: w.kids[0], kind: 'boarded' }, tok)).status, 200);
  assert.equal((await w.call('POST', '/driver/log', { student_id: w.kids[0], kind: 'boarded' }, tok)).status, 409, 'once a day');
  assert.equal((await w.call('GET', '/driver/route', null, tok)).json.riders[0].today, 'boarded');
  assert.ok((await w.db.query("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'transport'")).rows[0].n >= 1, 'parent told');
  assert.equal((await w.call('DELETE', '/transport/routes/' + route + '/driver', null, w.T)).status, 200);
  assert.equal((await w.call('GET', '/driver/route', null, tok)).status, 401, 'switched off at once');
});
