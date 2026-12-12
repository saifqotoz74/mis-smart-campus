'use strict';
// The app decides which doors to show from the permission list GET /me sends. That only works if the
// server answers a door by the same list. /approvals used to be gated by a role list in the route, so
// the list said nothing about it and the app offered Office to roles that got a 403.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');
const { PERMS } = require('../lib/app');

test('GET /approvals answers 200 to exactly the roles whose permission list holds approvals:read', async () => {
  const w = await world();
  const tokens = {};
  for (const role of ['executive', 'principal']) {
    assert.equal((await w.call('POST', '/users', { name: role, username: role, password: 'password-1', role, branch_id: w.b }, w.T)).status, 200, role);
    tokens[role] = (await w.call('POST', '/login', { username: role, password: 'password-1' })).json.token;
  }
  for (const role of ['nurse', 'librarian', 'accounts']) {
    assert.equal((await w.call('POST', '/staff-accounts', { name: role, username: role, password: 'password-1', role, branch_id: w.b }, w.T)).status, 200, role);
    tokens[role] = (await w.call('POST', '/login', { username: role, password: 'password-1' })).json.token;
  }
  Object.assign(tokens, { super_admin: w.T, branch_admin: w.A, teacher: w.TE, finance: w.F });
  for (const [role, tok] of Object.entries(tokens)) {
    const me = await w.call('GET', '/me', null, tok);
    assert.deepEqual(me.json.perms, PERMS[role], role);
    const holds = me.json.perms.includes('*') || me.json.perms.includes('approvals:read');
    const r = await w.call('GET', '/approvals', null, tok);
    assert.equal(r.status, holds ? 200 : 403, role + ' holds approvals:read = ' + holds + ': ' + JSON.stringify(r.json));
  }
});

test('the finance dashboard opens for accounts, and the other dashboards stay shut to the staff roles', async () => {
  const w = await world();
  for (const role of ['nurse', 'librarian', 'accounts']) {
    await w.call('POST', '/staff-accounts', { name: role, username: role, password: 'password-1', role, branch_id: w.b }, w.T);
    const tok = (await w.call('POST', '/login', { username: role, password: 'password-1' })).json.token;
    for (const p of ['executive', 'principal', 'teacher']) assert.equal((await w.call('GET', '/bi/' + p, null, tok)).status, 403, role + ' /bi/' + p);
    const fin = (await w.call('GET', '/bi/finance', null, tok)).status;
    assert.equal(fin, PERMS[role].includes('finance:read') ? 200 : 403, role + ' /bi/finance');
  }
});

test('GET /visitors and /alumni answer 200 to exactly the roles whose list holds visitors:read', async () => {
  const w = await world();
  const tokens = { super_admin: w.T, branch_admin: w.A, teacher: w.TE, finance: w.F };
  for (const role of ['executive', 'principal']) {
    await w.call('POST', '/users', { name: role, username: role, password: 'password-1', role, branch_id: w.b }, w.T);
    tokens[role] = (await w.call('POST', '/login', { username: role, password: 'password-1' })).json.token;
  }
  for (const role of ['nurse', 'librarian', 'accounts']) {
    await w.call('POST', '/staff-accounts', { name: role, username: role, password: 'password-1', role, branch_id: w.b }, w.T);
    tokens[role] = (await w.call('POST', '/login', { username: role, password: 'password-1' })).json.token;
  }
  for (const [role, tok] of Object.entries(tokens)) {
    const holds = PERMS[role].includes('*') || PERMS[role].includes('visitors:read');
    for (const p of ['/visitors', '/alumni']) {
      const r = await w.call('GET', p, null, tok);
      assert.equal(r.status === 200, holds, role + ' ' + p + ' status ' + r.status);
    }
  }
});

test('the office write routes answer 403 to exactly the roles whose list lacks office:manage', async () => {
  const w = await world();
  const tokens = { super_admin: w.T, branch_admin: w.A, teacher: w.TE, finance: w.F };
  for (const role of ['executive', 'principal']) {
    await w.call('POST', '/users', { name: role, username: role, password: 'password-1', role, branch_id: w.b }, w.T);
    tokens[role] = (await w.call('POST', '/login', { username: role, password: 'password-1' })).json.token;
  }
  for (const role of ['nurse', 'librarian', 'accounts']) {
    await w.call('POST', '/staff-accounts', { name: role, username: role, password: 'password-1', role, branch_id: w.b }, w.T);
    tokens[role] = (await w.call('POST', '/login', { username: role, password: 'password-1' })).json.token;
  }
  const writes = [['POST', '/visitors'], ['POST', '/visitors/1/out'], ['PUT', '/alumni/1'], ['POST', '/students/import'], ['POST', '/approvals/1/decide']];
  for (const [role, tok] of Object.entries(tokens)) {
    const holds = PERMS[role].includes('*') || PERMS[role].includes('office:manage');
    for (const [m, p] of writes) {
      const r = await w.call(m, p, {}, tok);
      assert.equal(r.status === 403, !holds, role + ' ' + m + ' ' + p + ' answered ' + r.status + ' ' + JSON.stringify(r.json));
    }
  }
});
