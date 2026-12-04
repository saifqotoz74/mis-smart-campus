'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');
const { createPusher } = require('../lib/push');

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const ACCOUNT = { type: 'service_account', project_id: 'demo-proj', client_email: 'x@demo-proj.iam.gserviceaccount.com', private_key: privateKey };

function fakeFetch(log, { failTokens = [] } = {}) {
  return async (url, opts) => {
    log.push({ url, opts });
    if (url.includes('oauth2')) return { ok: true, json: async () => ({ access_token: 'at-1', expires_in: 3600 }) };
    const msg = JSON.parse(opts.body).message;
    if (failTokens.includes(msg.token)) return { ok: false, json: async () => ({ error: { status: 'NOT_FOUND' } }) };
    return { ok: true, json: async () => ({ name: 'm' }) };
  };
}

async function setup(fetchLog, extra) {
  const db = createSqlite();
  const push = createPusher({ db, env: { FIREBASE_SERVICE_ACCOUNT: Buffer.from(JSON.stringify(ACCOUNT)).toString('base64') }, fetchImpl: fakeFetch(fetchLog, extra) });
  const app = createApp(db, { secret: 'test-secret-test-secret', setupKey: '', push });
  const call = (method, path, body, token) => app.handle({ method, path: '/api/v1' + path, body, query: {}, headers: token ? { authorization: 'Bearer ' + token } : {} });
  const T = (await call('POST', '/setup', { name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh' })).json.token;
  const b = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const u = await call('POST', '/users', { name: 'Tina', username: 'tina', password: 'password-1', role: 'teacher', branch_id: b }, T);
  const tok = (await call('POST', '/login', { username: 'tina', password: 'password-1' })).json.token;
  return { db, call, T, b, push, tinaId: u.json.id, tinaTok: tok };
}

test('a real notification (new homework) fans out as a push to the parent device', async () => {
  const log = [];
  const w = await setup(log);
  const call = w.call, T = w.T, b = w.b;
  const y = (await call('POST', '/years', { name: '2026-27', starts_on: '2026-09-01', ends_on: '2027-06-30', branch_id: b }, T)).json.id;
  const g = (await call('POST', '/grades', { name: 'G5', branch_id: b }, T)).json.id;
  const math = (await call('POST', '/subjects', { code: 'MATH', name: 'Math', branch_id: b }, T)).json.id;
  const cls = (await call('POST', '/classes', { name: 'A', year_id: y, grade_id: g, capacity: 10, branch_id: b }, T)).json.id;
  await call('PUT', '/classes/' + cls + '/subjects/' + math, { teacher_id: w.tinaId }, T);
  const kid = (await call('POST', '/students', { full_name: 'Ali', dob: '2016-01-01', gender: 'male', class_id: cls, branch_id: b }, T)).json.id;
  await call('POST', '/students/' + kid + '/guardians', { full_name: 'Dad', phone: '0100', username: 'dad1', password: 'password-1' }, T);
  const P = (await call('POST', '/login', { username: 'dad1', password: 'password-1' })).json.token;
  assert.equal((await call('POST', '/devices', { token: 'dad-phone', platform: 'android' }, P)).json.push, true);
  const due = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);
  const r = await call('POST', '/classes/' + cls + '/homework', { title: 'Sheet 1', subject_id: math, due_on: due }, w.tinaTok);
  assert.equal(r.status, 200);
  const send = log.find((l) => l.url.includes('/messages:send'));
  assert.ok(send, 'a push was sent');
  assert.ok(send.url.includes('/projects/demo-proj/'));
  assert.equal(send.opts.headers.authorization, 'Bearer at-1');
  const m = JSON.parse(send.opts.body).message;
  assert.equal(m.token, 'dad-phone');
  assert.equal(m.notification.title, 'New homework: Sheet 1');
  assert.equal(m.data.route, 'notifications');
  assert.equal(m.data.kind, 'homework');
  const nid = (await call('GET', '/notifications', null, P)).json.notifications[0].id;
  assert.equal(m.data.id, String(nid));
});

test('the OAuth token is signed RS256 and cached', async () => {
  const log = [];
  const w = await setup(log);
  await w.call('POST', '/devices', { token: 'dev-token-1' }, w.tinaTok);
  await w.push.sendToUser(w.tinaId, { title: 'a' });
  await w.push.sendToUser(w.tinaId, { title: 'b' });
  const auth = log.filter((l) => l.url.includes('oauth2'));
  assert.equal(auth.length, 1);
  const jwt = /assertion=([^&]+)/.exec(auth[0].opts.body)[1].split('.');
  assert.equal(JSON.parse(Buffer.from(jwt[0], 'base64url')).alg, 'RS256');
  const pub = crypto.createPublicKey(privateKey);
  assert.ok(crypto.verify('RSA-SHA256', Buffer.from(jwt[0] + '.' + jwt[1]), pub, Buffer.from(jwt[2], 'base64url')));
  assert.equal(JSON.parse(Buffer.from(jwt[1], 'base64url')).scope, 'https://www.googleapis.com/auth/firebase.messaging');
});

test('dead tokens are removed, other devices still get the message', async () => {
  const log = [];
  const w = await setup(log, { failTokens: ['dead'] });
  await w.call('POST', '/devices', { token: 'dead' }, w.tinaTok);
  await w.call('POST', '/devices', { token: 'alive' }, w.tinaTok);
  await w.db.query("UPDATE device_tokens SET last_seen = '2020-01-01T00:00:00.000Z' WHERE token = 'dead'");
  assert.equal(await w.push.sendToUser(w.tinaId, { title: 'x' }), 1);
  const left = (await w.db.query('SELECT token FROM device_tokens')).rows.map((r) => r.token);
  assert.deepEqual(left, ['alive']);
});

test('a token that registered moments ago survives an early UNREGISTERED', async () => {
  const log = [];
  const w = await setup(log, { failTokens: ['fresh'] });
  await w.call('POST', '/devices', { token: 'fresh' }, w.tinaTok);
  assert.equal(await w.push.sendToUser(w.tinaId, { title: 'x' }), 0);
  assert.equal((await w.db.query('SELECT 1 FROM device_tokens WHERE token = ?', ['fresh'])).rows.length, 1);
});

test('cron routes need the cron secret', async () => {
  const get = (app, path, auth) => app.handle({ method: 'GET', path: '/api/v1' + path, query: {}, headers: auth ? { authorization: auth } : {} });
  const app = createApp(createSqlite(), { secret: 'test-secret-test-secret', cronSecret: 'cron-secret-for-tests' });
  for (const p of ['/cron/reminders', '/cron/installments']) {
    assert.equal((await get(app, p)).status, 401);
    assert.equal((await get(app, p, 'Bearer wrong-secret')).status, 401);
    assert.equal((await get(app, p, 'Bearer cron-secret-for-tests')).status, 200);
  }
  const closed = createApp(createSqlite(), { secret: 'test-secret-test-secret' });
  assert.equal((await get(closed, '/cron/reminders')).status, 401);
  assert.equal((await get(closed, '/cron/reminders', 'Bearer ')).status, 401);
});

test('a shared device moves to whoever signed in last and sign-out removes it', async () => {
  const log = [];
  const w = await setup(log);
  await w.call('POST', '/devices', { token: 'shared' }, w.tinaTok);
  await w.call('POST', '/devices', { token: 'shared' }, w.T);
  let rows = (await w.db.query('SELECT user_id FROM device_tokens WHERE token = ?', ['shared'])).rows;
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].user_id, w.tinaId);
  await w.call('POST', '/devices/remove', { token: 'shared' }, w.T);
  assert.equal((await w.db.query('SELECT 1 FROM device_tokens')).rows.length, 0);
});

test('at most 5 devices per user, devices need a sign-in, and no key means no push and no failure', async () => {
  const log = [];
  const w = await setup(log);
  for (let i = 0; i < 7; i++) await w.call('POST', '/devices', { token: 't' + i }, w.tinaTok);
  assert.equal((await w.db.query('SELECT 1 FROM device_tokens WHERE user_id = ?', [w.tinaId])).rows.length, 5);
  assert.equal((await w.call('POST', '/devices', { token: 'zz' })).status, 401);
  assert.equal((await w.call('POST', '/devices', {}, w.tinaTok)).status, 400);
  const off = createPusher({ db: w.db, env: {}, fetchImpl: () => { throw new Error('no network'); } });
  assert.equal(off.enabled, false);
  assert.equal(await off.sendToUser(w.tinaId, { title: 'x' }), 0);
});

test('a failing push never breaks the action that wrote the notification', async () => {
  const log = [];
  const w = await setup(log);
  const boom = createPusher({ db: w.db, env: { FIREBASE_SERVICE_ACCOUNT: JSON.stringify(ACCOUNT) }, fetchImpl: async () => { throw new Error('network down'); } });
  await w.call('POST', '/devices', { token: 'dev' }, w.tinaTok);
  assert.equal(await boom.sendToUser(w.tinaId, { title: 'x' }), 0);
});

test('test-me pushes only to the caller own devices, super admin only, one per 30 seconds', async () => {
  const log = [];
  const w = await setup(log);
  const mk = async (u, role) => { await w.call('POST', '/users', role === 'super_admin' ? { name: u, username: u, password: 'password-1', role } : { name: u, username: u, password: 'password-1', role, branch_id: w.b }, w.T); return (await w.call('POST', '/login', { username: u, password: 'password-1' })).json.token; };
  const S = await mk('sup1', 'super_admin');
  const A = await mk('adm1', 'branch_admin');
  await w.call('POST', '/devices', { token: 'sup-phone' }, S);
  await w.call('POST', '/devices', { token: 'tina-phone' }, w.tinaTok);
  assert.equal((await w.call('POST', '/push/test-me', {}, w.tinaTok)).status, 403);
  assert.equal((await w.call('POST', '/push/test-me', {}, A)).status, 403);
  assert.equal((await w.call('POST', '/push/test-me', {})).status, 401);
  assert.equal(log.filter((l) => l.url.includes('/messages:send')).length, 0, 'denied callers send nothing');
  const r = await w.call('POST', '/push/test-me', {}, S);
  assert.equal(r.status, 200);
  assert.equal(r.json.tokens, 1);
  assert.equal(r.json.accepted, 1);
  const sent = log.filter((l) => l.url.includes('/messages:send')).map((l) => JSON.parse(l.opts.body).message.token);
  assert.deepEqual(sent, ['sup-phone']);
  const row = (await w.call('GET', '/push/log', null, S)).json.log[0];
  assert.equal(row.tokens, 1); assert.equal(row.accepted, 1);
  assert.equal((await w.call('POST', '/push/test-me', {}, S)).status, 429);
  assert.equal(log.filter((l) => l.url.includes('/messages:send')).length, 1, 'rate limited call sends nothing');
});

test('test-user pushes to the chosen user only, super admin only, one per 30 seconds', async () => {
  const log = [];
  const w = await setup(log);
  const call = w.call;
  await call('POST', '/users', { name: 'Adm', username: 'adm1', password: 'password-1', role: 'branch_admin', branch_id: w.b }, w.T);
  const A = (await call('POST', '/login', { username: 'adm1', password: 'password-1' })).json.token;
  await call('POST', '/devices', { token: 'owner-phone' }, w.T);
  await call('POST', '/devices', { token: 'tina-phone' }, w.tinaTok);
  const sends = () => log.filter((l) => l.url.includes('/messages:send')).length;
  assert.equal((await call('POST', '/push/test-user', { user_id: w.tinaId })).status, 401);
  assert.equal((await call('POST', '/push/test-user', { user_id: w.tinaId }, w.tinaTok)).status, 403);
  assert.equal((await call('POST', '/push/test-user', { user_id: w.tinaId }, A)).status, 403);
  assert.equal((await call('POST', '/push/test-user', {}, w.T)).status, 400);
  assert.equal((await call('POST', '/push/test-user', { user_id: 9999 }, w.T)).status, 404);
  assert.equal(sends(), 0, 'denied callers send nothing');
  const r = await call('POST', '/push/test-user', { user_id: w.tinaId }, w.T);
  assert.equal(r.status, 200);
  assert.equal(r.json.tokens, 1);
  assert.equal(r.json.accepted, 1);
  const sent = log.filter((l) => l.url.includes('/messages:send')).map((l) => JSON.parse(l.opts.body).message.token);
  assert.deepEqual(sent, ['tina-phone'], 'only the chosen user gets it, never the admin own phone');
  const row = (await call('GET', '/push/log', null, w.T)).json.log[0];
  assert.equal(row.user_id, w.tinaId); assert.equal(row.tokens, 1); assert.equal(row.accepted, 1);
  const a = (await call('GET', '/audit', null, w.T)).json.audit[0];
  assert.equal(a.action, 'push_test'); assert.equal(a.entity, 'user'); assert.equal(a.entity_id, w.tinaId);
  assert.match(a.detail, /to tina/);
  assert.equal((await call('POST', '/push/test-user', { user_id: w.tinaId }, w.T)).status, 429);
  assert.equal(sends(), 1, 'rate limited call sends nothing');
});
