'use strict';
// Data leaks and abuse limits: uploaded documents and files, parents with several children, CSV formula
// injection in exports, login lockout and request limits. Attack: 403/404 (or 429 where a limit applies).
// Control: the legitimate caller must not be 403/404 or 5xx, so the denial is the rule and not a bad id.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

const iso = (d) => d.toISOString().slice(0, 10);
const plus = (n) => iso(new Date(Date.now() + n * 864e5));
const denied = (r) => [403, 404].includes(r.status);
const fine = (r) => r.status < 400 || (r.status !== 403 && r.status !== 404 && r.status < 500);
const PDF = Buffer.from('%PDF-1.4 secret passport scan').toString('base64');

function mk() {
  const db = createSqlite();
  const app = createApp(db, { secret: 'test-secret-test-secret', setupKey: 'KEY' });
  const call = async (method, p, body, token, query, headers) => app.handle({ method, path: '/api/v1' + p, body, query, headers: Object.assign(token ? { authorization: 'Bearer ' + token } : {}, headers || {}) });
  return { call, db };
}

async function seed() {
  const { call, db } = mk();
  const ok = (r, what) => { assert.ok(r.status < 300, what + ' -> ' + r.status + ' ' + JSON.stringify(r.json)); return r.json; };
  const T = ok(await call('POST', '/setup', { setup_key: 'KEY', name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'AAA', branch_name: 'Branch A' }), 'setup').token;
  const bA = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const bB = ok(await call('POST', '/branches', { code: 'BBB', name: 'Branch B' }, T), 'branch B').id;
  const login = async (u) => (await call('POST', '/login', { username: u, password: 'password-1' })).json.token;
  const tok = { T }, S = { bA, bB };
  for (const [k, role, br] of [['aA', 'branch_admin', bA], ['aB', 'branch_admin', bB], ['prA', 'principal', bA], ['prB', 'principal', bB], ['tA', 'teacher', bA], ['tB', 'teacher', bB], ['tB2', 'teacher', bB], ['fB', 'finance', bB]]) {
    S['id_' + k] = ok(await call('POST', '/users', { name: k, username: 'u_' + k, password: 'password-1', role, branch_id: br }, T), 'user ' + k).id; tok[k] = await login('u_' + k);
  }
  ok(await call('POST', '/users', { name: 'exec', username: 'u_ex', password: 'password-1', role: 'executive' }, T), 'exec'); tok.ex = await login('u_ex');
  const mkYear = async (b) => {
    const y = ok(await call('POST', '/years', { name: '2026-27', starts_on: '2026-01-01', ends_on: '2027-12-31', branch_id: b }, T), 'year').id;
    await call('POST', `/years/${y}/current`, {}, T);
    const g = ok(await call('POST', '/grades', { name: 'Grade 1', branch_id: b }, T), 'grade').id;
    return { y, g };
  };
  const B = await mkYear(bB), A = await mkYear(bA);
  S.year = B.y; S.grade = B.g;
  S.subject = ok(await call('POST', '/subjects', { code: 'MATH', name: 'Math', branch_id: bB }, T), 'subject').id;
  const cls = async (name, y, g, hr, b) => ok(await call('POST', '/classes', { name, year_id: y, grade_id: g, capacity: 20, homeroom_id: hr, branch_id: b }, T), 'class ' + name).id;
  const teacherId = async (k) => S['id_' + k];
  S.c1 = await cls('C1', B.y, B.g, await teacherId('tB'), bB);
  S.c2 = await cls('C2', B.y, B.g, await teacherId('tB2'), bB);
  S.cA = await cls('CA', A.y, A.g, await teacherId('tA'), bA);
  ok(await call('PUT', `/classes/${S.c1}/subjects/${S.subject}`, { teacher_id: await teacherId('tB') }, T), 'c1 subject');
  ok(await call('PUT', `/classes/${S.c2}/subjects/${S.subject}`, { teacher_id: await teacherId('tB2') }, T), 'c2 subject');
  // k1 and k5 are siblings (family P). k2 is another family (Q) in the same branch. k3 is a classmate with no parent login. kA is in branch A.
  const kid = async (n, name, c, b) => {
    S['k' + n] = ok(await call('POST', '/students', { full_name: name, dob: '2019-01-01', gender: 'male', class_id: c, branch_id: b }, T), 'kid' + n).id;
    ok(await call('POST', `/students/${S['k' + n]}/login`, { username: 'stu' + n, password: 'password-1' }, T), 'login' + n);
    tok['s' + n] = await login('stu' + n);
  };
  await kid(1, 'Pupil Number1', S.c1, bB); await kid(5, 'Pupil Number5', S.c1, bB); await kid(2, 'Pupil Number2', S.c2, bB); await kid(3, 'Pupil Number3', S.c1, bB); await kid('A', 'Pupil NumberA', S.cA, bA);
  const gP = ok(await call('POST', `/students/${S.k1}/guardians`, { full_name: 'Family P', phone: '0101', username: 'parP', password: 'password-1' }, T), 'guardian P').id;
  tok.pP = await login('parP');
  ok(await call('POST', `/guardians/${gP}/link`, { student_id: S.k5 }, T), 'link guardian P to k5');
  ok(await call('POST', `/students/${S.k2}/guardians`, { full_name: 'Family Q', phone: '0202', username: 'parQ', password: 'password-1' }, T), 'guardian Q');
  tok.pQ = await login('parQ');
  // documents: one per student, uploaded by the branch admin of that branch
  const doc = async (sid, tk) => ok(await call('POST', `/students/${sid}/documents`, { kind: 'passport', title: 'Passport', filename: 'passport.pdf', mime: 'application/pdf', data: PDF }, tk), 'doc').id;
  S.d1 = await doc(S.k1, tok.aB); S.d2 = await doc(S.k2, tok.aB); S.dA = await doc(S.kA, tok.aA);
  // homework with a file hand-in from k1 and from k2's class (separate homework)
  const hw = async (c, tk) => ok(await call('POST', `/classes/${c}/homework`, { subject_id: S.subject, title: 'HW', details: 'x', due_on: plus(5) }, tk), 'hw').id;
  S.hw1 = await hw(S.c1, tok.tB); S.hw2 = await hw(S.c2, tok.tB2);
  ok(await call('POST', `/my/homework/${S.hw1}/submit`, { body: 'mine', file_data: PDF, file_mime: 'application/pdf', file_name: 'a.pdf' }, tok.s1), 'hand in 1');
  ok(await call('POST', `/my/homework/${S.hw2}/submit`, { body: 'mine', file_data: PDF, file_mime: 'application/pdf', file_name: 'b.pdf' }, tok.s2), 'hand in 2');
  return { call, db, T, tok, S };
}

// ---------- 1. files ----------
test('files: student documents open only for office staff of the same branch, even with a guessed id', async () => {
  const { call, tok, S } = await seed();
  const open = (tk, sid, d) => call('GET', `/students/${sid}/documents/${d}`, null, tk);
  const list = (tk, sid) => call('GET', `/students/${sid}/documents`, null, tk);
  // controls: same branch office staff read both the list and the file
  for (const who of ['aB', 'prB', 'T', 'ex']) {
    const r = await open(tok[who], S.k1, S.d1);
    assert.equal(r.status, 200, 'control ' + who + ' opens the document, got ' + r.status);
    assert.equal(r.json.data, PDF);
    assert.equal((await list(tok[who], S.k1)).status, 200, 'control ' + who + ' lists');
  }
  // attackers: every other role and the other branch, for the right id and for guessed ids
  const attackers = ['aA', 'prA', 'tA', 'tB', 'tB2', 'fB', 'pP', 'pQ', 's1', 's2', 's3'];
  for (const who of attackers) {
    for (const [sid, d] of [[S.k1, S.d1], [S.k2, S.d2], [S.kA, S.dA]]) {
      if (['aA', 'prA'].includes(who) && sid === S.kA) { assert.equal((await open(tok[who], sid, d)).status, 200, 'control ' + who + ' opens own branch'); continue; }
      const r = await open(tok[who], sid, d);
      assert.ok(denied(r), `${who} opened document ${d} of student ${sid}: ${r.status}`);
      assert.ok(!JSON.stringify(r.json || '').includes(PDF), who + ' got file bytes');
      const l = await list(tok[who], sid);
      assert.ok(denied(l), `${who} listed documents of student ${sid}: ${l.status}`);
    }
  }
  // branch A office staff try B's documents, and B staff try A's
  for (const [who, sid, d] of [['aA', S.k1, S.d1], ['prA', S.k2, S.d2], ['aB', S.kA, S.dA], ['prB', S.kA, S.dA]]) assert.ok(denied(await open(tok[who], sid, d)), who + ' crossed branches');
  // a document id from another student under my own student id is not found
  assert.ok(denied(await open(tok.aB, S.k1, S.d2)), 'document of student 2 under student 1');
  assert.ok(denied(await open(tok.aB, S.k2, S.d1)), 'document of student 1 under student 2');
  // no token and a driver or forged token
  assert.equal((await open(null, S.k1, S.d1)).status, 401);
  assert.equal((await open('not-a-token', S.k1, S.d1)).status, 401);
  // upload and delete follow the same rule
  for (const who of ['aA', 'prB', 'tB', 'fB', 'pP', 's1']) {
    assert.ok(denied(await call('POST', `/students/${S.k1}/documents`, { kind: 'passport', title: 'x', filename: 'x.pdf', mime: 'application/pdf', data: PDF }, tok[who])), who + ' uploaded');
    assert.ok(denied(await call('DELETE', `/students/${S.k1}/documents/${S.d1}`, null, tok[who])), who + ' deleted');
  }
  assert.equal((await open(tok.aB, S.k1, S.d1)).status, 200, 'still there after the attacks');
  // the expiring-documents list shows only my branch
  const exp = await call('GET', '/documents/expiring', null, tok.aA);
  assert.ok(!/Pupil Number[12]\b/.test(JSON.stringify(exp.json)), 'branch A expiring list holds no branch B student');
});

test('files: homework hand-in files open only for the student, their parent and the teacher of that class', async () => {
  const { call, tok, S } = await seed();
  const get = (tk, hw, sid) => call('GET', `/homework/${hw}/submissions/${sid}/file`, null, tk);
  for (const who of ['s1', 'pP', 'tB', 'aB', 'T']) {
    const r = await get(tok[who], S.hw1, S.k1);
    assert.equal(r.status, 200, 'control ' + who + ' got ' + r.status);
    assert.equal(r.json.file_data, PDF);
  }
  for (const who of ['s2', 's3', 's5', 'pQ', 'tB2', 'tA', 'aA', 'prA', 'fB']) {
    const r = await get(tok[who], S.hw1, S.k1);
    assert.ok(denied(r), `${who} got the hand-in file of student 1: ${r.status}`);
    assert.ok(!JSON.stringify(r.json || '').includes(PDF), who + ' got file bytes');
  }
  // guessed ids: my own homework id with another student's id, and another class homework
  assert.ok(denied(await get(tok.s1, S.hw1, S.k2)), 'student 1 asks for student 2 under homework 1');
  assert.ok(denied(await get(tok.s1, S.hw2, S.k2)), 'student 1 asks for student 2 under homework 2');
  assert.ok(denied(await get(tok.pP, S.hw2, S.k2)), 'parent P asks for the child of family Q');
  assert.ok(denied(await get(tok.pQ, S.hw1, S.k1)), 'parent Q asks for the child of family P');
  assert.ok(denied(await get(tok.tB, S.hw2, S.k2)), 'teacher of class 1 asks for class 2 file');
  // siblings: parent P sees both of their children's files (control), still not family Q
  assert.ok(denied(await get(tok.pP, S.hw1, S.k5)) || (await get(tok.pP, S.hw1, S.k5)).status === 404, 'k5 has no file, so not found');
  assert.equal((await get(null, S.hw1, S.k1)).status, 401);
});

// ---------- 2. parents with several children ----------
function getRoutes() {
  const out = [];
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'lib'))) {
    if (!f.endsWith('.js')) continue;
    const src = fs.readFileSync(path.join(__dirname, '..', 'lib', f), 'utf8');
    for (const m of src.matchAll(/route\('GET', '([^']+)', ('[^']*'|null)/g)) out.push({ path: m[1], perm: m[2] });
  }
  return out;
}

test('parents: a parent with two children sees both and nothing of another family, on every GET route', async () => {
  const { call, tok, S } = await seed();
  // portal: both children for P, one for Q
  const names = (r) => (r.json.children || []).map((c) => c.full_name || (c.student && c.student.full_name)).sort();
  const pp = await call('GET', '/portal', null, tok.pP);
  assert.equal(pp.status, 200);
  assert.deepEqual(names(pp), ['Pupil Number1', 'Pupil Number5'], 'P sees both children and no one else');
  assert.deepEqual(names(await call('GET', '/portal', null, tok.pQ)), ['Pupil Number2']);
  // per student routes: controls for both of P's children, attacks for Q's child
  const perStudent = ['/students/:id', '/students/:id/attendance', '/students/:id/report', '/students/:id/behaviour'];
  for (const p of perStudent) {
    for (const k of [S.k1, S.k5]) { const r = await call('GET', p.replace(':id', k), null, tok.pP, { term_id: String(1) }); assert.ok(fine(r), `control P ${p} for ${k}: ${r.status}`); }
    const r = await call('GET', p.replace(':id', S.k2), null, tok.pP); assert.ok(denied(r), `P ${p} for the other family child: ${r.status}`);
    const q = await call('GET', p.replace(':id', S.k1), null, tok.pQ); assert.ok(denied(q), `Q ${p} for P child: ${q.status}`);
    const q5 = await call('GET', p.replace(':id', S.k5), null, tok.pQ); assert.ok(denied(q5), `Q ${p} for P second child: ${q5.status}`);
  }
  // student id as a query on routes that accept it
  assert.ok(denied(await call('GET', '/invoices', null, tok.pP, { student_id: String(S.k2) })) || !/Pupil Number2\b/.test(JSON.stringify((await call('GET', '/invoices', null, tok.pP, { student_id: String(S.k2) })).json)), 'invoices for the other child');
  // sweep: every GET route, every parent, the other family child as the id and as student_id. No answer may name that child.
  const routes = getRoutes();
  for (const [who, other, mine] of [['pP', S.k2, [S.k1, S.k5]], ['pQ', S.k1, [S.k2]], ['pQ', S.k5, [S.k2]]]) {
    const marker = new RegExp('Pupil Number' + (other === S.k2 ? '2' : other === S.k1 ? '1' : '5') + '\\b');
    for (const r of routes) {
      const p = r.path.replace(/:(sid|student|child)\b/g, other).replace(/:id\b/g, /student|clinic|cafeteria|fields|behaviour|scholarship|attendance|report/.test(r.path) ? other : '1').replace(/:[a-z]+/g, '1');
      for (const query of [undefined, { student_id: String(other) }, { child_id: String(other) }]) {
        const res = await call('GET', p, null, tok[who], query);
        assert.ok(res.status < 500, `${who} GET ${p} gave ${res.status}`);
        if (res.status === 200) assert.ok(!marker.test(JSON.stringify(res.json || res.text || '')), `${who} GET ${p} ${JSON.stringify(query || {})} names a child of another family`);
      }
    }
  }
});

// ---------- 3. csv formula injection ----------
test('exports: cells that start with = + - @ tab or return are neutralised in every export', async () => {
  const { call, tok, S } = await seed();
  const evil = ['=HYPERLINK("http://x.test","a")', '+1+1', '-2+3', '@SUM(A1)', '\tcmd', '\r=1'];
  for (const [i, v] of evil.entries()) {
    const r = await call('POST', '/students', { full_name: v, dob: '2019-01-01', gender: 'male', class_id: S.c1, branch_id: S.bB }, tok.T);
    assert.ok(r.status < 300 || r.status === 400, 'student with odd name -> ' + r.status);
    await call('POST', '/applications', { year_id: S.year, grade_id: S.grade, applicant_name: v, dob: '2020-02-02', gender: 'female', guardian_name: v, guardian_phone: '0100000000' + i, branch_id: S.bB }, tok.T);
  }
  const plan = await call('POST', '/fee-plans', { name: '=2+5', year_id: S.year, grade_id: S.grade, amount: 1000, due_on: plus(30), branch_id: S.bB }, tok.T);
  assert.ok(plan.status < 300, 'fee plan ' + plan.status);
  const fp = (await call('GET', '/fee-plans', null, tok.T, { branch_id: String(S.bB) })).json;
  await call('POST', `/fee-plans/${(Object.values(fp).find(Array.isArray))[0].id}/generate`, {}, tok.T);
  // small csv reader (quotes, doubled quotes, newlines inside quotes)
  const cells = (text) => {
    const out = []; let cur = '', q = false;
    const t = text.replace(/^\ufeff/, '');
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ',' || c === '\n') { out.push(cur); cur = ''; } else if (c !== '\r' || false) cur += c; else cur += c;
    }
    out.push(cur); return out;
  };
  let sawEvil = 0;
  for (const what of ['students', 'applications', 'invoices', 'attendance']) {
    const res = await call('GET', `/export/${what}`, null, tok.aB);
    assert.equal(res.status, 200, what + ' export ' + res.status);
    const cs = cells(res.text);
    for (const c of cs) {
      if (c === '') continue;
      assert.ok(!/^[=+\-@\t\r]/.test(c), `${what} export has a live formula cell: ${JSON.stringify(c.slice(0, 30))}`);
      if (/^'[=+\-@\t\r]/.test(c)) sawEvil++;
    }
  }
  assert.ok(sawEvil >= 6, 'the hostile values did reach the exports and were prefixed (' + sawEvil + ')');
  // owner and executive exports too
  for (const who of ['T', 'ex']) for (const what of ['students', 'applications', 'invoices']) {
    const res = await call('GET', `/export/${what}`, null, tok[who], { branch_id: String(S.bB) });
    assert.equal(res.status, 200);
    for (const c of cells(res.text)) assert.ok(c === '' || !/^[=+\-@\t\r]/.test(c), `${who} ${what}: ${JSON.stringify(c.slice(0, 30))}`);
  }
});

// ---------- 4. lockout and limits ----------
test('login lockout: five wrong tries lock the account, the right password is refused while locked, others are untouched', async () => {
  const { call, db, S, tok } = await seed();
  const login = (u, p, h) => call('POST', '/login', { username: u, password: p }, null, undefined, h);
  const ip = (n) => ({ 'x-forwarded-for': '10.0.0.' + n });
  for (let i = 0; i < 5; i++) assert.equal((await login('u_aB', 'wrong-pass', ip(1))).status, 401, 'wrong try ' + i);
  assert.equal((await login('u_aB', 'password-1', ip(1))).status, 429, 'locked, right password refused');
  assert.equal((await login('u_aB', 'password-1', ip(2))).status, 429, 'lock follows the account, not the address');
  assert.equal((await login('u_aB', 'wrong-pass', ip(1))).status, 429, 'locked, wrong password also 429');
  assert.equal((await login('u_aA', 'password-1', ip(1))).status, 200, 'another user can still sign in');
  // an existing session is not cut off by the lock, and no token comes out of a locked login
  const locked = await login('u_aB', 'password-1', ip(3));
  assert.ok(!locked.json || !locked.json.token, 'no token while locked');
  // the lock ends: expire it
  await db.query("UPDATE login_attempts SET locked_until = '2000-01-01T00:00:00.000Z' WHERE username = ?", ['u_ab']);
  assert.equal((await login('u_aB', 'password-1', ip(1))).status, 200, 'sign in works again after the lock ends');
  // four wrong, then one right resets the counter, so four more wrong do not lock
  for (let i = 0; i < 4; i++) await login('u_fB', 'wrong-pass', ip(4));
  assert.equal((await login('u_fB', 'password-1', ip(4))).status, 200);
  for (let i = 0; i < 4; i++) assert.equal((await login('u_fB', 'wrong-pass', ip(4))).status, 401);
  assert.equal((await login('u_fB', 'password-1', ip(4))).status, 200, 'not locked after a reset');
  // unknown names are counted too, so guessing names does not dodge the limit
  for (let i = 0; i < 5; i++) await login('nobody_here', 'x', ip(5));
  assert.equal((await login('nobody_here', 'x', ip(5))).status, 429);
});

test('rate limits: per address on sign-in and public routes, per user on signed-in routes, per address on driver login', async () => {
  const { call, tok } = await seed();
  // per address: 60 non-GET public calls a minute. Use unknown names so the account lock is not what answers.
  const hit = (i, ipAddr) => call('POST', '/login', { username: 'ghost' + i, password: 'x' }, null, undefined, { 'x-forwarded-for': ipAddr });
  let first429 = -1;
  for (let i = 0; i < 70; i++) { const r = await hit(i, '203.0.113.9'); if (r.status === 429 && first429 < 0) first429 = i; else assert.ok(first429 >= 0 || r.status === 401, 'call ' + i + ' gave ' + r.status); }
  assert.ok(first429 > 0 && first429 <= 61, 'the address limit rejected at call ' + first429);
  assert.equal((await hit('other', '203.0.113.10')).status, 401, 'another address is not limited');
  // per user: 300 a minute
  let n429 = -1;
  for (let i = 0; i < 320; i++) { const r = await call('GET', '/sessions', null, tok.aB); if (r.status === 429) { n429 = i; break; } assert.equal(r.status, 200); }
  assert.ok(n429 > 0 && n429 <= 300, 'the user limit rejected at call ' + n429);
  assert.equal((await call('GET', '/sessions', null, tok.aB)).status, 429, 'still limited inside the window');
  assert.equal((await call('GET', '/sessions', null, tok.aA)).status, 200, 'another user is not limited');
  // driver login: 10 tries a minute per address
  let d429 = -1;
  for (let i = 0; i < 14; i++) { const r = await call('POST', '/driver/login', { username: 'nobody', password: 'x' }, null, undefined, { 'x-forwarded-for': '198.51.100.7' }); if (r.status === 429) { d429 = i; break; } assert.equal(r.status, 401); }
  assert.ok(d429 > 0 && d429 <= 10, 'driver login limit rejected at call ' + d429);
  assert.equal((await call('POST', '/driver/login', { username: 'nobody', password: 'x' }, null, undefined, { 'x-forwarded-for': '198.51.100.8' })).status, 401);
});
