'use strict';
// Record rules by role, inside one branch. Two teachers, two families, two students, one finance user.
// Every case names who attacks and who is the legitimate caller (control).
// Attack: must be 403 or 404. Control: must NOT be 403/404 and not 5xx, which proves the id and body are valid
// and the denial is the rule, not a bad request.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

const today = new Date().toISOString().slice(0, 10);
const plus = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

function mk() {
  const app = createApp(createSqlite(), { secret: 'test-secret-test-secret', setupKey: 'KEY' });
  return async (method, path, body, token, query) => app.handle({ method, path: '/api/v1' + path, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} });
}

async function seed() {
  const call = mk();
  const ok = (r, what) => { assert.ok(r.status < 300, what + ' -> ' + r.status + ' ' + JSON.stringify(r.json)); return r.json; };
  const T = ok(await call('POST', '/setup', { setup_key: 'KEY', name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'AAA', branch_name: 'Branch A' }), 'setup').token;
  const b = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const mkUser = async (role, username) => ok(await call('POST', '/users', { name: username, username, password: 'password-1', role, branch_id: b }, T), 'user ' + username).id;
  const login = async (u) => (await call('POST', '/login', { username: u, password: 'password-1' })).json.token;
  const S = { b };
  S.t1 = await mkUser('teacher', 'tch1'); S.t2 = await mkUser('teacher', 'tch2');
  await mkUser('branch_admin', 'adm'); await mkUser('finance', 'fin'); await mkUser('principal', 'prin');
  const tok = { adm: await login('adm'), t1: await login('tch1'), t2: await login('tch2'), fin: await login('fin'), prin: await login('prin') };
  S.year = ok(await call('POST', '/years', { name: '2026-27', starts_on: '2026-01-01', ends_on: '2027-12-31', branch_id: b }, T), 'year').id;
  await call('POST', '/years/' + S.year + '/current', {}, T);
  S.term = ok(await call('POST', '/years/' + S.year + '/terms', { name: 'T1', starts_on: '2026-01-01', ends_on: '2027-06-30' }, T), 'term').id;
  S.grade = ok(await call('POST', '/grades', { name: 'Grade 1', branch_id: b }, T), 'grade').id;
  S.subject = ok(await call('POST', '/subjects', { code: 'MATH', name: 'Math', branch_id: b }, T), 'subject').id;
  S.c1 = ok(await call('POST', '/classes', { name: 'C1', year_id: S.year, grade_id: S.grade, capacity: 20, homeroom_id: S.t1, branch_id: b }, T), 'c1').id;
  S.c2 = ok(await call('POST', '/classes', { name: 'C2', year_id: S.year, grade_id: S.grade, capacity: 20, homeroom_id: S.t2, branch_id: b }, T), 'c2').id;
  ok(await call('PUT', `/classes/${S.c1}/subjects/${S.subject}`, { teacher_id: S.t1 }, T), 'c1 subject');
  ok(await call('PUT', `/classes/${S.c2}/subjects/${S.subject}`, { teacher_id: S.t2 }, T), 'c2 subject');
  for (const [n, cls] of [[1, S.c1], [2, S.c2]]) {
    S['k' + n] = ok(await call('POST', '/students', { full_name: 'Pupil Number' + n, dob: '2019-01-01', gender: 'male', class_id: cls, branch_id: b }, T), 'kid' + n).id;
    ok(await call('POST', `/students/${S['k' + n]}/guardians`, { full_name: 'Family' + n, phone: '010000' + n, username: 'par' + n, password: 'password-1' }, T), 'guardian' + n);
    ok(await call('POST', `/students/${S['k' + n]}/login`, { username: 'stu' + n, password: 'password-1' }, T), 'student login' + n);
    tok['p' + n] = await login('par' + n); tok['s' + n] = await login('stu' + n);
    assert.ok(tok['p' + n] && tok['s' + n], 'logins for family ' + n);
  }
  tok.adm = tok.adm;
  // records of class 1 / pupil 1
  S.assess = ok(await call('POST', `/classes/${S.c1}/assessments`, { subject_id: S.subject, term_id: S.term, title: 'Quiz', kind: 'quiz', max_score: 10, weight: 20, held_on: '2026-10-01' }, tok.t1), 'assessment').id;
  ok(await call('PUT', `/assessments/${S.assess}/scores`, { scores: [{ student_id: S.k1, score: 7 }] }, tok.t1), 'score');
  ok(await call('PUT', `/classes/${S.c1}/attendance`, { day: today, marks: [{ student_id: S.k1, status: 'present' }] }, tok.t1), 'attendance');
  S.hw = ok(await call('POST', `/classes/${S.c1}/homework`, { subject_id: S.subject, title: 'Fractions', details: 'p5', due_on: plus(5) }, tok.t1), 'homework').id;
  ok(await call('POST', `/students/${S.k1}/behaviour`, { kind: 'praise', title: 'Kind', visible_to_parent: true }, tok.adm), 'behaviour');
  ok(await call('POST', `/students/${S.k1}/documents`, { kind: 'other', title: 'Passport', filename: 'p.pdf', mime: 'application/pdf', data: 'JVBERi0xLjQK' }, tok.adm), 'document');
  S.doc = (await call('GET', `/students/${S.k1}/documents`, null, tok.adm)).json.documents[0].id;
  S.plan = ok(await call('POST', '/fee-plans', { name: 'Tuition', year_id: S.year, grade_id: S.grade, amount: 1000, due_on: plus(30), branch_id: b }, T), 'plan').id;
  await call('POST', `/fee-plans/${S.plan}/generate`, {}, T);
  S.inv1 = (await call('GET', '/invoices', null, T, { student_id: String(S.k1) })).json.invoices[0].id;
  S.thread = ok(await call('POST', '/chat/threads', { student_id: S.k1, with_user_id: S.t1 }, tok.p1), 'thread').id;
  ok(await call('POST', `/chat/threads/${S.thread}/messages`, { body: 'Hello teacher' }, tok.p1), 'message');
  S.emp = ok(await call('POST', '/employees', { full_name: 'Mona', job_title: 'Clerk', hired_on: '2026-01-01', base_salary: 5000, branch_id: b }, T), 'employee').id;
  for (const [k, v] of Object.entries(S)) assert.ok(v !== undefined && v !== null, 'seed ' + k);
  return { call, T, tok, S };
}

// [label, method, path, body, attackers, control]
const same = (n) => `Pupil Number${n}`;
const CASES = [
  // teacher 2 against teacher 1's class and pupil
  ...[
    ['class read', 'GET', (S) => `/classes/${S.c1}`],
    ['class attendance read', 'GET', (S) => `/classes/${S.c1}/attendance`, null, { date: today }],
    ['class attendance write', 'PUT', (S) => `/classes/${S.c1}/attendance`, (S) => ({ day: today, marks: [{ student_id: S.k1, status: 'late' }] })],
    ['class assessments list', 'GET', (S) => `/classes/${S.c1}/assessments`],
    ['assessment create', 'POST', (S) => `/classes/${S.c1}/assessments`, (S) => ({ subject_id: S.subject, term_id: S.term, title: 'Q2', kind: 'quiz', max_score: 10, weight: 5, held_on: '2026-10-02' })],
    ['assessment read', 'GET', (S) => `/assessments/${S.assess}`],
    ['scores write', 'PUT', (S) => `/assessments/${S.assess}/scores`, (S) => ({ scores: [{ student_id: S.k1, score: 9 }] })],
    ['exam read', 'GET', (S) => `/assessments/${S.assess}/exam`],
    ['exam analysis', 'GET', (S) => `/assessments/${S.assess}/exam/analysis`],
    ['homework list', 'GET', (S) => `/classes/${S.c1}/homework`],
    ['homework create', 'POST', (S) => `/classes/${S.c1}/homework`, (S) => ({ subject_id: S.subject, title: 'More', due_on: plus(6) })],
    ['homework status', 'PUT', (S) => `/homework/${S.hw}/status`, () => ({ status: 'closed' })],
    ['homework submissions', 'GET', (S) => `/homework/${S.hw}/submissions`],
    ['pupil read', 'GET', (S) => `/students/${S.k1}`],
    ['pupil attendance', 'GET', (S) => `/students/${S.k1}/attendance`],
    ['pupil report', 'GET', (S) => `/students/${S.k1}/report`],
    ['pupil report comment', 'PUT', (S) => `/students/${S.k1}/report/comment`, (S) => ({ kind: 'teacher', term_id: S.term, body: 'Good' })],
    ['pupil behaviour read', 'GET', (S) => `/students/${S.k1}/behaviour`],
    ['pupil behaviour add', 'POST', (S) => `/students/${S.k1}/behaviour`, () => ({ kind: 'concern', title: 'Late' })],
  ].map((c) => [c[0], c[1], c[2], c[3], c[4], ['t2'], 't1']),
  // parent 2 against family 1
  ...[
    ['pupil read', 'GET', (S) => `/students/${S.k1}`],
    ['pupil attendance', 'GET', (S) => `/students/${S.k1}/attendance`],
    ['pupil grades report', 'GET', (S) => `/students/${S.k1}/report`],
    ['pupil behaviour', 'GET', (S) => `/students/${S.k1}/behaviour`],
    ['chat thread read', 'GET', (S) => `/chat/threads/${S.thread}`],
    ['chat thread post', 'POST', (S) => `/chat/threads/${S.thread}/messages`, () => ({ body: 'Hi there' })],
    ['chat thread poll', 'GET', (S) => `/chat/threads/${S.thread}/poll`],
    ['chat thread mark read', 'POST', (S) => `/chat/threads/${S.thread}/read`, () => ({})],
    ['chat start about another child', 'POST', () => '/chat/threads', (S) => ({ student_id: S.k1, with_user_id: S.t1 })],
  ].map((c) => [c[0], c[1], c[2], c[3], c[4], ['p2'], 'p1']),
  // student 2 against pupil 1
  ...[
    ['pupil read', 'GET', (S) => `/students/${S.k1}`],
    ['pupil attendance', 'GET', (S) => `/students/${S.k1}/attendance`],
    ['pupil report', 'GET', (S) => `/students/${S.k1}/report`],
    ['pupil behaviour', 'GET', (S) => `/students/${S.k1}/behaviour`],
    ['hand in homework of another class', 'POST', (S) => `/my/homework/${S.hw}/submit`, () => ({ body: 'my answer' })],
  ].map((c) => [c[0], c[1], c[2], c[3], c[4], ['s2'], 's1']),
  ['student cannot read class submissions', 'GET', (S) => `/homework/${S.hw}/submissions`, null, ['s1', 's2', 'p1', 'p2'], 't1'],
  // parent and student of the other family against staff-only data (the controls are the school office)
  ...[
    ['pupil documents list', 'GET', (S) => `/students/${S.k1}/documents`],
    ['pupil document open', 'GET', (S) => `/students/${S.k1}/documents/${S.doc}`],
    ['invoice read', 'GET', (S) => `/invoices/${S.inv1}`],
    ['invoice payment', 'POST', (S) => `/invoices/${S.inv1}/payments`, () => ({ amount: 10, method: 'cash' })],
    ['pupil fields', 'GET', (S) => `/students/${S.k1}/fields`],
    ['pupil scholarships', 'GET', (S) => `/students/${S.k1}/scholarships`],
    ['pupil update', 'PATCH', (S) => `/students/${S.k1}`, () => ({ full_name: 'Pupil Number1', dob: '2019-01-01', gender: 'male' })],
    ['scores write', 'PUT', (S) => `/assessments/${S.assess}/scores`, (S) => ({ scores: [{ student_id: S.k1, score: 1 }] })],
    ['employees list', 'GET', () => '/employees'],
    ['employee update', 'PATCH', (S) => `/employees/${S.emp}`, () => ({ job_title: 'Boss' })],
    ['payroll list', 'GET', () => '/payroll'],
    ['users list', 'GET', () => '/users'],
    ['invoices list', 'GET', () => '/invoices'],
  ].map((c) => [c[0], c[1], c[2], c[3], c[4], ['p2', 's2', 'p1', 's1'], 'adm']),
  // teacher against school-office data (control: admin)
  ...[
    ['invoice read', 'GET', (S) => `/invoices/${S.inv1}`],
    ['invoices list', 'GET', () => '/invoices'],
    ['employees list', 'GET', () => '/employees'],
    ['employee update', 'PATCH', (S) => `/employees/${S.emp}`, () => ({ job_title: 'Boss' })],
    ['payroll list', 'GET', () => '/payroll'],
    ['pupil update', 'PATCH', (S) => `/students/${S.k1}`, () => ({ full_name: 'Pupil Number1', dob: '2019-01-01', gender: 'male' })],
    ['pupil documents', 'GET', (S) => `/students/${S.k1}/documents`],
    ['users list', 'GET', () => '/users'],
  ].map((c) => [c[0], c[1], c[2], c[3], c[4], ['t1', 't2'], 'adm']),
  // finance: can read and write fees, cannot write HR, grades or student records
  ...[
    ['employee create', 'POST', () => '/employees', (S) => ({ full_name: 'New', job_title: 'T', hired_on: '2026-01-01', base_salary: 100, branch_id: S.b })],
    ['employee update', 'PATCH', (S) => `/employees/${S.emp}`, () => ({ job_title: 'Boss' })],
    ['payroll create', 'POST', () => '/payroll', (S) => ({ month: '2026-10', branch_id: S.b })],
    ['employees list', 'GET', () => '/employees'],
    ['scores write', 'PUT', (S) => `/assessments/${S.assess}/scores`, (S) => ({ scores: [{ student_id: S.k1, score: 2 }] })],
    ['assessment create', 'POST', (S) => `/classes/${S.c1}/assessments`, (S) => ({ subject_id: S.subject, term_id: S.term, title: 'Q3', kind: 'quiz', max_score: 10, weight: 5, held_on: '2026-10-03' })],
    ['pupil update', 'PATCH', (S) => `/students/${S.k1}`, () => ({ full_name: 'Pupil Number1', dob: '2019-01-01', gender: 'male' })],
    ['class attendance write', 'PUT', (S) => `/classes/${S.c1}/attendance`, (S) => ({ day: today, marks: [{ student_id: S.k1, status: 'late' }] })],
    ['user create', 'POST', () => '/users', (S) => ({ name: 'x', username: 'xx.yy', password: 'password-1', role: 'teacher', branch_id: S.b })],
    ['pupil documents upload', 'POST', (S) => `/students/${S.k1}/documents`, () => ({ kind: 'other', title: 'x', filename: 'x.pdf', mime: 'application/pdf', data: 'JVBERi0xLjQK' })],
  ].map((c) => [c[0], c[1], c[2], c[3], c[4], ['fin'], 'adm']),
];

async function run(w, cases) {
  const holes = [], badControl = [];
  let n = 0;
  for (const [label, method, path, body, query, attackers, ctl] of cases.map((c) => [c[0], c[1], c[2], c[3], c[4], c[5], c[6]])) {
    const p = path(w.S), b = body ? body(w.S) : undefined;
    for (const who of attackers) {
      const r = await w.call(method, p, b, w.tok[who], query); n++;
      if (![403, 404].includes(r.status)) holes.push(`${who} ${label}: ${method} ${p} gave ${r.status} ${JSON.stringify(r.json).slice(0, 80)}`);
    }
    const c = await w.call(method, p, b, w.tok[ctl], query);
    if ([403, 404].includes(c.status) || c.status >= 500) badControl.push(`${ctl} ${label}: ${method} ${p} control gave ${c.status} ${JSON.stringify(c.json).slice(0, 80)}`);
  }
  return { holes, badControl, n };
}

test('roles: teacher, parent, student and finance only reach what their rules allow', async () => {
  const w = await seed();
  // cases carry query at index 4 only for teacher cases; normalise to the 7-field shape
  const cases = CASES.map((c) => (Array.isArray(c[4]) ? [c[0], c[1], c[2], c[3], undefined, c[4], c[5]] : c));
  const { holes, badControl, n } = await run(w, cases);
  assert.deepEqual(badControl, [], 'controls must reach the route');
  assert.deepEqual(holes, [], 'role rules that leak');
  assert.ok(n >= 100, 'attack count ' + n);
  if (process.env.SHOW_CONTROLS) console.log('attacks', n, 'cases', cases.length);
});

test('roles: portal pages of one family never show another family', async () => {
  const w = await seed();
  const pages = ['/portal', '/my/wallet', '/my/health', '/my/library', '/my/transport', '/my/events', '/my/exams', '/my/homework', '/my/card', '/my/alerts', '/my/timetable'];
  for (const who of ['p2', 's2']) {
    for (const p of pages) {
      const r = await w.call('GET', p, null, w.tok[who]);
      assert.ok(r.status < 500, who + ' ' + p + ' ' + r.status);
      const text = JSON.stringify(r.json);
      assert.ok(!text.includes(same(1)), `${who} ${p} shows pupil 1`);
      assert.ok(!text.includes('Fractions'), `${who} ${p} shows class 1 homework`);
      assert.ok(!text.includes('Passport'), `${who} ${p} shows documents`);
    }
  }
  // controls: the right family does see its own child
  const own = JSON.stringify((await w.call('GET', '/portal', null, w.tok.p1)).json);
  assert.ok(own.includes(same(1)) && !own.includes(same(2)), 'family 1 sees pupil 1 only');
  const hw = JSON.stringify((await w.call('GET', '/my/homework', null, w.tok.s1)).json);
  assert.ok(hw.includes('Fractions'), 'student 1 sees the homework');
  // a parent cannot use the student-only pages, a student cannot use the parent-only ones
  assert.equal((await w.call('GET', '/my/homework', null, w.tok.p1)).status, 403);
  assert.equal((await w.call('POST', `/my/homework/${w.S.hw}/submit`, { body: 'x' }, w.tok.p1)).status, 403);
});

test('roles: lists only show a teacher their own classes and pupils', async () => {
  const w = await seed();
  const cls = (await w.call('GET', '/classes', null, w.tok.t2)).json.classes.map((c) => c.id);
  assert.deepEqual(cls, [w.S.c2]);
  const kids = (await w.call('GET', '/students', null, w.tok.t2)).json;
  const list = Object.values(kids).find(Array.isArray) || [];
  assert.ok(list.length >= 1 && list.every((s) => s.id === w.S.k2), 'teacher 2 sees pupil 2 only: ' + JSON.stringify(list.map((s) => s.id)));
  const par = (await w.call('GET', '/students', null, w.tok.p2));
  assert.ok(par.status === 403 || !JSON.stringify(par.json).includes(same(1)), 'parent list does not show pupil 1');
});
