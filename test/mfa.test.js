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
  const app = createApp(createSqlite(), { secret: 'test-secret-test-secret', setupKey: '' });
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
