'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

function mk() {
  const app = createApp(createSqlite(), { secret: 'test-secret-test-secret', setupKey: 'KEY' });
  const call = async (method, path, body, token, query) => {
    const r = await app.handle({ method, path: '/api/v1' + path, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} });
    return r;
  };
  return { app, call };
}
async function world() {
  const { call } = mk();
  const setup = (await call('POST', '/setup', { setup_key: 'KEY', name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh', city: 'Riyadh' })).json;
  const T = setup.token;
  const b2 = (await call('POST', '/branches', { code: 'JED', name: 'Jeddah', city: 'Jeddah' }, T)).json.id;
  const b1 = (await call('GET', '/branches', null, T)).json.branches.find((b) => b.code === 'RYD').id;
  const mkUser = async (role, branch, username) => { const r = await call('POST', '/users', { name: username, username, password: 'password-1', role, branch_id: branch }, T); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json.id; };
  const login = async (u) => (await call('POST', '/login', { username: u, password: 'password-1' })).json.token;
  const out = { call, T, b1, b2, login, mkUser };
  for (const [b, tag] of [[b1, 'a'], [b2, 'b']]) {
    const y = (await call('POST', '/years', { name: '2026-27', starts_on: '2026-09-01', ends_on: '2027-06-30', branch_id: b }, T)).json.id;
    await call('POST', '/years/' + y + '/current', {}, T);
    const g = (await call('POST', '/grades', { name: 'Grade 1', branch_id: b }, T)).json.id;
    out[tag] = { y, g };
  }
  return out;
}

test('setup key and one-time setup', async () => {
  const { call } = mk();
  assert.equal((await call('GET', '/setup-status')).json.needs_setup, true);
  assert.equal((await call('POST', '/setup', { setup_key: 'no', name: 'O', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'R' })).status, 403);
  assert.equal((await call('POST', '/setup', { setup_key: 'KEY', name: 'O', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'R' })).status, 200);
  assert.equal((await call('POST', '/setup', { setup_key: 'KEY', name: 'O', username: 'owner2', password: 'owner-pass-1', branch_code: 'JED', branch_name: 'J' })).status, 409);
});

test('auth: no token, bad token, session revoke on logout', async () => {
  const w = await world();
  assert.equal((await w.call('GET', '/students')).status, 401);
  assert.equal((await w.call('GET', '/students', null, 'junk')).status, 401);
  const t = (await w.call('POST', '/login', { username: 'owner', password: 'owner-pass-1' })).json.token;
  assert.equal((await w.call('GET', '/me', null, t)).status, 200);
  await w.call('POST', '/logout', {}, t);
  assert.equal((await w.call('GET', '/me', null, t)).status, 401);
  assert.equal((await w.call('POST', '/login', { username: 'owner', password: 'wrong' })).status, 401);
});

test('login lockout after repeated failures', async () => {
  const w = await world();
  let last;
  for (let i = 0; i < 8; i++) last = await w.call('POST', '/login', { username: 'owner', password: 'bad' + i });
  assert.equal(last.status, 429);
  assert.equal((await w.call('POST', '/login', { username: 'owner', password: 'owner-pass-1' })).status, 429);
});

test('branch isolation: branch admin cannot see or touch another branch', async () => {
  const w = await world();
  await w.mkUser('branch_admin', w.b1, 'admin1');
  await w.mkUser('branch_admin', w.b2, 'admin2');
  const t1 = await w.login('admin1'), t2 = await w.login('admin2');
  const s = (await w.call('POST', '/students', { full_name: 'Omar Ali', dob: '2019-03-04', gender: 'male' }, t1)).json;
  assert.match(s.student_no, /^RYD-\d{5}$/);
  assert.equal((await w.call('GET', '/students/' + s.id, null, t2)).status, 404);
  assert.equal((await w.call('PATCH', '/students/' + s.id, { full_name: 'X', dob: '2019-03-04', gender: 'male' }, t2)).status, 404);
  assert.equal((await w.call('GET', '/students', null, t2)).json.students.length, 0);
  assert.equal((await w.call('GET', '/students', null, t1, { branch_id: String(w.b2) })).status, 403);
  assert.equal((await w.call('POST', '/branches', { code: 'X1', name: 'x' }, t1)).status, 403);
  assert.ok([400, 403].includes((await w.call('POST', '/users', { name: 'n', username: 'sneaky', password: 'password-1', role: 'super_admin' }, t1)).status));
  // global owner sees both
  assert.equal((await w.call('GET', '/students', null, w.T)).json.students.length, 1);
});

test('class capacity is enforced, transfer frees the seat', async () => {
  const w = await world();
  const c1 = (await w.call('POST', '/classes', { name: 'A', year_id: w.a.y, grade_id: w.a.g, capacity: 1, branch_id: w.b1 }, w.T)).json.id;
  const c2 = (await w.call('POST', '/classes', { name: 'B', year_id: w.a.y, grade_id: w.a.g, capacity: 1, branch_id: w.b1 }, w.T)).json.id;
  const s1 = (await w.call('POST', '/students', { full_name: 'One', dob: '2019-01-01', gender: 'male', class_id: c1, branch_id: w.b1 }, w.T)).json;
  const r = await w.call('POST', '/students', { full_name: 'Two', dob: '2019-01-02', gender: 'female', class_id: c1, branch_id: w.b1 }, w.T);
  assert.equal(r.status, 409);
  assert.equal((await w.call('GET', '/students', null, w.T, { q: 'Two' })).json.students.length, 0, 'failed enrol leaves no student behind');
  assert.equal((await w.call('POST', '/students/' + s1.id + '/enroll', { class_id: c2 }, w.T)).status, 200);
  assert.equal((await w.call('POST', '/students', { full_name: 'Three', dob: '2019-01-03', gender: 'male', class_id: c1, branch_id: w.b1 }, w.T)).status, 200);
});

test('admissions: state machine, decision rights, enrol creates a student once', async () => {
  const w = await world();
  await w.mkUser('branch_admin', w.b1, 'adm'); await w.mkUser('teacher', w.b1, 'tch');
  const ta = await w.login('adm'), tt = await w.login('tch');
  const cls = (await w.call('POST', '/classes', { name: 'A', year_id: w.a.y, grade_id: w.a.g, capacity: 5 }, ta)).json.id;
  const app = (await w.call('POST', '/applications', { year_id: w.a.y, grade_id: w.a.g, applicant_name: 'Lina', dob: '2019-05-05', gender: 'female', guardian_name: 'Sara', guardian_phone: '0500000001' }, ta)).json.id;
  assert.equal((await w.call('POST', '/applications', { year_id: w.a.y, grade_id: w.a.g, applicant_name: 'lina', dob: '2019-05-05', gender: 'female', guardian_name: 'Sara', guardian_phone: '0500000001' }, ta)).status, 409, 'duplicate');
  assert.equal((await w.call('GET', '/applications', null, tt)).status, 403);
  assert.equal((await w.call('POST', '/applications/' + app + '/status', { status: 'accepted' }, ta)).status, 409, 'cannot skip review');
  await w.call('POST', '/applications/' + app + '/status', { status: 'review' }, ta);
  assert.equal((await w.call('POST', '/applications/' + app + '/status', { status: 'interview' }, ta)).status, 400, 'needs a time');
  await w.call('POST', '/applications/' + app + '/status', { status: 'interview', interview_at: '2026-09-10T10:00', score: 88 }, ta);
  assert.equal((await w.call('POST', '/applications/' + app + '/enroll', { class_id: cls }, ta)).status, 409, 'not accepted yet');
  await w.call('POST', '/applications/' + app + '/status', { status: 'accepted' }, ta);
  const e = await w.call('POST', '/applications/' + app + '/enroll', { class_id: cls }, ta);
  assert.equal(e.status, 200, JSON.stringify(e.json));
  assert.equal((await w.call('POST', '/applications/' + app + '/enroll', { class_id: cls }, ta)).status, 409, 'second enrol refused');
  assert.equal((await w.call('GET', '/students', null, ta)).json.students.length, 1);
  const f = (await w.call('GET', '/admissions/funnel', null, ta)).json;
  assert.equal(f.funnel.enrolled, 1);
});

test('teacher sees only own classes; parent only own children; student only self', async () => {
  const w = await world();
  const t1 = await w.mkUser('teacher', w.b1, 'tch1'); await w.mkUser('teacher', w.b1, 'tch2');
  const cA = (await w.call('POST', '/classes', { name: 'A', year_id: w.a.y, grade_id: w.a.g, capacity: 9, homeroom_id: t1, branch_id: w.b1 }, w.T)).json.id;
  const cB = (await w.call('POST', '/classes', { name: 'B', year_id: w.a.y, grade_id: w.a.g, capacity: 9, branch_id: w.b1 }, w.T)).json.id;
  const sA = (await w.call('POST', '/students', { full_name: 'In A', dob: '2019-01-01', gender: 'male', class_id: cA, branch_id: w.b1 }, w.T)).json;
  const sB = (await w.call('POST', '/students', { full_name: 'In B', dob: '2019-01-01', gender: 'female', class_id: cB, branch_id: w.b1 }, w.T)).json;
  const tt1 = await w.login('tch1'), tt2 = await w.login('tch2');
  assert.deepEqual((await w.call('GET', '/students', null, tt1)).json.students.map((s) => s.full_name), ['In A']);
  assert.equal((await w.call('GET', '/students/' + sB.id, null, tt1)).status, 404);
  assert.equal((await w.call('GET', '/classes/' + cB + '/attendance', null, tt1)).status, 404);
  assert.equal((await w.call('GET', '/students', null, tt2)).json.students.length, 0);
  assert.equal((await w.call('POST', '/students', { full_name: 'x', dob: '2019-01-01', gender: 'male' }, tt1)).status, 403);
  // parent
  const g = await w.call('POST', '/students/' + sA.id + '/guardians', { full_name: 'Parent A', phone: '050', username: 'parenta', password: 'password-1' }, w.T);
  assert.equal(g.status, 200, JSON.stringify(g.json));
  const tp = await w.login('parenta');
  assert.equal((await w.call('GET', '/students/' + sA.id, null, tp)).status, 200);
  assert.equal((await w.call('GET', '/students/' + sB.id, null, tp)).status, 404);
  assert.equal((await w.call('GET', '/students', null, tp)).status, 403);
  assert.equal((await w.call('GET', '/portal', null, tp)).json.children.length, 1);
  assert.equal((await w.call('GET', '/export/students', null, tp)).status, 403);
  // student login
  assert.equal((await w.call('POST', '/students/' + sB.id + '/login', { username: 'kidb', password: 'password-1' }, w.T)).status, 200);
  const tk = await w.login('kidb');
  assert.equal((await w.call('GET', '/students/' + sB.id, null, tk)).status, 200);
  assert.equal((await w.call('GET', '/students/' + sA.id, null, tk)).status, 404);
  const meta = (await w.call('GET', '/students/' + sA.id, null, tt1)).json;
  assert.equal(meta.fees.billed, null, 'teacher gets no fee figures');
});

test('attendance: upsert per day, notifies parent once, risk rule, future days refused', async () => {
  const w = await world();
  const cA = (await w.call('POST', '/classes', { name: 'A', year_id: w.a.y, grade_id: w.a.g, capacity: 9, branch_id: w.b1 }, w.T)).json.id;
  const s = (await w.call('POST', '/students', { full_name: 'Kid', dob: '2019-01-01', gender: 'male', class_id: cA, branch_id: w.b1 }, w.T)).json;
  await w.call('POST', '/students/' + s.id + '/guardians', { full_name: 'Mum', phone: '050', username: 'mum', password: 'password-1' }, w.T);
  const tm = await w.login('mum');
  const today = new Date().toISOString().slice(0, 10);
  const mark = (status, day = today) => w.call('PUT', '/classes/' + cA + '/attendance', { day, marks: [{ student_id: s.id, status }] }, w.T);
  assert.equal((await mark('absent')).json.alerts, 1);
  assert.equal((await mark('absent')).json.alerts, 0, 'same status again does not re-notify');
  assert.equal((await mark('present')).status, 200);
  const roster = (await w.call('GET', '/classes/' + cA + '/attendance', null, w.T, { day: today })).json.roster;
  assert.equal(roster.length, 1); assert.equal(roster[0].status, 'present');
  assert.equal((await w.call('GET', '/notifications', null, tm)).json.unread, 1);
  assert.equal((await mark('absent', '2999-01-01')).status, 400);
  assert.equal((await w.call('PUT', '/classes/' + cA + '/attendance', { day: today, marks: [{ student_id: 99999, status: 'present' }] }, w.T)).status, 400);
  for (let i = 1; i <= 3; i++) await mark('absent', new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10));
  const risk = (await w.call('GET', '/insights/attendance-risk', null, w.T)).json;
  assert.equal(risk.method, 'rules'); assert.equal(risk.students.length, 1);
});

test('finance: generation is idempotent, overpay refused, discount guard, roles', async () => {
  const w = await world();
  await w.mkUser('finance', w.b1, 'fin'); await w.mkUser('teacher', w.b1, 'tch');
  const tf = await w.login('fin'), tt = await w.login('tch');
  const cA = (await w.call('POST', '/classes', { name: 'A', year_id: w.a.y, grade_id: w.a.g, capacity: 9, branch_id: w.b1 }, w.T)).json.id;
  for (const n of ['A1', 'A2']) await w.call('POST', '/students', { full_name: n, dob: '2019-01-01', gender: 'male', class_id: cA, branch_id: w.b1 }, w.T);
  const plan = (await w.call('POST', '/fee-plans', { year_id: w.a.y, grade_id: w.a.g, name: 'Term 1', amount: 1000, due_on: '2026-10-01' }, tf));
  assert.equal(plan.status, 200, JSON.stringify(plan.json));
  assert.equal((await w.call('POST', '/fee-plans/' + plan.json.id + '/generate', {}, tf)).json.created, 2);
  assert.equal((await w.call('POST', '/fee-plans/' + plan.json.id + '/generate', {}, tf)).json.created, 0);
  const inv = (await w.call('GET', '/invoices', null, tf)).json.invoices[0];
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 400, method: 'cash' }, tf)).status, 200);
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 700, method: 'cash' }, tf)).status, 409, 'overpay');
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/discount', { amount: 700 }, tf)).status, 409, 'discount below paid');
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/discount', { amount: 100 }, tf)).status, 200);
  const p = await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 500, method: 'card' }, tf);
  assert.equal(p.json.balance_cents, 0);
  assert.equal((await w.call('GET', '/invoices/' + inv.id, null, tf)).json.invoice.state, 'paid');
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: 1, method: 'cash' }, tf)).status, 409);
  assert.equal((await w.call('POST', '/invoices/' + inv.id + '/payments', { amount: -5, method: 'cash' }, tf)).status, 400);
  assert.equal((await w.call('GET', '/invoices', null, tt)).status, 403);
  const sum = (await w.call('GET', '/finance/summary', null, tf)).json;
  assert.equal(sum.billed_cents, 2 * 100000 - 10000); assert.equal(sum.collected_cents, 90000);
  // concurrent payments cannot overpay
  const inv2 = (await w.call('GET', '/invoices', null, tf)).json.invoices[1];
  const rs = await Promise.all([1, 2, 3, 4].map(() => w.call('POST', '/invoices/' + inv2.id + '/payments', { amount: 400, method: 'cash' }, tf)));
  assert.equal(rs.filter((r) => r.status === 200).length, 2);
});

test('csv export: formula-safe, role gated, audited', async () => {
  const w = await world();
  const cA = (await w.call('POST', '/classes', { name: 'A', year_id: w.a.y, grade_id: w.a.g, capacity: 9, branch_id: w.b1 }, w.T)).json.id;
  await w.call('POST', '/students', { full_name: '=HYPERLINK("x")', dob: '2019-01-01', gender: 'male', class_id: cA, branch_id: w.b1 }, w.T);
  const r = await w.call('GET', '/export/students', null, w.T);
  assert.equal(r.status, 200); assert.match(r.text, /'=HYPERLINK/); assert.match(r.headers['content-type'], /csv/);
  assert.ok((await w.call('GET', '/audit', null, w.T)).json.audit.some((a) => a.action === 'export'));
});

test('executive is read-only and global; password change revokes other sessions', async () => {
  const w = await world();
  await w.call('POST', '/users', { name: 'Exec', username: 'exec', password: 'password-1', role: 'executive' }, w.T);
  const te = await w.login('exec');
  assert.equal((await w.call('GET', '/dashboard', null, te)).status, 200);
  assert.equal((await w.call('POST', '/students', { full_name: 'x', dob: '2019-01-01', gender: 'male', branch_id: w.b1 }, te)).status, 403);
  const t1 = await w.login('exec'), t2 = await w.login('exec');
  assert.equal((await w.call('POST', '/password', { current_password: 'password-1', new_password: 'new-password-2' }, t1)).status, 200);
  assert.equal((await w.call('GET', '/me', null, t2)).status, 401);
});

test('a global admin must name the branch for a branch-role user, and the chosen branch is used', async () => {
  const w = await world();
  const none = await w.call('POST', '/users', { name: 'No Branch', username: 'nobranch1', password: 'password-1', role: 'teacher' }, w.T);
  assert.equal(none.status, 400);
  assert.match(none.json.error, /Choose a branch/);
  assert.equal((await w.call('GET', '/users', null, w.T)).json.users.filter((u) => u.username === 'nobranch1').length, 0, 'nothing was created');
  const r = await w.call('POST', '/users', { name: 'Salam Teacher', username: 'salamt1', password: 'password-1', role: 'teacher', branch_id: w.b2 }, w.T);
  assert.equal(r.status, 200);
  const row = (await w.call('GET', '/users', null, w.T, { branch_id: w.b2 })).json.users.find((u) => u.id === r.json.id);
  assert.equal(row.branch_id, w.b2);
  assert.equal(row.branch_code, 'JED');
  const g = await w.call('POST', '/users', { name: 'Exec', username: 'exec1', password: 'password-1', role: 'executive', branch_id: w.b2 }, w.T);
  assert.equal(g.status, 200);
  const grow = (await w.call('GET', '/users', null, w.T)).json.users.find((u) => u.id === g.json.id);
  assert.equal(grow.branch_id, null, 'a global role ignores the branch on purpose');
});
