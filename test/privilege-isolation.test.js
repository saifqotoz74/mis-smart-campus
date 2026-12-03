'use strict';
// Privileges and integrity rules: principal and executive limits, exam integrity, homework and LMS grading,
// admissions, exports, sessions and bus drivers. Attack: 403/404 (401 for tokens that are not user sessions).
// Control: the legitimate caller must not be 403/404 or 5xx, so the denial is the rule and not a bad id.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

const iso = (d) => d.toISOString().slice(0, 10);
const plus = (n) => iso(new Date(Date.now() + n * 864e5));

function mk() {
  const app = createApp(createSqlite(), { secret: 'test-secret-test-secret', setupKey: 'KEY' });
  return async (method, p, body, token, query) => app.handle({ method, path: '/api/v1' + p, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} });
}
const denied = (r) => [403, 404].includes(r.status);

async function seed() {
  const call = mk();
  const ok = (r, what) => { assert.ok(r.status < 300, what + ' -> ' + r.status + ' ' + JSON.stringify(r.json)); return r.json; };
  const T = ok(await call('POST', '/setup', { setup_key: 'KEY', name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'AAA', branch_name: 'Branch A' }), 'setup').token;
  const bA = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const bB = ok(await call('POST', '/branches', { code: 'BBB', name: 'Branch B' }, T), 'branch B').id;
  const mkUser = async (role, branch, username) => ok(await call('POST', '/users', { name: username, username, password: 'password-1', role, branch_id: branch }, T), 'user ' + username).id;
  const login = async (u) => (await call('POST', '/login', { username: u, password: 'password-1' })).json.token;
  const S = { bA, bB };
  const tok = {};
  for (const [k, role, br] of [['aA', 'branch_admin', bA], ['aB', 'branch_admin', bB], ['prA', 'principal', bA], ['prB', 'principal', bB], ['tA', 'teacher', bA], ['tB', 'teacher', bB], ['tB2', 'teacher', bB], ['fB', 'finance', bB]]) {
    const id = await mkUser(role, br, 'u_' + k); S['id_' + k] = id; tok[k] = await login('u_' + k);
  }
  ok(await call('POST', '/users', { name: 'exec', username: 'u_ex', password: 'password-1', role: 'executive' }, T), 'executive'); tok.ex = await login('u_ex');
  tok.T = T;
  S.year = ok(await call('POST', '/years', { name: '2026-27', starts_on: '2026-01-01', ends_on: '2027-12-31', branch_id: bB }, T), 'year').id;
  await call('POST', `/years/${S.year}/current`, {}, T);
  S.term = ok(await call('POST', `/years/${S.year}/terms`, { name: 'T1', starts_on: '2026-01-01', ends_on: '2027-06-30' }, T), 'term').id;
  S.grade = ok(await call('POST', '/grades', { name: 'Grade 1', branch_id: bB }, T), 'grade').id;
  S.subject = ok(await call('POST', '/subjects', { code: 'MATH', name: 'Math', branch_id: bB }, T), 'subject').id;
  S.c1 = ok(await call('POST', '/classes', { name: 'C1', year_id: S.year, grade_id: S.grade, capacity: 20, homeroom_id: S.id_tB, branch_id: bB }, T), 'c1').id;
  S.c2 = ok(await call('POST', '/classes', { name: 'C2', year_id: S.year, grade_id: S.grade, capacity: 20, homeroom_id: S.id_tB2, branch_id: bB }, T), 'c2').id;
  ok(await call('PUT', `/classes/${S.c1}/subjects/${S.subject}`, { teacher_id: S.id_tB }, T), 'c1 subject');
  ok(await call('PUT', `/classes/${S.c2}/subjects/${S.subject}`, { teacher_id: S.id_tB2 }, T), 'c2 subject');
  // students: s1, s3, s4 in class 1, s2 in class 2. Each has a login. Parent for s1.
  for (const [n, cls] of [[1, S.c1], [2, S.c2], [3, S.c1], [4, S.c1]]) {
    S['k' + n] = ok(await call('POST', '/students', { full_name: 'Pupil Number' + n, dob: '2019-01-01', gender: 'male', class_id: cls, branch_id: bB }, T), 'kid' + n).id;
    ok(await call('POST', `/students/${S['k' + n]}/login`, { username: 'stu' + n, password: 'password-1' }, T), 'login' + n);
    tok['s' + n] = await login('stu' + n);
  }
  ok(await call('POST', `/students/${S.k1}/guardians`, { full_name: 'Fam1', phone: '0101', username: 'par1', password: 'password-1' }, T), 'guardian');
  tok.p1 = await login('par1');
  const yA = ok(await call('POST', '/years', { name: '2026-27', starts_on: '2026-01-01', ends_on: '2027-12-31', branch_id: bA }, T), 'yearA').id;
  S.gradeA = ok(await call('POST', '/grades', { name: 'G1', branch_id: bA }, T), 'gradeA').id; S.yearA = yA;
  // records used by the principal and executive tests
  S.assess = ok(await call('POST', `/classes/${S.c1}/assessments`, { subject_id: S.subject, term_id: S.term, title: 'Quiz', kind: 'quiz', max_score: 10, weight: 20, held_on: '2026-10-01' }, tok.tB), 'assessment').id;
  ok(await call('PUT', `/assessments/${S.assess}/scores`, { scores: [{ student_id: S.k1, score: 5 }] }, tok.tB), 'score');
  S.plan = ok(await call('POST', '/lesson-plans', { class_id: S.c1, subject_id: S.subject, week_of: plus(7), topic: 'Halves' }, tok.tB), 'plan').id;
  ok(await call('POST', `/lesson-plans/${S.plan}/submit`, {}, tok.tB), 'plan submit');
  ok(await call('POST', '/fee-plans', { name: 'Tuition', year_id: S.year, grade_id: S.grade, amount: 1000, due_on: plus(30), branch_id: bB }, T), 'fee plan');
  const fp = (await call('GET', '/fee-plans', null, T, { branch_id: String(bB) })).json;
  await call('POST', `/fee-plans/${(Object.values(fp).find(Array.isArray))[0].id}/generate`, {}, T);
  S.inv = (await call('GET', '/invoices', null, T, { student_id: String(S.k1) })).json.invoices[0].id;
  S.emp = ok(await call('POST', '/employees', { full_name: 'Mona', job_title: 'Clerk', hired_on: '2026-01-01', base_salary: 5000, branch_id: bB }, T), 'employee').id;
  S.leave = ok(await call('POST', '/leave', { employee_id: S.emp, kind: 'annual', from_on: plus(20), to_on: plus(22), reason: 'trip' }, T), 'leave').id;
  ok(await call('POST', '/cafeteria/menu', { name: 'Sandwich', price: 15, category: 'food', branch_id: bB }, T), 'menu');
  // applications: one by the office, one online
  S.app = ok(await call('POST', '/applications', { year_id: S.year, grade_id: S.grade, applicant_name: 'Applicant One', dob: '2020-02-02', gender: 'female', guardian_name: 'G One', guardian_phone: '01000000001', branch_id: bB }, T), 'application').id;
  ok(await call('POST', '/public/apply', { branch_id: bB, grade_id: S.grade, applicant_name: 'Applicant Two', dob: '2020-03-03', gender: 'male', guardian_name: 'G Two', guardian_phone: '01000000002' }), 'public apply');
  // exams
  const q = async (t) => ok(await call('POST', '/questions', { subject_id: S.subject, text: t, options: ['one', 'two', 'three'], correct_index: 1, points: 2 }, tok.tB), 'question').id;
  S.q1 = await q('Pick two'); S.q2 = await q('Pick two again');
  S.exam = ok(await call('POST', `/classes/${S.c1}/assessments`, { subject_id: S.subject, term_id: S.term, title: 'Midterm', kind: 'midterm', max_score: 20, weight: 30, held_on: plus(1) }, tok.tB), 'exam assessment').id;
  ok(await call('PUT', `/assessments/${S.exam}/exam`, { question_ids: [S.q1, S.q2] }, tok.tB), 'paper');
  // homework with one hand-in by student 1
  S.hw = ok(await call('POST', `/classes/${S.c1}/homework`, { subject_id: S.subject, title: 'Fractions', details: 'p5', due_on: plus(5) }, tok.tB), 'homework').id;
  ok(await call('POST', `/my/homework/${S.hw}/submit`, { body: 'my answer' }, tok.s1), 'hand in');
  // LMS written quiz with one attempt by student 1
  S.course = ok(await call('POST', '/lms/courses', { class_id: S.c1, subject_id: S.subject, title: 'Fractions', description: 'x' }, tok.tB), 'course').id;
  ok(await call('POST', `/lms/courses/${S.course}/lessons`, { title: 'Intro', body: 'Halves' }, tok.tB), 'lesson');
  ok(await call('PUT', `/lms/courses/${S.course}`, { status: 'published' }, tok.tB), 'publish');
  S.quiz = ok(await call('POST', `/lms/courses/${S.course}/quizzes`, { title: 'Quiz', questions: [{ text: 'Explain halves', kind: 'written', points: 5, model_answer: 'two equal parts' }] }, tok.tB), 'quiz').id;
  const qz = (await call('GET', `/lms/quizzes/${S.quiz}`, null, tok.tB)).json;
  S.lq = ((qz.quiz && qz.quiz.questions) || qz.questions || [])[0].id;
  const run = ok(await call('POST', `/lms/quizzes/${S.quiz}/start`, {}, tok.s1), 'quiz start');
  ok(await call('POST', `/lms/quizzes/${S.quiz}/attempt`, { run_id: run.run_id, answers: { [S.lq]: 'Two equal parts' } }, tok.s1), 'quiz attempt');
  const g = (await call('GET', `/lms/quizzes/${S.quiz}/grading`, null, tok.tB)).json;
  S.attempt = g.answers[0].attempt_id;
  // bus: two routes, one driver each
  S.r1 = ok(await call('POST', '/transport/routes', { name: 'North', plate: 'N 1', capacity: 10, branch_id: bB }, T), 'route1').id;
  S.r2 = ok(await call('POST', '/transport/routes', { name: 'South', plate: 'S 1', capacity: 10, branch_id: bB }, T), 'route2').id;
  S.st1 = ok(await call('POST', `/transport/routes/${S.r1}/stops`, { name: 'Gate', seq: 1, pickup_time: '07:00' }, T), 'stop1').id;
  S.st2 = ok(await call('POST', `/transport/routes/${S.r2}/stops`, { name: 'Mall', seq: 1, pickup_time: '07:05' }, T), 'stop2').id;
  ok(await call('POST', '/transport/riders', { student_id: S.k1, route_id: S.r1, stop_id: S.st1 }, T), 'rider1');
  ok(await call('POST', '/transport/riders', { student_id: S.k2, route_id: S.r2, stop_id: S.st2 }, T), 'rider2');
  ok(await call('POST', `/transport/routes/${S.r1}/driver`, { name: 'Omar', username: 'drv.one', password: 'password-1' }, T), 'driver1');
  ok(await call('POST', `/transport/routes/${S.r2}/driver`, { name: 'Sami', username: 'drv.two', password: 'password-1' }, T), 'driver2');
  tok.d1 = ok(await call('POST', '/driver/login', { username: 'drv.one', password: 'password-1' }), 'driver login 1').token;
  tok.d2 = ok(await call('POST', '/driver/login', { username: 'drv.two', password: 'password-1' }), 'driver login 2').token;
  for (const [k, v] of Object.entries(S)) assert.ok(v !== undefined && v !== null, 'seed ' + k);
  return { call, T, tok, S };
}

// ---------- 1. principal and executive ----------
function routeTable() {
  const out = [];
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'lib'))) {
    if (!f.endsWith('.js')) continue;
    const src = fs.readFileSync(path.join(__dirname, '..', 'lib', f), 'utf8');
    for (const m of src.matchAll(/route\('([A-Z]+)', '([^']+)', ('[^']*'|null)/g)) out.push({ method: m[1], path: m[2], perm: m[3] });
  }
  return out;
}
// own-account routes that every signed-in user may call on themselves
const OWN = /^\/(logout|login|password|session|sessions|mfa|devices|driver|public|notifications|my\/alerts)/;

test('principal and executive: no write route lets them change school data (every mutating route, blank body)', async () => {
  const w = await seed();
  const routes = routeTable().filter((r) => r.method !== 'GET' && !OWN.test(r.path));
  assert.ok(routes.length > 150, 'route table found ' + routes.length);
  const holes = [];
  for (const who of ['prB', 'prA', 'ex']) {
    for (const r of routes) {
      const res = await w.call(r.method, r.path.replace(/:[a-z]+/g, '1'), {}, w.tok[who]);
      // a plain principal may only review lesson plans; nothing else may get past the role check
      // routes that decide inside the handler are tested below with valid bodies; a 409 on plan delete means nothing was deleted
      if (/^\/(approvals|students\/:id\/report\/comment)$/.test(r.path) || (who !== 'ex' && r.path === '/lesson-plans/:id/review')) continue;
      if (!denied(res) && !(r.method === 'DELETE' && r.path === '/lesson-plans/:id' && res.status === 409)) holes.push(`${who} ${r.method} ${r.path} gave ${res.status} ${JSON.stringify(res.json).slice(0, 60)}`);
    }
  }
  // 'auth' routes decide inside the handler, so also try them with a valid body
  const authKinds = [['/approvals', { kind: 'grade_change', assessment_id: w.S.assess, student_id: w.S.k1, new_score: 7, reason: 'x' }], ['/approvals', { kind: 'refund', invoice_id: w.S.inv, amount: 10, reason: 'x' }]];
  for (const who of ['prB', 'ex']) for (const [p, b] of authKinds) { const res = await w.call('POST', p, b, w.tok[who]); if (!denied(res)) holes.push(`${who} POST ${p} ${b.kind} gave ${res.status}`); }
  const cm = (who, kind) => w.call('PUT', `/students/${w.S.k1}/report/comment`, { kind, term_id: w.S.term, body: 'note' }, w.tok[who]);
  for (const kind of ['teacher', 'principal']) { const r = await cm('ex', kind); if (!denied(r)) holes.push('ex report comment ' + kind + ' gave ' + r.status); const r2 = await cm('prA', kind); if (!denied(r2)) holes.push('prA report comment ' + kind + ' gave ' + r2.status); }
  assert.equal((await cm('prB', 'principal')).status, 200, 'control: the principal writes the principal comment');
  assert.deepEqual(holes, [], 'mutating routes open to principal or executive');
});

test('principal and executive: real records cannot be changed, and a principal of A cannot touch branch B', async () => {
  const w = await seed();
  const S = w.S;
  const writes = [
    ['student update', 'PATCH', `/students/${S.k1}`, { full_name: 'Pupil Number1', dob: '2019-01-01', gender: 'male' }],
    ['scores', 'PUT', `/assessments/${S.assess}/scores`, { scores: [{ student_id: S.k1, score: 1 }] }],
    ['payment', 'POST', `/invoices/${S.inv}/payments`, { amount: 50, method: 'cash' }],
    ['discount', 'POST', `/invoices/${S.inv}/discount`, { amount: 10 }],
    ['employee', 'PATCH', `/employees/${S.emp}`, { job_title: 'Boss' }],
    ['leave decision', 'POST', `/leave/${S.leave}/decide`, { status: 'approved' }],
    ['attendance', 'PUT', `/classes/${S.c1}/attendance`, { day: iso(new Date()), marks: [{ student_id: S.k1, status: 'absent' }] }],
    ['homework', 'PUT', `/homework/${S.hw}/submissions/${S.k1}`, { score: 5, feedback: 'x' }],
    ['application decision', 'POST', `/applications/${S.app}/status`, { status: 'review' }],
    ['user update', 'PATCH', `/users/${S.id_tB}`, { name: 'Renamed' }],
    ['cafeteria top-up', 'POST', '/cafeteria/topup', { student_id: S.k1, amount: 10 }],
    ['smart id', 'POST', '/smartid/issue', { student_id: S.k1 }],
    ['create student', 'POST', '/students', { full_name: 'New', dob: '2019-01-01', gender: 'male', branch_id: S.bB }],
  ];
  const holes = [];
  for (const [label, m, p, b] of writes) {
    for (const who of ['prB', 'ex', 'prA']) { const r = await w.call(m, p, b, w.tok[who]); if (!denied(r)) holes.push(`${who} ${label} gave ${r.status}`); }
    const c = await w.call(m, p, b, w.tok.aB);
    assert.ok(!denied(c) && c.status < 500, `control (branch admin) ${label} gave ${c.status} ${JSON.stringify(c.json).slice(0, 80)}`);
  }
  assert.deepEqual(holes, []);
  // principal reads stay inside the branch; the executive reads across branches
  for (const p of [`/students/${S.k1}`, `/invoices/${S.inv}`, `/classes/${S.c1}`, `/assessments/${S.assess}`, `/applications/${S.app}`]) {
    assert.ok(denied(await w.call('GET', p, null, w.tok.prA)), 'principal of A reads ' + p);
    assert.ok((await w.call('GET', p, null, w.tok.prB)).status < 300, 'principal of B control ' + p);
    assert.ok((await w.call('GET', p, null, w.tok.ex)).status < 300, 'executive reads ' + p);
  }
  // what a principal may do: review a submitted lesson plan in its own branch only
  assert.ok(denied(await w.call('POST', `/lesson-plans/${S.plan}/review`, { decision: 'approved' }, w.tok.prA)));
  assert.ok(denied(await w.call('POST', `/lesson-plans/${S.plan}/review`, { decision: 'approved' }, w.tok.ex)));
  assert.equal((await w.call('POST', `/lesson-plans/${S.plan}/review`, { decision: 'approved' }, w.tok.prB)).status, 200);
});

// ---------- 2. exam integrity ----------
test('exams: a student cannot read the paper early, see another attempt, submit for someone else or submit after close', async () => {
  const w = await seed();
  const S = w.S, tok = w.tok;
  const A = S.exam;
  // draft: closed to every student, the question bank and staff pages are closed to students
  for (const who of ['s1', 's2']) {
    assert.ok(denied(await w.call('GET', `/my/exams/${A}`, null, tok[who])), who + ' reads a draft paper');
    assert.ok(denied(await w.call('POST', `/my/exams/${A}/submit`, { answers: {} }, tok[who])), who + ' submits a draft');
    assert.ok(!JSON.stringify((await w.call('GET', '/my/exams', null, tok[who])).json).includes('Midterm'), who + ' sees a draft in the list');
    assert.ok(denied(await w.call('GET', '/questions', null, tok[who])), who + ' reads the question bank');
    assert.ok(denied(await w.call('GET', `/assessments/${A}/exam`, null, tok[who])), who + ' reads the staff paper');
    assert.ok(denied(await w.call('GET', `/assessments/${A}/exam/analysis`, null, tok[who])), who + ' reads the analysis');
  }
  assert.ok(denied(await w.call('GET', '/questions', null, tok.p1)), 'parent reads the question bank');
  assert.equal((await w.call('GET', `/assessments/${A}/exam`, null, tok.tB)).status, 200, 'control: the teacher reads the paper');
  // another teacher cannot open or edit it
  assert.ok(denied(await w.call('POST', `/assessments/${A}/exam/status`, { status: 'open' }, tok.tB2)));
  assert.ok(denied(await w.call('PUT', `/assessments/${A}/exam`, { question_ids: [S.q1] }, tok.tB2)));
  assert.equal((await w.call('POST', `/assessments/${A}/exam/status`, { status: 'open' }, tok.tB)).status, 200);
  // open: a pupil of another class is shut out, the paper has no answers in it
  assert.ok(denied(await w.call('GET', `/my/exams/${A}`, null, tok.s2)), 'other class reads');
  assert.ok(denied(await w.call('POST', `/my/exams/${A}/submit`, { answers: { [S.q1]: 1 } }, tok.s2)), 'other class submits');
  assert.ok(denied(await w.call('GET', `/assessments/${A}/exam`, null, tok.s1)));
  const paper = await w.call('GET', `/my/exams/${A}`, null, tok.s1);
  assert.equal(paper.status, 200);
  assert.ok(paper.json.questions.length === 2 && !JSON.stringify(paper.json).includes('correct'), 'the student paper carries no answers');
  // parents cannot take it
  assert.ok(denied(await w.call('POST', `/my/exams/${A}/submit`, { answers: { [S.q1]: 1 } }, tok.p1)) || (await w.call('POST', `/my/exams/${A}/submit`, { answers: { [S.q1]: 1 } }, tok.p1)).status === 403);
  // student 3 names student 1 in the body: the attempt is student 3's and student 1 can still submit
  const sneaky = await w.call('POST', `/my/exams/${A}/submit`, { answers: { [S.q1]: 0, [S.q2]: 0 }, student_id: S.k1 }, tok.s3);
  assert.equal(sneaky.status, 200);
  assert.equal((await w.call('GET', `/my/exams/${A}`, null, tok.s1)).json.submitted, false, 'student 1 was not marked as submitted by student 3');
  assert.equal((await w.call('GET', `/my/exams/${A}`, null, tok.s3)).json.submitted, true);
  const own = await w.call('POST', `/my/exams/${A}/submit`, { answers: { [S.q1]: 1, [S.q2]: 1 } }, tok.s1);
  assert.equal(own.status, 200); assert.equal(own.json.points, 4, 'student 1 scored their own answers, not student 3 answers');
  // no second try, and one result per student
  assert.equal((await w.call('POST', `/my/exams/${A}/submit`, { answers: { [S.q1]: 1, [S.q2]: 1 } }, tok.s1)).status, 409);
  assert.equal((await w.call('GET', `/my/exams/${A}`, null, tok.s3)).json.result.points, 0, 'student 3 keeps their own mark');
  // closed: no late submission and no reopening by a student
  assert.ok(denied(await w.call('POST', `/assessments/${A}/exam/status`, { status: 'closed' }, tok.s4)));
  assert.equal((await w.call('POST', `/assessments/${A}/exam/status`, { status: 'closed' }, tok.tB)).status, 200);
  assert.ok(denied(await w.call('POST', `/my/exams/${A}/submit`, { answers: { [S.q1]: 1, [S.q2]: 1 } }, tok.s4)), 'late submission');
  assert.ok(denied(await w.call('GET', `/my/exams/${A}`, null, tok.s4)), 'late read');
  assert.ok(denied(await w.call('POST', `/assessments/${A}/exam/status`, { status: 'open' }, tok.s4)), 'student reopens');
  assert.equal((await w.call('POST', `/assessments/${A}/exam/status`, { status: 'open' }, tok.tB)).status, 409, 'a closed exam stays closed');
});

// ---------- 3. homework and LMS grading ----------
test('grading: students and parents cannot grade, a teacher cannot grade another teacher class, rubric and written marks follow the same rule', async () => {
  const w = await seed();
  const S = w.S, tok = w.tok;
  const hwGrade = (who) => w.call('PUT', `/homework/${S.hw}/submissions/${S.k1}`, { score: 9, feedback: 'ok' }, tok[who]);
  for (const who of ['s1', 's3', 'p1', 'tB2', 'fB', 'prB', 'ex', 'aA', 'tA']) assert.ok(denied(await hwGrade(who)), who + ' grades homework');
  for (const who of ['s1', 'p1', 'tB2', 'aA']) {
    assert.ok(denied(await w.call('PUT', `/homework/${S.hw}/rubric`, { rubric: 'x', max_score: 10 }, tok[who])), who + ' sets a rubric');
    assert.ok(denied(await w.call('PUT', `/homework/${S.hw}/status`, { status: 'closed' }, tok[who])), who + ' closes homework');
    assert.ok(denied(await w.call('GET', `/homework/${S.hw}/submissions`, null, tok[who])), who + ' lists submissions');
  }
  for (const who of ['s1', 's3', 'p1', 'tB2', 'aA', 'tA', 'fB']) {
    assert.ok(denied(await w.call('PUT', `/lms/attempts/${S.attempt}/written/${S.lq}`, { score: 5, feedback: 'x' }, tok[who])), who + ' marks a written answer');
    assert.ok(denied(await w.call('GET', `/lms/quizzes/${S.quiz}/grading`, null, tok[who])), who + ' reads the marking page');
  }
  // controls: the class teacher can do all of it
  assert.equal((await hwGrade('tB')).status, 200);
  assert.equal((await w.call('PUT', `/homework/${S.hw}/rubric`, { rubric: 'Clear working', max_score: 10 }, tok.tB)).status, 200);
  assert.equal((await w.call('GET', `/homework/${S.hw}/submissions`, null, tok.tB)).status, 200);
  assert.equal((await w.call('PUT', `/lms/attempts/${S.attempt}/written/${S.lq}`, { score: 4, feedback: 'good' }, tok.tB)).status, 200);
  // after a mark is given the student cannot change the work or the mark
  assert.equal((await w.call('POST', `/my/homework/${S.hw}/submit`, { body: 'new answer' }, tok.s1)).status, 409);
  assert.ok(denied(await hwGrade('s1')));
  // a student cannot hand in as another student or for a class they are not in
  assert.ok(denied(await w.call('POST', `/my/homework/${S.hw}/submit`, { body: 'x', student_id: S.k1 }, tok.s2)));
  const mine = await w.call('GET', `/homework/${S.hw}/submissions/${S.k1}/file`, null, tok.s3);
  assert.ok(denied(mine), 'student 3 opens the file of student 1');
});

// ---------- 4. admissions ----------
test('admissions: parents, students and other branches cannot read or change an application, the public status check needs the right phone', async () => {
  const w = await seed();
  const S = w.S, tok = w.tok;
  for (const who of ['p1', 's1', 'tB', 'tB2', 'fB', 'aA', 'prA']) {
    assert.ok(denied(await w.call('GET', `/applications/${S.app}`, null, tok[who])), who + ' reads an application');
    assert.ok(denied(await w.call('POST', `/applications/${S.app}/status`, { status: 'review' }, tok[who])), who + ' changes it');
    assert.ok(denied(await w.call('POST', `/applications/${S.app}/enroll`, { class_id: S.c1 }, tok[who])), who + ' enrols it');
    assert.ok(denied(await w.call('GET', '/applications', null, tok[who])) || !JSON.stringify((await w.call('GET', '/applications', null, tok[who])).json).includes('Applicant'), who + ' lists applications');
  }
  for (const who of ['p1', 's1', 'tB', 'fB']) assert.ok(denied(await w.call('GET', '/admissions/funnel', null, tok[who])) || (await w.call('GET', '/admissions/funnel', null, tok[who])).status < 300);
  assert.equal((await w.call('GET', `/applications/${S.app}`, null, tok.aB)).status, 200, 'control: the branch office reads it');
  assert.equal((await w.call('POST', `/applications/${S.app}/status`, { status: 'review' }, tok.aB)).status, 200);
  // public status: reference and phone must both match
  const get = (ref, phone) => w.call('GET', '/public/apply-status', null, null, { reference: ref, phone });
  assert.equal((await get('APP-' + S.app, '01000000001')).json.child, 'Applicant One');
  assert.equal((await get('APP-' + S.app, '01000000002')).status, 404, 'phone of the other applicant');
  assert.equal((await get('APP-' + S.app, '')).status, 404, 'no phone');
  assert.equal((await get('APP-' + (S.app + 1), '01000000001')).status, 404, 'next reference with the first phone');
  assert.equal((await get('APP-' + (S.app + 1), '01000000002')).json.child, 'Applicant Two');
  assert.ok(!JSON.stringify((await get('APP-' + S.app, '01000000001')).json).includes('Two'), 'no other applicant data');
  assert.equal((await w.call('GET', '/applications', null, w.tok.aA)).json.applications.length, 0, 'branch A sees none');
});

// ---------- 5. export, sessions, drivers ----------
test('exports: only staff with the matching right export, and only their own branch', async () => {
  const w = await seed();
  const S = w.S, tok = w.tok;
  for (const what of ['students', 'applications', 'attendance', 'invoices']) {
    for (const who of ['s1', 'p1', 'tB', 'tB2', 'd1']) assert.ok(denied(await w.call('GET', `/export/${what}`, null, tok[who])) || (await w.call('GET', `/export/${what}`, null, tok[who])).status === 401, who + ' exports ' + what);
    const own = await w.call('GET', `/export/${what}`, null, tok.aB);
    assert.equal(own.status, 200, 'control: branch admin exports ' + what);
    const other = await w.call('GET', `/export/${what}`, null, tok.aA); 
    assert.ok(other.status === 200 && !/Pupil Number|Applicant|G One/.test(other.text), 'branch A export of ' + what + ' holds no branch B rows');
    assert.ok(denied(await w.call('GET', `/export/${what}`, null, tok.aA, { branch_id: String(S.bB) })), 'branch A asks for branch B ' + what);
  }
  // finance may export what its rights cover and nothing else
  assert.ok(denied(await w.call('GET', '/export/applications', null, tok.fB)), 'finance exports applications');
  assert.ok(denied(await w.call('GET', '/export/attendance', null, tok.fB)), 'finance exports attendance');
  assert.equal((await w.call('GET', '/export/invoices', null, tok.fB)).status, 200);
});

test('sessions: nobody can revoke another person session, and revoke-others only touches the caller', async () => {
  const w = await seed();
  const tok = w.tok;
  const second = (await w.call('POST', '/login', { username: 'u_aB', password: 'password-1' })).json.token;
  const sess = (await w.call('GET', '/sessions', null, tok.aB)).json.sessions;
  assert.ok(sess.length >= 2);
  for (const who of ['aA', 's1', 'p1', 'tB', 'ex']) for (const s of sess) assert.ok(denied(await w.call('POST', `/sessions/${s.id}/revoke`, {}, tok[who])), who + ' revokes session ' + s.id);
  assert.equal((await w.call('GET', '/me', null, tok.aB)).status, 200, 'owner session still works');
  assert.equal((await w.call('GET', '/me', null, second)).status, 200, 'second session still works');
  assert.equal((await w.call('POST', '/sessions/revoke-others', {}, tok.s1)).status, 200);
  assert.equal((await w.call('GET', '/me', null, second)).status, 200, 'a student revoke-others does not touch the admin');
  assert.equal((await w.call('POST', '/sessions/revoke-others', {}, tok.aB)).status, 200);
  assert.equal((await w.call('GET', '/me', null, second)).status, 401, 'control: the owner can revoke their own other sessions');
  assert.equal((await w.call('GET', '/me', null, tok.aB)).status, 200);
  // the list shows only the caller own sessions
  const mine = (await w.call('GET', '/sessions', null, tok.s1)).json.sessions.map((s) => s.id);
  const theirs = (await w.call('GET', '/sessions', null, tok.aB)).json.sessions.map((s) => s.id);
  assert.ok(mine.every((id) => !theirs.includes(id)));
});

test('drivers: a driver account reaches only its own route, and user accounts cannot use driver pages', async () => {
  const w = await seed();
  const S = w.S, tok = w.tok;
  // driver 1 sees route 1 only
  const route1 = await w.call('GET', '/driver/route', null, tok.d1);
  assert.equal(route1.status, 200);
  const text = JSON.stringify(route1.json);
  assert.ok(text.includes('Pupil Number1') && !text.includes('Pupil Number2'), 'driver 1 sees its own riders only');
  assert.ok(JSON.stringify((await w.call('GET', '/driver/route', null, tok.d2)).json).includes('Pupil Number2'));
  // driver 1 cannot log a pupil of route 2, control: own pupil works
  assert.ok(denied(await w.call('POST', '/driver/log', { student_id: S.k2, kind: 'boarded' }, tok.d1)), 'driver 1 logs route 2 pupil');
  assert.ok(denied(await w.call('POST', '/driver/log', { student_id: S.k3, kind: 'boarded' }, tok.d1)), 'driver 1 logs a pupil with no bus');
  assert.equal((await w.call('POST', '/driver/log', { student_id: S.k1, kind: 'boarded' }, tok.d1)).status, 200);
  // a driver token is not a user session: every staff, portal and admin page says sign in
  for (const [m, p, b] of [['GET', '/me'], ['GET', '/students'], ['GET', `/students/${S.k1}`], ['GET', '/invoices'], ['GET', '/employees'], ['GET', '/portal'], ['GET', '/transport/routes'], ['GET', `/transport/routes/${S.r2}`], ['GET', '/export/students'], ['GET', '/users'], ['POST', '/transport/riders', { student_id: S.k1, route_id: S.r2, stop_id: S.st2 }], ['POST', `/transport/routes/${S.r1}/driver`, { name: 'X', username: 'x.y', password: 'password-1' }], ['DELETE', `/transport/riders/${S.k1}`], ['POST', '/transport/log', { student_id: S.k1, kind: 'boarded' }]]) {
    const r = await w.call(m, p, b, tok.d1);
    assert.equal(r.status, 401, `driver token on ${m} ${p} gave ${r.status}`);
  }
  // user tokens and no token cannot use the driver pages
  for (const who of ['aB', 'tB', 's1', 'p1', 'ex']) {
    assert.equal((await w.call('GET', '/driver/route', null, tok[who])).status, 401, who + ' on driver route');
    assert.equal((await w.call('POST', '/driver/log', { student_id: S.k1, kind: 'boarded' }, tok[who])).status, 401, who + ' on driver log');
  }
  assert.equal((await w.call('GET', '/driver/route')).status, 401);
  // a staff member of another branch cannot manage the driver account of this route
  for (const [m, p, b] of [['GET', `/transport/routes/${S.r1}/driver`], ['POST', `/transport/routes/${S.r1}/driver`, { name: 'X', username: 'x.y', password: 'password-1' }], ['DELETE', `/transport/routes/${S.r1}/driver`]]) {
    assert.ok(denied(await w.call(m, p, b, tok.aA)), 'branch A on ' + m + ' ' + p);
    assert.ok(denied(await w.call(m, p, b, tok.tB)) , 'teacher on ' + m + ' ' + p);
  }
  // a deleted driver loses access at once
  assert.equal((await w.call('DELETE', `/transport/routes/${S.r1}/driver`, null, tok.aB)).status, 200);
  assert.equal((await w.call('GET', '/driver/route', null, tok.d1)).status, 401, 'removed driver token stops working');
});
