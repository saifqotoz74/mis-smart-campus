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
  return { db, call, T, b };
}
const mk = async (w, role, u) => { await w.call('POST', '/users', { name: u, username: u, password: 'password-1', role, branch_id: w.b }, w.T); return (await w.call('POST', '/login', { username: u, password: 'password-1' })).json.token; };

test('bi: dashboards answer for each role, parents are refused, empty data does not crash', async () => {
  const w = await setup();
  const ex = await mk(w, 'executive', 'exec1'), pr = await mk(w, 'principal', 'princ1'), fi = await mk(w, 'finance', 'fin1'), te = await mk(w, 'teacher', 'teach1'), pa = await mk(w, 'parent', 'parent1');
  for (const [p, tok] of [['/bi/executive', ex], ['/bi/finance', fi], ['/bi/hr', ex], ['/bi/teacher', te], ['/insights/early-warning', pr]]) {
    const r = await w.call('GET', p, null, tok, { branch_id: String(w.b) });
    assert.equal(r.status, 200, p + ' ' + JSON.stringify(r.json));
  }
  assert.equal((await w.call('GET', '/bi/principal', null, pr)).status, 200);
  assert.equal((await w.call('GET', '/bi/executive', null, pr)).status, 403, 'principal is not executive');
  assert.equal((await w.call('GET', '/bi/executive', null, te)).status, 403);
  assert.equal((await w.call('GET', '/bi/finance', null, pa)).status, 403);
  assert.equal((await w.call('GET', '/bi/executive')).status, 401);
  const e = (await w.call('GET', '/bi/executive', null, ex)).json;
  assert.equal(e.new_students_by_month.length, 12);
  assert.match(e.forecast.method, /not machine learning/);
});

test('bi: early warning combines absences, low grades, overdue fees and explains why', async () => {
  const w = await setup(); const { call, T, b } = w;
  const y = (await call('POST', '/years', { name: 'Y', starts_on: '2026-01-01', ends_on: '2026-12-31', branch_id: b }, T)).json.id;
  const term = (await call('POST', '/years/' + y + '/terms', { name: 'T1', starts_on: '2026-01-01', ends_on: '2026-12-31' }, T)).json.id;
  const g = (await call('POST', '/grades', { name: 'G5', branch_id: b }, T)).json.id;
  const sub = (await call('POST', '/subjects', { code: 'M', name: 'Math', branch_id: b }, T)).json.id;
  const c = (await call('POST', '/classes', { name: 'A', year_id: y, grade_id: g, capacity: 10, branch_id: b }, T)).json.id;
  const sid = async (n) => (await call('POST', '/students', { full_name: n, dob: '2016-01-01', gender: 'male', class_id: c, branch_id: b }, T)).json.id;
  const bad = await sid('Weak'), ok = await sid('Fine');
  const today = new Date().toISOString().slice(0, 10);
  for (let i = 0; i < 5; i++) {
    const d = new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10);
    const r = await call('PUT', '/classes/' + c + '/attendance', { day: d, marks: [{ student_id: bad, status: 'absent' }, { student_id: ok, status: 'present' }] }, T);
    assert.ok(r.status < 300, JSON.stringify(r.json));
  }
  const pr = await mk(w, 'principal', 'princ2');
  const r = (await call('GET', '/insights/early-warning', null, pr)).json;
  const weak = r.students.find((s) => s.id === bad);
  assert.ok(weak, 'flagged');
  assert.match(weak.reasons[0], /5 absences/);
  assert.ok(!r.students.find((s) => s.id === ok), 'good student not flagged');
  assert.match(r.rules, /Nothing is done automatically/);
  const p = (await call('GET', '/bi/principal', null, pr)).json;
  assert.equal(p.classes[0].attendance_rate, 50);
  assert.ok(today);
});

test('bi: finance, principal and early warning numbers are right on seeded data', async () => {
  const w = await setup(); const { call, T, b, db } = w; const q = (s, a) => db.query(s, a);
  const y = (await call('POST', '/years', { name: 'Y', starts_on: '2026-01-01', ends_on: '2026-12-31', branch_id: b }, T)).json.id;
  const term = (await call('POST', '/years/' + y + '/terms', { name: 'T1', starts_on: '2026-01-01', ends_on: '2026-12-31' }, T)).json.id;
  const g = (await call('POST', '/grades', { name: 'G5', branch_id: b }, T)).json.id;
  const sub = (await call('POST', '/subjects', { code: 'M', name: 'Math', branch_id: b }, T)).json.id;
  const c = (await call('POST', '/classes', { name: 'A', year_id: y, grade_id: g, capacity: 10, branch_id: b }, T)).json.id;
  const s1 = (await call('POST', '/students', { full_name: 'Low', dob: '2016-01-01', gender: 'male', class_id: c, branch_id: b }, T)).json.id;
  const now = new Date().toISOString(), today = now.slice(0, 10), old = new Date(Date.now() - 100 * 86400e3).toISOString().slice(0, 10);
  await q("INSERT INTO fee_plans (branch_id, year_id, grade_id, name, amount_cents, due_on) VALUES (?, ?, ?, 'Fee', 100000, ?)", [b, y, g, old]);
  const plan = (await q('SELECT id FROM fee_plans LIMIT 1')).rows[0];
  {
    await q('INSERT INTO invoices (branch_id, student_id, plan_id, description, amount_cents, paid_cents, due_on, created_at) VALUES (?,?,?,?,?,?,?,?)', [b, s1, plan.id, 'Fee', 100000, 40000, old, now]);
    const inv = (await q('SELECT id FROM invoices')).rows[0].id;
    await q("INSERT INTO payments (invoice_id, amount_cents, method, paid_on, created_at) VALUES (?, 40000, 'cash', ?, ?)", [inv, today, now]);
  }
  const ass = (await q('INSERT INTO assessments (branch_id, class_id, subject_id, term_id, title, kind, max_score, weight, held_on, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', [b, c, sub, term, 'Q1', 'quiz', 20, 10, today, now])).lastId;
  const ass2 = (await q('INSERT INTO assessments (branch_id, class_id, subject_id, term_id, title, kind, max_score, weight, held_on, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', [b, c, sub, term, 'Q2', 'quiz', 20, 10, today, now])).lastId;
  for (const a of [ass, ass2]) await q('INSERT INTO scores (assessment_id, student_id, score, entered_at) VALUES (?,?,?,?)', [a, s1, 6, now]);
  const fin = (await call('POST', '/users', { name: 'f', username: 'fin2', password: 'password-1', role: 'finance', branch_id: b }, T)) && (await call('POST', '/login', { username: 'fin2', password: 'password-1' })).json.token;
  const f = (await call('GET', '/bi/finance', null, fin)).json;
  { assert.equal(f.months.at(-1).collected_cents, 40000); assert.equal(f.aging_cents.find((x) => x.bucket === '61-90 days').cents + f.aging_cents.find((x) => x.bucket === 'over 90 days').cents, 60000); }
  const pr = (await call('POST', '/users', { name: 'p', username: 'princ3', password: 'password-1', role: 'principal', branch_id: b }, T)) && (await call('POST', '/login', { username: 'princ3', password: 'password-1' })).json.token;
  const p = (await call('GET', '/bi/principal', null, pr)).json;
  assert.equal(p.subjects[0].avg_percent, 30);
  const ew = (await call('GET', '/insights/early-warning', null, pr)).json.students.find((s) => s.id === s1);
  assert.ok(ew && ew.reasons.some((r) => /average grade 30%/.test(r)), JSON.stringify(ew));
  assert.ok(ew.reasons.some((r) => /overdue/.test(r)));
});
