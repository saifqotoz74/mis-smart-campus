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

const adm = async (w) => { await w.call('POST', '/users', { name: 'adm', username: 'adm', password: 'password-1', role: 'branch_admin', branch_id: w.b }, w.T); return (await w.call('POST', '/login', { username: 'adm', password: 'password-1' })).json.token; };

const mkuser = async (w, role, u, branch) => { await w.call('POST', '/users', { name: u, username: u, password: 'password-1', role, branch_id: branch === undefined ? w.b : branch }, w.T); return (await w.call('POST', '/login', { username: u, password: 'password-1' })).json.token; };


const parentFor = async (w, kid, name) => { await w.call('POST', '/students/' + kid + '/guardians', { full_name: name, phone: '050' + name.length, username: name, password: 'password-1' }, w.T); return (await w.call('POST', '/login', { username: name, password: 'password-1' })).json.token; };

test('events: capacity, own-child registration, QR check-in once, certificate only after check-in, https media', async () => {
  const w = await setup(); const A = await mkuser(w, 'branch_admin', 'adm'); const [k1, k2, k3] = w.kids;
  const P1 = await parentFor(w, k1, 'parentone'), P2 = await parentFor(w, k2, 'parenttwo');
  assert.equal((await w.call('POST', '/events', { title: 'Sports day', held_on: '2999-01-01' }, w.t1.tok)).status, 403);
  assert.equal((await w.call('POST', '/events', { title: 'x', held_on: 'tomorrow' }, A)).status, 400);
  const ev = (await w.call('POST', '/events', { title: 'Science fair', held_on: '2999-01-01', capacity: 2 }, A)).json.id;
  assert.equal((await w.call('POST', '/my/events/' + ev + '/register', { student_id: k2 }, P1)).status, 404, 'not their child');
  assert.equal((await w.call('POST', '/my/events/' + ev + '/register', { student_id: k1 }, P1)).status, 200);
  assert.equal((await w.call('POST', '/my/events/' + ev + '/register', { student_id: k1 }, P1)).status, 409, 'twice');
  assert.equal((await w.call('POST', '/my/events/' + ev + '/register', { student_id: k2 }, P2)).status, 200);
  assert.equal((await w.call('POST', '/events/' + ev + '/register', { student_id: k3 }, A)).status, 409, 'full');
  const mine = (await w.call('GET', '/my/events', null, P1)).json.children[0].events[0];
  assert.match(mine.token, /^EV-/); assert.equal(mine.attended, false);
  assert.equal((await w.call('GET', '/my/events/' + ev + '/certificate/' + k1, null, P1)).status, 409, 'not yet');
  assert.equal((await w.call('POST', '/events/' + ev + '/checkin', { token: 'EV-NOPE' }, A)).status, 404);
  assert.equal((await w.call('POST', '/events/' + ev + '/checkin', { token: mine.token }, A)).status, 200);
  assert.equal((await w.call('POST', '/events/' + ev + '/checkin', { token: mine.token }, A)).status, 409, 'once');
  assert.equal((await w.call('GET', '/my/events/' + ev + '/certificate/' + k1, null, P1)).json.certificate.event, 'Science fair');
  assert.equal((await w.call('GET', '/my/events/' + ev + '/certificate/' + k1, null, P2)).status, 404, 'other family');
  assert.equal((await w.call('DELETE', '/my/events/' + ev + '/register/' + k1, null, P1)).status, 409, 'attended cannot cancel');
  assert.equal((await w.call('DELETE', '/my/events/' + ev + '/register/' + k2, null, P2)).status, 200);
  assert.equal((await w.call('POST', '/events/' + ev + '/media', { url: 'javascript:alert(1)' }, A)).status, 400);
  assert.equal((await w.call('POST', '/events/' + ev + '/media', { url: 'https://photos.example/a.jpg', caption: 'Stage' }, A)).status, 200);
  assert.equal((await w.call('GET', '/events/' + ev, null, A)).json.media.length, 1);
  await w.call('POST', '/events/' + ev + '/status', { status: 'closed' }, A);
  assert.equal((await w.call('POST', '/events/' + ev + '/register', { student_id: k3 }, A)).status, 409, 'closed');
});

test('smart id: issue replaces, deactivation is instant, gate scan marks attendance once, other branch blind', async () => {
  const w = await setup(); const A = await mkuser(w, 'branch_admin', 'adm'); const k = w.kids[0];
  const P = await parentFor(w, k, 'parentone');
  const c1 = (await w.call('POST', '/smartid/issue', { student_id: k }, A)).json;
  assert.match(c1.code, /^MIS-[A-Z2-7]{16}$/);
  assert.equal((await w.call('GET', '/smartid/lookup', null, A, { code: c1.code })).json.name, 'Ali');
  const gate = (await w.call('POST', '/smartid/gate', { code: c1.code }, A)).json; assert.equal(gate.recorded, true);
  assert.equal((await w.call('POST', '/smartid/gate', { code: c1.code }, A)).json.recorded, false, 'second scan changes nothing');
  assert.equal((await w.call('POST', '/smartid/gate', { code: 'MIS-NOPE' }, A)).status, 404);
  const c2 = (await w.call('POST', '/smartid/issue', { student_id: k }, A)).json;
  assert.equal((await w.call('GET', '/smartid/lookup', null, A, { code: c1.code })).status, 409, 'old card is dead');
  assert.equal((await w.call('GET', '/my/card', null, P)).json.children[0].card.code, c2.code);
  assert.equal((await w.call('POST', '/smartid/' + c2.id + '/deactivate', { reason: 'lost' }, A)).status, 200);
  assert.equal((await w.call('POST', '/smartid/' + c2.id + '/deactivate', { reason: 'lost' }, A)).status, 409);
  assert.equal((await w.call('POST', '/smartid/gate', { code: c2.code }, A)).status, 409);
  assert.equal((await w.call('GET', '/my/card', null, P)).json.children[0].card, null);
  const t = (await w.call('POST', '/smartid/issue', { user_id: w.t1.id }, A)); assert.equal(t.status, 200, JSON.stringify(t.json));
  assert.equal((await w.call('GET', '/smartid/lookup', null, A, { code: t.json.code })).json.kind, 'staff');
  assert.equal((await w.call('POST', '/smartid/issue', { student_id: k }, w.t1.tok)).status, 403);
  const other = (await w.call('POST', '/branches', { code: 'JED', name: 'Jeddah' }, w.T)).json.id; const B = await mkuser(w, 'branch_admin', 'admjed', other);
  assert.equal((await w.call('GET', '/smartid/lookup', null, B, { code: t.json.code })).status, 404);
  const ev = (await w.call('POST', '/events', { title: 'Open day', held_on: '2999-01-01' }, A)).json.id;
  const c3 = (await w.call('POST', '/smartid/issue', { student_id: k }, A)).json;
  await w.call('POST', '/events/' + ev + '/register', { student_id: k }, A);
  assert.equal((await w.call('POST', '/events/' + ev + '/checkin', { code: c3.code }, A)).json.student, 'Ali', 'card works as event ticket');
});

test('communications: audience, queued channels, manual mode, emergency ack, branch scope', async () => {
  const w = await setup(); const A = await mkuser(w, 'branch_admin', 'adm'); const [k1, k2] = w.kids;
  const P1 = await parentFor(w, k1, 'parentone'), P2 = await parentFor(w, k2, 'parenttwo');
  assert.equal((await w.call('POST', '/comms/send', { title: 'Hi', body: 'x' }, w.t1.tok)).status, 403);
  const r = await w.call('POST', '/comms/send', { title: 'Trip on Sunday', body: 'Bring lunch', audience: 'parents', channels: ['sms', 'whatsapp'] }, A);
  assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.recipients, 2);
  assert.equal((await w.call('GET', '/notifications', null, P1)).json.notifications.some((n) => n.title === 'Trip on Sunday'), true);
  assert.equal((await w.call('GET', '/notifications', null, w.t1.tok)).json.notifications.some((n) => n.title === 'Trip on Sunday'), false, 'staff not in audience');
  const ob = (await w.call('GET', '/comms/outbox', null, A)).json.outbox; assert.equal(ob.length, 4, '2 phones x 2 channels');
  assert.equal(ob.every((o) => o.status === 'queued'), true);
  assert.equal((await w.call('POST', '/comms/outbox/' + ob[0].id + '/sent', {}, A)).status, 200);
  assert.equal((await w.call('POST', '/comms/outbox/' + ob[0].id + '/sent', {}, A)).status, 409);
  assert.equal((await w.call('GET', '/comms/outbox', null, A)).json.outbox.length, 3);
  assert.equal((await w.call('GET', '/export/outbox', null, A)).status, 200);
  assert.equal((await w.call('POST', '/comms/send', { title: 'Bad', body: 'x', audience: 'parents', channels: ['pigeon'] }, A)).status, 400);
  const em = (await w.call('POST', '/comms/send', { kind: 'emergency', title: 'Shelter in place', body: 'Stay in class', audience: 'all' }, A)).json;
  const alerts = (await w.call('GET', '/my/alerts', null, P1)).json.alerts; assert.equal(alerts.length, 1);
  assert.equal((await w.call('POST', '/my/alerts/' + em.id + '/ack', {}, P1)).status, 200);
  assert.equal((await w.call('POST', '/my/alerts/' + em.id + '/ack', {}, w.t1.tok)).status, 200, 'staff are in "all"');
  const other = (await w.call('POST', '/branches', { code: 'JED', name: 'Jeddah' }, w.T)).json.id; const B = await mkuser(w, 'branch_admin', 'admjed', other);
  assert.equal((await w.call('POST', '/my/alerts/' + em.id + '/ack', {}, B)).status, 404, 'other branch');
  const list = (await w.call('GET', '/comms/messages', null, A)).json.messages; const e = list.find((m) => m.id === em.id);
  assert.equal(e.stats.acknowledged, 2);
  assert.equal((await w.call('GET', '/comms/messages', null, B)).json.messages.length, 0);
  assert.equal((await w.call('GET', '/my/alerts', null, P2)).json.alerts.length, 1);
});

test('chat: only the child\'s teacher, rule-held messages need a moderator, outsiders see nothing', async () => {
  const w = await setup(); const A = await mkuser(w, 'branch_admin', 'adm'); const k = w.kids[0];
  const P = await parentFor(w, k, 'parentone'), P2 = await parentFor(w, w.kids[1], 'parenttwo');
  const me = async (t) => (await w.call('GET', '/me', null, t)).json.id;
  const teachers = (await w.call('GET', '/chat/teachers', null, P)).json.people;
  assert.equal(teachers.length >= 1, true, JSON.stringify(teachers));
  assert.equal((await w.call('POST', '/chat/threads', { student_id: k, with_user_id: w.t1.id }, P)).status, 200);
  const stranger = await mkuser(w, 'teacher', 'stranger');
  assert.equal((await w.call('POST', '/chat/threads', { student_id: k, with_user_id: (await me(stranger)) }, P)).status, 404, 'does not teach');
  const th = (await w.call('POST', '/chat/threads', { student_id: k, with_user_id: w.t1.id }, P)).json.id;
  assert.equal((await w.call('POST', '/chat/threads/' + th + '/messages', { body: 'How is Ali doing?' }, P)).json.status, 'approved');
  const held = (await w.call('POST', '/chat/threads/' + th + '/messages', { body: 'Call me on 0501234567' }, P)).json;
  assert.equal(held.status, 'held'); assert.match(held.reason, /phone/);
  assert.equal((await w.call('POST', '/chat/threads/' + th + '/messages', { body: 'see www.example.com' }, P)).json.status, 'held');
  assert.equal((await w.call('GET', '/chat/threads/' + th, null, w.t1.tok)).json.messages.length, 1, 'teacher sees only approved');
  assert.equal((await w.call('GET', '/chat/threads/' + th, null, P)).json.messages.length, 3, 'sender sees own held');
  assert.equal((await w.call('GET', '/chat/threads/' + th, null, P2)).status, 404);
  assert.equal((await w.call('GET', '/chat/threads/' + th, null, stranger)).status, 404);
  assert.equal((await w.call('GET', '/chat/held', null, w.t1.tok)).status, 403);
  const queue = (await w.call('GET', '/chat/held', null, A)).json.held; assert.equal(queue.length, 2);
  assert.equal((await w.call('POST', '/chat/messages/' + queue[0].id + '/moderate', { decision: 'approved' }, A)).status, 200);
  assert.equal((await w.call('POST', '/chat/messages/' + queue[1].id + '/moderate', { decision: 'rejected' }, A)).status, 200);
  assert.equal((await w.call('POST', '/chat/messages/' + queue[1].id + '/moderate', { decision: 'approved' }, A)).status, 409);
  assert.equal((await w.call('GET', '/chat/threads/' + th, null, w.t1.tok)).json.messages.length, 2);
  assert.equal((await w.call('POST', '/chat/threads/' + th + '/messages', { body: 'Doing well' }, w.t1.tok)).json.status, 'approved');
  assert.equal((await w.call('POST', '/chat/threads/' + th + '/messages', { body: 'hi' }, A)).status, 403, 'moderator reads only');
  assert.equal((await w.call('GET', '/chat/threads/' + th, null, A)).status, 200);
  assert.equal((await w.call('GET', '/chat/threads', null, P)).json.threads.length, 1);
});
