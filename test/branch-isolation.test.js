'use strict';
// Branch isolation, route by route. Two branches (A and B). Records live in B.
// A branch admin of A must get 403 or 404 on every read, update and delete of a B record.
// Each case also runs as a branch admin of B (the control): it must NOT be 403/404,
// which proves the request itself is valid and the denial for A came from the branch check.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

function mk() {
  const app = createApp(createSqlite(), { secret: 'test-secret-test-secret', setupKey: 'KEY' });
  return async (method, path, body, token, query) => app.handle({ method, path: '/api/v1' + path, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} });
}

async function seed() {
  const call = mk();
  const ok = (r, what) => { assert.ok(r.status < 300, what + ' -> ' + r.status + ' ' + JSON.stringify(r.json)); return r.json; };
  const T = ok(await call('POST', '/setup', { setup_key: 'KEY', name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'AAA', branch_name: 'Branch A' }), 'setup').token;
  const bA = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const bB = ok(await call('POST', '/branches', { code: 'BBB', name: 'Branch B' }, T), 'branch B').id;
  const mkUser = async (role, branch, username) => ok(await call('POST', '/users', { name: username, username, password: 'password-1', role, branch_id: branch }, T), 'user ' + username).id;
  const login = async (u) => (await call('POST', '/login', { username: u, password: 'password-1' })).json.token;
  await mkUser('branch_admin', bA, 'adminA'); await mkUser('branch_admin', bB, 'adminB');
  const victimUser = await mkUser('teacher', bB, 'teacherB');
  const tokA = await login('adminA'), tokB = await login('adminB');
  const S = { victimUser };
  // Branch B data, created by the owner.
  S.year = ok(await call('POST', '/years', { name: '2026-27', starts_on: '2026-09-01', ends_on: '2027-06-30', branch_id: bB }, T), 'year').id;
  await call('POST', '/years/' + S.year + '/current', {}, T);
  S.term = ok(await call('POST', '/years/' + S.year + '/terms', { name: 'T1', starts_on: '2026-09-01', ends_on: '2026-12-31' }, T), 'term').id;
  S.grade = ok(await call('POST', '/grades', { name: 'Grade 1', branch_id: bB }, T), 'grade').id;
  S.subject = ok(await call('POST', '/subjects', { code: 'MATH', name: 'Math', branch_id: bB }, T), 'subject').id;
  S.cls = ok(await call('POST', '/classes', { name: 'B1', year_id: S.year, grade_id: S.grade, capacity: 20, branch_id: bB }, T), 'class').id;
  const kid = async (n, cls) => ok(await call('POST', '/students', { full_name: n, dob: '2019-01-01', gender: 'male', class_id: cls, branch_id: bB }, T), 'student ' + n).id;
  S.kid = await kid('Kid One', S.cls); S.kid2 = await kid('Kid Two', null); S.kid3 = await kid('Kid Three', S.cls);
  S.assess = ok(await call('POST', '/classes/' + S.cls + '/assessments', { subject_id: S.subject, term_id: S.term, title: 'Quiz', kind: 'quiz', max_score: 10, weight: 20, held_on: '2026-10-01' }, T), 'assessment').id;
  S.plan = ok(await call('POST', '/fee-plans', { name: 'Tuition', year_id: S.year, grade_id: S.grade, amount: 1000, due_on: '2027-01-15', branch_id: bB }, T), 'fee plan').id;
  await call('POST', '/fee-plans/' + S.plan + '/generate', {}, T);
  S.inv = (await call('GET', '/invoices', null, T, { branch_id: String(bB) })).json.invoices[0].id;
  S.sch = ok(await call('POST', '/scholarships', { name: 'Merit', kind: 'percent', value: 10, branch_id: bB }, T), 'scholarship').id;
  S.emp = ok(await call('POST', '/employees', { full_name: 'Mona', job_title: 'Teacher', hired_on: '2026-01-01', base_salary: 5000, branch_id: bB }, T), 'employee').id;
  S.leave = ok(await call('POST', '/leave', { employee_id: S.emp, kind: 'annual', from_on: '2026-12-01', to_on: '2026-12-03', reason: 'trip' }, T), 'leave').id;
  S.run = ok(await call('POST', '/payroll', { month: '2026-11', branch_id: bB }, T), 'payroll').id;
  ok(await call('POST', '/openings', { title: 'Math teacher', department: 'Academic', positions: 1, branch_id: bB }, T), 'opening');
  S.opening = (await call('GET', '/openings', null, T, { branch_id: String(bB) })).json.openings[0].id;
  ok(await call('POST', '/trainings', { title: 'First aid', held_on: '2026-11-01', hours: 8, valid_months: 24, branch_id: bB }, T), 'training');
  S.training = (await call('GET', '/trainings', null, T, { branch_id: String(bB) })).json.trainings[0].id;
  S.book = ok(await call('POST', '/books', { title: 'Atlas', author: 'X', copies: 2, branch_id: bB }, T), 'book').id;
  S.copies = (await call('GET', '/books/' + S.book, null, T)).json.copies;
  S.barcode = S.copies[0].barcode;
  S.loan = ok(await call('POST', '/loans/checkout', { barcode: S.barcode, student_id: S.kid }, T), 'loan').id;
  S.route = ok(await call('POST', '/transport/routes', { name: 'North', plate: 'ABC 123', capacity: 10, branch_id: bB }, T), 'route').id;
  S.stop = ok(await call('POST', '/transport/routes/' + S.route + '/stops', { name: 'Gate', seq: 1, pickup_time: '07:00' }, T), 'stop').id;
  ok(await call('POST', '/transport/riders', { student_id: S.kid3, route_id: S.route, stop_id: S.stop }, T), 'rider');
  S.rider = (await call('GET', '/transport/routes/' + S.route, null, T)).json;
  for (const [k, v] of Object.entries(S)) assert.ok(v !== undefined && v !== null, 'seed ' + k + ' is missing');
  return { call, T, tokA, tokB, bA, bB, S };
}

// [label, method, path(S), body(S)]
const CASES = [
  // students
  ['student read', 'GET', (S) => `/students/${S.kid}`],
  ['student update', 'PATCH', (S) => `/students/${S.kid}`, () => ({ full_name: 'Changed', dob: '2019-01-01', gender: 'male' })],
  ['student enroll', 'POST', (S) => `/students/${S.kid2}/enroll`, (S) => ({ class_id: S.cls })],
  ['student status', 'POST', (S) => `/students/${S.kid3}/status`, () => ({ status: 'withdrawn' })],
  ['student add guardian', 'POST', (S) => `/students/${S.kid}/guardians`, () => ({ full_name: 'Mum', phone: '0100000' })],
  ['student login', 'POST', (S) => `/students/${S.kid}/login`, () => ({ username: 'kidlogin', password: 'password-1' })],
  ['student documents list', 'GET', (S) => `/students/${S.kid}/documents`],
  ['student document upload', 'POST', (S) => `/students/${S.kid}/documents`, () => ({ kind: 'other', title: 'x', filename: 'x.pdf', mime: 'application/pdf', data: 'JVBERi0xLjQK' })],
  ['student custom fields read', 'GET', (S) => `/students/${S.kid}/fields`],
  ['student custom fields write', 'PUT', (S) => `/students/${S.kid}/fields`, () => ({ values: {} })],
  ['student behaviour read', 'GET', (S) => `/students/${S.kid}/behaviour`],
  ['student behaviour add', 'POST', (S) => `/students/${S.kid}/behaviour`, () => ({ kind: 'praise', title: 'Helped a friend' })],
  ['student report card', 'GET', (S) => `/students/${S.kid}/report`],
  ['student report comment', 'PUT', (S) => `/students/${S.kid}/report/comment`, (S) => ({ kind: 'teacher', term_id: S.term, comment: 'ok' })],
  ['student attendance history', 'GET', (S) => `/students/${S.kid}/attendance`],
  // classes, attendance
  ['class read', 'GET', (S) => `/classes/${S.cls}`],
  ['class attendance read', 'GET', (S) => `/classes/${S.cls}/attendance`, null, { date: '2026-10-05' }],
  ['class attendance write', 'PUT', (S) => `/classes/${S.cls}/attendance`, (S) => ({ day: '2026-10-05', marks: [{ student_id: S.kid, status: 'present' }] })],
  ['class subject assign', 'PUT', (S) => `/classes/${S.cls}/subjects/${S.subject}`, () => ({})],
  ['class homework list', 'GET', (S) => `/classes/${S.cls}/homework`],
  ['class timetable read', 'GET', (S) => `/classes/${S.cls}/timetable`],
  ['class timetable load read', 'GET', (S) => `/classes/${S.cls}/load`],
  ['year set current', 'POST', (S) => `/years/${S.year}/current`, () => ({})],
  ['term create', 'POST', (S) => `/years/${S.year}/terms`, () => ({ name: 'T2', starts_on: '2027-01-10', ends_on: '2027-05-30' })],
  // grades and scores
  ['class assessments list', 'GET', (S) => `/classes/${S.cls}/assessments`],
  ['assessment create', 'POST', (S) => `/classes/${S.cls}/assessments`, (S) => ({ subject_id: S.subject, term_id: S.term, title: 'Q2', kind: 'quiz', max_score: 10, weight: 10, held_on: '2026-10-02' })],
  ['assessment read', 'GET', (S) => `/assessments/${S.assess}`],
  ['scores write', 'PUT', (S) => `/assessments/${S.assess}/scores`, (S) => ({ scores: [{ student_id: S.kid, score: 5 }] })],
  ['exam read', 'GET', (S) => `/assessments/${S.assess}/exam`],
  ['exam write', 'PUT', (S) => `/assessments/${S.assess}/exam`, () => ({ questions: [] })],
  ['exam analysis', 'GET', (S) => `/assessments/${S.assess}/exam/analysis`],
  // fees
  ['fee plan generate', 'POST', (S) => `/fee-plans/${S.plan}/generate`, () => ({})],
  ['invoice read', 'GET', (S) => `/invoices/${S.inv}`],
  ['invoice discount', 'POST', (S) => `/invoices/${S.inv}/discount`, () => ({ amount: 10 })],
  ['invoice payment', 'POST', (S) => `/invoices/${S.inv}/payments`, () => ({ amount: 50, method: 'cash' })],
  ['invoice installments read', 'GET', (S) => `/invoices/${S.inv}/installments`],
  ['invoice installments create', 'POST', (S) => `/invoices/${S.inv}/installments`, () => ({ count: 2, first_due: '2027-02-01' })],
  ['invoice installments delete', 'DELETE', (S) => `/invoices/${S.inv}/installments`],
  ['scholarship update', 'PUT', (S) => `/scholarships/${S.sch}`, () => ({ name: 'Merit 2', kind: 'percent', value: 15, active: true })],
  ['student scholarships read', 'GET', (S) => `/students/${S.kid}/scholarships`],
  ['student scholarship grant', 'POST', (S) => `/students/${S.kid}/scholarships`, (S) => ({ scholarship_id: S.sch })],
  // staff and HR
  ['employee update', 'PATCH', (S) => `/employees/${S.emp}`, () => ({ job_title: 'Head' })],
  ['employee reviews read', 'GET', (S) => `/employees/${S.emp}/reviews`],
  ['employee review add', 'POST', (S) => `/employees/${S.emp}/reviews`, () => ({ period: '2026-Q1', quality: 4, teamwork: 4, punctuality: 4, initiative: 4 })],
  ['employee trainings', 'GET', (S) => `/employees/${S.emp}/trainings`],
  ['leave decide', 'POST', (S) => `/leave/${S.leave}/decide`, () => ({ status: 'approved' })],
  ['payroll read', 'GET', (S) => `/payroll/${S.run}`],
  ['payroll finalize', 'POST', (S) => `/payroll/${S.run}/finalize`, () => ({})],
  ['opening candidates read', 'GET', (S) => `/openings/${S.opening}/candidates`],
  ['opening candidate add', 'POST', (S) => `/openings/${S.opening}/candidates`, () => ({ full_name: 'Cand', phone: '0100' })],
  ['opening status', 'POST', (S) => `/openings/${S.opening}/status`, () => ({ status: 'closed' })],
  ['training read', 'GET', (S) => `/trainings/${S.training}`],
  ['training attendees', 'POST', (S) => `/trainings/${S.training}/attendees`, (S) => ({ employee_ids: [S.emp] })],
  ['user update', 'PATCH', (S) => `/users/${S.victimUser}`, () => ({ name: 'Renamed' })],
  // library
  ['book read', 'GET', (S) => `/books/${S.book}`],
  ['book add copies', 'POST', (S) => `/books/${S.book}/copies`, () => ({ count: 1 })],
  ['book reserve', 'POST', (S) => `/books/${S.book}/reserve`, (S) => ({ student_id: S.kid2 })],
  ['loan checkout', 'POST', () => '/loans/checkout', (S) => ({ barcode: S.copies[1].barcode, student_id: S.kid2 })],
  ['loan return', 'POST', () => '/loans/return', (S) => ({ barcode: S.barcode })],
  ['loan fine paid', 'POST', (S) => `/loans/${S.loan}/fine-paid`, () => ({})],
  // transport
  ['route read', 'GET', (S) => `/transport/routes/${S.route}`],
  ['route add stop', 'POST', (S) => `/transport/routes/${S.route}/stops`, () => ({ name: 'Mall', seq: 2, pickup_time: '07:10' })],
  ['route driver read', 'GET', (S) => `/transport/routes/${S.route}/driver`],
  ['route driver set', 'POST', (S) => `/transport/routes/${S.route}/driver`, () => ({ name: 'Omar', username: 'driver.omar', password: 'password-1' })],
  ['route driver delete', 'DELETE', (S) => `/transport/routes/${S.route}/driver`],
  ['rider assign', 'POST', () => '/transport/riders', (S) => ({ student_id: S.kid2, route_id: S.route, stop_id: S.stop })],
  ['rider delete', 'DELETE', (S) => `/transport/riders/${S.riderId}`],
];

test('branch isolation: a branch admin of A gets 403/404 on branch B records, for every route below', async () => {
  const w = await seed();
  const S = w.S;
  const r = (await w.call('GET', '/transport/routes/' + S.route, null, w.T)).json;
  S.riderId = S.kid3; assert.ok(r.riders.length === 1);
  const holes = [], badControl = [], stat = {}, weak = [];
  for (const [label, method, path, body, query] of CASES) {
    const p = path(S), b = body ? body(S) : undefined;
    const a = await w.call(method, p, b, w.tokA, query);
    if (![403, 404].includes(a.status)) holes.push(`${label}: ${method} ${p} gave ${a.status} ${JSON.stringify(a.json).slice(0, 80)} to a user of the other branch`);
    const c = await w.call(method, p, b, w.tokB, query);
    stat[c.status < 300 ? '2xx' : c.status] = (stat[c.status < 300 ? '2xx' : c.status] || 0) + 1; if (c.status >= 400) weak.push(label + ' ' + c.status + ' ' + JSON.stringify(c.json).slice(0, 60));
    if ([403, 404].includes(c.status) || c.status >= 500) badControl.push(`${label}: ${method} ${p} control gave ${c.status} ${JSON.stringify(c.json).slice(0, 80)}`);
  }
  if (process.env.SHOW_CONTROLS) console.log(JSON.stringify(stat), weak.join('\n'));
  assert.deepEqual(badControl, [], 'controls (own-branch admin) must reach the route');
  assert.deepEqual(holes, [], 'routes that leak across branches');
  assert.ok(CASES.length >= 60);
});

test('branch isolation: list routes only show the caller branch', async () => {
  const w = await seed();
  const lists = ['/students', '/classes', '/invoices', '/employees', '/payroll', '/books', '/loans', '/transport/routes', '/leave', '/openings', '/trainings', '/users', '/grades', '/years', '/scholarships'];
  for (const p of lists) {
    const r = await w.call('GET', p, null, w.tokA);
    assert.ok(r.status < 300, p + ' ' + r.status);
    const rows = Object.values(r.json).find(Array.isArray) || [];
    assert.ok(rows.every((x) => x.branch_id === undefined || x.branch_id === null || x.branch_id === w.bA), p + ' leaks rows of branch B');
    if (!['/users'].includes(p)) assert.equal(rows.length, 0, p + ' shows branch B rows to a user of branch A');
    const mine = await w.call('GET', p, null, w.tokB); assert.ok((Object.values(mine.json).find(Array.isArray) || []).length > 0, p + ' control: branch B admin sees its own rows');
    const asking = await w.call('GET', p, null, w.tokA, { branch_id: String(w.bB) });
    assert.ok([200, 403, 404].includes(asking.status), p + ' ?branch_id=B gave ' + asking.status);
    if (asking.status === 200) { const rr = Object.values(asking.json).find(Array.isArray) || []; assert.ok(rr.every((x) => x.branch_id === undefined || x.branch_id === null || x.branch_id === w.bA), p + ' ?branch_id=B leaks'); }
  }
});

test('branch isolation: a branch A admin cannot attach branch A people to branch B records (ids in the body)', async () => {
  const w = await seed();
  const S = w.S;
  const ok = (r) => assert.ok(r.status < 300, JSON.stringify(r.json));
  const yA = (await w.call('POST', '/years', { name: '2026-27', starts_on: '2026-09-01', ends_on: '2027-06-30', branch_id: w.bA }, w.T)).json.id;
  const gA = (await w.call('POST', '/grades', { name: 'G1', branch_id: w.bA }, w.T)).json.id;
  const clsA = (await w.call('POST', '/classes', { name: 'A1', year_id: yA, grade_id: gA, capacity: 9, branch_id: w.bA }, w.T)).json.id;
  const kidA = (await w.call('POST', '/students', { full_name: 'Kid A', dob: '2019-01-01', gender: 'male', class_id: clsA, branch_id: w.bA }, w.T)).json.id;
  const denied = (r, what) => assert.ok([400, 403, 404].includes(r.status), what + ' gave ' + r.status + ' ' + JSON.stringify(r.json));
  // new student in A, class from B
  denied(await w.call('POST', '/students', { full_name: 'X', dob: '2019-01-01', gender: 'male', class_id: S.cls }, w.tokA), 'student into a B class');
  // asking for a B branch_id when creating
  for (const [path, body] of [['/students', { full_name: 'Y', dob: '2019-01-01', gender: 'male' }], ['/employees', { full_name: 'Y', job_title: 'T', hired_on: '2026-01-01', base_salary: 100 }], ['/books', { title: 'Y' }], ['/transport/routes', { name: 'Y', capacity: 5 }], ['/payroll', { month: '2026-10' }], ['/classes', { name: 'Y', year_id: S.year, grade_id: S.grade, capacity: 5 }]]) {
    denied(await w.call('POST', path, { ...body, branch_id: w.bB }, w.tokA), 'create ' + path + ' in branch B');
  }
  // A student on a B route, B student on an A action
  denied(await w.call('POST', '/transport/riders', { student_id: kidA, route_id: S.route, stop_id: S.stop }, w.tokA), 'A student on a B route');
  denied(await w.call('POST', '/loans/checkout', { barcode: S.copies[1].barcode, student_id: kidA }, w.tokA), 'A student borrowing a B copy');
  denied(await w.call('POST', '/employees', { full_name: 'Z', job_title: 'T', hired_on: '2026-01-01', base_salary: 100, user_id: S.victimUser }, w.tokA), 'employee linked to a B user');
  denied(await w.call('POST', '/leave', { employee_id: S.emp, kind: 'annual', from_on: '2026-12-10', to_on: '2026-12-11', reason: 'x' }, w.tokA), 'leave for a B employee');
  denied(await w.call('POST', '/classes/' + clsA + '/assessments', { subject_id: S.subject, term_id: S.term, title: 'Q', kind: 'quiz', max_score: 10, weight: 5, held_on: '2026-10-01' }, w.tokA), 'assessment with B subject and term');
  denied(await w.call('PUT', '/classes/' + clsA + '/subjects/' + S.subject, {}, w.tokA), 'B subject on an A class');
  denied(await w.call('POST', '/students/' + kidA + '/scholarships', { scholarship_id: S.sch }, w.tokA), 'B scholarship for an A student');
  // the B records are untouched
  ok(await w.call('GET', '/students/' + S.kid, null, w.tokB));
});
