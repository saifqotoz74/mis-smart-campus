'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

test('session refresh swaps the token, keeps the sign-in date, and stops after 7 days', async () => {
  const db = createSqlite();
  const app = createApp(db, { secret: 'test-secret-test-secret', setupKey: '' });
  const call = (method, path, body, token) => app.handle({ method, path: '/api/v1' + path, body, query: {}, headers: token ? { authorization: 'Bearer ' + token } : {} });
  const T = (await call('POST', '/setup', { name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh' })).json.token;
  assert.equal((await call('POST', '/session/refresh', {})).status, 401, 'needs a session');
  const r = await call('POST', '/session/refresh', {}, T);
  assert.equal(r.status, 200); assert.notEqual(r.json.token, T);
  assert.equal((await call('GET', '/sessions', null, T)).status, 401, 'old token is dead');
  assert.equal((await call('GET', '/sessions', null, r.json.token)).status, 200, 'new token works');
  const rows = (await db.query('SELECT created_at FROM sessions ORDER BY id')).rows;
  assert.equal(rows[0].created_at, rows[1].created_at, 'sign-in date is kept');
  // a session older than 7 days cannot be refreshed
  await db.query('UPDATE sessions SET created_at = ? WHERE revoked = 0', [new Date(Date.now() - 8 * 86400e3).toISOString()]);
  assert.equal((await call('POST', '/session/refresh', {}, r.json.token)).status, 401);
});
