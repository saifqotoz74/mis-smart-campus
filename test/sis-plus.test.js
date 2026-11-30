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
  const g = (await call('POST', '/grades', { name: 'G5', branch_id: b }, T)).json.id;
  const mk = async (role, u) => { const r = await call('POST', '/users', { name: u, username: u, password: 'password-1', role, branch_id: b }, T); const tok = (await call('POST', '/login', { username: u, password: 'password-1' })).json.token; return { id: r.json.id, tok }; };
  const t1 = await mk('teacher', 'teach1'), t2 = await mk('teacher', 'teach2');
  const cA = (await call('POST', '/classes', { name: 'A', year_id: y, grade_id: g, capacity: 10, branch_id: b }, T)).json.id;
  const math = (await call('POST', '/subjects', { code: 'MATH', name: 'Math', branch_id: b }, T)).json.id;
  await call('PUT', '/classes/' + cA + '/subjects/' + math, { teacher_id: t1.id }, T);
  const kid = (await call('POST', '/students', { full_name: 'Ali', dob: '2016-01-01', gender: 'male', class_id: cA, branch_id: b }, T)).json.id;
  return { call, T, b, t1, t2, kid, cA };
}
const PDF = Buffer.from('%PDF-1.4 test').toString('base64');

test('document vault: upload, list, open, expiry, staff only', async () => {
  const { call, T, kid, t1 } = await setup();
  const up = await call('POST', '/students/' + kid + '/documents', { kind: 'passport', title: 'Passport', filename: 'p.pdf', mime: 'application/pdf', data: PDF, expires_on: '2020-01-01' }, T);
  assert.equal(up.status, 200);
  assert.equal((await call('POST', '/students/' + kid + '/documents', { kind: 'other', title: 'x', filename: 'x.exe', mime: 'application/x-msdownload', data: PDF }, T)).status, 400);
  assert.equal((await call('POST', '/students/' + kid + '/documents', { kind: 'other', title: 'x', filename: 'x.pdf', mime: 'application/pdf', data: 'A'.repeat(1000000) }, T)).status, 400);
  const l = await call('GET', '/students/' + kid + '/documents', null, T);
  assert.equal(l.json.documents.length, 1); assert.equal(l.json.documents[0].expired, true); assert.equal(l.json.documents[0].data, undefined);
  const o = await call('GET', '/students/' + kid + '/documents/' + up.json.id, null, T);
  assert.equal(Buffer.from(o.json.data, 'base64').toString(), '%PDF-1.4 test');
  assert.equal((await call('GET', '/students/' + kid + '/documents', null, t1.tok)).status, 403);
  assert.equal((await call('POST', '/students/' + kid + '/documents', { kind: 'other', title: 'x', filename: 'x.pdf', mime: 'application/pdf', data: PDF }, t1.tok)).status, 403);
  assert.equal((await call('GET', '/documents/expiring', null, T)).json.documents.length, 1);
  assert.equal((await call('DELETE', '/students/' + kid + '/documents/' + up.json.id, null, T)).status, 200);
});

test('custom fields: define, validate, store', async () => {
  const { call, T, kid, b } = await setup();
  const mkf = (o) => call('POST', '/custom-fields', { branch_id: b, ...o }, T);
  assert.equal((await mkf({ label: 'Bus stop', kind: 'text' })).status, 200);
  assert.equal((await mkf({ label: 'Bus stop', kind: 'text' })).status, 409);
  assert.equal((await mkf({ label: 'Shirt', kind: 'choice', choices: 'S' })).status, 400);
  assert.equal((await mkf({ label: 'Shirt', kind: 'choice', choices: 'S,M,L', required: true })).status, 200);
  assert.equal((await mkf({ label: 'Siblings', kind: 'number' })).status, 200);
  const f = (await call('GET', '/students/' + kid + '/fields', null, T)).json.fields;
  const id = (l) => f.find((x) => x.label === l).field_id;
  assert.equal((await call('PUT', '/students/' + kid + '/fields', { values: { [id('Shirt')]: 'XL' } }, T)).status, 400);
  assert.equal((await call('PUT', '/students/' + kid + '/fields', { values: { [id('Siblings')]: 'abc' } }, T)).status, 400);
  assert.equal((await call('PUT', '/students/' + kid + '/fields', { values: { [id('Shirt')]: 'M', [id('Siblings')]: '2', [id('Bus stop')]: 'Gate 3' } }, T)).status, 200);
  const g = (await call('GET', '/students/' + kid + '/fields', null, T)).json.fields;
  assert.equal(g.find((x) => x.label === 'Shirt').value, 'M'); assert.equal(g.find((x) => x.label === 'Siblings').value, '2');
  await call('PUT', '/custom-fields/' + id('Bus stop'), { active: false }, T);
  assert.equal((await call('GET', '/students/' + kid + '/fields', null, T)).json.fields.length, 2);
});

test('behaviour: teacher logs, parent sees visible notes and is notified', async () => {
  const { call, T, kid, t1, t2, b } = await setup();
  const gid = (await call('POST', '/students/' + kid + '/guardians', { full_name: 'Dad', phone: '0100', relation: 'father', username: 'dad1', password: 'password-1' }, T));
  assert.equal(gid.status, 200, JSON.stringify(gid.json));
  const P = (await call('POST', '/login', { username: 'dad1', password: 'password-1' })).json.token;
  assert.equal((await call('POST', '/students/' + kid + '/behaviour', { kind: 'incident', title: 'Fight', points: 3 }, t1.tok)).status, 400);
  assert.equal((await call('POST', '/students/' + kid + '/behaviour', { kind: 'incident', title: 'Fight in yard', action_taken: 'Talk' }, t1.tok)).status, 200);
  assert.equal((await call('POST', '/students/' + kid + '/behaviour', { kind: 'concern', title: 'Late', visible_to_parent: false }, t1.tok)).status, 200);
  assert.equal((await call('POST', '/students/' + kid + '/behaviour', { kind: 'praise', title: 'Helped a friend' }, t1.tok)).status, 200);
  assert.equal((await call('POST', '/students/' + kid + '/behaviour', { kind: 'praise', title: 'x' }, t2.tok)).status, 404);
  const s = (await call('GET', '/students/' + kid + '/behaviour', null, T)).json; assert.ok(s.notes, JSON.stringify(s));
  assert.equal(s.notes.length, 3); assert.equal(s.total_points, -3);
  const p = (await call('GET', '/students/' + kid + '/behaviour', null, P)).json;
  assert.ok(p.notes, JSON.stringify(p)); assert.equal(p.notes.length, 2);
  const n = (await call('GET', '/notifications', null, P)).json;
  assert.ok(JSON.stringify(n).includes('Fight in yard'));
  assert.equal((await call('DELETE', '/behaviour/' + s.notes[0].id, null, t1.tok)).status, 403);
  assert.equal((await call('DELETE', '/behaviour/' + s.notes[0].id, null, T)).status, 200);
});
