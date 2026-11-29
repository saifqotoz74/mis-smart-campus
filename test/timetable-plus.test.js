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


test('Timetable: rooms, generation, absence and substitutes', async () => {
  const w = await setup();
  const t3 = await w.call('POST', '/users', { name: 'teach3', username: 'teach3', password: 'password-1', role: 'teacher', branch_id: w.b }, w.T);
  assert.equal(t3.status, 200);
  // load rules
  let r = await w.call('PUT', '/classes/' + w.cA + '/load', { loads: [{ subject_id: w.math, periods: 5 }, { subject_id: w.sci, periods: 36 }] }, w.T);
  assert.equal(r.status, 400);
  r = await w.call('PUT', '/classes/' + w.cA + '/load', { loads: [{ subject_id: w.math, periods: 5 }, { subject_id: w.sci, periods: 3 }] }, w.T);
  assert.equal(r.json.total, 8);
  r = await w.call('POST', '/classes/' + w.cA + '/timetable/generate', {}, w.T);
  assert.equal(r.json.placed, 8); assert.equal(r.json.unplaced.length, 0);
  r = await w.call('POST', '/classes/' + w.cA + '/timetable/generate', {}, w.T);
  assert.equal(r.json.placed, 0, 'second run adds nothing');
  const slots = (await w.call('GET', '/classes/' + w.cA + '/timetable', null, w.T)).json.slots;
  const mathDays = new Set(slots.filter((s) => s.subject_id === w.math).map((s) => s.weekday));
  assert.equal(mathDays.size, 5, 'math spread across 5 days');
  // class B math is taught by teach2 who also teaches science in A; generation never double books
  await w.call('PUT', '/classes/' + w.cB + '/load', { loads: [{ subject_id: w.math, periods: 5 }] }, w.T);
  r = await w.call('POST', '/classes/' + w.cB + '/timetable/generate', {}, w.T);
  assert.equal(r.json.placed, 5);
  const all = [];
  for (const c of [w.cA, w.cB]) all.push(...(await w.call('GET', '/classes/' + c + '/timetable', null, w.T)).json.slots);
  const keys = all.map((s) => s.teacher_id + ':' + s.weekday + ':' + s.period);
  assert.equal(new Set(keys).size, keys.length, 'no teacher in two places');
  // rooms
  r = await w.call('POST', '/rooms', { name: 'Lab 1', kind: 'lab', capacity: 20, branch_id: w.b }, w.T); assert.equal(r.status, 200);
  r = await w.call('POST', '/rooms', { name: 'lab 1', branch_id: w.b }, w.T); assert.equal(r.status, 409);
  const a = slots.find((s) => s.subject_id === w.math);
  r = await w.call('PUT', '/classes/' + w.cA + '/timetable', { weekday: a.weekday, period: a.period, subject_id: w.math, room: 'Lab 1' }, w.T); assert.equal(r.status, 200);
  const bs = (await w.call('GET', '/classes/' + w.cB + '/timetable', null, w.T)).json.slots;
  const same = bs.find((s) => s.weekday === a.weekday && s.period === a.period);
  if (same) { r = await w.call('PUT', '/classes/' + w.cB + '/timetable', { weekday: a.weekday, period: a.period, subject_id: w.math, room: 'lab 1' }, w.T); assert.equal(r.status, 409); }
  r = await w.call('DELETE', '/rooms/' + (await w.call('GET', '/rooms', null, w.T, { branch_id: w.b })).json.rooms[0].id, null, w.T); assert.equal(r.status, 409, 'room in use');
  // absence of teach1 (math in A) on a date whose weekday has periods
  const d = new Date('2026-09-06T00:00:00Z'); // Sunday
  let date = null;
  for (let i = 0; i < 7 && !date; i++) { const x = new Date(d.getTime() + i * 86400e3); if (slots.some((s) => s.teacher_id === w.t1.id && s.weekday === x.getUTCDay())) date = x.toISOString().slice(0, 10); }
  r = await w.call('POST', '/timetable/absences', { teacher_id: w.t1.id, on_date: date, reason: 'sick' }, w.T);
  assert.equal(r.status, 200); assert.ok(r.json.periods >= 1); assert.equal(r.json.unfilled, 0);
  r = await w.call('POST', '/timetable/absences', { teacher_id: w.t1.id, on_date: date }, w.T); assert.equal(r.status, 409);
  const subs = (await w.call('GET', '/timetable/substitutions', null, w.T, { date, branch_id: w.b })).json.substitutions;
  assert.ok(subs.length >= 1);
  for (const s of subs) assert.notEqual(s.substitute_id, w.t1.id);
  // the substitute is never someone teaching in that period
  for (const s of subs) { const busy = all.some((x) => x.teacher_id === s.substitute_id && x.period === s.period && x.weekday === new Date(date + 'T00:00:00Z').getUTCDay()); assert.equal(busy, false); }
  // options and manual assignment; busy teacher refused
  await w.call('PUT', '/timetable/substitutions/' + subs[0].id, { substitute_id: null }, w.T);
  const opts = (await w.call('GET', '/timetable/substitutions/' + subs[0].id + '/options', null, w.T)).json.options;
  assert.ok(opts.length >= 1);
  r = await w.call('PUT', '/timetable/substitutions/' + subs[0].id, { substitute_id: w.t1.id }, w.T); assert.equal(r.status, 409);
  r = await w.call('PUT', '/timetable/substitutions/' + subs[0].id, { substitute_id: opts[0].id }, w.T); assert.equal(r.status, 200);
  // teacher sees only their own cover
  const tk = (await w.call('POST', '/login', { username: 'teach3', password: 'password-1' })).json.token;
  r = await w.call('GET', '/timetable/substitutions', null, tk, { date });
  assert.equal(r.status, 200);
  for (const s of r.json.substitutions) assert.ok(s.substitute_id === t3.json.id || s.absent_id === t3.json.id);
  // a teacher cannot create absences
  r = await w.call('POST', '/timetable/absences', { teacher_id: w.t2.id, on_date: date }, tk); assert.equal(r.status, 403);
  r = await w.call('DELETE', '/timetable/absences/' + (await w.call('GET', '/timetable/absences', null, w.T, { branch_id: w.b, from: '2026-01-01' })).json.absences[0].id, null, w.T); assert.equal(r.status, 200);
});
