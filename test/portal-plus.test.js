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
  const y = (await call('POST', '/years', { name: '2030-31', starts_on: '2030-09-01', ends_on: '2031-06-30', branch_id: b }, T)).json.id;
  const g = (await call('POST', '/grades', { name: 'G5', branch_id: b }, T)).json.id;
  return { call, T, b, y, g };
}

test('live chat: unread counts, read marks, poll after id', async () => {
  const { call, T, b, y, g } = await setup();
  const mk = async (role, u) => { const r = await call('POST', '/users', { name: u, username: u, password: 'password-1', role, branch_id: b }, T); return { id: r.json.id, tok: (await call('POST', '/login', { username: u, password: 'password-1' })).json.token }; };
  const t1 = await mk('teacher', 'teach1');
  const math = (await call('POST', '/subjects', { code: 'M', name: 'Math', branch_id: b }, T)).json.id;
  const c = (await call('POST', '/classes', { name: 'A', year_id: y, grade_id: g, capacity: 10, branch_id: b }, T)).json.id;
  await call('PUT', '/classes/' + c + '/subjects/' + math, { teacher_id: t1.id }, T);
  const kid = (await call('POST', '/students', { full_name: 'Ali', dob: '2020-01-01', gender: 'male', class_id: c, branch_id: b }, T)).json.id;
  await call('POST', '/students/' + kid + '/guardians', { full_name: 'Dad', phone: '0100', username: 'dad1', password: 'password-1' }, T);
  const P = (await call('POST', '/login', { username: 'dad1', password: 'password-1' })).json.token;
  const th = await call('POST', '/chat/threads', { student_id: kid, with_user_id: t1.id }, P); assert.equal(th.status, 200, JSON.stringify(th.json));
  const id = th.json.id;
  for (const m of ['Hello teacher', 'Is he doing well?']) await call('POST', '/chat/threads/' + id + '/messages', { body: m }, P);
  assert.equal((await call('GET', '/chat/unread', null, t1.tok)).json.total, 2);
  assert.equal((await call('GET', '/chat/unread', null, P)).json.total, 0);
  const first = (await call('GET', '/chat/threads/' + id + '/poll', null, t1.tok, { after: '0' })).json.messages;
  assert.equal(first.length, 2);
  assert.equal((await call('GET', '/chat/threads/' + id + '/poll', null, t1.tok, { after: String(first[1].id) })).json.messages.length, 0);
  await call('POST', '/chat/threads/' + id + '/read', {}, t1.tok);
  assert.equal((await call('GET', '/chat/unread', null, t1.tok)).json.total, 0);
  await call('POST', '/chat/threads/' + id + '/messages', { body: 'He is great' }, t1.tok);
  assert.equal((await call('GET', '/chat/unread', null, P)).json.total, 1);
  assert.equal((await call('GET', '/chat/threads/' + id + '/poll', null, t1.tok, { after: String(first[1].id) })).json.messages.length, 1);
  const t2 = await mk('teacher', 'teach2');
  assert.equal((await call('GET', '/chat/threads/' + id + '/poll', null, t2.tok)).status, 404);
});

test('public admissions: list, apply, caps, honeypot, status check', async () => {
  const { call, T, b, g } = await setup();
  const info = (await call('GET', '/public/admissions')).json.schools;
  assert.equal(info.length, 1); assert.equal(info[0].grades[0].id, g);
  const ap = { branch_id: b, grade_id: g, applicant_name: 'Noor', dob: '2020-05-05', gender: 'female', guardian_name: 'Mum', guardian_phone: '0100 123 4567', guardian_email: 'm@x.com' };
  assert.equal((await call('POST', '/public/apply', { ...ap, dob: '2999-01-01' })).status, 400);
  assert.equal((await call('POST', '/public/apply', { ...ap, guardian_phone: '12' })).status, 400);
  const r = await call('POST', '/public/apply', ap); assert.equal(r.status, 200); assert.match(r.json.reference, /^APP-\d+$/);
  assert.equal((await call('POST', '/public/apply', ap)).status, 409);
  assert.equal((await call('POST', '/public/apply', { ...ap, applicant_name: 'Fake', website: 'x' })).json.reference, 'APP-0');
  const list = (await call('GET', '/applications', null, T, { branch_id: b })).json.applications; assert.equal(list.length, 1);
  assert.equal((await call('GET', '/public/apply-status', null, null, { reference: r.json.reference, phone: '01001234567' })).json.status, 'submitted');
  assert.equal((await call('GET', '/public/apply-status', null, null, { reference: r.json.reference, phone: '999' })).status, 404);
  assert.equal((await call('POST', '/public/apply', { ...ap, applicant_name: 'B', guardian_phone: '01001234567' })).status, 200);
  assert.equal((await call('POST', '/public/apply', { ...ap, applicant_name: 'C', guardian_phone: '01001234567' })).status, 200);
  assert.equal((await call('POST', '/public/apply', { ...ap, applicant_name: 'D', guardian_phone: '01001234567' })).status, 429);
});
