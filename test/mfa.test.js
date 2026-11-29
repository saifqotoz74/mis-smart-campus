'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp, hotp, totpCheck, b32enc, b32dec } = require('../lib/app');

test('TOTP matches the RFC 6238 test vector and base32 round trips', () => {
  const secret = b32enc(Buffer.from('12345678901234567890'));
  assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.equal(hotp(secret, 1), '287082');
  assert.equal(totpCheck(secret, '287082', 59000), 1);
  assert.equal(totpCheck(secret, '287082', 59000 + 90000), 0);
  assert.equal(b32dec(secret).toString(), '12345678901234567890');
});

test('MFA: enable, login needs a fresh code, no replay, disable', async () => {
  const app = createApp(createSqlite(), { secret: 'test-secret-test-secret', setupKey: '', mfaKey: 'k'.repeat(40) });
  const call = (method, path, body, token) => app.handle({ method, path: '/api/v1' + path, body, headers: token ? { authorization: 'Bearer ' + token } : {} });
  const T = (await call('POST', '/setup', { name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh' })).json.token;
  const s = (await call('POST', '/mfa/setup', {}, T)).json;
  assert.match(s.otpauth, /^otpauth:\/\/totp\//);
  assert.equal((await call('POST', '/mfa/enable', { code: '000000' }, T)).status, 400);
  const code = () => hotp(s.secret, Math.floor(Date.now() / 30000));
  assert.equal((await call('POST', '/mfa/enable', { code: code() }, T)).status, 200);
  assert.equal((await call('GET', '/mfa', null, T)).json.enabled, true);
  const login = (code) => call('POST', '/login', { username: 'owner', password: 'owner-pass-1', code });
  const noCode = await login();
  assert.equal(noCode.status, 401); assert.match(noCode.json.error, /MFA code required/);
  assert.equal((await login('123456')).status, 401);
  // the enable code was already used: replay refused
  assert.equal((await login(code())).status, 401);
  // a code from the next window is accepted once
  const next = hotp(s.secret, Math.floor(Date.now() / 30000) + 1);
  assert.equal((await login(next)).status, 200);
  assert.equal((await login(next)).status, 401);
  assert.equal((await call('POST', '/mfa/disable', { password: 'wrong', code: code() }, T)).status, 403);
  assert.equal((await call('POST', '/mfa/disable', { password: 'owner-pass-1', code: code() }, T)).status, 200);
  assert.equal((await login()).status, 200);
});

const KEY = 'a-test-mfa-key-of-at-least-32-chars!!';
const mk = (db, mfaKey) => { const app = createApp(db, { secret: 'test-secret-test-secret', setupKey: '', mfaKey }); return (method, path, body, token) => app.handle({ method, path: '/api/v1' + path, body, headers: token ? { authorization: 'Bearer ' + token } : {} }); };

test('MFA secrets are encrypted at rest, bound to the user, and a wrong key fails closed', async () => {
  const db = createSqlite();
  const call = mk(db, KEY);
  const T = (await call('POST', '/setup', { name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh' })).json.token;
  const s = (await call('POST', '/mfa/setup', {}, T)).json;
  const row = (await db.query('SELECT secret FROM user_mfa')).rows[0];
  assert.match(row.secret, /^v1:/); assert.ok(!row.secret.includes(s.secret));
  await call('POST', '/mfa/enable', { code: hotp(s.secret, Math.floor(Date.now() / 30000)) }, T);
  const wrong = mk(db, 'a-different-key-of-at-least-32-characters');
  const r = await wrong('POST', '/login', { username: 'owner', password: 'owner-pass-1', code: '123456' });
  assert.equal(r.status, 500);
  const none = mk(db, '');
  assert.equal((await none('POST', '/login', { username: 'owner', password: 'owner-pass-1', code: '123456' })).status, 503);
  assert.equal((await none('POST', '/mfa/setup', {}, T)).status, 503);
});

test('legacy plaintext secrets are encrypted on startup and still work', async () => {
  const db = createSqlite();
  const first = mk(db, '');
  const T = (await first('POST', '/setup', { name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh' })).json.token;
  const secret = b32enc(Buffer.from('legacy-secret-12345'));
  await db.query('INSERT INTO user_mfa(user_id,secret,enabled,last_step,created_at) VALUES (1,?,1,0,?)', [secret, new Date().toISOString()]);
  const call = mk(db, KEY);
  const code = hotp(secret, Math.floor(Date.now() / 30000));
  assert.equal((await call('POST', '/login', { username: 'owner', password: 'owner-pass-1', code })).status, 200);
  const row = (await db.query('SELECT secret FROM user_mfa')).rows[0];
  assert.match(row.secret, /^v1:/); assert.ok(!row.secret.includes(secret));
  void T;
});
