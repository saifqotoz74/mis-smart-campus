'use strict';
// Push notifications through Firebase Cloud Messaging (HTTP v1). Free tier, no SDK:
// a service account signs a short JWT, Google swaps it for an access token, and we POST one message per device.
// Off unless FIREBASE_SERVICE_ACCOUNT is set (raw JSON or base64 of the JSON). Never blocks the action that caused a notification.
const crypto = require('node:crypto');

const schema = [
  `CREATE TABLE IF NOT EXISTS device_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), token TEXT NOT NULL UNIQUE,
    platform TEXT NOT NULL DEFAULT 'android', created_at TEXT NOT NULL, last_seen TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS devtok_user ON device_tokens(user_id)`,
  `CREATE TABLE IF NOT EXISTS push_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, ts TEXT NOT NULL, tokens INTEGER NOT NULL DEFAULT 0,
    accepted INTEGER NOT NULL DEFAULT 0, detail TEXT NOT NULL DEFAULT '')`,
];

const MAX_PER_USER = 5;
// A token that registered moments ago can be rejected as UNREGISTERED while FCM catches up. Keep it through this window.
const FRESH_MS = 5 * 60 * 1000;
const b64url = (b) => Buffer.from(b).toString('base64url');

function parseAccount(raw) {
  if (!raw) return null;
  try {
    const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const j = JSON.parse(text);
    return j && j.private_key && j.client_email && j.project_id ? j : null;
  } catch { return null; }
}

function createPusher({ db, env = process.env, fetchImpl = globalThis.fetch, now = () => Date.now(), timeoutMs = 8000 } = {}) {
  const account = parseAccount(env.FIREBASE_SERVICE_ACCOUNT);
  let cached = null;

  async function accessToken() {
    if (cached && cached.exp - 60000 > now()) return cached.token;
    const iat = Math.floor(now() / 1000);
    const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = b64url(JSON.stringify({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 }));
    const sig = crypto.sign('RSA-SHA256', Buffer.from(head + '.' + claim), account.private_key).toString('base64url');
    const res = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + sig,
    });
    const j = await res.json();
    if (!j.access_token) throw new Error('FCM auth failed');
    cached = { token: j.access_token, exp: now() + (Number(j.expires_in) || 3600) * 1000 };
    return cached.token;
  }

  async function register(userId, token, platform) {
    const ts = new Date(now()).toISOString();
    // A device belongs to whoever signed in last, so a shared phone never pings the previous user.
    const r = await db.query('UPDATE device_tokens SET user_id = ?, platform = ?, last_seen = ? WHERE token = ?', [userId, platform, ts, token]);
    if (!r.changes) {
      await db.query('INSERT INTO device_tokens(user_id,token,platform,created_at,last_seen) VALUES (?,?,?,?,?)', [userId, token, platform, ts, ts]);
      const old = (await db.query('SELECT id FROM device_tokens WHERE user_id = ? ORDER BY last_seen DESC, id DESC', [userId])).rows.slice(MAX_PER_USER);
      for (const o of old) await db.query('DELETE FROM device_tokens WHERE id = ?', [o.id]);
    }
  }

  async function unregister(userId, token) {
    await db.query('DELETE FROM device_tokens WHERE token = ? AND user_id = ?', [token, userId]);
  }

  async function log(userId, tokens, accepted, detail) {
    try {
      await db.query('INSERT INTO push_log(user_id,ts,tokens,accepted,detail) VALUES (?,?,?,?,?)', [userId, new Date(now()).toISOString(), tokens, accepted, String(detail || '').slice(0, 300)]);
      await db.query('DELETE FROM push_log WHERE id <= (SELECT MAX(id) FROM push_log) - 200');
    } catch { /* logging is best effort */ }
  }

  /** Sends one push to every device of the user. Returns how many were accepted. Never throws. Every attempt leaves a push_log row (counts and FCM error codes only). */
  async function sendToUser(userId, { title, body, kind, id }) {
    if (!account) return 0;
    let count = 0, ok = 0; const notes = [];
    try {
      const tokens = (await db.query('SELECT token, last_seen FROM device_tokens WHERE user_id = ?', [userId])).rows;
      count = tokens.length;
      if (!count) { await log(userId, 0, 0, 'no device tokens'); return 0; }
      const work = (async () => {
        const at = await accessToken();
        for (const t of tokens) {
          const res = await fetchImpl('https://fcm.googleapis.com/v1/projects/' + account.project_id + '/messages:send', {
            method: 'POST', headers: { authorization: 'Bearer ' + at, 'content-type': 'application/json' },
            body: JSON.stringify({ message: { token: t.token,
              notification: { title: String(title).slice(0, 120), body: String(body || '').slice(0, 300) },
              data: { route: 'notifications', kind: String(kind || ''), id: String(id || '') },
              android: { priority: 'HIGH', notification: { icon: 'ic_stat_mis', color: '#0E6556' } } } }),
          });
          if (res.ok) { ok++; continue; }
          const e = await res.json().catch(() => ({}));
          const err = (e && e.error) || {};
          const codes = (err.details || []).map((d) => d.errorCode).filter(Boolean).join(',');
          notes.push('http ' + res.status + ' ' + (err.status || '') + ' ' + codes + ' ' + String(err.message || '').slice(0, 80));
          // Drop only tokens FCM says are dead, and only once they are older than FRESH_MS. A malformed payload must not wipe good tokens.
          const dead = err.status === 'NOT_FOUND' || codes.includes('UNREGISTERED') || /not a valid FCM registration token/i.test(String(err.message || ''));
          const age = now() - Date.parse(t.last_seen);
          if (dead && !(age < FRESH_MS)) await db.query('DELETE FROM device_tokens WHERE token = ?', [t.token]);
          else if (dead) notes.push('kept fresh token');
        }
      })();
      let timer; const timeout = new Promise((r) => { timer = setTimeout(() => r('timeout'), timeoutMs); timer.unref?.(); });
      const out = await Promise.race([work.then(() => 'done'), timeout]);
      clearTimeout(timer);
      if (out === 'timeout') notes.push('timeout after ' + timeoutMs + 'ms');
    } catch (err) { notes.push('error ' + String((err && err.message) || err).slice(0, 100)); }
    await log(userId, count, ok, notes.join('; '));
    return ok;
  }

  async function recent(limit = 20) { return (await db.query('SELECT id,user_id,ts,tokens,accepted,detail FROM push_log ORDER BY id DESC LIMIT ?', [limit])).rows; }
  return { enabled: !!account, register, unregister, sendToUser, recent };
}

module.exports = { createPusher, schema, parseAccount };
