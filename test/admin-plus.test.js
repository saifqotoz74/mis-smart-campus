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


test('visitors: check in and out, office only', async () => {
  const w = await setup();
  assert.equal((await w.call('POST', '/visitors', { full_name: 'Mr Sami', purpose: 'Meeting', branch_id: w.b }, w.T)).status, 400);
  const v = await w.call('POST', '/visitors', { full_name: 'Mr Sami', phone: '0100', purpose: 'Meeting principal', student_id: w.kids[0], branch_id: w.b }, w.T);
  assert.equal(v.status, 200);
  let l = (await w.call('GET', '/visitors', null, w.T, { branch_id: w.b })).json; assert.equal(l.visitors.length, 1); assert.equal(l.inside, 1);
  assert.equal((await w.call('POST', '/visitors/' + v.json.id + '/out', {}, w.T)).status, 200);
  assert.equal((await w.call('POST', '/visitors/' + v.json.id + '/out', {}, w.T)).status, 409);
  l = (await w.call('GET', '/visitors', null, w.T, { branch_id: w.b })).json; assert.equal(l.inside, 0);
  assert.equal((await w.call('GET', '/visitors', null, w.t1.tok)).status, 403);
  assert.equal((await w.call('POST', '/visitors', { full_name: 'X', phone: '1', purpose: 'y' }, w.t1.tok)).status, 403);
});

test('alumni: graduated students and profiles', async () => {
  const w = await setup();
  assert.equal((await w.call('PUT', '/alumni/' + w.kids[0], { employer: 'ACME' }, w.T)).status, 409);
  assert.equal((await w.call('POST', '/students/' + w.kids[0] + '/status', { status: 'graduated' }, w.T)).status, 200);
  assert.equal((await w.call('PUT', '/alumni/' + w.kids[0], { employer: 'ACME', study: 'Engineering', email: 'a@x.com' }, w.T)).status, 200);
  const l = (await w.call('GET', '/alumni', null, w.T, { branch_id: w.b })).json.alumni;
  assert.equal(l.length, 1); assert.equal(l[0].employer, 'ACME');
  assert.equal((await w.call('GET', '/alumni', null, w.T, { branch_id: w.b, q: 'engine' })).json.alumni.length, 1);
  assert.equal((await w.call('GET', '/alumni', null, w.T, { branch_id: w.b, q: 'zzz' })).json.alumni.length, 0);
});

test('CSV import: dry run, errors, all or nothing, enrol', async () => {
  const w = await setup();
  const bad = 'full_name,dob,gender\nNour,2016-02-02,female\nBad,2999-01-01,male\n';
  let r = await w.call('POST', '/students/import', { csv: bad, branch_id: w.b }, w.T);
  assert.equal(r.json.errors.length, 1); assert.equal(r.json.errors[0].row, 3); assert.equal(r.json.imported, 0);
  r = await w.call('POST', '/students/import', { csv: bad, branch_id: w.b, dry_run: false }, w.T); assert.equal(r.json.imported, 0);
  const good = 'full_name,dob,gender,national_id\n"Hassan, Omar",2016-02-02,male,N1\nNour,2016-03-03,female,N2\n';
  r = await w.call('POST', '/students/import', { csv: good, branch_id: w.b }, w.T); assert.equal(r.json.valid, 2); assert.equal(r.json.imported, 0);
  assert.equal((await w.call('GET', '/students', null, w.T, { branch_id: w.b })).json.students.length, 3);
  r = await w.call('POST', '/students/import', { csv: good, branch_id: w.b, dry_run: false, class_id: w.cB }, w.T); assert.equal(r.json.imported, 2);
  const st = (await w.call('GET', '/students', null, w.T, { branch_id: w.b })).json.students; assert.equal(st.length, 5);
  assert.ok(st.some((s) => s.full_name === 'Hassan, Omar' && s.class_name === 'B'));
  r = await w.call('POST', '/students/import', { csv: good, branch_id: w.b }, w.T); assert.equal(r.json.errors.length, 2);
  assert.equal((await w.call('POST', '/students/import', { csv: 'name\nx', branch_id: w.b }, w.T)).status, 400);
  assert.equal((await w.call('POST', '/students/import', { csv: good, branch_id: w.b }, w.t1.tok)).status, 403);
});

test('approvals: grade change and refund need a second person', async () => {
  const w = await setup();
  const a = (await w.call('POST', '/classes/' + w.cA + '/assessments', { subject_id: w.math, term_id: w.term, title: 'Quiz', kind: 'quiz', max_score: 10, weight: 20, held_on: '2026-10-01' }, w.t1.tok)).json.id;
  assert.equal((await w.call('PUT', '/assessments/' + a + '/scores', { scores: [{ student_id: w.kids[0], score: 4 }] }, w.t1.tok)).status, 200);
  const rq = { kind: 'grade_change', assessment_id: a, student_id: w.kids[0], new_score: 7, reason: 'Marking error' };
  assert.equal((await w.call('POST', '/approvals', { ...rq, new_score: 11 }, w.t1.tok)).status, 400);
  assert.equal((await w.call('POST', '/approvals', rq, w.t2.tok)).status, 403);
  const r1 = await w.call('POST', '/approvals', rq, w.t1.tok); assert.equal(r1.status, 200);
  assert.equal((await w.call('POST', '/approvals', rq, w.t1.tok)).status, 409);
  assert.equal((await w.call('POST', '/approvals/' + r1.json.id + '/decide', { decision: 'approved' }, w.t1.tok)).status, 403);
  assert.equal((await w.call('POST', '/approvals/' + r1.json.id + '/decide', { decision: 'approved', note: 'ok' }, w.T)).status, 200);
  assert.equal((await w.call('POST', '/approvals/' + r1.json.id + '/decide', { decision: 'approved' }, w.T)).status, 409);
  const sc = (await w.call('GET', '/assessments/' + a, null, w.t1.tok)).json;
  assert.ok(JSON.stringify(sc).includes('"score":7'), 'score changed');
  assert.ok(JSON.stringify((await w.call('GET', '/notifications', null, w.t1.tok)).json).includes('Grade change approved'));
  // refund
  const fin = (await w.call('POST', '/users', { name: 'fin1', username: 'fin1', password: 'password-1', role: 'finance', branch_id: w.b }, w.T)).json.id;
  const F = (await w.call('POST', '/login', { username: 'fin1', password: 'password-1' })).json.token;
  const g = (await w.call('GET', '/grades', null, w.T, { branch_id: w.b })).json.grades[0].id;
  const fp = (await w.call('POST', '/fee-plans', { name: 'Tuition', year_id: w.y, grade_id: g, amount: 1000, due_on: '2027-01-15', branch_id: w.b }, w.T)).json.id;
  await w.call('POST', '/fee-plans/' + fp + '/generate', {}, w.T);
  const inv = (await w.call('GET', '/invoices', null, w.T, { branch_id: w.b })).json.invoices[0].id;
  assert.equal((await w.call('POST', '/invoices/' + inv + '/payments', { amount: 300 }, F)).status, 200);
  assert.equal((await w.call('POST', '/approvals', { kind: 'refund', invoice_id: inv, amount: 400, reason: 'Left school' }, F)).status, 400);
  const r2 = await w.call('POST', '/approvals', { kind: 'refund', invoice_id: inv, amount: 100, reason: 'Left school' }, F); assert.equal(r2.status, 200);
  assert.equal((await w.call('POST', '/approvals/' + r2.json.id + '/decide', { decision: 'approved' }, F)).status, 403);
  assert.equal((await w.call('POST', '/approvals/' + r2.json.id + '/decide', { decision: 'approved' }, w.T)).status, 200);
  const after = (await w.call('GET', '/invoices', null, w.T, { branch_id: w.b })).json.invoices[0];
  assert.equal(after.paid_cents, 20000);
  const r3 = await w.call('POST', '/approvals', { kind: 'refund', invoice_id: inv, amount: 50, reason: 'x' }, F);
  assert.equal((await w.call('POST', '/approvals/' + r3.json.id + '/decide', { decision: 'rejected', note: 'no' }, w.T)).status, 200);
  assert.equal((await w.call('GET', '/invoices', null, w.T, { branch_id: w.b })).json.invoices[0].paid_cents, 20000);
  assert.equal((await w.call('GET', '/approvals', null, F)).json.requests.length, 2);
  assert.equal((await w.call('GET', '/approvals', null, w.T, { branch_id: w.b, status: 'pending' })).json.requests.length, 0);
});
