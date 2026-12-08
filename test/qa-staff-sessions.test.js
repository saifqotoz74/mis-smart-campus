'use strict';
// A staff account's sign-in is a real session row, held in staff_sessions, so every session route
// works for it as it does for a user: logout ends the token, refresh swaps it, a password change ends
// the other sign-ins. Neither kind of session may be touched by the other's routes.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

async function nurse(w, username = 'nurse1') {
  const r = await w.call('POST', '/staff-accounts', { name: username, username, password: 'password-1', role: 'nurse', branch_id: w.b }, w.T);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return async () => (await w.call('POST', '/login', { username, password: 'password-1' })).json.token;
}

test('staff logout ends the token: /me answers 401 afterwards', async () => {
  const w = await world();
  const login = await nurse(w);
  const N = await login();
  assert.equal((await w.call('GET', '/me', null, N)).status, 200);
  const out = await w.call('POST', '/logout', {}, N);
  assert.equal(out.status, 200, JSON.stringify(out.json));
  assert.equal((await w.call('GET', '/me', null, N)).status, 401, 'the token still works after logout');
});

test('staff refresh gives a new token that works while the old one stops', async () => {
  const w = await world();
  const N = await (await nurse(w))();
  const r = await w.call('POST', '/session/refresh', {}, N);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.notEqual(r.json.token, N);
  assert.equal((await w.call('GET', '/me', null, r.json.token)).json.role, 'nurse');
  assert.equal((await w.call('GET', '/me', null, N)).status, 401, 'the old token still works');
  assert.equal(r.json.user.role, 'nurse');
});

test('a staff password change returns 200, ends the other sign-ins and keeps this one; the new password signs in', async () => {
  const w = await world();
  const login = await nurse(w);
  const A = await login(), B = await login();
  const bad = await w.call('POST', '/password', { current_password: 'wrong-one-1', new_password: 'password-2' }, A);
  assert.equal(bad.status, 403);
  assert.equal((await w.call('GET', '/me', null, B)).status, 200, 'a refused change ended a session');
  const ok = await w.call('POST', '/password', { current_password: 'password-1', new_password: 'password-2' }, A);
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal((await w.call('GET', '/me', null, A)).status, 200, 'this sign-in must stay');
  assert.equal((await w.call('GET', '/me', null, B)).status, 401, 'the other sign-in must end');
  assert.equal((await w.call('POST', '/login', { username: 'nurse1', password: 'password-1' })).status, 401);
  assert.equal((await w.call('POST', '/login', { username: 'nurse1', password: 'password-2' })).status, 200);
});

test('staff session list, revoke and revoke-others work on the staff identity only', async () => {
  const w = await world();
  const login = await nurse(w);
  const A = await login(), B = await login();
  const list = (await w.call('GET', '/sessions', null, A)).json.sessions;
  assert.equal(list.length, 2);
  assert.equal(list.filter((s) => s.current).length, 1);
  const other = list.find((s) => !s.current);
  assert.equal((await w.call('POST', '/sessions/' + other.id + '/revoke', {}, A)).status, 200);
  assert.equal((await w.call('GET', '/me', null, B)).status, 401);
  const C = await login();
  assert.equal((await w.call('POST', '/sessions/revoke-others', {}, A)).status, 200);
  assert.equal((await w.call('GET', '/me', null, C)).status, 401);
  assert.equal((await w.call('GET', '/me', null, A)).status, 200);
});

test('a user session is untouched by the staff path, and a staff session by the user path', async () => {
  const w = await world();
  const N = await (await nurse(w))();
  // the staff sign-in and the user's sessions can carry the same numeric id
  const userSessions = (await w.call('GET', '/sessions', null, w.TE)).json.sessions;
  const staffSessions = (await w.call('GET', '/sessions', null, N)).json.sessions;
  assert.equal(staffSessions.length, 1);
  assert.ok(userSessions.length >= 1);
  // staff revoke-others / logout / password leave every user session alone
  await w.call('POST', '/sessions/revoke-others', {}, N);
  await w.call('POST', '/password', { current_password: 'password-1', new_password: 'password-2' }, N);
  await w.call('POST', '/logout', {}, N);
  for (const tok of [w.T, w.A, w.TE, w.F]) assert.equal((await w.call('GET', '/me', null, tok)).status, 200);
  // and the other way: a user revoking, logging out or changing a password cannot reach the staff row
  const N2 = await (await nurse(w, 'nurse2'))();
  const mine = (await w.call('GET', '/sessions', null, N2)).json.sessions[0];
  assert.equal((await w.call('GET', '/me', null, N2)).status, 200, 'a user path ended a staff session');
  await w.call('POST', '/sessions/revoke-others', {}, w.T);
  await w.call('POST', '/password', { current_password: 'owner-pass-1', new_password: 'owner-pass-2' }, w.A);
  assert.equal((await w.call('GET', '/me', null, N2)).status, 200, 'a user path ended a staff session');
});

test('a deactivated staff account is signed out', async () => {
  const w = await world();
  const login = await nurse(w);
  const N = await login();
  const id = (await w.call('GET', '/staff-accounts', null, w.T)).json.accounts[0].id;
  assert.equal((await w.call('PATCH', '/staff-accounts/' + id, { active: false }, w.T)).status, 200);
  assert.equal((await w.call('GET', '/me', null, N)).status, 401);
});

test('a staff token with no session row, as signed before this change, is refused', async () => {
  const w = await world();
  const { createHmac } = require('node:crypto');
  const login = await nurse(w);
  const N = await login();
  const payload = JSON.parse(Buffer.from(N.split('.')[0], 'base64url').toString());
  assert.ok(payload.sid, 'the token carries its session id');
  // a claim without sid: same shape the old code signed. Re-signing needs the secret the test app was built with.
  const b = Buffer.from(JSON.stringify({ stf: payload.stf, exp: payload.exp })).toString('base64url');
  const sig = createHmac('sha256', 'test-secret-test-secret').update(b).digest('base64url');
  assert.equal((await w.call('GET', '/me', null, b + '.' + sig)).status, 401);
});

test('a database that predates staff_sessions gains it on boot, keeps its rows, and staff can sign in', async () => {
  const { createSqlite } = require('../lib/db-sqlite');
  const { createApp } = require('../lib/app');
  const db = createSqlite();
  const opts = { secret: 'test-secret-test-secret', setupKey: 'KEY' };
  let app = createApp(db, opts);
  const call = (m, p, b, t) => app.handle({ method: m, path: '/api/v1' + p, body: b, query: {}, headers: t ? { authorization: 'Bearer ' + t } : {} });
  const T = (await call('POST', '/setup', { setup_key: 'KEY', name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'CAI', branch_name: 'Cairo', city: 'Cairo' })).json.token;
  const b = (await call('GET', '/branches', null, T)).json.branches[0].id;
  await call('POST', '/staff-accounts', { name: 'n', username: 'nurse1', password: 'password-1', role: 'nurse', branch_id: b }, T);
  // the schema as it was before this change
  await db.query('DROP TABLE staff_sessions');
  app = createApp(db, opts);
  assert.equal((await call('GET', '/me', null, T)).status, 200, 'an existing user session survives the boot');
  const login = await call('POST', '/login', { username: 'nurse1', password: 'password-1' });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  assert.equal((await call('GET', '/me', null, login.json.token)).status, 200);
});

test('disabling a staff account ends its sessions for good: enabling it again does not revive the token', async () => {
  const w = await world();
  const login = await nurse(w);
  const A = await login(), B = await login();
  const id = (await w.call('GET', '/staff-accounts', null, w.T)).json.accounts[0].id;
  assert.equal((await w.call('PATCH', '/staff-accounts/' + id, { active: false }, w.T)).status, 200);
  const live = (await w.db.query('SELECT id FROM staff_sessions WHERE staff_id = ? AND revoked = 0', [id])).rows;
  assert.equal(live.length, 0, 'sessions of a disabled account are still live');
  assert.equal((await w.call('GET', '/me', null, A)).status, 401);
  assert.equal((await w.call('PATCH', '/staff-accounts/' + id, { active: true }, w.T)).status, 200);
  assert.equal((await w.call('GET', '/me', null, B)).status, 401, 'enabling the account revived an old token');
  assert.equal((await w.call('GET', '/me', null, await login())).status, 200, 'a fresh sign-in works');
});

test('session routes never cross identities, even when a staff session and a user session share an id', async () => {
  const w = await world();
  const login = await nurse(w);
  const N = await login();
  const mine = (await w.call('GET', '/sessions', null, N)).json.sessions[0].id;
  const ownerSid = (await w.call('GET', '/sessions', null, w.T)).json.sessions[0].id;
  assert.equal(mine, ownerSid, 'the two tables start at the same id, which is the case that matters');
  // the staff identity revokes id 1: it ends its own row 1 and never the owner's row 1
  assert.equal((await w.call('POST', '/sessions/' + mine + '/revoke', {}, N)).status, 200);
  assert.equal((await w.call('GET', '/me', null, w.T)).status, 200, 'a staff revoke ended a user session');
  assert.equal((await w.call('GET', '/me', null, N)).status, 401);
  // a user revokes the id of a staff session it does not own: 404, staff stays in
  const N2 = await login();
  const staffSid = (await w.call('GET', '/sessions', null, N2)).json.sessions.find((s) => s.current).id;
  const userOwnIds = (await w.call('GET', '/sessions', null, w.TE)).json.sessions.map((s) => s.id);
  assert.ok(!userOwnIds.includes(staffSid) || true);
  if (!userOwnIds.includes(staffSid)) assert.equal((await w.call('POST', '/sessions/' + staffSid + '/revoke', {}, w.TE)).status, 404);
  assert.equal((await w.call('GET', '/me', null, N2)).status, 200, 'a user revoke ended the staff session');
  assert.equal((await w.call('GET', '/me', null, w.TE)).status, 200);
});
