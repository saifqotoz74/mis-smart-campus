'use strict';
// Branch and role rules for the school modules: LMS, lesson plans, timetable cover, events, cafeteria, clinic,
// inventory, procurement, approvals, visitors, alumni, smart ID. Records live in branch B.
// Attack: 403 or 404. Control (the right caller): not 403/404, not 5xx, so the denial is the rule and not a bad id.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

const iso = (d) => d.toISOString().slice(0, 10);
const plus = (n) => iso(new Date(Date.now() + n * 864e5));
const wdOf = (s) => new Date(s + 'T00:00:00Z').getUTCDay(); // same numbering as the app: Sunday = 0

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
  const S = { bA, bB };
  await mkUser('branch_admin', bA, 'admA'); await mkUser('branch_admin', bB, 'admB');
  S.tB = await mkUser('teacher', bB, 'tchB'); S.tA = await mkUser('teacher', bA, 'tchA'); S.tB2 = await mkUser('teacher', bB, 'tchB2');
  await mkUser('finance', bB, 'finB');
  const tok = { aA: await login('admA'), aB: await login('admB'), tA: await login('tchA'), tB: await login('tchB'), tB2: await login('tchB2'), fB: await login('finB') };
  // Branch B academic data
  S.year = ok(await call('POST', '/years', { name: '2026-27', starts_on: '2026-01-01', ends_on: '2027-12-31', branch_id: bB }, T), 'year').id;
  await call('POST', `/years/${S.year}/current`, {}, T);
  S.term = ok(await call('POST', `/years/${S.year}/terms`, { name: 'T1', starts_on: '2026-01-01', ends_on: '2027-06-30' }, T), 'term').id;
  S.grade = ok(await call('POST', '/grades', { name: 'Grade 1', branch_id: bB }, T), 'grade').id;
  S.subject = ok(await call('POST', '/subjects', { code: 'MATH', name: 'Math', branch_id: bB }, T), 'subject').id;
  S.cls = ok(await call('POST', '/classes', { name: 'B1', year_id: S.year, grade_id: S.grade, capacity: 20, homeroom_id: S.tB, branch_id: bB }, T), 'class').id;
  ok(await call('PUT', `/classes/${S.cls}/subjects/${S.subject}`, { teacher_id: S.tB }, T), 'class subject');
  const kid = async (n, cls) => ok(await call('POST', '/students', { full_name: 'Pupil Number' + n, dob: '2019-01-01', gender: 'male', class_id: cls, branch_id: bB }, T), 'kid' + n).id;
  S.k1 = await kid(1, S.cls); S.k2 = await kid(2, null);
  ok(await call('POST', `/students/${S.k1}/login`, { username: 'stuB', password: 'password-1' }, T), 'login stuB');
  ok(await call('POST', `/students/${S.k2}/login`, { username: 'stuB2', password: 'password-1' }, T), 'login stuB2');
  ok(await call('POST', `/students/${S.k2}/guardians`, { full_name: 'Fam2', phone: '0102', username: 'parB2', password: 'password-1' }, T), 'guardian');
  ok(await call('POST', `/students/${S.k1}/guardians`, { full_name: 'Fam1', phone: '0101', username: 'parB1', password: 'password-1' }, T), 'guardian 1');
  tok.pB = await login('parB1');
  tok.sB = await login('stuB'); tok.sB2 = await login('stuB2'); tok.pB2 = await login('parB2');
  // Branch A student for attacks
  const yA = ok(await call('POST', '/years', { name: '2026-27', starts_on: '2026-01-01', ends_on: '2027-12-31', branch_id: bA }, T), 'yearA').id;
  const gA = ok(await call('POST', '/grades', { name: 'G1', branch_id: bA }, T), 'gradeA').id;
  const cA = ok(await call('POST', '/classes', { name: 'A1', year_id: yA, grade_id: gA, capacity: 9, branch_id: bA }, T), 'classA').id;
  S.kA = ok(await call('POST', '/students', { full_name: 'Pupil Alpha', dob: '2019-01-01', gender: 'male', class_id: cA, branch_id: bA }, T), 'kidA').id;
  ok(await call('POST', `/students/${S.kA}/login`, { username: 'stuA', password: 'password-1' }, T), 'login stuA');
  tok.sA = await login('stuA');
  // LMS
  S.course = ok(await call('POST', '/lms/courses', { class_id: S.cls, subject_id: S.subject, title: 'Fractions', description: 'x' }, tok.tB), 'course').id;
  ok(await call('POST', `/lms/courses/${S.course}/lessons`, { title: 'Intro', body: 'Halves and quarters' }, tok.tB), 'lesson');
  ok(await call('POST', `/lms/courses/${S.course}/quizzes`, { title: 'Quiz 1', questions: [{ text: '1/2 of 4?', options: ['1', '2'], correct_index: 1 }] }, tok.tB), 'quiz');
  ok(await call('PUT', `/lms/courses/${S.course}`, { status: 'published' }, tok.tB), 'publish');
  const co = (await call('GET', `/lms/courses/${S.course}`, null, tok.tB)).json;
  S.lesson = (co.lessons || [])[0].id; S.quiz = (co.quizzes || [])[0].id;
  S.post = ok(await call('POST', `/lms/courses/${S.course}/forum`, { body: 'Question about halves' }, tok.sB), 'forum post').id;
  // Lesson plan
  const week = plus(7);
  S.plan = ok(await call('POST', '/lesson-plans', { class_id: S.cls, subject_id: S.subject, week_of: week, topic: 'Halves' }, tok.tB), 'plan').id;
  // Timetable cover
  const day = (() => { for (let i = 1; i < 14; i++) { const d = plus(i); if (wdOf(d) < 5) return d; } })();
  ok(await call('PUT', `/classes/${S.cls}/timetable`, { weekday: wdOf(day), period: 1, subject_id: S.subject }, T), 'slot');
  S.absence = ok(await call('POST', '/timetable/absences', { teacher_id: S.tB, on_date: day, reason: 'ill' }, T), 'absence');
  S.absId = S.absence.id || (await call('GET', '/timetable/absences', null, T, { branch_id: String(bB) })).json.absences[0].id;
  S.sub = (await call('GET', '/timetable/substitutions', null, T, { branch_id: String(bB), date: day })).json;
  S.subId = (Object.values(S.sub).find(Array.isArray) || [])[0] && Object.values(S.sub).find(Array.isArray)[0].id;
  // Events
  S.event = ok(await call('POST', '/events', { title: 'Sports day', held_on: plus(30), capacity: 50, branch_id: bB }, T), 'event').id;
  // Cafeteria
  ok(await call('POST', '/cafeteria/menu', { name: 'Sandwich', price: 15, category: 'food', branch_id: bB }, T), 'menu');
  S.menu = (await call('GET', '/cafeteria/menu', null, T, { branch_id: String(bB) })).json;
  S.menuId = (Object.values(S.menu).find(Array.isArray) || [])[0].id;
  // Clinic
  ok(await call('POST', '/clinic/vaccines', { name: 'MMR', due_age_months: 12, branch_id: bB }, T), 'vaccine');
  S.vaccine = (await call('GET', '/clinic/vaccines', null, T, { branch_id: String(bB) })).json;
  S.vaccineId = (Object.values(S.vaccine).find(Array.isArray) || [])[0].id;
  // Inventory and procurement
  ok(await call('POST', '/inventory/items', { sku: 'PEN-1', name: 'Pens', qty: 10, branch_id: bB }, T), 'item');
  S.item = (Object.values((await call('GET', '/inventory/items', null, T, { branch_id: String(bB) })).json).find(Array.isArray))[0].id;
  ok(await call('POST', '/assets', { name: 'Projector', cost: 500, life_years: 5, purchased_on: '2026-01-01', branch_id: bB }, T), 'asset');
  S.asset = (Object.values((await call('GET', '/assets', null, T, { branch_id: String(bB) })).json).find(Array.isArray))[0].id;
  ok(await call('POST', '/suppliers', { name: 'Stationers', branch_id: bB }, T), 'supplier');
  S.supplier = (Object.values((await call('GET', '/suppliers', null, T, { branch_id: String(bB) })).json).find(Array.isArray))[0].id;
  const rq = async () => ok(await call('POST', '/requests', { title: 'Paper', reason: 'term', lines: [{ description: 'A4 reams', qty: 5, unit_cost: 10 }] }, tok.tB), 'request').id;
  S.req = await rq(); S.req2 = await rq(); S.req3 = await rq();
  ok(await call('POST', `/requests/${S.req2}/decide`, { decision: 'approved' }, tok.aB), 'approve req2');
  ok(await call('POST', `/requests/${S.req3}/decide`, { decision: 'approved' }, tok.aB), 'approve req3');
  const req3 = (await call('GET', `/requests/${S.req3}`, null, tok.aB)).json;
  ok(await call('POST', `/requests/${S.req3}/order`, { supplier_id: S.supplier, expected_on: plus(10) }, tok.aB), 'order');
  S.order = (Object.values((await call('GET', '/orders', null, tok.aB)).json).find(Array.isArray))[0].id;
  // Approvals: a teacher asks for a grade change
  const a = ok(await call('POST', `/classes/${S.cls}/assessments`, { subject_id: S.subject, term_id: S.term, title: 'Quiz', kind: 'quiz', max_score: 10, weight: 20, held_on: '2026-10-01' }, tok.tB), 'assessment').id;
  ok(await call('PUT', `/assessments/${a}/scores`, { scores: [{ student_id: S.k1, score: 5 }] }, tok.tB), 'score');
  ok(await call('POST', '/approvals', { kind: 'grade_change', assessment_id: a, student_id: S.k1, new_score: 8, reason: 'marking error' }, tok.tB), 'approval');
  S.approval = (Object.values((await call('GET', '/approvals', null, tok.aB)).json).find(Array.isArray))[0].id;
  // Visitors, alumni, smart ID
  S.visitor = ok(await call('POST', '/visitors', { full_name: 'Guest', phone: '0100', purpose: 'meeting', branch_id: bB }, T), 'visitor').id;
  ok(await call('POST', `/students/${S.k2}/status`, { status: 'graduated' }, T), 'graduate');
  ok(await call('POST', '/smartid/issue', { student_id: S.k1 }, tok.aB), 'smart id');
  const ids = (await call('GET', '/smartid', null, tok.aB)).json;
  S.card = (Object.values(ids).find(Array.isArray))[0].id; S.cardCode = (Object.values(ids).find(Array.isArray))[0].code;
  for (const [k, v] of Object.entries(S)) assert.ok(v !== undefined && v !== null, 'seed ' + k);
  return { call, T, tok, S };
}

const C = (l, m, p, b, atk, ctl, q) => ({ l, m, p, b, atk, ctl, q });
const OTHER_BRANCH = ['aA'];            // branch admin of A
const OFFICE_ONLY = ['sB2', 'pB2', 'tB2']; // same branch, wrong role or not their record

const CASES = [
  // LMS: other branch (teacher A, student A, admin A) and same-branch outsiders
  ...[
    ['course read', 'GET', (S) => `/lms/courses/${S.course}`],
    ['course update', 'PUT', (S) => `/lms/courses/${S.course}`, () => ({ title: 'Fractions 2', description: 'y' })],
    ['course learners', 'GET', (S) => `/lms/courses/${S.course}/learners`],
    ['forum read', 'GET', (S) => `/lms/courses/${S.course}/forum`],
    ['forum post', 'POST', (S) => `/lms/courses/${S.course}/forum`, () => ({ body: 'hello' })],
    ['lesson add', 'POST', (S) => `/lms/courses/${S.course}/lessons`, () => ({ title: 'L2', body: 'text' })],
    ['quiz add', 'POST', (S) => `/lms/courses/${S.course}/quizzes`, () => ({ title: 'Q2', questions: [{ text: 'a?', options: ['x', 'y'], correct_index: 0 }] })],
    ['lesson update', 'PUT', (S) => `/lms/lessons/${S.lesson}`, () => ({ title: 'Intro 2' })],
    ['lesson move', 'POST', (S) => `/lms/lessons/${S.lesson}/move`, () => ({ dir: 'up' })],
    ['quiz read', 'GET', (S) => `/lms/quizzes/${S.quiz}`],
    ['quiz settings', 'PUT', (S) => `/lms/quizzes/${S.quiz}/settings`, () => ({ max_attempts: 2 })],
    ['quiz grading', 'GET', (S) => `/lms/quizzes/${S.quiz}/grading`],
    ['forum hide', 'POST', (S) => `/lms/forum/${S.post}/hide`, () => ({})],
  ].map((c) => C(c[0], c[1], c[2], c[3], ['aA', 'tA', 'sA'], 'tB')),
  ...[
    ['lesson complete', 'POST', (S) => `/lms/lessons/${S.lesson}/complete`, () => ({})],
    ['quiz start', 'POST', (S) => `/lms/quizzes/${S.quiz}/start`, () => ({})],
    ['course certificate', 'GET', (S) => `/lms/courses/${S.course}/certificate`],
  ].map((c) => C(c[0], c[1], c[2], c[3], ['sA', 'sB2'], 'sB')),
  C('lesson delete', 'DELETE', (S) => `/lms/lessons/${S.lesson}`, null, ['aA', 'tA', 'sA', 'sB', 'tB2'], 'tB'),
  C('quiz delete', 'DELETE', (S) => `/lms/quizzes/${S.quiz}`, null, ['aA', 'tA', 'sA', 'sB', 'tB2'], 'tB'),
  // lesson plans
  C('plan edit', 'PUT', (S) => `/lesson-plans/${S.plan}`, () => ({ topic: 'Halves and quarters' }), ['aA', 'tA', 'tB2'], 'tB'),
  C('plan submit', 'POST', (S) => `/lesson-plans/${S.plan}/submit`, () => ({}), ['aA', 'tA', 'tB2'], 'tB'),
  C('plan review', 'POST', (S) => `/lesson-plans/${S.plan}/review`, () => ({ decision: 'approved' }), ['aA', 'tA', 'tB2', 'fB', 'sB'], 'aB'),
  C('plan delete', 'DELETE', (S) => `/lesson-plans/${S.plan}`, null, ['aA', 'tA', 'tB2'], 'tB'),
  // timetable cover
  C('substitution edit', 'PUT', (S) => `/timetable/substitutions/${S.subId}`, () => ({ substitute_id: null }), ['aA', 'tA', 'tB2', 'sB'], 'aB'),
  C('substitution options', 'GET', (S) => `/timetable/substitutions/${S.subId}/options`, null, ['aA', 'tA', 'tB2', 'sB'], 'aB'),
  C('absence delete', 'DELETE', (S) => `/timetable/absences/${S.absId}`, null, ['aA', 'tA', 'tB2', 'sB'], 'aB'),
  // events
  C('event read', 'GET', (S) => `/events/${S.event}`, null, ['aA'], 'aB'),
  C('event status', 'POST', (S) => `/events/${S.event}/status`, () => ({ status: 'open' }), ['aA', 'tB2', 'sB', 'pB2'], 'aB'),
  C('event register', 'POST', (S) => `/events/${S.event}/register`, (S) => ({ student_id: S.k1 }), ['aA', 'tB2', 'sB', 'pB2'], 'aB'),
  C('event checkin', 'POST', (S) => `/events/${S.event}/checkin`, (S) => ({ student_id: S.k1 }), ['aA', 'tB2', 'sB', 'pB2'], 'aB'),
  C('my event register for another child', 'POST', (S) => `/my/events/${S.event}/register`, (S) => ({ student_id: S.k1 }), ['sA'], 'sB'),
  // cafeteria
  C('menu item switch', 'POST', (S) => `/cafeteria/menu/${S.menuId}/active`, () => ({ active: false }), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  C('wallet read', 'GET', (S) => `/cafeteria/students/${S.k1}`, null, ['aA', 'tB2', 'sB2', 'pB2'], 'aB'),
  C('wallet limit', 'POST', (S) => `/cafeteria/students/${S.k1}/limit`, () => ({ daily_limit: 20 }), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  C('wallet top-up', 'POST', () => '/cafeteria/topup', (S) => ({ student_id: S.k1, amount: 50 }), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  C('my wallet limit', 'POST', () => '/my/wallet/limit', (S) => ({ student_id: S.k1, daily_limit: 5 }), ['pB2', 'sB2'], 'pB'),
  // clinic
  C('health file read', 'GET', (S) => `/clinic/students/${S.k1}`, null, ['aA', 'tB2', 'sB2', 'pB2', 'fB'], 'aB'),
  C('health profile write', 'PUT', (S) => `/clinic/students/${S.k1}/profile`, () => ({ blood_type: 'O+', allergies: 'nuts' }), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  C('vaccinate', 'POST', (S) => `/clinic/students/${S.k1}/vaccinate`, (S) => ({ vaccine_id: S.vaccineId }), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  C('clinic visit', 'POST', () => '/clinic/visits', (S) => ({ student_id: S.k1, complaint: 'headache', action: 'rest', outcome: 'returned_to_class' }), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  // inventory
  C('stock move', 'POST', (S) => `/inventory/items/${S.item}/move`, () => ({ delta: 1, reason: 'count' }), ['aA', 'tB2', 'sB', 'pB2'], 'aB'),
  C('stock history', 'GET', (S) => `/inventory/items/${S.item}/moves`, null, ['aA', 'sB', 'pB2'], 'aB'),
  C('asset status', 'POST', (S) => `/assets/${S.asset}/status`, () => ({ status: 'in_repair' }), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  C('order receive', 'POST', (S) => `/orders/${S.order}/receive`, () => ({}), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  // procurement
  C('request read', 'GET', (S) => `/requests/${S.req}`, null, ['aA', 'tB2', 'sB', 'pB2'], 'tB'),
  C('request decide', 'POST', (S) => `/requests/${S.req}/decide`, () => ({ decision: 'rejected' }), ['aA', 'tB2', 'sB', 'pB2', 'fB', 'tB'], 'aB'),
  C('request order', 'POST', (S) => `/requests/${S.req2}/order`, (S) => ({ supplier_id: S.supplier, expected_on: plus(9) }), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  // approvals, visitors, alumni, smart id
  C('approval decide', 'POST', (S) => `/approvals/${S.approval}/decide`, () => ({ decision: 'approved' }), ['aA', 'tB', 'tB2', 'fB', 'sB', 'pB2'], 'aB'),
  C('visitor check out', 'POST', (S) => `/visitors/${S.visitor}/out`, () => ({}), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  C('alumni profile', 'PUT', (S) => `/alumni/${S.k2}`, () => ({ email: 'a@b.c', employer: 'ACME' }), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  C('smart id deactivate', 'POST', (S) => `/smartid/${S.card}/deactivate`, () => ({ reason: 'lost' }), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
  C('smart id issue for a B pupil', 'POST', () => '/smartid/issue', (S) => ({ student_id: S.k2 }), ['aA', 'tB2', 'sB', 'pB2', 'fB'], 'aB'),
];

test('modules: branch and role rules hold for LMS, plans, cover, events, cafeteria, clinic, stock, procurement, approvals, visitors, alumni, smart ID', async () => {
  const w = await seed();
  const holes = [], badControl = [];
  let n = 0;
  for (const c of CASES) {
    const p = c.p(w.S), b = c.b ? c.b(w.S) : undefined;
    for (const who of c.atk) {
      const r = await w.call(c.m, p, b, w.tok[who], c.q); n++;
      if (![403, 404].includes(r.status)) holes.push(`${who} ${c.l}: ${c.m} ${p} gave ${r.status} ${JSON.stringify(r.json).slice(0, 80)}`);
    }
    const r = await w.call(c.m, p, b, w.tok[c.ctl], c.q);
    if ([403, 404].includes(r.status) || r.status >= 500) badControl.push(`${c.ctl} ${c.l}: ${c.m} ${p} control gave ${r.status} ${JSON.stringify(r.json).slice(0, 80)}`);
  }
  if (process.env.SHOW_CONTROLS) console.log('cases', CASES.length, 'attacks', n);
  assert.deepEqual(badControl, [], 'controls must reach the route');
  assert.deepEqual(holes, [], 'rules that leak');
  assert.ok(n >= 150, 'attacks ' + n);
});

test('modules: list pages of branch B are empty for a branch A admin and a same-branch outsider sees only what the role allows', async () => {
  const w = await seed();
  const lists = ['/lms/courses', '/lesson-plans', '/timetable/absences', '/timetable/substitutions', '/events', '/cafeteria/menu', '/inventory/items', '/assets', '/suppliers', '/requests', '/orders', '/approvals', '/visitors', '/alumni', '/smartid'];
  for (const p of lists) {
    const r = await w.call('GET', p, null, w.tok.aA);
    if (r.status >= 300) { assert.ok([403, 404].includes(r.status), p + ' ' + r.status); continue; }
    const rows = Object.values(r.json).find(Array.isArray) || [];
    assert.equal(rows.length, 0, p + ' shows branch B rows to a branch A admin');
    const own = await w.call('GET', p, null, w.tok.aB);
    assert.ok(own.status < 300, p + ' control ' + own.status);
  }
  // a student or parent cannot open staff lists at all
  for (const p of ['/inventory/items', '/assets', '/suppliers', '/orders', '/visitors', '/alumni', '/smartid', '/timetable/absences', '/approvals']) {
    for (const who of ['sB2', 'pB2']) assert.ok([403, 404].includes((await w.call('GET', p, null, w.tok[who])).status), who + ' ' + p);
  }
});
