'use strict';
// The users table holds eight roles and that list was left alone, so a nurse, a librarian and an
// accounts clerk had no way in. They get a staff account: same sign-in door, the shortest permission
// list that does their job, and a name in the audit log wherever a user's name would appear.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

async function staff(w, role, username) {
  const r = await w.call('POST', '/staff-accounts', { name: username + ' staff', username, password: 'password-1', role, branch_id: w.b }, w.T);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.id;
}

test('a nurse signs in through the same door and reaches the clinic only', async () => {
  const w = await world();
  await staff(w, 'nurse', 'nurse1');
  const login = await w.call('POST', '/login', { username: 'nurse1', password: 'password-1' });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  assert.equal(login.json.user.role, 'nurse');
  const N = login.json.token;
  const me = await w.call('GET', '/me', null, N);
  assert.equal(me.json.role, 'nurse');
  assert.deepEqual(me.json.perms.sort(), ['health:read', 'health:write', 'students:read']);
  assert.equal((await w.call('GET', '/clinic/visits', null, N)).status, 200);
  assert.equal((await w.call('GET', '/invoices', null, N)).status, 403);
  assert.equal((await w.call('GET', '/users', null, N)).status, 403, 'a staff account is not an admin');
});

test('a librarian reaches the library and not the fees', async () => {
  const w = await world();
  await staff(w, 'librarian', 'lib1');
  const L = (await w.call('POST', '/login', { username: 'lib1', password: 'password-1' })).json.token;
  assert.equal((await w.call('GET', '/books', null, L)).status, 200);
  assert.equal((await w.call('GET', '/invoices', null, L)).status, 403);
  assert.equal((await w.call('GET', '/clinic/visits', null, L)).status, 403);
});

test('an accounts clerk reaches the fees and cannot touch the clinic', async () => {
  const w = await world();
  await staff(w, 'accounts', 'acct1');
  const A = (await w.call('POST', '/login', { username: 'acct1', password: 'password-1' })).json.token;
  assert.equal((await w.call('GET', '/invoices', null, A)).status, 200);
  assert.equal((await w.call('GET', '/finance/summary', null, A)).status, 200);
  assert.equal((await w.call('GET', '/clinic/visits', null, A)).status, 403);
  assert.equal((await w.call('GET', '/students', null, A)).status, 200, 'accounts needs the student list');
});

test('what a staff account does is in the audit log under its own name', async () => {
  const w = await world();
  await staff(w, 'accounts', 'acct2');
  await w.call('POST', '/login', { username: 'acct2', password: 'password-1' });
  const log = (await w.call('GET', '/audit', null, w.A)).json.audit;
  const row = log.find((x) => x.action === 'login' && x.entity === 'staff_account');
  assert.ok(row, 'the staff sign-in is in the audit log');
  assert.equal(row.user_name, 'acct2 staff', 'the actor is named, not blank');
  const created = log.find((x) => x.action === 'create' && x.entity === 'staff_account');
  assert.equal(created.user_name, 'Owner', 'the office account that created it is named too');
});

test('a staff account cannot be created without a role the app knows', async () => {
  const w = await world();
  const r = await w.call('POST', '/staff-accounts', { name: 'X', username: 'x1', password: 'password-1', role: 'principal' }, w.T);
  assert.equal(r.status, 400);
  assert.match(r.json.error, /role/);
});

test('stopping a staff account stops the sign-in', async () => {
  const w = await world();
  const id = await staff(w, 'nurse', 'nurse2');
  const N = (await w.call('POST', '/login', { username: 'nurse2', password: 'password-1' })).json.token;
  assert.equal((await w.call('GET', '/clinic/visits', null, N)).status, 200);
  const off = await w.call('PATCH', '/staff-accounts/' + id, { active: false }, w.T);
  assert.equal(off.status, 200, JSON.stringify(off.json));
  assert.equal((await w.call('POST', '/login', { username: 'nurse2', password: 'password-1' })).status, 401);
  assert.equal((await w.call('GET', '/clinic/visits', null, N)).status, 401, 'the old token stops working');
});

test('a branch admin can only see and stop its own branch staff', async () => {
  const w = await world();
  await staff(w, 'nurse', 'nurse3');
  const b2 = (await w.call('POST', '/branches', { code: 'ALX', name: 'Alexandria', city: 'Alexandria' }, w.T)).json.id;
  const A2 = (await w.call('POST', '/users', { name: 'admin2', username: 'admin2', password: 'password-1', role: 'branch_admin', branch_id: b2 }, w.T)).json.id;
  assert.ok(A2);
  const T2 = (await w.call('POST', '/login', { username: 'admin2', password: 'password-1' })).json.token;
  assert.equal((await w.call('GET', '/staff-accounts', null, T2)).json.accounts.length, 0);
  assert.equal((await w.call('PATCH', '/staff-accounts/1', { active: false }, T2)).status, 404);
});
