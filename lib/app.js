'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const SCHEMA = require('./schema').concat(require('./schema-lms'), require('./timetable-plus').schema, require('./report-extra').schema, require('./finance-plus').schema, require('./sis-plus').schema, require('./hr-plus').schema, require('./portal-plus').schema, require('./admin-plus').schema, require('./teacher-plus').schema, require('./driver-plus').schema, require('./push').schema).concat([
  // A nurse, a librarian or an accounts clerk is not a users row: the users table's role list is
  // fixed and was deliberately left alone. They get their own table, the same way drivers did.
  `CREATE TABLE IF NOT EXISTS staff_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id),
    role TEXT NOT NULL CHECK (role IN ('nurse','librarian','accounts')),
    name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, pass_hash TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)), created_at TEXT NOT NULL)`,
  // A staff account's sign-ins. Same columns and meaning as sessions; the owner is staff_accounts, which
  // is why it cannot share that table's foreign key to users. One helper (sessionsOf) is the only code
  // that knows there are two tables.
  `CREATE TABLE IF NOT EXISTS staff_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, staff_id INTEGER NOT NULL REFERENCES staff_accounts(id), device TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0,1)))`,
  `CREATE INDEX IF NOT EXISTS staff_session_owner ON staff_sessions(staff_id, revoked)`,
  // Whoever did a thing is a user or a staff account. One view means every screen that shows the
  // actor's name shows it for both, and an action can never read as anonymous.
  `CREATE VIEW IF NOT EXISTS actors AS
    SELECT id, name, username, role FROM users
    UNION ALL SELECT -id AS id, name, username, role FROM staff_accounts`,
]);
const pbkdf2 = promisify(crypto.pbkdf2);

const ITER = 120000;
const SESSION_HOURS = 12;
const SESSION_MAX_DAYS = 7;
const ROLES = ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'finance', 'parent', 'student'];
const GLOBAL = ['super_admin', 'executive'];

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => new HttpError(400, m);

// ---------- helpers ----------
const nowIso = () => new Date().toISOString();
function b64u(buf) { return Buffer.from(buf).toString('base64url'); }

// ---------- TOTP (RFC 6238, SHA1, 6 digits, 30s) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32enc(buf) { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; }
function b32dec(str) { let bits = ''; for (const c of String(str).toUpperCase().replace(/=+$/, '')) { const v = B32.indexOf(c); if (v < 0) throw new Error('bad base32'); bits += v.toString(2).padStart(5, '0'); } const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); }
function hotp(secret, step) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', b32dec(secret)).update(c).digest();
  const o = h[19] & 15;
  return String(((h[o] & 127) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1000000).padStart(6, '0');
}
// returns the matching step (within +-1 window) or 0
function totpCheck(secret, code, now = Date.now()) {
  if (!/^\d{6}$/.test(String(code || ''))) return 0;
  const cur = Math.floor(now / 30000);
  for (const st of [cur, cur - 1, cur + 1]) if (crypto.timingSafeEqual(Buffer.from(hotp(secret, st)), Buffer.from(String(code)))) return st;
  return 0;
}

async function hashPw(pw) {
  const salt = crypto.randomBytes(16);
  const h = await pbkdf2(pw, salt, ITER, 32, 'sha256');
  return ['pbkdf2', ITER, salt.toString('base64'), h.toString('base64')].join('$');
}
async function checkPw(pw, stored) {
  const [kind, it, salt, hash] = String(stored).split('$');
  if (kind !== 'pbkdf2') return false;
  const h = await pbkdf2(pw, Buffer.from(salt, 'base64'), Number(it), 32, 'sha256');
  const a = Buffer.from(hash, 'base64');
  return a.length === h.length && crypto.timingSafeEqual(a, h);
}
function sign(secret, payload) {
  const body = b64u(JSON.stringify(payload));
  const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return body + '.' + mac;
}
function verify(secret, token) {
  if (typeof token !== 'string') return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const want = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(mac), b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!p.exp || p.exp < Date.now()) return null;
    return p;
  } catch { return null; }
}

function str(v, name, { max = 200, required = false } = {}) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw bad(name + ' must be text');
  v = v.trim();
  if (required && !v) throw bad(name + ' is required');
  if (v.length > max) throw bad(name + ' is too long');
  return v;
}
function int(v, name, { min = 0, max = 1e9, required = true } = {}) {
  if (v === undefined || v === null || v === '') { if (required) throw bad(name + ' is required'); return null; }
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(name + ' is invalid');
  return n;
}
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
function date(v, name, required = true) {
  if (!v && !required) return '';
  if (typeof v !== 'string' || !DATE_RE.test(v) || isNaN(Date.parse(v + 'T00:00:00Z'))) throw bad(name + ' must be YYYY-MM-DD');
  return v;
}
function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // block spreadsheet formula injection
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCsv(cols, rows) {
  return '\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n') + '\r\n';
}
const money = (c) => (c / 100).toFixed(2);



// ---------- permissions ----------
// Role -> permission matrix. Record-level rules (own branch, own classes, own children) are applied in the routes.
const PERMS = {
  super_admin: ['*'],
  executive: ['approvals:read', 'visitors:read', 'bi:executive', 'bi:branch', 'insights', 'events:read', 'comms:read', 'cafeteria:read', 'transport:read', 'hr:read', 'library:read', 'inventory:read', 'procure:read', 'academics:read', 'grades:read', 'timetable:read', 'students:read', 'admissions:read', 'attendance:read', 'finance:read', 'audit:read', 'export'],
  branch_admin: ['approvals:read', 'visitors:read', 'office:manage', 'bi:branch', 'insights', 'events:read', 'events:write', 'smartid:read', 'smartid:write', 'comms:read', 'comms:write', 'chat', 'chat:moderate', 'health:read', 'health:write', 'cafeteria:read', 'cafeteria:write', 'transport:read', 'transport:write', 'hr:read', 'hr:write', 'library:read', 'library:write', 'inventory:read', 'inventory:write', 'procure:read', 'procure:request', 'procure:approve', 'users:manage', 'grades:read', 'grades:write', 'homework:write', 'timetable:read', 'timetable:write', 'academics:read', 'academics:write', 'students:read', 'students:write', 'admissions:read', 'admissions:write', 'admissions:decide', 'attendance:read', 'attendance:write', 'finance:read', 'finance:write', 'audit:read', 'export'],
  principal: ['approvals:read', 'visitors:read', 'bi:branch', 'insights', 'events:read', 'comms:read', 'cafeteria:read', 'transport:read', 'library:read', 'inventory:read', 'procure:read', 'academics:read', 'grades:read', 'timetable:read', 'students:read', 'admissions:read', 'admissions:decide', 'attendance:read', 'finance:read', 'audit:read', 'export'],
  teacher: ['approvals:read', 'bi:teacher', 'insights', 'chat', 'events:read', 'library:read', 'procure:request', 'academics:read', 'students:read', 'attendance:read', 'attendance:write', 'grades:read', 'grades:write', 'homework:write', 'timetable:read'],
  finance: ['approvals:read', 'events:read', 'cafeteria:read', 'procure:read', 'procure:request', 'inventory:read', 'academics:read', 'students:read', 'finance:read', 'finance:write', 'export'],
  parent: ['portal', 'chat'],
  student: ['portal']
};
// Each job gets the shortest permission list that does its work, and nothing else.
const STAFF_ROLES = ['nurse', 'librarian', 'accounts'];
Object.assign(PERMS, {
  nurse: ['health:read', 'health:write', 'students:read'],
  librarian: ['library:read', 'library:write', 'students:read'],
  accounts: ['finance:read', 'finance:write', 'students:read', 'export'],
});
const can = (user, perm) => !!user && (PERMS[user.role].includes('*') || PERMS[user.role].includes(perm));
function need(user, perm) {
  if (!user) throw new HttpError(401, 'Sign in required');
  if (perm !== 'auth' && !can(user, perm)) throw new HttpError(403, 'Your role cannot do this');
}
const MANAGEABLE = { super_admin: ROLES, branch_admin: ['principal', 'teacher', 'finance', 'parent', 'student'] };
const todayUtc = () => new Date().toISOString().slice(0, 10);
const dayNum = (d) => Date.parse(d + 'T00:00:00Z') / 86400e3;
const addDays = (d, n) => new Date((dayNum(d) + n) * 86400e3).toISOString().slice(0, 10);
const pad = (n, w) => String(n).padStart(w, '0');
const like = (q) => '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
const oneOf = (v, list, name) => { if (!list.includes(v)) throw bad(name + ' is invalid'); return v; };

// ---------- app ----------
function createApp(db, { secret, setupKey = '', mfaKey = '', push = null, cronSecret = '' }) {
  const pusher = push || require('./push').createPusher({ db });
  // Scheduled jobs under /cron/ run only with the shared secret (Vercel sends it as a Bearer header). No secret set means closed.
  const cronAuth = (headers) => {
    const got = Buffer.from(String((headers && (headers.authorization || headers.Authorization)) || '')), want = Buffer.from('Bearer ' + cronSecret);
    if (!cronSecret || got.length !== want.length || !crypto.timingSafeEqual(got, want)) throw new HttpError(401, 'Cron secret required');
  };
  if (!secret || secret.length < 16) throw new Error('SESSION_SECRET must be at least 16 characters');
  let ready = null, fin = null;
  const init = () => (ready ||= (async () => { for (const s of SCHEMA) await db.query(s); await migrateMfa(); await addNameColumns(); await repairDerived(); })().catch((e) => { ready = null; throw e; }));
  // TOTP secrets are encrypted at rest: AES-256-GCM, key derived (HKDF) from MFA_KEY, row bound to the user id.
  const mfaReady = !!mfaKey && mfaKey.length >= 32;
  const mfaKeyBuf = mfaReady ? Buffer.from(crypto.hkdfSync('sha256', mfaKey, 'mis-mfa-salt', 'mis-totp-secret-v1', 32)) : null;
  const needMfaKey = () => { if (!mfaReady) throw new HttpError(503, 'Two-factor is not available: MFA_KEY is not set on the server'); };
  const sealSecret = (plain, uid) => {
    needMfaKey();
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', mfaKeyBuf, iv);
    c.setAAD(Buffer.from('user:' + uid));
    const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
  };
  const openSecret = (stored, uid) => {
    if (!stored.startsWith('v1:')) return stored; // legacy plaintext, migrated at startup
    needMfaKey();
    const [, iv, tag, ct] = stored.split(':');
    const d = crypto.createDecipheriv('aes-256-gcm', mfaKeyBuf, Buffer.from(iv, 'base64'));
    d.setAAD(Buffer.from('user:' + uid)); d.setAuthTag(Buffer.from(tag, 'base64'));
    try { return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8'); } catch { throw new HttpError(500, 'Two-factor secret could not be decrypted (wrong MFA_KEY?)'); }
  };
  // The rows are the truth; paid_cents and a copy's 'loaned' status are caches over them. Nothing in the
  // code can make them disagree on purpose (no write-off, no manual "paid", no route that marks a copy lost),
  // so the repair lets the rows win, but only in the two safe directions for copies (available with an open
  // loan becomes loaned; loaned with none becomes available), never touches a 'lost' copy, and logs every
  // row it changes with the old and new value.
  const PAID_SQL = '(SELECT COALESCE(SUM(amount_cents),0) FROM payments WHERE invoice_id = invoices.id) - (SELECT COALESCE(SUM(amount_cents),0) FROM refunds WHERE invoice_id = invoices.id)';
  const COPY_SQL = "CASE WHEN status = 'available' AND EXISTS (SELECT 1 FROM loans WHERE copy_id = book_copies.id AND returned_on IS NULL) THEN 'loaned' WHEN status = 'loaned' AND NOT EXISTS (SELECT 1 FROM loans WHERE copy_id = book_copies.id AND returned_on IS NULL) THEN 'available' ELSE status END";
  const recomputePaid = (id) => db.query('UPDATE invoices SET paid_cents = ' + PAID_SQL + ' WHERE id = ?', [id]);
  const recomputeCopy = (id) => db.query('UPDATE book_copies SET status = ' + COPY_SQL + ' WHERE id = ?', [id]);
  // An invoice with a stored total but no payment rows at all looks like imported data, not a crash, so it is
  // reported and never changed. Every change is also written to the audit log (user_id empty) so that
  // "which rows did the boot repair touch" can be answered from the database the next day.
  async function repairDerived() {
    let fixed = 0, refused = 0, copies = 0;
    const note = (branch, entity, id, detail, action = 'repair') => db.query('INSERT INTO audit(ts,user_id,branch_id,action,entity,entity_id,detail) VALUES (?,NULL,?,?,?,?,?)', [nowIso(), branch, action, entity, id, detail]).catch(() => {});
    try {
      for (const r of (await db.query('SELECT id, branch_id, paid_cents AS was, ' + PAID_SQL + ' AS now, (SELECT COUNT(*) FROM payments WHERE invoice_id = invoices.id) AS np FROM invoices WHERE paid_cents <> ' + PAID_SQL)).rows) {
        if (!r.np) {
          refused++;
          const why = 'refused: total ' + r.was + ' not changed to ' + r.now + ', the invoice has no payment rows';
          console.warn('repair: invoice ' + r.id + ' ' + why);
          // One row per distinct refusal, not one per boot.
          if (!(await one("SELECT id FROM audit WHERE action = 'repair_refused' AND entity = 'invoice' AND entity_id = ? AND detail = ?", [r.id, why]))) await note(r.branch_id, 'invoice', r.id, why, 'repair_refused');
          continue;
        }
        try { await recomputePaid(r.id); fixed++; console.warn('repair: invoice ' + r.id + ' total ' + r.was + ' -> ' + r.now); await note(r.branch_id, 'invoice', r.id, 'total ' + r.was + ' -> ' + r.now + ' from its payments and refunds'); }
        catch (e) { refused++; console.warn('repair: invoice ' + r.id + ' left as it was: ' + e.message); await note(r.branch_id, 'invoice', r.id, 'refused: total ' + r.was + ' not changed to ' + r.now + ', ' + e.message, 'repair_refused'); }
      }
      for (const r of (await db.query('SELECT id, branch_id, status AS was, ' + COPY_SQL + ' AS now FROM book_copies WHERE status <> ' + COPY_SQL)).rows) {
        await recomputeCopy(r.id); copies++;
        console.warn('repair: copy ' + r.id + ' ' + r.was + ' -> ' + r.now);
        await note(r.branch_id, 'book_copy', r.id, r.was + ' -> ' + r.now + ' from its loans');
      }
      if (fixed || refused || copies) console.warn('repair done: ' + fixed + ' invoice totals changed, ' + refused + ' invoices refused, ' + copies + ' copy statuses changed');
    } catch (e) { console.warn('derived totals not repaired (' + fixed + ' invoices and ' + copies + ' copies changed before it stopped): ' + e.message); }
  }
  // Fails soft: an unexpected answer from the driver logs and skips instead of stopping boot.
  async function addNameColumns() {
    try {
      for (const [t, c] of [['payments', 'received_by_name'], ['clinic_visits', 'by_name']]) {
        const have = (await db.query('SELECT name FROM pragma_table_info(?)', [t])).rows.some((r) => r.name === c);
        if (!have) await db.query('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' TEXT');
      }
    } catch (e) { console.warn('name columns not added: ' + e.message); }
  }
  async function migrateMfa() {
    if (!mfaReady) return;
    const rows = (await db.query("SELECT user_id, secret FROM user_mfa WHERE secret NOT LIKE 'v1:%'")).rows;
    for (const r of rows) await db.query('UPDATE user_mfa SET secret = ? WHERE user_id = ? AND secret = ?', [sealSecret(r.secret, r.user_id), r.user_id, r.secret]);
  }
  const one = async (sql, args) => (await db.query(sql, args)).rows[0] || null;
  const all = async (sql, args) => (await db.query(sql, args)).rows;
  const count = async (sql, args) => (await one(sql, args)).n || 0;

  async function audit(user, action, entity, entityId, detail = '', branchId = null) {
    try { await db.query('INSERT INTO audit(ts,user_id,branch_id,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?,?)', [nowIso(), user ? user.id : null, branchId || (user && user.branch_id) || null, action, entity, entityId, detail]); } catch { /* audit must not break the request */ }
  }

  // ----- sessions -----
  async function authenticate(headers) {
    const m = /^Bearer (.+)$/.exec(headers.authorization || headers.Authorization || '');
    if (!m) return null;
    const p = verify(secret, m[1]);
    if (!p) return null;
    // A staff account carries its own claim, so it never needs a sessions row and cannot be mistaken
    // for a user: its id is negative everywhere it appears, which is what the actors view keys on.
    if (p.stf) {
      if (!p.sid) return null;
      const s = await sessionsOf({ staff: true }).live(p.sid);
      if (!s || s.staff_id !== p.stf) return null;
      const st = await one('SELECT * FROM staff_accounts WHERE id = ? AND active = 1', [p.stf]);
      if (!st) return null;
      return { id: -st.id, username: st.username, name: st.name, role: st.role, branch_id: st.branch_id, active: 1, staff: true, sid: s.id };
    }
    if (!p.sid) return null;
    const s = await sessionsOf({}).live(p.sid);
    if (!s) return null;
    const u = await one('SELECT id, username, name, role, branch_id, active FROM users WHERE id = ?', [s.user_id]);
    if (!u || !u.active) return null;
    u.sid = s.id;
    return u;
  }
  // The one place that knows a session lives in sessions (owner users.id) or staff_sessions (owner
  // staff_accounts.id). Callers hand it the identity and never name a table. [who] is a user as
  // authenticate() returns it, or { staff: true }; a staff user's id is negative, the owner id is its
  // absolute value. Table and column names are constants, never taken from a request.
  function sessionsOf(who) {
    const staff = !!who.staff;
    const T = staff ? 'staff_sessions' : 'sessions', C = staff ? 'staff_id' : 'user_id';
    const owner = who.id === undefined ? null : staff ? -who.id : who.id;
    return {
      live: (sid) => one(`SELECT * FROM ${T} WHERE id = ? AND revoked = 0 AND expires_at > ?`, [sid, nowIso()]),
      byId: (sid) => one(`SELECT * FROM ${T} WHERE id = ?`, [sid]),
      open: (ownerId, device, createdAt, expiresAt) => db.query(`INSERT INTO ${T}(${C},device,created_at,expires_at) VALUES (?,?,?,?)`, [ownerId, device, createdAt, expiresAt]),
      revoke: (sid) => db.query(`UPDATE ${T} SET revoked = 1 WHERE id = ?`, [sid]),
      revokeMine: (sid) => db.query(`UPDATE ${T} SET revoked = 1 WHERE id = ? AND ${C} = ?`, [sid, owner]),
      revokeAll: () => db.query(`UPDATE ${T} SET revoked = 1 WHERE ${C} = ?`, [owner]),
      revokeOthers: (keep) => db.query(`UPDATE ${T} SET revoked = 1 WHERE ${C} = ? AND id <> ?`, [owner, keep]),
      list: () => all(`SELECT id, device, created_at, expires_at FROM ${T} WHERE ${C} = ? AND revoked = 0 AND expires_at > ? ORDER BY id DESC`, [owner, nowIso()]),
      owner,
    };
  }
  // A staff account's id is negative and has no users row, so a column that references users(id) takes
  // NULL for it. The audit log has no such reference and keeps the signed id: that is where the name stays.
  const ownerRef = (u) => (u.staff ? null : u.id);
  const staffPublic = (u) => ({ id: u.id, username: u.username, name: u.name, role: u.role, branch_id: u.branch_id, active: true, staff: true });
  const publicUser = (u) => ({ id: u.id, username: u.username, name: u.name, role: u.role, branch_id: u.branch_id, active: !!u.active });
  async function openSession(u, device) {
    const exp = Date.now() + SESSION_HOURS * 3600e3;
    const r = await db.query('INSERT INTO sessions(user_id,device,created_at,expires_at) VALUES (?,?,?,?)', [u.id, String(device || '').slice(0, 120), nowIso(), new Date(exp).toISOString()]);
    return { token: sign(secret, { sid: r.lastId, uid: u.id, exp }), user: publicUser(u) };
  }
  function validatePassword(pw) {
    if (typeof pw !== 'string' || pw.length < 8) throw bad('Password must be at least 8 characters');
    if (pw.length > 200) throw bad('Password is too long');
  }
  function validateUsername(u) {
    u = str(u, 'username', { required: true, max: 40 }).toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(u)) throw bad('Username: 3 to 40 letters, numbers, dot, dash or underscore');
    return u;
  }

  // ----- branch scope -----
  // Branch users are locked to their own branch. Global users (super admin, executive) pick one with branch_id or see all.
  function branchOf(user, src, required) {
    if (!GLOBAL.includes(user.role)) {
      if (src && src.branch_id && Number(src.branch_id) !== user.branch_id) throw new HttpError(403, 'That is another branch');
      return user.branch_id;
    }
    const b = src && src.branch_id ? int(src.branch_id, 'branch_id', { min: 1 }) : null;
    if (!b && required) throw bad('Choose a branch (branch_id)');
    return b;
  }
  function sameBranch(user, branchId) {
    if (!GLOBAL.includes(user.role) && user.branch_id !== branchId) throw new HttpError(404, 'Not found');
  }
  async function teacherClassIds(user) {
    return (await all('SELECT id AS c FROM classes WHERE homeroom_id = ? UNION SELECT class_id AS c FROM class_subjects WHERE teacher_id = ?', [user.id, user.id])).map((r) => r.c);
  }
  async function guardianChildIds(user) {
    return (await all('SELECT sg.student_id AS s FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE g.user_id = ?', [user.id])).map((r) => r.s);
  }
  // A single student, checked against branch and record-level rules. Anything not visible is "not found".
  async function studentFor(user, id) {
    const s = await one('SELECT * FROM students WHERE id = ?', [id]);
    if (!s) throw new HttpError(404, 'Student not found');
    sameBranch(user, s.branch_id);
    if (user.role === 'teacher') {
      const cls = await teacherClassIds(user);
      const e = cls.length ? await one(`SELECT 1 AS ok FROM enrollments WHERE student_id = ? AND status = 'active' AND class_id IN (${cls.map(() => '?').join(',')})`, [id, ...cls]) : null;
      if (!e) throw new HttpError(404, 'Student not found');
    } else if (user.role === 'parent') {
      if (!(await guardianChildIds(user)).includes(id)) throw new HttpError(404, 'Student not found');
    } else if (user.role === 'student') {
      if (s.user_id !== user.id) throw new HttpError(404, 'Student not found');
    }
    return s;
  }
  async function classFor(user, id) {
    const c = await one('SELECT c.*, g.name AS grade_name FROM classes c JOIN grade_levels g ON g.id = c.grade_id WHERE c.id = ?', [id]);
    if (!c) throw new HttpError(404, 'Class not found');
    sameBranch(user, c.branch_id);
    return c;
  }
  async function notify(userId, branchId, kind, title, body) {
    try {
      const r = await db.query('INSERT INTO notifications(branch_id,user_id,kind,title,body,created_at) VALUES (?,?,?,?,?,?)', [branchId, userId, kind, title, body || '', nowIso()]);
      await pusher.sendToUser(userId, { title, body, kind, id: r.lastId });
    } catch { /* never block the action */ }
  }

  const routes = [];
  const route = (method, pattern, perm, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), perm, fn });
  const ID = (v, n = 'id') => int(v, n, { min: 1 });

  // ----- public -----
  route('GET', '/health', null, async () => ({ ok: true, version: 'v1' }));
  route('GET', '/setup-status', null, async () => ({ needs_setup: (await count('SELECT COUNT(*) AS n FROM users')) === 0, needs_key: !!setupKey }));
  route('POST', '/setup', null, async ({ body }) => {
    if (setupKey) {
      const a = Buffer.from(String(body.setup_key || '')), b = Buffer.from(setupKey);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpError(403, 'Setup key is wrong');
    }
    const name = str(body.name, 'name', { required: true, max: 80 });
    const username = validateUsername(body.username);
    validatePassword(body.password);
    const code = str(body.branch_code, 'branch code', { required: true, max: 10 }).toUpperCase();
    if (!/^[A-Z0-9]{2,10}$/.test(code)) throw bad('Branch code: 2 to 10 letters or numbers');
    const bname = str(body.branch_name, 'branch name', { required: true, max: 80 });
    if (await count('SELECT COUNT(*) AS n FROM users')) throw new HttpError(409, 'Setup is already done');
    const pw = await hashPw(body.password);
    const r = await db.query("INSERT INTO users(username,name,role,branch_id,pw,active,created_at) SELECT ?,?,'super_admin',NULL,?,1,? WHERE NOT EXISTS (SELECT 1 FROM users)", [username, name, pw, nowIso()]);
    if (!r.changes) throw new HttpError(409, 'Setup is already done');
    const br = await db.query('INSERT INTO branches(code,name,city,active,created_at) VALUES (?,?,?,1,?)', [code, bname, str(body.city, 'city', { max: 60 }), nowIso()]);
    const u = await one('SELECT * FROM users WHERE username = ?', [username]);
    await audit(u, 'setup', 'user', u.id, 'first branch ' + code, br.lastId);
    return openSession(u, 'setup');
  });
  // A staff account signs in through the same door as everyone else; it just is not a users row.
  async function staffLogin(username, password, att, device) {
    const st = await one('SELECT * FROM staff_accounts WHERE username = ?', [username]);
    const ok = st ? await checkPw(password, st.pass_hash) : false;
    if (!st || !st.active || !ok) {
      const fails = (att ? att.fails : 0) + 1;
      const lock = fails >= 5 ? new Date(Date.now() + 10 * 60e3).toISOString() : '';
      await db.query('INSERT INTO login_attempts(username,fails,locked_until) VALUES (?,?,?) ON CONFLICT(username) DO UPDATE SET fails=excluded.fails, locked_until=excluded.locked_until', [username, lock ? 0 : fails, lock]);
      throw new HttpError(401, 'Wrong username or password');
    }
    await db.query('DELETE FROM login_attempts WHERE username = ?', [username]);
    const actor = { id: -st.id, name: st.name, branch_id: st.branch_id };
    await audit(actor, 'login', 'staff_account', st.id, st.role, st.branch_id);
    const exp = Date.now() + SESSION_HOURS * 3600e3;
    const ss = await sessionsOf({ staff: true }).open(st.id, String(device || '').slice(0, 120), nowIso(), new Date(exp).toISOString());
    return { token: sign(secret, { stf: st.id, sid: ss.lastId, exp }), user: { id: -st.id, username: st.username, name: st.name, role: st.role, branch_id: st.branch_id, active: true, staff: true } };
  }
  route('POST', '/login', null, async ({ body, headers }) => {
    const username = str(body.username, 'username', { required: true, max: 40 }).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const att = await one('SELECT * FROM login_attempts WHERE username = ?', [username]);
    if (att && att.locked_until && att.locked_until > nowIso()) throw new HttpError(429, 'Too many failed attempts. Try again in a few minutes.');
    const u = await one('SELECT * FROM users WHERE username = ?', [username]);
    if (!u) return staffLogin(username, password, att, (headers && (headers['user-agent'] || headers['User-Agent'])) || '');
    const ok = u ? await checkPw(password, u.pw) : (await checkPw(password, 'pbkdf2$1000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='), false);
    if (!ok || !u.active) {
      const fails = (att ? att.fails : 0) + 1;
      const lock = fails >= 5 ? new Date(Date.now() + 10 * 60e3).toISOString() : '';
      await db.query('INSERT INTO login_attempts(username,fails,locked_until) VALUES (?,?,?) ON CONFLICT(username) DO UPDATE SET fails=excluded.fails, locked_until=excluded.locked_until', [username, lock ? 0 : fails, lock]);
      throw new HttpError(401, 'Wrong username or password');
    }
    const mfa = await one('SELECT * FROM user_mfa WHERE user_id = ? AND enabled = 1', [u.id]);
    if (mfa) {
      const code = typeof body.code === 'string' ? body.code.replace(/\s/g, '') : '';
      if (!code) throw new HttpError(401, 'MFA code required');
      const st = totpCheck(openSecret(mfa.secret, u.id), code);
      const used = st ? (await db.query('UPDATE user_mfa SET last_step = ? WHERE user_id = ? AND last_step < ?', [st, u.id, st])).changes : 0;
      if (!st || !used) {
        const fails = (att ? att.fails : 0) + 1;
        const lock = fails >= 5 ? new Date(Date.now() + 10 * 60e3).toISOString() : '';
        await db.query('INSERT INTO login_attempts(username,fails,locked_until) VALUES (?,?,?) ON CONFLICT(username) DO UPDATE SET fails=excluded.fails, locked_until=excluded.locked_until', [username, lock ? 0 : fails, lock]);
        throw new HttpError(401, 'Wrong authentication code');
      }
    }
    await db.query('DELETE FROM login_attempts WHERE username = ?', [username]);
    await audit(u, 'login', 'user', u.id);
    return openSession(u, (headers && (headers['user-agent'] || headers['User-Agent'])) || '');
  });

  // ----- two-factor (TOTP) -----
  // Two-step verification belongs to users rows; a staff account has none to attach it to yet.
  const noStaffMfa = (u) => { if (u.staff) throw new HttpError(403, 'Two-step verification is not available for staff accounts yet'); };
  route('GET', '/mfa', 'auth', async ({ user }) => { const m = await one('SELECT enabled FROM user_mfa WHERE user_id = ?', [user.id]); return { enabled: !!(m && m.enabled) }; });
  route('POST', '/mfa/setup', 'auth', async ({ user }) => {
    noStaffMfa(user);
    needMfaKey();
    const m = await one('SELECT enabled FROM user_mfa WHERE user_id = ?', [user.id]);
    if (m && m.enabled) throw new HttpError(409, 'Two-factor is already on');
    const secret = b32enc(crypto.randomBytes(20));
    await db.query('INSERT INTO user_mfa(user_id,secret,enabled,last_step,created_at) VALUES (?,?,0,0,?) ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret, enabled=0, last_step=0', [user.id, sealSecret(secret, user.id), nowIso()]);
    return { secret, otpauth: 'otpauth://totp/MIS%20Smart%20Campus:' + encodeURIComponent(user.username) + '?secret=' + secret + '&issuer=MIS%20Smart%20Campus&digits=6&period=30' };
  });
  route('POST', '/mfa/enable', 'auth', async ({ user, body }) => {
    noStaffMfa(user);
    const m = await one('SELECT * FROM user_mfa WHERE user_id = ?', [user.id]);
    if (!m) throw bad('Start setup first');
    if (m.enabled) throw new HttpError(409, 'Two-factor is already on');
    const st = totpCheck(openSecret(m.secret, user.id), String(body.code || '').replace(/\s/g, ''));
    if (!st) throw bad('That code is not right');
    await db.query('UPDATE user_mfa SET enabled = 1, last_step = ? WHERE user_id = ?', [st, user.id]);
    await audit(user, 'mfa_enable', 'user', user.id);
    return { ok: true };
  });
  route('POST', '/mfa/disable', 'auth', async ({ user, body }) => {
    noStaffMfa(user);
    const m = await one('SELECT * FROM user_mfa WHERE user_id = ? AND enabled = 1', [user.id]);
    if (!m) throw new HttpError(409, 'Two-factor is not on');
    const u = await one('SELECT * FROM users WHERE id = ?', [user.id]);
    if (!(await checkPw(String(body.password || ''), u.pw))) throw new HttpError(403, 'Wrong password');
    if (!totpCheck(openSecret(m.secret, user.id), String(body.code || '').replace(/\s/g, ''))) throw bad('That code is not right');
    await db.query('DELETE FROM user_mfa WHERE user_id = ?', [user.id]);
    await audit(user, 'mfa_disable', 'user', user.id);
    return { ok: true };
  });

  // ----- identity -----
  route('GET', '/me', 'auth', async ({ user }) => Object.assign(publicUser(user), { perms: PERMS[user.role] }));
  // Rotate the token: a new session replaces the old one. The first sign-in time is kept,
  // so a stolen or forgotten device still ends after SESSION_MAX_DAYS, never extended forever.
  route('POST', '/session/refresh', 'auth', async ({ user }) => {
    const S = sessionsOf(user);
    const old = await S.byId(user.sid);
    if (!old) throw new HttpError(401, 'Session ended');
    const born = new Date(old.created_at).getTime();
    if (!(born > 0) || Date.now() - born > SESSION_MAX_DAYS * 86400e3) throw new HttpError(401, 'Please sign in again');
    const exp = Math.min(Date.now() + SESSION_HOURS * 3600e3, born + SESSION_MAX_DAYS * 86400e3);
    const r = await S.open(S.owner, old.device, old.created_at, new Date(exp).toISOString());
    await S.revoke(old.id);
    const claim = user.staff ? { stf: S.owner, sid: r.lastId, exp } : { sid: r.lastId, uid: user.id, exp };
    return { token: sign(secret, claim), user: user.staff ? staffPublic(user) : publicUser(user), expires_at: new Date(exp).toISOString() };
  });
  route('POST', '/logout', 'auth', async ({ user }) => { await sessionsOf(user).revoke(user.sid); return { ok: true }; });
  route('GET', '/sessions', 'auth', async ({ user }) => ({ sessions: (await sessionsOf(user).list()).map((s) => Object.assign(s, { current: s.id === user.sid })) }));
  route('POST', '/sessions/:id/revoke', 'auth', async ({ user, params }) => {
    const r = await sessionsOf(user).revokeMine(ID(params.id));
    if (!r.changes) throw new HttpError(404, 'Session not found');
    return { ok: true };
  });
  route('POST', '/sessions/revoke-others', 'auth', async ({ user }) => { await sessionsOf(user).revokeOthers(user.sid); return { ok: true }; });
  route('POST', '/password', 'auth', async ({ user, body }) => {
    validatePassword(body.new_password);
    if (user.staff) {
      const st = await one('SELECT * FROM staff_accounts WHERE id = ?', [-user.id]);
      if (!(await checkPw(String(body.current_password || ''), st.pass_hash))) throw new HttpError(403, 'Current password is wrong');
      await db.query('UPDATE staff_accounts SET pass_hash = ? WHERE id = ?', [await hashPw(body.new_password), st.id]);
    } else {
      const u = await one('SELECT * FROM users WHERE id = ?', [user.id]);
      if (!(await checkPw(String(body.current_password || ''), u.pw))) throw new HttpError(403, 'Current password is wrong');
      await db.query('UPDATE users SET pw = ? WHERE id = ?', [await hashPw(body.new_password), user.id]);
    }
    await sessionsOf(user).revokeOthers(user.sid);
    await audit(user, 'password_change', user.staff ? 'staff_account' : 'user', Math.abs(user.id));
    return { ok: true };
  });

  // ----- branches -----
  route('GET', '/branches', 'auth', async ({ user }) => ({ branches: GLOBAL.includes(user.role) ? await all('SELECT * FROM branches ORDER BY name') : await all('SELECT * FROM branches WHERE id = ?', [user.branch_id]) }));
  route('POST', '/branches', '*', async ({ user, body }) => {
    const code = str(body.code, 'code', { required: true, max: 10 }).toUpperCase();
    if (!/^[A-Z0-9]{2,10}$/.test(code)) throw bad('Branch code: 2 to 10 letters or numbers');
    try {
      const r = await db.query('INSERT INTO branches(code,name,city,active,created_at) VALUES (?,?,?,1,?)', [code, str(body.name, 'name', { required: true, max: 80 }), str(body.city, 'city', { max: 60 }), nowIso()]);
      await audit(user, 'create', 'branch', r.lastId, code, r.lastId);
      return { id: r.lastId };
    } catch (e) { if (e.unique) throw new HttpError(409, 'That branch code exists'); throw e; }
  });
  route('PATCH', '/branches/:id', '*', async ({ user, params, body }) => {
    const id = ID(params.id);
    if (!(await one('SELECT id FROM branches WHERE id = ?', [id]))) throw new HttpError(404, 'Branch not found');
    await db.query('UPDATE branches SET name = ?, city = ?, active = ? WHERE id = ?', [str(body.name, 'name', { required: true, max: 80 }), str(body.city, 'city', { max: 60 }), body.active === false || body.active === 0 ? 0 : 1, id]);
    await audit(user, 'update', 'branch', id, '', id);
    return { ok: true };
  });

  // ----- users -----
  route('GET', '/users', 'users:manage', async ({ user, query }) => {
    const b = branchOf(user, query);
    const rows = await all(`SELECT u.id, u.username, u.name, u.role, u.branch_id, u.active, u.created_at, b.code AS branch_code FROM users u LEFT JOIN branches b ON b.id = u.branch_id
      WHERE (? IS NULL OR u.branch_id = ?) ${GLOBAL.includes(user.role) ? '' : "AND u.role NOT IN ('super_admin','executive')"} ORDER BY u.name LIMIT 500`, [b, b]);
    return { users: rows };
  });
  route('POST', '/users', 'users:manage', async ({ user, body }) => {
    const role = oneOf(body.role, MANAGEABLE[user.role], 'role');
    const username = validateUsername(body.username);
    validatePassword(body.password);
    const globalRole = GLOBAL.includes(role);
    const branch = globalRole ? null : branchOf(user, body, true);
    try {
      const r = await db.query('INSERT INTO users(username,name,role,branch_id,pw,active,created_at) VALUES (?,?,?,?,?,1,?)', [username, str(body.name, 'name', { required: true, max: 80 }), role, branch, await hashPw(body.password), nowIso()]);
      await audit(user, 'create', 'user', r.lastId, username + ' as ' + role, branch);
      return { id: r.lastId };
    } catch (e) {
      if (e.unique) throw new HttpError(409, 'That username is taken');
      if (/FOREIGN KEY/i.test(e.message)) throw bad('That branch does not exist');
      throw e;
    }
  });
  // The office creates and stops a staff account here, the same way it manages users.
  route('GET', '/staff-accounts', 'users:manage', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { accounts: await all('SELECT id, name, username, role, branch_id, active, created_at FROM staff_accounts WHERE (? IS NULL OR branch_id = ?) ORDER BY role, name', [b, b]) };
  });
  route('POST', '/staff-accounts', 'users:manage', async ({ user, body }) => {
    const role = oneOf(body.role, STAFF_ROLES, 'role');
    const username = validateUsername(body.username);
    validatePassword(body.password);
    const branch = branchOf(user, body, true);
    try {
      const r = await db.query('INSERT INTO staff_accounts(branch_id,role,name,username,pass_hash,active,created_at) VALUES (?,?,?,?,?,1,?)', [branch, role, str(body.name, 'name', { required: true, max: 80 }), username, await hashPw(body.password), nowIso()]);
      await audit(user, 'create', 'staff_account', r.lastId, username + ' as ' + role, branch);
      return { id: r.lastId };
    } catch (e) {
      if (e.unique) throw new HttpError(409, 'That username is taken');
      if (/FOREIGN KEY/i.test(e.message)) throw bad('That branch does not exist');
      throw e;
    }
  });
  route('PATCH', '/staff-accounts/:id', 'users:manage', async ({ user, params, body }) => {
    const id = ID(params.id), st = await one('SELECT * FROM staff_accounts WHERE id = ?', [id]);
    if (!st) throw new HttpError(404, 'Staff account not found');
    sameBranch(user, st.branch_id);
    const on = body.active === undefined ? st.active : (body.active ? 1 : 0);
    await db.query('UPDATE staff_accounts SET active = ? WHERE id = ?', [on, id]);
    // Turning an account off ends its sign-ins for good: switching it on again does not revive them.
    if (!on) await sessionsOf({ staff: true, id: -id }).revokeAll();
    await audit(user, on ? 'enable' : 'disable', 'staff_account', id, st.username + ' as ' + st.role, st.branch_id);
    return { ok: true, active: !!on };
  });
  route('PATCH', '/users/:id', 'users:manage', async ({ user, params, body }) => {
    const id = ID(params.id);
    const t = await one('SELECT * FROM users WHERE id = ?', [id]);
    if (!t || (!GLOBAL.includes(user.role) && (t.branch_id !== user.branch_id || GLOBAL.includes(t.role)))) throw new HttpError(404, 'User not found');
    const sets = [], args = [];
    if (body.name !== undefined) { sets.push('name = ?'); args.push(str(body.name, 'name', { required: true, max: 80 })); }
    if (body.role !== undefined) {
      oneOf(body.role, MANAGEABLE[user.role], 'role');
      if (GLOBAL.includes(body.role) !== GLOBAL.includes(t.role)) throw bad('A role cannot move between branch and global');
      sets.push('role = ?'); args.push(body.role);
    }
    if (body.active !== undefined) { sets.push('active = ?'); args.push(body.active ? 1 : 0); }
    if (body.password !== undefined) { validatePassword(body.password); sets.push('pw = ?'); args.push(await hashPw(body.password)); }
    if (!sets.length) throw bad('Nothing to change');
    const demotes = (body.role !== undefined && body.role !== 'super_admin') || body.active === false || body.active === 0;
    if (t.role === 'super_admin' && t.active && demotes && (await count("SELECT COUNT(*) AS n FROM users WHERE role='super_admin' AND active=1 AND id <> ?", [id])) === 0) throw new HttpError(409, 'There must be at least one active super admin');
    await db.query('UPDATE users SET ' + sets.join(', ') + ' WHERE id = ?', [...args, id]);
    if (body.password !== undefined || body.active === false || body.active === 0 || body.role !== undefined) await db.query('UPDATE sessions SET revoked = 1 WHERE user_id = ?', [id]);
    await audit(user, 'update', 'user', id, Object.keys(body).filter((k) => k !== 'password').join(',') + (body.password ? ',password' : ''), t.branch_id);
    return { ok: true };
  });
  route('GET', '/staff', 'academics:read', async ({ user, query }) => {
    // Only the owner (super_admin) may omit the branch here. No school isolation is implied.
    const b = branchOf(user, query, user.role !== 'super_admin');
    // A global role may ask for every branch. Everyone else is pinned to their own, so a legacy NULL branch sees nobody.
    const global = GLOBAL.includes(user.role);
    const sql = "SELECT id, name, role FROM users WHERE " + (global ? '(? IS NULL OR branch_id = ?)' : 'branch_id = ?') + " AND active = 1 AND role IN ('teacher','principal','branch_admin') ORDER BY name";
    return { staff: await all(sql, global ? [b, b] : [b]) };
  });

  // ----- academic structure -----
  route('GET', '/years', 'academics:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    const years = await all('SELECT * FROM academic_years WHERE (? IS NULL OR branch_id = ?) ORDER BY branch_id, starts_on DESC', [b, b]);
    const terms = years.length ? await all('SELECT * FROM terms WHERE year_id IN (' + years.map(() => '?').join(',') + ') ORDER BY starts_on', years.map((y) => y.id)) : [];
    return { years: years.map((y) => Object.assign(y, { terms: terms.filter((t) => t.year_id === y.id) })) };
  });
  route('POST', '/years', 'academics:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    const starts = date(body.starts_on, 'start date'), ends = date(body.ends_on, 'end date');
    if (ends <= starts) throw bad('The year must end after it starts');
    try {
      const r = await db.query('INSERT INTO academic_years(branch_id,name,starts_on,ends_on,current) VALUES (?,?,?,?,0)', [b, str(body.name, 'name', { required: true, max: 20 }), starts, ends]);
      await audit(user, 'create', 'year', r.lastId, body.name, b);
      return { id: r.lastId };
    } catch (e) { if (e.unique) throw new HttpError(409, 'That year already exists'); throw e; }
  });
  route('POST', '/years/:id/current', 'academics:write', async ({ user, params }) => {
    const y = await one('SELECT * FROM academic_years WHERE id = ?', [ID(params.id)]);
    if (!y) throw new HttpError(404, 'Year not found');
    sameBranch(user, y.branch_id);
    await db.query('UPDATE academic_years SET current = 0 WHERE branch_id = ? AND id <> ?', [y.branch_id, y.id]);
    await db.query('UPDATE academic_years SET current = 1 WHERE id = ?', [y.id]);
    await audit(user, 'set_current', 'year', y.id, y.name, y.branch_id);
    return { ok: true };
  });
  route('POST', '/years/:id/terms', 'academics:write', async ({ user, params, body }) => {
    const y = await one('SELECT * FROM academic_years WHERE id = ?', [ID(params.id)]);
    if (!y) throw new HttpError(404, 'Year not found');
    sameBranch(user, y.branch_id);
    const starts = date(body.starts_on, 'start date'), ends = date(body.ends_on, 'end date');
    if (ends <= starts || starts < y.starts_on || ends > y.ends_on) throw bad('A term must sit inside its academic year');
    try { return { id: (await db.query('INSERT INTO terms(year_id,name,starts_on,ends_on) VALUES (?,?,?,?)', [y.id, str(body.name, 'name', { required: true, max: 30 }), starts, ends])).lastId }; }
    catch (e) { if (e.unique) throw new HttpError(409, 'That term already exists'); throw e; }
  });
  route('GET', '/grades', 'academics:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { grades: await all('SELECT * FROM grade_levels WHERE (? IS NULL OR branch_id = ?) ORDER BY branch_id, ordinal, name', [b, b]) };
  });
  route('POST', '/grades', 'academics:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    try {
      const r = await db.query('INSERT INTO grade_levels(branch_id,name,curriculum,ordinal) VALUES (?,?,?,?)', [b, str(body.name, 'name', { required: true, max: 40 }), oneOf(body.curriculum || 'national', ['national', 'ib', 'american', 'british'], 'curriculum'), int(body.ordinal === undefined || body.ordinal === '' ? 0 : body.ordinal, 'order', { min: 0, max: 30 })]);
      await audit(user, 'create', 'grade', r.lastId, body.name, b);
      return { id: r.lastId };
    } catch (e) { if (e.unique) throw new HttpError(409, 'That grade exists'); throw e; }
  });
  route('GET', '/subjects', 'academics:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { subjects: await all('SELECT * FROM subjects WHERE (? IS NULL OR branch_id = ?) ORDER BY branch_id, name', [b, b]) };
  });
  route('POST', '/subjects', 'academics:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    try { return { id: (await db.query('INSERT INTO subjects(branch_id,code,name) VALUES (?,?,?)', [b, str(body.code, 'code', { required: true, max: 12 }).toUpperCase(), str(body.name, 'name', { required: true, max: 60 })])).lastId }; }
    catch (e) { if (e.unique) throw new HttpError(409, 'That subject code exists'); throw e; }
  });
  const C_SQL = `SELECT c.*, g.name AS grade_name, g.curriculum, y.name AS year_name, u.name AS homeroom_name,
    (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id AND e.status = 'active') AS enrolled FROM classes c
    JOIN grade_levels g ON g.id = c.grade_id JOIN academic_years y ON y.id = c.year_id LEFT JOIN users u ON u.id = c.homeroom_id`;
  route('GET', '/classes', 'academics:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    const where = ['(? IS NULL OR c.branch_id = ?)'], args = [b, b];
    if (query.year_id) { where.push('c.year_id = ?'); args.push(ID(query.year_id, 'year_id')); }
    if (query.current === '1') where.push('y.current = 1');
    if (user.role === 'teacher') { const ids = await teacherClassIds(user); where.push(ids.length ? 'c.id IN (' + ids.map(() => '?').join(',') + ')' : '0'); args.push(...ids); }
    return { classes: await all(C_SQL + ' WHERE ' + where.join(' AND ') + ' ORDER BY c.branch_id, g.ordinal, c.name LIMIT 300', args) };
  });
  route('POST', '/classes', 'academics:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    const year = await one('SELECT * FROM academic_years WHERE id = ?', [ID(body.year_id, 'year')]);
    const grade = await one('SELECT * FROM grade_levels WHERE id = ?', [ID(body.grade_id, 'grade')]);
    if (!year || year.branch_id !== b || !grade || grade.branch_id !== b) throw bad('Year and grade must belong to this branch');
    let homeroom = null;
    if (body.homeroom_id) { homeroom = ID(body.homeroom_id, 'homeroom'); if (!(await one("SELECT id FROM users WHERE id = ? AND branch_id = ? AND role = 'teacher' AND active = 1", [homeroom, b]))) throw bad('Homeroom must be an active teacher of this branch'); }
    try {
      const r = await db.query('INSERT INTO classes(branch_id,year_id,grade_id,name,capacity,homeroom_id) VALUES (?,?,?,?,?,?)', [b, year.id, grade.id, str(body.name, 'name', { required: true, max: 20 }), int(body.capacity, 'capacity', { min: 1, max: 100 }), homeroom]);
      await audit(user, 'create', 'class', r.lastId, grade.name + ' ' + body.name, b);
      return { id: r.lastId };
    } catch (e) { if (e.unique) throw new HttpError(409, 'That class exists for this year and grade'); throw e; }
  });
  route('GET', '/classes/:id', 'academics:read', async ({ user, params }) => {
    const c = await classFor(user, ID(params.id));
    if (user.role === 'teacher' && !(await teacherClassIds(user)).includes(c.id)) throw new HttpError(404, 'Class not found');
    const row = await one(C_SQL + ' WHERE c.id = ?', [c.id]);
    const subjects = await all('SELECT cs.subject_id, s.code, s.name, cs.teacher_id, u.name AS teacher_name FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id LEFT JOIN users u ON u.id = cs.teacher_id WHERE cs.class_id = ? ORDER BY s.name', [c.id]);
    const students = await all("SELECT s.id, s.student_no, s.full_name FROM enrollments e JOIN students s ON s.id = e.student_id WHERE e.class_id = ? AND e.status = 'active' ORDER BY s.full_name", [c.id]);
    return { class: row, subjects, students };
  });
  route('PUT', '/classes/:id/subjects/:sid', 'academics:write', async ({ user, params, body }) => {
    const c = await classFor(user, ID(params.id));
    const sid = ID(params.sid, 'subject');
    if (!(await one('SELECT id FROM subjects WHERE id = ? AND branch_id = ?', [sid, c.branch_id]))) throw bad('Subject is not in this branch');
    let teacher = null;
    if (body.teacher_id) { teacher = ID(body.teacher_id, 'teacher'); if (!(await one("SELECT id FROM users WHERE id = ? AND branch_id = ? AND role = 'teacher' AND active = 1", [teacher, c.branch_id]))) throw bad('Teacher must be active in this branch'); }
    await db.query('INSERT INTO class_subjects(class_id,subject_id,teacher_id) VALUES (?,?,?) ON CONFLICT(class_id,subject_id) DO UPDATE SET teacher_id = excluded.teacher_id', [c.id, sid, teacher]);
    await audit(user, 'assign', 'class', c.id, 'subject ' + sid + ' teacher ' + teacher, c.branch_id);
    return { ok: true };
  });

  // ----- students (SIS) -----
  // One row per student, always. A student can hold an active enrollment in more than one year
  // (a backfilled year, or a transfer that was never closed), and joining every active enrollment
  // put the same child in the list, the CSV export and the portal twice. The row shown is the
  // current year's class, and the newest enrollment if no year is marked current.
  const S_SQL = `SELECT s.*, b.code AS branch_code, e.class_id, c.name AS class_name, g.name AS grade_name FROM students s JOIN branches b ON b.id = s.branch_id
    LEFT JOIN enrollments e ON e.id = (SELECT e2.id FROM enrollments e2 JOIN classes c2 ON c2.id = e2.class_id JOIN academic_years y2 ON y2.id = e2.year_id
      WHERE e2.student_id = s.id AND e2.status = 'active' ORDER BY y2.current DESC, e2.id DESC LIMIT 1)
    LEFT JOIN classes c ON c.id = e.class_id LEFT JOIN grade_levels g ON g.id = c.grade_id`;
  route('GET', '/students', 'students:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    const where = ['(? IS NULL OR s.branch_id = ?)'], args = [b, b];
    const q = str(query.q, 'q', { max: 100 });
    if (q) { where.push("(s.full_name LIKE ? ESCAPE '\\' OR s.student_no LIKE ? ESCAPE '\\' OR s.national_id LIKE ? ESCAPE '\\')"); args.push(like(q), like(q), like(q)); }
    if (query.class_id) { where.push('e.class_id = ?'); args.push(ID(query.class_id, 'class_id')); }
    where.push('s.status = ?'); args.push(oneOf(query.status || 'active', ['active', 'graduated', 'transferred', 'withdrawn'], 'status'));
    if (user.role === 'teacher') { const ids = await teacherClassIds(user); where.push(ids.length ? 'e.class_id IN (' + ids.map(() => '?').join(',') + ')' : '0'); args.push(...ids); }
    return { students: await all(S_SQL + ' WHERE ' + where.join(' AND ') + ' ORDER BY s.full_name LIMIT 300', args) };
  });
  const studentFields = (body) => ({
    full_name: str(body.full_name, 'name', { required: true, max: 100 }), dob: date(body.dob, 'date of birth'),
    gender: oneOf(body.gender, ['male', 'female'], 'gender'), national_id: str(body.national_id, 'national ID', { max: 20 }),
    nationality: str(body.nationality, 'nationality', { max: 40 }), medical_notes: str(body.medical_notes, 'medical notes', { max: 500 })
  });
  const checkDob = (d) => { if (d >= todayUtc() || d < '1990-01-01') throw bad('Date of birth looks wrong'); };
  async function insertStudent(branchId, f, now = nowIso()) {
    checkDob(f.dob);
    const br = await one('SELECT code FROM branches WHERE id = ?', [branchId]);
    try {
      const r = await db.query("INSERT INTO students(branch_id,student_no,full_name,dob,gender,national_id,nationality,medical_notes,status,created_at) VALUES (?,?,?,?,?,?,?,?,'active',?)",
        [branchId, 'T' + crypto.randomBytes(6).toString('hex'), f.full_name, f.dob, f.gender, f.national_id, f.nationality, f.medical_notes, now]);
      const no = br.code + '-' + pad(r.lastId, 5);
      await db.query('UPDATE students SET student_no = ? WHERE id = ?', [no, r.lastId]);
      return { id: r.lastId, student_no: no };
    } catch (e) { if (e.unique) throw new HttpError(409, 'A student with that national ID exists in this branch'); throw e; }
  }
  async function dropStudent(id) {
    await db.query('DELETE FROM student_guardians WHERE student_id = ?', [id]);
    await db.query('DELETE FROM students WHERE id = ?', [id]);
  }
  // Class seat is claimed with one conditional INSERT, so two clerks cannot overfill a class.
  async function enrollInto(student, cls, now = nowIso()) {
    const year = await one('SELECT * FROM academic_years WHERE id = ?', [cls.year_id]);
    const r = await db.query(`INSERT INTO enrollments(student_id,class_id,year_id,status,started_on,ended_on)
      SELECT ?,?,?,'active',?,'' WHERE (SELECT COUNT(*) FROM enrollments WHERE class_id = ? AND status = 'active') < (SELECT capacity FROM classes WHERE id = ?)`,
    [student.id, cls.id, cls.year_id, now.slice(0, 10), cls.id, cls.id]);
    if (!r.changes) throw new HttpError(409, 'Class ' + cls.name + ' is full (' + cls.capacity + ' seats)');
    return year;
  }
  route('POST', '/students', 'students:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    const f = studentFields(body);
    let cls = null;
    if (body.class_id) { cls = await classFor(user, ID(body.class_id, 'class')); if (cls.branch_id !== b) throw bad('Class is in another branch'); }
    const s = await insertStudent(b, f);
    if (cls) { try { await enrollInto(s, cls); } catch (e) { await dropStudent(s.id); throw e; } }
    await audit(user, 'create', 'student', s.id, s.student_no, b);
    return s;
  });
  route('GET', '/students/:id', 'auth', async ({ user, params }) => {
    const s = await studentFor(user, ID(params.id));
    const full = await one(S_SQL + ' WHERE s.id = ?', [s.id]);
    const guardians = await all('SELECT g.id, g.full_name, g.phone, g.email, g.user_id, sg.relation, sg.is_primary FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? ORDER BY sg.is_primary DESC, g.full_name', [s.id]);
    const history = await all('SELECT e.*, c.name AS class_name, y.name AS year_name FROM enrollments e JOIN classes c ON c.id = e.class_id JOIN academic_years y ON y.id = e.year_id WHERE e.student_id = ? ORDER BY e.id DESC', [s.id]);
    const since = addDays(todayUtc(), -30);
    const att = Object.fromEntries((await all('SELECT status, COUNT(*) AS n FROM attendance WHERE student_id = ? AND day >= ? GROUP BY status', [s.id, since])).map((r) => [r.status, r.n]));
    const bal = await one('SELECT COALESCE(SUM(amount_cents - discount_cents),0) AS billed, COALESCE(SUM(paid_cents),0) AS paid FROM invoices WHERE student_id = ?', [s.id]);
    if (!can(user, 'finance:read') && user.role !== 'parent' && user.role !== 'student') { bal.billed = null; bal.paid = null; }
    return { student: full, guardians, enrollments: history, attendance_30d: att, fees: bal };
  });
  route('PATCH', '/students/:id', 'students:write', async ({ user, params, body }) => {
    const s = await studentFor(user, ID(params.id));
    const f = studentFields(body); checkDob(f.dob);
    try { await db.query('UPDATE students SET full_name=?, dob=?, gender=?, national_id=?, nationality=?, medical_notes=? WHERE id=?', [f.full_name, f.dob, f.gender, f.national_id, f.nationality, f.medical_notes, s.id]); }
    catch (e) { if (e.unique) throw new HttpError(409, 'A student with that national ID exists in this branch'); throw e; }
    await audit(user, 'update', 'student', s.id, s.student_no, s.branch_id);
    return { ok: true };
  });
  route('POST', '/students/:id/enroll', 'students:write', async ({ user, params, body }) => {
    const s = await studentFor(user, ID(params.id));
    if (s.status !== 'active') throw new HttpError(409, 'Only active students can be enrolled');
    const cls = await classFor(user, ID(body.class_id, 'class'));
    if (cls.branch_id !== s.branch_id) throw bad('Class is in another branch');
    const old = await one("SELECT * FROM enrollments WHERE student_id = ? AND year_id = ? AND status = 'active'", [s.id, cls.year_id]);
    if (old && old.class_id === cls.id) throw new HttpError(409, 'Already in this class');
    if (old) await db.query("UPDATE enrollments SET status = 'transferred', ended_on = ? WHERE id = ?", [todayUtc(), old.id]);
    try { await enrollInto(s, cls); }
    catch (e) { if (old) await db.query("UPDATE enrollments SET status = 'active', ended_on = '' WHERE id = ?", [old.id]); throw e; }
    await audit(user, old ? 'transfer' : 'enroll', 'student', s.id, cls.grade_name + ' ' + cls.name, s.branch_id);
    return { ok: true };
  });
  route('POST', '/students/:id/status', 'students:write', async ({ user, params, body }) => {
    const s = await studentFor(user, ID(params.id));
    const st = oneOf(body.status, ['active', 'graduated', 'transferred', 'withdrawn'], 'status');
    await db.query('UPDATE students SET status = ? WHERE id = ?', [st, s.id]);
    if (st !== 'active') await db.query("UPDATE enrollments SET status = ?, ended_on = ? WHERE student_id = ? AND status = 'active'", [st === 'graduated' ? 'transferred' : st, todayUtc(), s.id]);
    await audit(user, 'status', 'student', s.id, st, s.branch_id);
    return { ok: true };
  });
  // A child typed in by mistake used to stay forever: the only exit was a status change, so a typo
  // kept a number in the sequence and a row in every list and export. Deleting is allowed only
  // while the student has no records at all; anything real means a status change instead.
  route('DELETE', '/students/:id', 'students:write', async ({ user, params }) => {
    const s = await studentFor(user, ID(params.id));
    const rec = await one(`SELECT (SELECT COUNT(*) FROM attendance WHERE student_id = ?) AS attendance,
      (SELECT COUNT(*) FROM scores WHERE student_id = ?) AS scores,
      (SELECT COUNT(*) FROM invoices WHERE student_id = ?) AS invoices`, [s.id, s.id, s.id]);
    if (rec.attendance || rec.scores || rec.invoices) {
      throw new HttpError(409, 'This student already has records (attendance ' + rec.attendance + ', marks ' + rec.scores + ', invoices ' + rec.invoices + '). Change the status to withdrawn instead.');
    }
    try {
      await db.query('DELETE FROM student_guardians WHERE student_id = ?', [s.id]);
      await db.query('DELETE FROM enrollments WHERE student_id = ?', [s.id]);
      await db.query('DELETE FROM students WHERE id = ?', [s.id]);
    } catch (e) {
      throw new HttpError(409, 'This student is still referenced by another record and cannot be removed. Change the status to withdrawn instead.');
    }
    await audit(user, 'delete', 'student', s.id, s.student_no + ' ' + s.full_name, s.branch_id);
    return { ok: true };
  });
  route('POST', '/students/:id/guardians', 'students:write', async ({ user, params, body }) => {
    const s = await studentFor(user, ID(params.id));
    const g = { full_name: str(body.full_name, 'name', { required: true, max: 100 }), phone: str(body.phone, 'phone', { required: true, max: 30 }), email: str(body.email, 'email', { max: 120 }) };
    let uid = null;
    if (body.username) {
      validatePassword(body.password);
      try { uid = (await db.query("INSERT INTO users(username,name,role,branch_id,pw,active,created_at) VALUES (?,?,'parent',?,?,1,?)", [validateUsername(body.username), g.full_name, s.branch_id, await hashPw(body.password), nowIso()])).lastId; }
      catch (e) { if (e.unique) throw new HttpError(409, 'That username is taken'); throw e; }
    }
    const gid = (await db.query('INSERT INTO guardians(branch_id,full_name,phone,email,user_id,created_at) VALUES (?,?,?,?,?,?)', [s.branch_id, g.full_name, g.phone, g.email, uid, nowIso()])).lastId;
    const primary = body.is_primary ? 1 : 0;
    if (primary) await db.query('UPDATE student_guardians SET is_primary = 0 WHERE student_id = ?', [s.id]);
    await db.query('INSERT INTO student_guardians(student_id,guardian_id,relation,is_primary) VALUES (?,?,?,?)', [s.id, gid, str(body.relation || 'parent', 'relation', { max: 30 }), primary]);
    await audit(user, 'add_guardian', 'student', s.id, g.full_name + (uid ? ' with login' : ''), s.branch_id);
    return { id: gid, user_id: uid };
  });
  route('POST', '/guardians/:id/link', 'students:write', async ({ user, params, body }) => {
    const g = await one('SELECT * FROM guardians WHERE id = ?', [ID(params.id)]);
    if (!g) throw new HttpError(404, 'Guardian not found');
    sameBranch(user, g.branch_id);
    const s = await studentFor(user, ID(body.student_id, 'student'));
    if (s.branch_id !== g.branch_id) throw bad('Different branch');
    try { await db.query('INSERT INTO student_guardians(student_id,guardian_id,relation,is_primary) VALUES (?,?,?,0)', [s.id, g.id, str(body.relation || 'parent', 'relation', { max: 30 })]); }
    catch (e) { if (e.unique) throw new HttpError(409, 'Already linked'); throw e; }
    await audit(user, 'link_guardian', 'student', s.id, g.full_name, s.branch_id);
    return { ok: true };
  });
  route('POST', '/students/:id/login', 'students:write', async ({ user, params, body }) => {
    const s = await studentFor(user, ID(params.id));
    if (s.user_id) throw new HttpError(409, 'This student already has a login');
    validatePassword(body.password);
    let uid;
    try { uid = (await db.query("INSERT INTO users(username,name,role,branch_id,pw,active,created_at) VALUES (?,?,'student',?,?,1,?)", [validateUsername(body.username), s.full_name, s.branch_id, await hashPw(body.password), nowIso()])).lastId; }
    catch (e) { if (e.unique) throw new HttpError(409, 'That username is taken'); throw e; }
    await db.query('UPDATE students SET user_id = ? WHERE id = ?', [uid, s.id]);
    await audit(user, 'student_login', 'student', s.id, '', s.branch_id);
    return { user_id: uid };
  });

  // ----- admissions -----
  const FLOW = { submitted: ['review', 'rejected'], review: ['interview', 'accepted', 'waitlisted', 'rejected'], interview: ['accepted', 'waitlisted', 'rejected'], waitlisted: ['accepted', 'rejected'], rejected: ['review'], accepted: [], enrolled: [] };
  const A_SQL = 'SELECT a.*, g.name AS grade_name, y.name AS year_name FROM applications a JOIN grade_levels g ON g.id = a.grade_id JOIN academic_years y ON y.id = a.year_id';
  route('GET', '/applications', 'admissions:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    const where = ['(? IS NULL OR a.branch_id = ?)'], args = [b, b];
    if (query.status) { where.push('a.status = ?'); args.push(oneOf(query.status, Object.keys(FLOW), 'status')); }
    const q = str(query.q, 'q', { max: 100 });
    if (q) { where.push("(a.applicant_name LIKE ? ESCAPE '\\' OR a.guardian_phone LIKE ? ESCAPE '\\')"); args.push(like(q), like(q)); }
    return { applications: await all(A_SQL + ' WHERE ' + where.join(' AND ') + ' ORDER BY a.id DESC LIMIT 300', args) };
  });
  route('POST', '/applications', 'admissions:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    const year = await one('SELECT * FROM academic_years WHERE id = ?', [ID(body.year_id, 'year')]);
    const grade = await one('SELECT * FROM grade_levels WHERE id = ?', [ID(body.grade_id, 'grade')]);
    if (!year || year.branch_id !== b || !grade || grade.branch_id !== b) throw bad('Year and grade must belong to this branch');
    const dob = date(body.dob, 'date of birth'); checkDob(dob);
    const now = nowIso();
    try {
      const r = await db.query('INSERT INTO applications(branch_id,year_id,grade_id,applicant_name,dob,gender,guardian_name,guardian_phone,guardian_email,status,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [b, year.id, grade.id, str(body.applicant_name, 'applicant name', { required: true, max: 100 }), dob, oneOf(body.gender, ['male', 'female'], 'gender'), str(body.guardian_name, 'guardian name', { required: true, max: 100 }), str(body.guardian_phone, 'guardian phone', { required: true, max: 30 }), str(body.guardian_email, 'email', { max: 120 }), 'submitted', str(body.notes, 'notes', { max: 500 }), now, now]);
      await audit(user, 'create', 'application', r.lastId, body.applicant_name, b);
      return { id: r.lastId };
    } catch (e) { if (e.unique) throw new HttpError(409, 'This child already has an application for that year'); throw e; }
  });
  async function appFor(user, id) {
    const a = await one(A_SQL + ' WHERE a.id = ?', [id]);
    if (!a) throw new HttpError(404, 'Application not found');
    sameBranch(user, a.branch_id);
    return a;
  }
  route('GET', '/applications/:id', 'admissions:read', async ({ user, params }) => ({ application: await appFor(user, ID(params.id)) }));
  route('POST', '/applications/:id/status', 'admissions:write', async ({ user, params, body }) => {
    const a = await appFor(user, ID(params.id));
    const to = oneOf(body.status, Object.keys(FLOW), 'status');
    if (!FLOW[a.status].includes(to)) throw new HttpError(409, 'Cannot move from ' + a.status + ' to ' + to);
    if (['accepted', 'rejected', 'waitlisted'].includes(to) && !can(user, 'admissions:decide')) throw new HttpError(403, 'Only the principal or branch admin can decide');
    const score = body.score === undefined || body.score === '' ? a.score : int(body.score, 'score', { min: 0, max: 100 });
    let when = a.interview_at;
    if (to === 'interview') { if (!body.interview_at || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(body.interview_at)) throw bad('Interview time is required (YYYY-MM-DDTHH:MM)'); when = body.interview_at; }
    const r = await db.query('UPDATE applications SET status = ?, score = ?, interview_at = ?, notes = ?, updated_at = ? WHERE id = ? AND status = ?', [to, score, when, str(body.notes === undefined ? a.notes : body.notes, 'notes', { max: 500 }), nowIso(), a.id, a.status]);
    if (!r.changes) throw new HttpError(409, 'Someone else changed this application. Reload.');
    await audit(user, 'application_' + to, 'application', a.id, a.applicant_name, a.branch_id);
    return { ok: true };
  });
  route('POST', '/applications/:id/enroll', 'admissions:write', async ({ user, params, body }) => {
    const a = await appFor(user, ID(params.id));
    if (a.status !== 'accepted') throw new HttpError(409, 'Only accepted applications can be enrolled');
    const cls = await classFor(user, ID(body.class_id, 'class'));
    if (cls.branch_id !== a.branch_id || cls.grade_id !== a.grade_id || cls.year_id !== a.year_id) throw bad('Choose a class of the same year and grade as the application');
    const seats = await one("SELECT COUNT(*) AS n FROM enrollments WHERE class_id = ? AND status = 'active'", [cls.id]);
    if (seats.n >= cls.capacity) throw new HttpError(409, 'Class ' + cls.name + ' is full (' + cls.capacity + ' seats)');
    const s = await insertStudent(a.branch_id, { full_name: a.applicant_name, dob: a.dob, gender: a.gender, national_id: '', nationality: '', medical_notes: '' });
    const claim = await db.query("UPDATE applications SET status = 'enrolled', student_id = ?, updated_at = ? WHERE id = ? AND status = 'accepted'", [s.id, nowIso(), a.id]);
    if (!claim.changes) { await dropStudent(s.id); throw new HttpError(409, 'Someone else changed this application. Reload.'); }
    try { await enrollInto(s, cls); }
    catch (e) { await db.query("UPDATE applications SET status = 'accepted', student_id = NULL WHERE id = ?", [a.id]); await dropStudent(s.id); throw e; }
    const gid = (await db.query('INSERT INTO guardians(branch_id,full_name,phone,email,user_id,created_at) VALUES (?,?,?,?,NULL,?)', [a.branch_id, a.guardian_name, a.guardian_phone, a.guardian_email, nowIso()])).lastId;
    await db.query("INSERT INTO student_guardians(student_id,guardian_id,relation,is_primary) VALUES (?,?,'parent',1)", [s.id, gid]);
    await audit(user, 'enroll_from_application', 'application', a.id, s.student_no, a.branch_id);
    return { student_id: s.id, student_no: s.student_no };
  });
  route('GET', '/admissions/funnel', 'admissions:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    const by = Object.fromEntries((await all('SELECT status, COUNT(*) AS n FROM applications WHERE (? IS NULL OR branch_id = ?) GROUP BY status', [b, b])).map((r) => [r.status, r.n]));
    const total = Object.values(by).reduce((x, y) => x + y, 0);
    const decided = (by.enrolled || 0) + (by.rejected || 0);
    return { funnel: Object.fromEntries(Object.keys(FLOW).map((k) => [k, by[k] || 0])), total, conversion: decided ? Math.round(((by.enrolled || 0) * 100) / decided) : null };
  });

  // ----- attendance -----
  async function classForTeacher(user, id) {
    const c = await classFor(user, id);
    if (user.role === 'teacher' && !(await teacherClassIds(user)).includes(c.id)) throw new HttpError(404, 'Class not found');
    return c;
  }
  route('GET', '/classes/:id/attendance', 'attendance:read', async ({ user, params, query }) => {
    const c = await classForTeacher(user, ID(params.id));
    const day = date(query.day || todayUtc(), 'day');
    const roster = await all(`SELECT s.id AS student_id, s.student_no, s.full_name, a.status, a.note FROM enrollments e JOIN students s ON s.id = e.student_id
      LEFT JOIN attendance a ON a.student_id = s.id AND a.day = ? WHERE e.class_id = ? AND e.status = 'active' ORDER BY s.full_name`, [day, c.id]);
    return { class_id: c.id, day, roster };
  });
  route('PUT', '/classes/:id/attendance', 'attendance:write', async ({ user, params, body }) => {
    const c = await classForTeacher(user, ID(params.id));
    const day = date(body.day, 'day');
    if (day > todayUtc()) throw bad('Attendance cannot be marked for a future day');
    if (day < addDays(todayUtc(), -14) && user.role === 'teacher') throw new HttpError(403, 'Teachers can edit attendance for the last 14 days. Ask the branch admin.');
    const ay = await one('SELECT starts_on, ends_on, name FROM academic_years WHERE id = ?', [c.year_id]);
    if (ay && (day < ay.starts_on || day > ay.ends_on)) throw bad('That day is outside the ' + ay.name + ' academic year of this class');
    if (!Array.isArray(body.marks) || !body.marks.length || body.marks.length > 100) throw bad('marks must be a list of 1 to 100 students');
    const members = new Set((await all("SELECT student_id FROM enrollments WHERE class_id = ? AND status = 'active'", [c.id])).map((r) => r.student_id));
    const marks = body.marks.map((m) => {
      const sid = ID(m.student_id, 'student');
      if (!members.has(sid)) throw bad('Student ' + sid + ' is not in this class');
      return { sid, status: oneOf(m.status, ['present', 'absent', 'late', 'excused'], 'status'), note: str(m.note, 'note', { max: 200 }) };
    });
    let alerts = 0;
    for (const m of marks) {
      const prev = await one('SELECT status FROM attendance WHERE student_id = ? AND day = ?', [m.sid, day]);
      await db.query('INSERT INTO attendance(branch_id,class_id,student_id,day,status,note,marked_by,marked_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(student_id,day) DO UPDATE SET class_id = excluded.class_id, status = excluded.status, note = excluded.note, marked_by = excluded.marked_by, marked_at = excluded.marked_at',
        [c.branch_id, c.id, m.sid, day, m.status, m.note, user.id, nowIso()]);
      if ((m.status === 'absent' || m.status === 'late') && (!prev || prev.status !== m.status)) {
        const s = await one('SELECT full_name FROM students WHERE id = ?', [m.sid]);
        for (const g of await all('SELECT g.user_id FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? AND g.user_id IS NOT NULL', [m.sid])) {
          await notify(g.user_id, c.branch_id, m.status, s.full_name + (m.status === 'absent' ? ' is marked absent' : ' arrived late'), day + (m.note ? ' · ' + m.note : '')); alerts++;
        }
      }
    }
    await audit(user, 'attendance', 'class', c.id, day + ' ' + marks.length + ' students', c.branch_id);
    return { saved: marks.length, alerts };
  });
  route('GET', '/students/:id/attendance', 'auth', async ({ user, params, query }) => {
    const s = await studentFor(user, ID(params.id));
    const from = date(query.from || addDays(todayUtc(), -30), 'from'), to = date(query.to || todayUtc(), 'to');
    return { days: await all('SELECT day, status, note FROM attendance WHERE student_id = ? AND day >= ? AND day <= ? ORDER BY day DESC LIMIT 400', [s.id, from, to]) };
  });
  // Rule-based early warning (plain rules, no machine learning): 3+ absences in 14 days or under 90% presence over 30 days.
  route('GET', '/insights/attendance-risk', 'attendance:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    const today = todayUtc();
    let rows = await all(`SELECT s.id, s.full_name, s.student_no, c.name AS class_name, c.id AS class_id,
      SUM(CASE WHEN a.status = 'absent' AND a.day >= ? THEN 1 ELSE 0 END) AS absent_14d, COUNT(*) AS marked_30d,
      SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present_30d
      FROM attendance a JOIN students s ON s.id = a.student_id JOIN classes c ON c.id = a.class_id
      WHERE (? IS NULL OR a.branch_id = ?) AND a.day >= ? AND s.status = 'active' GROUP BY s.id ORDER BY absent_14d DESC`, [addDays(today, -14), b, b, addDays(today, -30)]);
    if (user.role === 'teacher') { const ids = await teacherClassIds(user); rows = rows.filter((r) => ids.includes(r.class_id)); }
    const flagged = rows.map((r) => Object.assign(r, { rate: Math.round((r.present_30d * 100) / r.marked_30d) })).filter((r) => r.absent_14d >= 3 || (r.marked_30d >= 5 && r.rate < 90));
    return { method: 'rules', rules: '3 or more absences in 14 days, or presence under 90% over 30 days (at least 5 marked days)', students: flagged.slice(0, 100) };
  });

  // ----- finance -----
  route('GET', '/fee-plans', 'finance:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { plans: await all(`SELECT f.*, g.name AS grade_name, y.name AS year_name, (SELECT COUNT(*) FROM invoices i WHERE i.plan_id = f.id) AS invoices FROM fee_plans f JOIN grade_levels g ON g.id = f.grade_id JOIN academic_years y ON y.id = f.year_id WHERE (? IS NULL OR f.branch_id = ?) ORDER BY f.id DESC`, [b, b]) };
  });
  route('POST', '/fee-plans', 'finance:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    const y = await one('SELECT * FROM academic_years WHERE id = ?', [ID(body.year_id, 'year')]);
    const g = await one('SELECT * FROM grade_levels WHERE id = ?', [ID(body.grade_id, 'grade')]);
    if (!y || y.branch_id !== b || !g || g.branch_id !== b) throw bad('Year and grade must belong to this branch');
    const cents = Math.round(Number(body.amount) * 100);
    if (!Number.isFinite(cents) || cents <= 0 || cents > 1e10) throw bad('Amount must be above zero');
    try {
      const r = await db.query('INSERT INTO fee_plans(branch_id,year_id,grade_id,name,amount_cents,due_on) VALUES (?,?,?,?,?,?)', [b, y.id, g.id, str(body.name, 'name', { required: true, max: 80 }), cents, date(body.due_on, 'due date')]);
      await audit(user, 'create', 'fee_plan', r.lastId, body.name, b);
      return { id: r.lastId };
    } catch (e) { if (e.unique) throw new HttpError(409, 'This plan already exists for that year and grade'); throw e; }
  });
  // Safe to run twice: UNIQUE(student, plan) plus INSERT OR IGNORE means nobody is billed twice.
  route('POST', '/fee-plans/:id/generate', 'finance:write', async ({ user, params }) => {
    const p = await one('SELECT f.*, g.name AS grade_name FROM fee_plans f JOIN grade_levels g ON g.id = f.grade_id WHERE f.id = ?', [ID(params.id)]);
    if (!p) throw new HttpError(404, 'Plan not found');
    sameBranch(user, p.branch_id);
    const r = await db.query(`INSERT OR IGNORE INTO invoices(branch_id,student_id,plan_id,description,amount_cents,due_on,created_at)
      SELECT ?, e.student_id, ?, ?, ?, ?, ? FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE e.status = 'active' AND c.year_id = ? AND c.grade_id = ?`,
    [p.branch_id, p.id, p.name, p.amount_cents, p.due_on, nowIso(), p.year_id, p.grade_id]);
    const withScholarship = r.changes ? await fin.applyAfterGenerate(p.id) : 0;
    await audit(user, 'generate_invoices', 'fee_plan', p.id, r.changes + ' created', p.branch_id);
    return { created: r.changes, scholarship_discounts: withScholarship };
  });
  // A fee plan with a wrong amount used to be permanent: every invoice for the grade carried the
  // typo, and the only repair was a discount per invoice, which left the plan wrong for next year.
  // Correcting the plan re-prices the invoices that nobody has paid or discounted yet, and refuses
  // to guess when some already carry money.
  route('PATCH', '/fee-plans/:id', 'finance:write', async ({ user, params, body }) => {
    const p = await one('SELECT * FROM fee_plans WHERE id = ?', [ID(params.id)]);
    if (!p) throw new HttpError(404, 'Plan not found');
    sameBranch(user, p.branch_id);
    const name = str(body.name === undefined || body.name === '' ? p.name : body.name, 'name', { required: true, max: 80 });
    const cents = body.amount === undefined || body.amount === '' ? p.amount_cents : Math.round(Number(body.amount) * 100);
    if (!Number.isFinite(cents) || cents <= 0 || cents > 1e10) throw bad('Amount must be above zero');
    const due = body.due_on === undefined || body.due_on === '' ? p.due_on : date(body.due_on, 'due date');
    const invoices = await all('SELECT id, paid_cents, discount_cents FROM invoices WHERE plan_id = ?', [p.id]);
    const repriced = invoices.filter((i) => i.paid_cents === 0 && i.discount_cents === 0);
    if ((cents !== p.amount_cents || due !== p.due_on) && repriced.length !== invoices.length) {
      throw new HttpError(409, (invoices.length - repriced.length) + ' invoice(s) from this plan already carry a payment or a discount. Correct those first, or change only the name.');
    }
    await db.query('UPDATE fee_plans SET name = ?, amount_cents = ?, due_on = ? WHERE id = ?', [name, cents, due, p.id]);
    if (cents !== p.amount_cents || due !== p.due_on) {
      await db.query('UPDATE invoices SET description = ?, amount_cents = ?, due_on = ? WHERE plan_id = ?', [name, cents, due, p.id]);
    } else if (name !== p.name) {
      await db.query('UPDATE invoices SET description = ? WHERE plan_id = ?', [name, p.id]);
    }
    await audit(user, 'update', 'fee_plan', p.id, name + ' ' + money(cents), p.branch_id);
    return { ok: true, invoices_repriced: cents !== p.amount_cents || due !== p.due_on ? repriced.length : 0 };
  });
  route('DELETE', '/fee-plans/:id', 'finance:write', async ({ user, params }) => {
    const p = await one('SELECT * FROM fee_plans WHERE id = ?', [ID(params.id)]);
    if (!p) throw new HttpError(404, 'Plan not found');
    sameBranch(user, p.branch_id);
    const n = await count('SELECT COUNT(*) AS n FROM invoices WHERE plan_id = ?', [p.id]);
    if (n) throw new HttpError(409, 'This plan has ' + n + ' invoice(s). Void those invoices before removing the plan.');
    await db.query('DELETE FROM fee_plans WHERE id = ?', [p.id]);
    await audit(user, 'delete', 'fee_plan', p.id, p.name, p.branch_id);
    return { ok: true };
  });
  const I_SQL = `SELECT i.*, (i.amount_cents - i.discount_cents - i.paid_cents) AS balance_cents, s.full_name AS student_name, s.student_no,
    CASE WHEN i.amount_cents - i.discount_cents - i.paid_cents = 0 THEN 'paid' WHEN i.due_on < ? THEN 'overdue' WHEN i.paid_cents > 0 THEN 'partial' ELSE 'open' END AS state
    FROM invoices i JOIN students s ON s.id = i.student_id`;
  route('GET', '/invoices', 'finance:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    const where = ['(? IS NULL OR i.branch_id = ?)'], args = [todayUtc(), b, b];
    if (query.student_id) { where.push('i.student_id = ?'); args.push(ID(query.student_id, 'student')); }
    let rows = await all(I_SQL + ' WHERE ' + where.join(' AND ') + ' ORDER BY i.due_on, i.id LIMIT 500', args);
    if (query.state) rows = rows.filter((r) => r.state === oneOf(query.state, ['paid', 'overdue', 'partial', 'open'], 'state'));
    return { invoices: rows };
  });
  async function invoiceFor(user, id) {
    const i = await one(I_SQL + ' WHERE i.id = ?', [todayUtc(), id]);
    if (!i) throw new HttpError(404, 'Invoice not found');
    sameBranch(user, i.branch_id);
    return i;
  }
  route('GET', '/invoices/:id', 'finance:read', async ({ user, params }) => {
    const i = await invoiceFor(user, ID(params.id));
    return { invoice: i, payments: await all('SELECT p.*, COALESCE(u.name, p.received_by_name) AS received_by_name FROM payments p LEFT JOIN actors u ON u.id = p.received_by WHERE p.invoice_id = ? ORDER BY p.id', [i.id]) };
  });
  route('POST', '/invoices/:id/discount', 'finance:write', async ({ user, params, body }) => {
    const i = await invoiceFor(user, ID(params.id));
    const cents = Math.round(Number(body.amount) * 100);
    if (!Number.isFinite(cents) || cents < 0) throw bad('Discount must be zero or more');
    if (cents > i.amount_cents - i.paid_cents) throw new HttpError(409, 'Discount would put the invoice below what is already paid');
    if (await count('SELECT COUNT(*) AS n FROM invoice_installments WHERE invoice_id = ?', [i.id])) throw new HttpError(409, 'This invoice has an installment plan. Remove the plan, change the discount, then split it again.');
    await db.query('UPDATE invoices SET discount_cents = ? WHERE id = ?', [cents, i.id]);
    await audit(user, 'discount', 'invoice', i.id, money(cents) + ' ' + str(body.reason, 'reason', { max: 120 }), i.branch_id);
    return { ok: true };
  });
  route('POST', '/invoices/:id/payments', 'finance:write', async ({ user, params, body }) => {
    const i = await invoiceFor(user, ID(params.id));
    const cents = Math.round(Number(body.amount) * 100);
    if (!Number.isFinite(cents) || cents <= 0) throw bad('Amount must be above zero');
    const method = oneOf(body.method || 'cash', ['cash', 'card', 'transfer'], 'method');
    const paidOn = date(body.paid_on || todayUtc(), 'paid on');
    if (paidOn > todayUtc()) throw bad('Payment date cannot be in the future');
    // The payment row is the record, so it is written first; paid_cents is only a total worked out from the
    // payments and refunds. The balance check is inside the INSERT, so two payments at once cannot overpay.
    const p = await db.query('INSERT INTO payments(invoice_id,amount_cents,method,paid_on,received_by,received_by_name,created_at) SELECT ?,?,?,?,?,?,? WHERE (SELECT COALESCE(SUM(amount_cents),0) FROM payments WHERE invoice_id = ?) - (SELECT COALESCE(SUM(amount_cents),0) FROM refunds WHERE invoice_id = ?) + ? <= (SELECT amount_cents - discount_cents FROM invoices WHERE id = ?)', [i.id, cents, method, paidOn, ownerRef(user), user.staff ? user.name : null, nowIso(), i.id, i.id, cents, i.id]);
    if (!p.changes) throw new HttpError(409, 'Payment is more than the balance (' + money(i.balance_cents) + ')');
    try { await recomputePaid(i.id); }
    catch (e) { throw new HttpError(500, 'Payment ' + p.lastId + ' was recorded, but the invoice total could not be updated, so the balance shown may be wrong. Do not take the payment again. Cause: ' + e.message); }
    await audit(user, 'payment', 'payment', p.lastId, money(cents) + ' ' + method + ' on invoice ' + i.id, i.branch_id);
    return { payment_id: p.lastId, balance_cents: i.balance_cents - cents };
  });

  // A payment is a fact; a receipt is the paper for it. Without one the office retyped the figures
  // by hand and a family had nothing to show for money it had paid. The receipt is a document only:
  // it records a payment that already exists and changes nothing.
  const receiptNo = (id) => 'R-' + String(id).padStart(6, '0');
  async function receiptDoc(p) {
    const inv = await one(`SELECT i.*, s.full_name AS student_name, s.student_no, b.name AS branch_name
      FROM invoices i JOIN students s ON s.id = i.student_id JOIN branches b ON b.id = i.branch_id WHERE i.id = ?`, [p.invoice_id]);
    // The balance after this payment counts every payment up to it, so a back-dated entry still
    // shows the balance the family held on the day the money was taken.
    const paid = (await one('SELECT COALESCE(SUM(amount_cents),0) AS n FROM payments WHERE invoice_id = ? AND (paid_on < ? OR (paid_on = ? AND id <= ?))', [p.invoice_id, p.paid_on, p.paid_on, p.id])).n;
    const net = inv.amount_cents - inv.discount_cents;
    const rows = [
      { Field: 'School', Value: inv.branch_name },
      { Field: 'Receipt no', Value: receiptNo(p.id) },
      { Field: 'Date', Value: p.paid_on },
      { Field: 'Student', Value: inv.student_name + ' (' + inv.student_no + ')' },
      { Field: 'Invoice', Value: inv.description },
      { Field: 'Amount paid', Value: money(p.amount_cents) },
      { Field: 'Method', Value: p.method },
      { Field: 'Received by', Value: p.received_by_name || '' },
      { Field: 'Invoice total', Value: money(inv.amount_cents) },
      { Field: 'Discount', Value: money(inv.discount_cents) },
      { Field: 'Paid to date', Value: money(paid) },
      { Field: 'Balance after this payment', Value: money(net - paid) },
      { Field: 'Note', Value: 'Receipt for a payment recorded at the school office. Not a tax invoice.' },
    ];
    return { csv: toCsv(['Field', 'Value'], rows), filename: 'receipt-' + receiptNo(p.id) + '.csv', receipt: { no: receiptNo(p.id), student_id: inv.student_id, amount_cents: p.amount_cents, balance_cents: net - paid } };
  }
  const PAY_SQL = 'SELECT p.*, COALESCE(u.name, p.received_by_name) AS received_by_name FROM payments p LEFT JOIN actors u ON u.id = p.received_by WHERE p.id = ?';
  route('GET', '/payments/:id/receipt', 'finance:read', async ({ user, params }) => {
    const p = await one(PAY_SQL, [ID(params.id)]);
    if (!p) throw new HttpError(404, 'Payment not found');
    await invoiceFor(user, p.invoice_id);
    return receiptDoc(p);
  });
  // The family prints the same receipt for a payment on its own child's invoice.
  route('GET', '/my/receipts/:id', 'portal', async ({ user, params }) => {
    const p = await one(PAY_SQL, [ID(params.id)]);
    if (!p) throw new HttpError(404, 'Payment not found');
    const ids = user.role === 'parent' ? await guardianChildIds(user) : (await all('SELECT id FROM students WHERE user_id = ?', [user.id])).map((r) => r.id);
    const own = ids.length ? await one('SELECT 1 AS ok FROM invoices WHERE id = ? AND student_id IN (' + ids.map(() => '?').join(',') + ')', [p.invoice_id].concat(ids)) : null;
    if (!own) throw new HttpError(404, 'Payment not found');
    return receiptDoc(p);
  });
  // An invoice raised by mistake could not be removed: a discount cannot take it below what is
  // already paid, so a wrong invoice stayed in the totals forever. Voiding is allowed only while
  // nothing has been paid against it.
  route('DELETE', '/invoices/:id', 'finance:write', async ({ user, params }) => {
    const i = await invoiceFor(user, ID(params.id));
    if (i.paid_cents > 0) throw new HttpError(409, 'This invoice has ' + money(i.paid_cents) + ' paid against it. Refund that first, then void it.');
    await db.query('DELETE FROM installment_notices WHERE installment_id IN (SELECT id FROM invoice_installments WHERE invoice_id = ?)', [i.id]);
    await db.query('DELETE FROM invoice_installments WHERE invoice_id = ?', [i.id]);
    await db.query('DELETE FROM invoices WHERE id = ?', [i.id]);
    await audit(user, 'void', 'invoice', i.id, i.description + ' ' + money(i.amount_cents), i.branch_id);
    return { ok: true };
  });
  route('GET', '/finance/summary', 'finance:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    const r = await one(`SELECT COALESCE(SUM(amount_cents - discount_cents),0) AS billed, COALESCE(SUM(paid_cents),0) AS collected,
      COALESCE(SUM(CASE WHEN due_on < ? AND NOT EXISTS (SELECT 1 FROM invoice_installments x WHERE x.invoice_id = invoices.id) THEN amount_cents - discount_cents - paid_cents ELSE 0 END),0) AS overdue FROM invoices WHERE (? IS NULL OR branch_id = ?)`, [todayUtc(), b, b]);
    const refunded = (await one('SELECT COALESCE(SUM(x.amount_cents),0) AS n FROM refunds x JOIN invoices i ON i.id = x.invoice_id WHERE (? IS NULL OR i.branch_id = ?)', [b, b])).n;
    return { billed_cents: r.billed, collected_cents: r.collected, refunded_cents: refunded, outstanding_cents: r.billed - r.collected, overdue_cents: r.overdue + (await fin.overdueInstallments(b)) };
  });

  // ----- dashboards -----
  route('GET', '/dashboard', 'auth', async ({ user, query }) => {
    if (user.role === 'parent' || user.role === 'student') throw new HttpError(403, 'Use the portal');
    const b = branchOf(user, query), today = todayUtc();
    const out = { branch_id: b, day: today };
    out.students = await count("SELECT COUNT(*) AS n FROM students WHERE status = 'active' AND (? IS NULL OR branch_id = ?)", [b, b]);
    if (user.role === 'teacher') {
      const ids = await teacherClassIds(user);
      out.my_classes = ids.length ? await all(`SELECT c.id, c.name, g.name AS grade_name, (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id AND e.status = 'active') AS students,
        (SELECT COUNT(*) FROM attendance a WHERE a.class_id = c.id AND a.day = ?) AS marked_today FROM classes c JOIN grade_levels g ON g.id = c.grade_id WHERE c.id IN (${ids.map(() => '?').join(',')})`, [today, ...ids]) : [];
      out.students = out.my_classes.reduce((s, c) => s + c.students, 0);
      // A teacher can only act on their own classes, so their attendance figure counts the students
      // those classes expect, not the whole branch. Without it the home screen said there was no
      // attendance today while every one of their students was marked.
      out.attendance_today = ids.length ? Object.fromEntries((await all(`SELECT status, COUNT(*) AS n FROM attendance WHERE day = ? AND class_id IN (${ids.map(() => '?').join(',')}) GROUP BY status`, [today, ...ids])).map((r) => [r.status, r.n])) : {};
      return out;
    }
    out.branches = GLOBAL.includes(user.role) && !b ? await count('SELECT COUNT(*) AS n FROM branches WHERE active = 1') : undefined;
    const att = Object.fromEntries((await all('SELECT status, COUNT(*) AS n FROM attendance WHERE day = ? AND (? IS NULL OR branch_id = ?) GROUP BY status', [today, b, b])).map((r) => [r.status, r.n]));
    out.attendance_today = att;
    out.open_applications = can(user, 'admissions:read') ? await count("SELECT COUNT(*) AS n FROM applications WHERE status IN ('submitted','review','interview') AND (? IS NULL OR branch_id = ?)", [b, b]) : undefined;
    if (can(user, 'finance:read')) {
      // Overdue has to mean the same thing here as in GET /finance/summary: an invoice with an
      // installment plan is overdue by the installments that are due, not by its original due date.
      const r = await one(`SELECT COALESCE(SUM(amount_cents - discount_cents - paid_cents),0) AS outstanding,
        COALESCE(SUM(CASE WHEN due_on < ? AND NOT EXISTS (SELECT 1 FROM invoice_installments x WHERE x.invoice_id = invoices.id) THEN amount_cents - discount_cents - paid_cents ELSE 0 END),0) AS overdue
        FROM invoices WHERE (? IS NULL OR branch_id = ?)`, [today, b, b]);
      out.fees_outstanding_cents = r.outstanding;
      out.fees_overdue_cents = r.overdue + (await fin.overdueInstallments(b));
    }
    if (GLOBAL.includes(user.role) && !b) {
      out.by_branch = await all(`SELECT br.id, br.code, br.name, (SELECT COUNT(*) FROM students s WHERE s.branch_id = br.id AND s.status = 'active') AS students,
        (SELECT COUNT(*) FROM attendance a WHERE a.branch_id = br.id AND a.day = ? AND a.status IN ('present','late')) AS present_today,
        (SELECT COUNT(*) FROM attendance a WHERE a.branch_id = br.id AND a.day = ?) AS marked_today FROM branches br WHERE br.active = 1 ORDER BY br.name`, [today, today]);
    }
    return out;
  });

  // ----- parent / student portal -----
  route('GET', '/portal', 'portal', async ({ user }) => {
    const ids = user.role === 'parent' ? await guardianChildIds(user) : (await all('SELECT id FROM students WHERE user_id = ?', [user.id])).map((r) => r.id);
    const children = [];
    for (const id of ids) {
      const s = await one(S_SQL + ' WHERE s.id = ?', [id]);
      const att = Object.fromEntries((await all('SELECT status, COUNT(*) AS n FROM attendance WHERE student_id = ? AND day >= ? GROUP BY status', [id, addDays(todayUtc(), -30)])).map((r) => [r.status, r.n]));
      const inv = await all(I_SQL + ' WHERE i.student_id = ? ORDER BY i.due_on', [todayUtc(), id]);
      for (const x of inv) { const rows = await all('SELECT * FROM invoice_installments WHERE invoice_id = ? ORDER BY seq', [x.id]); x.installments = rows.length ? fin.schedule(rows, x.paid_cents, todayUtc()) : []; x.payments = await all('SELECT id, amount_cents, method, paid_on FROM payments WHERE invoice_id = ? ORDER BY paid_on, id', [x.id]); }
      const recent = await all('SELECT day, status, note FROM attendance WHERE student_id = ? ORDER BY day DESC LIMIT 10', [id]);
      // class_id is what lets a portal screen ask for the timetable and the class's own pages without
      // a second lookup the family cannot make.
      children.push({ id, full_name: s.full_name, student_no: s.student_no, class_id: s.class_id, class_name: s.class_name, grade_name: s.grade_name, attendance_30d: att, recent_attendance: recent, invoices: inv, balance_cents: inv.reduce((t, x) => t + x.balance_cents, 0) });
    }
    return { children };
  });
  route('GET', '/notifications', 'auth', async ({ user }) => ({ notifications: await all('SELECT id, kind, title, body, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', [user.id]), unread: await count("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at = ''", [user.id]) }));
  route('POST', '/devices', 'auth', async ({ user, body }) => {
    const token = str(body.token, 'token', { required: true, max: 400 });
    // A device token belongs to a users row; a staff account has none, so it gets no push and a plain answer.
    if (user.staff) return { ok: true, push: false, registered: false };
    await pusher.register(user.id, token, oneOf(body.platform || 'android', ['android', 'ios', 'web'], 'platform'));
    return { ok: true, push: pusher.enabled };
  });
  route('GET', '/push/log', 'audit:read', async () => ({ enabled: pusher.enabled, log: await pusher.recent(20) }));
  // Super admin only: push to the caller's own devices, to prove push works on their phone. One call per 30 seconds (counted in the audit table, so it holds across serverless instances).
  route('POST', '/push/test-me', 'auth', async ({ user }) => {
    if (user.role !== 'super_admin') throw new HttpError(403, 'Your role cannot do this');
    if (!pusher.enabled) throw new HttpError(409, 'Push is not set up on this server');
    const since = new Date(Date.now() - 30000).toISOString();
    if ((await count("SELECT COUNT(*) AS n FROM audit WHERE user_id = ? AND action = 'push_test' AND ts > ?", [user.id, since])) > 0) throw new HttpError(429, 'Wait 30 seconds between test pushes');
    await audit(user, 'push_test', 'user', user.id, 'test push to own devices');
    const tokens = await count('SELECT COUNT(*) AS n FROM device_tokens WHERE user_id = ?', [user.id]);
    const accepted = await pusher.sendToUser(user.id, { title: 'MIS test push', body: 'If you can read this, push works on your phone.', kind: 'test', id: 0 });
    return { ok: true, tokens, accepted };
  });
  // Super admin only: push the same test notice to one chosen user's devices, so an admin can prove push reaches a specific phone. One call per 30 seconds per admin.
  route('POST', '/push/test-user', 'auth', async ({ user, body }) => {
    if (user.role !== 'super_admin') throw new HttpError(403, 'Your role cannot do this');
    if (!pusher.enabled) throw new HttpError(409, 'Push is not set up on this server');
    const target = await one('SELECT id, name, username FROM users WHERE id = ?', [ID(body.user_id, 'user')]);
    if (!target) throw new HttpError(404, 'User not found');
    const since = new Date(Date.now() - 30000).toISOString();
    if ((await count("SELECT COUNT(*) AS n FROM audit WHERE user_id = ? AND action = 'push_test' AND ts > ?", [user.id, since])) > 0) throw new HttpError(429, 'Wait 30 seconds between test pushes');
    await audit(user, 'push_test', 'user', target.id, 'test push from ' + user.username + ' to ' + target.username);
    const tokens = await count('SELECT COUNT(*) AS n FROM device_tokens WHERE user_id = ?', [target.id]);
    const accepted = await pusher.sendToUser(target.id, { title: 'MIS test push', body: 'If you can read this, push works on your phone.', kind: 'test', id: 0 });
    return { ok: true, user_id: target.id, name: target.name, tokens, accepted };
  });
  route('POST', '/devices/remove', 'auth', async ({ user, body }) => { await pusher.unregister(user.id, str(body.token, 'token', { required: true, max: 400 })); return { ok: true }; });
  route('POST', '/notifications/read', 'auth', async ({ user }) => { await db.query("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at = ''", [nowIso(), user.id]); return { ok: true }; });

  // ----- audit and exports -----
  route('GET', '/audit', 'audit:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { audit: await all('SELECT a.*, u.name AS user_name FROM audit a LEFT JOIN actors u ON u.id = a.user_id WHERE (? IS NULL OR a.branch_id = ?) ORDER BY a.id DESC LIMIT 200', [b, b]) };
  });
  const EXPORTS = {
    students: { perm: 'students:read', cols: ['student_no', 'full_name', 'dob', 'gender', 'status', 'grade_name', 'class_name', 'branch_code'], rows: (b) => all(S_SQL + " WHERE (? IS NULL OR s.branch_id = ?) ORDER BY s.full_name", [b, b]) },
    applications: { perm: 'admissions:read', cols: ['id', 'applicant_name', 'grade_name', 'year_name', 'guardian_name', 'guardian_phone', 'status', 'score', 'created_at'], rows: (b) => all(A_SQL + ' WHERE (? IS NULL OR a.branch_id = ?) ORDER BY a.id', [b, b]) },
    attendance: { perm: 'attendance:read', cols: ['day', 'student_no', 'full_name', 'class_name', 'status', 'note'], rows: (b) => all('SELECT a.day, s.student_no, s.full_name, c.name AS class_name, a.status, a.note FROM attendance a JOIN students s ON s.id = a.student_id JOIN classes c ON c.id = a.class_id WHERE (? IS NULL OR a.branch_id = ?) ORDER BY a.day DESC, s.full_name LIMIT 20000', [b, b]) },
    invoices: { perm: 'finance:read', cols: ['id', 'student_no', 'student_name', 'description', 'amount_cents', 'discount_cents', 'paid_cents', 'balance_cents', 'due_on', 'state'], rows: (b) => all(I_SQL + ' WHERE (? IS NULL OR i.branch_id = ?) ORDER BY i.id', [todayUtc(), b, b]) }
  };
  route('GET', '/export/:what', 'export', async ({ user, params, query }) => {
    const ex = EXPORTS[params.what];
    if (!ex) throw new HttpError(404, 'Unknown export');
    if (!can(user, ex.perm)) throw new HttpError(403, 'Your role cannot export this');
    const b = branchOf(user, query);
    let rows = await ex.rows(b);
    if (user.role === 'teacher') rows = [];
    await audit(user, 'export', params.what, null, rows.length + ' rows', b);
    return { csv: toCsv(ex.cols, rows), filename: params.what + '.csv' };
  });


  // ----- grades, exams, report cards -----
  const KINDS = ['quiz', 'assignment', 'midterm', 'final', 'project'];
  async function mayTeach(user, classId, subjectId) {
    if (user.role === 'super_admin' || user.role === 'branch_admin') return true;
    return !!(await one('SELECT 1 AS ok FROM class_subjects WHERE class_id = ? AND subject_id = ? AND teacher_id = ?', [classId, subjectId, user.id]));
  }
  const { DEFAULT_SCALE, gradeOf } = require('./report-extra');
  const letter = (p, scale = DEFAULT_SCALE) => gradeOf(scale, p).letter;
  const A2 = `SELECT a.*, s.name AS subject_name, s.code AS subject_code, t.name AS term_name, c.name AS class_name,
    (SELECT COUNT(*) FROM scores x WHERE x.assessment_id = a.id) AS scored FROM assessments a JOIN subjects s ON s.id = a.subject_id JOIN terms t ON t.id = a.term_id JOIN classes c ON c.id = a.class_id`;
  route('GET', '/classes/:id/assessments', 'grades:read', async ({ user, params, query }) => {
    const c = await classForTeacher(user, ID(params.id));
    return { assessments: await all(A2 + ' WHERE a.class_id = ? ORDER BY a.held_on DESC, a.id DESC LIMIT 200', [c.id]) };
  });
  route('POST', '/classes/:id/assessments', 'grades:write', async ({ user, params, body }) => {
    const c = await classForTeacher(user, ID(params.id));
    const sid = ID(body.subject_id, 'subject');
    if (!(await mayTeach(user, c.id, sid))) throw new HttpError(403, 'You do not teach this subject in this class');
    const term = await one('SELECT t.* FROM terms t WHERE t.id = ? AND t.year_id = ?', [ID(body.term_id, 'term'), c.year_id]);
    if (!term) throw bad('Term must belong to the class year');
    const max = Number(body.max_score), weight = Number(body.weight);
    if (!(max > 0 && max <= 1000)) throw bad('Max score must be between 0 and 1000');
    if (!(weight > 0 && weight <= 100)) throw bad('Weight must be between 0 and 100');
    const r = await db.query('INSERT INTO assessments(branch_id,class_id,subject_id,term_id,title,kind,max_score,weight,held_on,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      [c.branch_id, c.id, sid, term.id, str(body.title, 'title', { required: true, max: 80 }), oneOf(body.kind, KINDS, 'kind'), max, weight, date(body.held_on, 'date'), user.id, nowIso()]);
    await audit(user, 'create', 'assessment', r.lastId, body.title, c.branch_id);
    return { id: r.lastId };
  });
  async function assessmentFor(user, id) {
    const a = await one(A2 + ' WHERE a.id = ?', [id]);
    if (!a) throw new HttpError(404, 'Assessment not found');
    sameBranch(user, a.branch_id);
    if (user.role === 'teacher' && !(await teacherClassIds(user)).includes(a.class_id)) throw new HttpError(404, 'Assessment not found');
    return a;
  }
  route('GET', '/assessments/:id', 'grades:read', async ({ user, params }) => {
    const a = await assessmentFor(user, ID(params.id));
    const roster = await all(`SELECT s.id AS student_id, s.student_no, s.full_name, x.score, x.note FROM enrollments e JOIN students s ON s.id = e.student_id
      LEFT JOIN scores x ON x.assessment_id = ? AND x.student_id = s.id WHERE e.class_id = ? AND e.status = 'active' ORDER BY s.full_name`, [a.id, a.class_id]);
    return { assessment: a, roster };
  });
  route('PUT', '/assessments/:id/scores', 'grades:write', async ({ user, params, body }) => {
    const a = await assessmentFor(user, ID(params.id));
    if (!(await mayTeach(user, a.class_id, a.subject_id))) throw new HttpError(403, 'You do not teach this subject in this class');
    // Once the term has ended the marks on a report card are what the school handed out. A direct
    // write would change a published card silently; after that date the two-person grade-change
    // approval is the only way in, and it leaves a name and a reason.
    const t = await one('SELECT ends_on, name FROM terms WHERE id = ?', [a.term_id]);
    if (t && todayUtc() > t.ends_on) throw new HttpError(409, t.name + ' ended on ' + t.ends_on + '. Ask an administrator for a grade change instead; it needs a second person.');

    if (!Array.isArray(body.scores) || !body.scores.length || body.scores.length > 100) throw bad('scores must be a list of 1 to 100 entries');
    const members = new Set((await all("SELECT student_id FROM enrollments WHERE class_id = ? AND status = 'active'", [a.class_id])).map((r) => r.student_id));
    const rows = body.scores.map((s) => {
      const sid = ID(s.student_id, 'student');
      if (!members.has(sid)) throw bad('Student ' + sid + ' is not in this class');
      const v = Number(s.score);
      if (s.score === '' || s.score === null || !Number.isFinite(v) || v < 0 || v > a.max_score) throw bad('Score must be between 0 and ' + a.max_score);
      return { sid, v, note: str(s.note, 'note', { max: 200 }) };
    });
    for (const r of rows) await db.query('INSERT INTO scores(assessment_id,student_id,score,note,entered_by,entered_at) VALUES (?,?,?,?,?,?) ON CONFLICT(assessment_id,student_id) DO UPDATE SET score = excluded.score, note = excluded.note, entered_by = excluded.entered_by, entered_at = excluded.entered_at', [a.id, r.sid, r.v, r.note, user.id, nowIso()]);
    await audit(user, 'scores', 'assessment', a.id, rows.length + ' scores', a.branch_id);
    return { saved: rows.length };
  });
  // A wrong assessment used to be permanent: no edit, no delete, so a max score typed as 20 instead
  // of 100 forced the teacher to create a second assessment and lose the scores already entered.
  route('PATCH', '/assessments/:id', 'grades:write', async ({ user, params, body }) => {
    const a = await assessmentFor(user, ID(params.id));
    if (!(await mayTeach(user, a.class_id, a.subject_id))) throw new HttpError(403, 'You do not teach this subject in this class');
    const title = str(body.title === undefined || body.title === '' ? a.title : body.title, 'title', { required: true, max: 80 });
    const kind = body.kind === undefined || body.kind === '' ? a.kind : oneOf(body.kind, KINDS, 'kind');
    const max = body.max_score === undefined || body.max_score === '' ? a.max_score : Number(body.max_score);
    const weight = body.weight === undefined || body.weight === '' ? a.weight : Number(body.weight);
    const held = body.held_on === undefined || body.held_on === '' ? a.held_on : date(body.held_on, 'date');
    if (!(max > 0 && max <= 1000)) throw bad('Max score must be between 0 and 1000');
    if (!(weight > 0 && weight <= 100)) throw bad('Weight must be between 0 and 100');
    const top = await one('SELECT MAX(score) AS m FROM scores WHERE assessment_id = ?', [a.id]);
    if (top.m !== null && top.m > max) throw new HttpError(409, 'A score of ' + top.m + ' is already entered, so the maximum cannot go below it.');
    await db.query('UPDATE assessments SET title = ?, kind = ?, max_score = ?, weight = ?, held_on = ? WHERE id = ?', [title, kind, max, weight, held, a.id]);
    await audit(user, 'update', 'assessment', a.id, title + ' max ' + max, a.branch_id);
    return { ok: true };
  });
  route('DELETE', '/assessments/:id', 'grades:write', async ({ user, params }) => {
    const a = await assessmentFor(user, ID(params.id));
    if (!(await mayTeach(user, a.class_id, a.subject_id))) throw new HttpError(403, 'You do not teach this subject in this class');
    if (await one('SELECT assessment_id FROM exams WHERE assessment_id = ?', [a.id])) throw new HttpError(409, 'This assessment has an online exam attached. Delete the exam first.');
    const n = await count('SELECT COUNT(*) AS n FROM scores WHERE assessment_id = ?', [a.id]);
    await db.query('DELETE FROM scores WHERE assessment_id = ?', [a.id]);
    await db.query('DELETE FROM assessments WHERE id = ?', [a.id]);
    await audit(user, 'delete', 'assessment', a.id, a.title + ' (' + n + ' scores)', a.branch_id);
    return { ok: true };
  });
  // Weighted average per subject: sum(score / max * weight) / sum(weight) of the assessments the student has a score for.
  async function reportFor(student, termId, scale = DEFAULT_SCALE) {
    const rows = await all(`SELECT a.subject_id, s.name AS subject_name, a.id, a.title, a.kind, a.max_score, a.weight, x.score
      FROM assessments a JOIN subjects s ON s.id = a.subject_id JOIN scores x ON x.assessment_id = a.id AND x.student_id = ?
      WHERE a.term_id = ? ORDER BY s.name, a.held_on`, [student.id, termId]);
    const by = new Map();
    for (const r of rows) { if (!by.has(r.subject_id)) by.set(r.subject_id, { subject_id: r.subject_id, subject_name: r.subject_name, items: [], w: 0, sum: 0 }); const g = by.get(r.subject_id); g.items.push({ title: r.title, kind: r.kind, score: r.score, max: r.max_score, weight: r.weight }); g.w += r.weight; g.sum += (r.score / r.max_score) * r.weight; }
    const subjects = [...by.values()].map((g) => { const pct = Math.round((g.sum / g.w) * 1000) / 10, gr = gradeOf(scale, pct); return { subject_id: g.subject_id, subject_name: g.subject_name, percent: pct, letter: gr.letter, points: gr.points, items: g.items }; });
    const overall = subjects.length ? Math.round((subjects.reduce((t, x) => t + x.percent, 0) / subjects.length) * 10) / 10 : null;
    const gpa = subjects.length ? Math.round((subjects.reduce((t, x) => t + x.points, 0) / subjects.length) * 100) / 100 : null;
    return { subjects, overall, gpa, letter: overall === null ? null : letter(overall, scale) };
  }
  async function scaleOf(branchId) {
    const rows = await all('SELECT letter, min_pct, points FROM grade_scale WHERE branch_id = ? ORDER BY min_pct DESC', [branchId]);
    return rows.length ? rows : DEFAULT_SCALE;
  }
  route('GET', '/grade-scale', 'auth', async ({ user, query }) => {
    // A scale belongs to one identified branch, never an all-branches default.
    const b = branchOf(user, query, true);
    const rows = await all('SELECT letter, min_pct, points FROM grade_scale WHERE branch_id = ? ORDER BY min_pct DESC', [b]);
    return { scale: rows.length ? rows : DEFAULT_SCALE, custom: rows.length > 0 };
  });
  route('PUT', '/grade-scale', 'auth', async ({ user, body }) => {
    if (!['super_admin', 'branch_admin'].includes(user.role)) throw new HttpError(403, 'Your role cannot do this');
    const b = branchOf(user, body, true);
    if (!Array.isArray(body.scale) || body.scale.length < 2 || body.scale.length > 12) throw bad('A scale needs 2 to 12 rows');
    const rows = body.scale.map((x) => ({ letter: str(x.letter, 'letter', { required: true, max: 3 }), min_pct: int(x.min_pct, 'minimum percent', { min: 0, max: 100 }), points: Number(x.points) }));
    if (rows.some((r) => !Number.isFinite(r.points) || r.points < 0 || r.points > 5)) throw bad('Grade points must be between 0 and 5');
    if (new Set(rows.map((r) => r.letter.toUpperCase())).size !== rows.length) throw bad('Two rows have the same letter');
    if (new Set(rows.map((r) => r.min_pct)).size !== rows.length) throw bad('Two rows have the same minimum percent');
    if (!rows.some((r) => r.min_pct === 0)) throw bad('One row must start at 0 so every score gets a grade');
    const sorted = [...rows].sort((p, q) => q.min_pct - p.min_pct);
    for (let i = 1; i < sorted.length; i++) if (sorted[i].points > sorted[i - 1].points) throw bad('A higher grade cannot have fewer points than a lower one');
    await db.query('DELETE FROM grade_scale WHERE branch_id = ?', [b]);
    for (const r of rows) await db.query('INSERT INTO grade_scale(branch_id,letter,min_pct,points) VALUES (?,?,?,?)', [b, r.letter, r.min_pct, r.points]);
    await audit(user, 'update', 'grade_scale', b, rows.length + ' rows', b);
    return { ok: true };
  });
  route('PUT', '/students/:id/report/comment', 'auth', async ({ user, params, body }) => {
    const s = await studentFor(user, ID(params.id));
    const kind = oneOf(body.kind, ['teacher', 'principal'], 'kind');
    if (kind === 'teacher' && !['teacher', 'branch_admin', 'super_admin', 'principal'].includes(user.role)) throw new HttpError(403, 'Your role cannot do this');
    if (kind === 'principal' && !['principal', 'branch_admin', 'super_admin'].includes(user.role)) throw new HttpError(403, 'Only the principal or an administrator writes this comment');
    const term = await one('SELECT t.* FROM terms t JOIN enrollments e ON e.year_id = t.year_id WHERE e.student_id = ? AND t.id = ?', [s.id, ID(body.term_id, 'term')]);
    if (!term) throw new HttpError(404, 'Term not found');
    const text = str(body.body, 'comment', { max: 600 });
    if (!text) await db.query('DELETE FROM report_comments WHERE student_id = ? AND term_id = ? AND kind = ?', [s.id, term.id, kind]);
    else await db.query('INSERT INTO report_comments(student_id,term_id,kind,body,author_id,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(student_id,term_id,kind) DO UPDATE SET body = excluded.body, author_id = excluded.author_id, updated_at = excluded.updated_at', [s.id, term.id, kind, text, user.id, nowIso()]);
    await audit(user, 'comment', 'student', s.id, kind, s.branch_id);
    return { ok: true };
  });
  route('GET', '/students/:id/report', 'auth', async ({ user, params, query }) => {
    const s = await studentFor(user, ID(params.id));
    const terms = await all('SELECT t.* FROM terms t JOIN enrollments e ON e.year_id = t.year_id WHERE e.student_id = ? ORDER BY t.starts_on', [s.id]);
    if (!terms.length) return { terms: [], report: null };
    const term = query.term_id ? terms.find((t) => t.id === ID(query.term_id, 'term')) : terms[terms.length - 1];
    if (!term) throw new HttpError(404, 'Term not found');
    const scale = await scaleOf(s.branch_id);
    const rep = await reportFor(s, term.id, scale);
    const enr = await one("SELECT class_id FROM enrollments WHERE student_id = ? AND year_id = ? ORDER BY id DESC", [s.id, term.year_id]);
    let rank = null, of = null;
    const classAvg = new Map();
    if (enr) {
      const mates = await all("SELECT student_id FROM enrollments WHERE class_id = ? AND status = 'active'", [enr.class_id]);
      const all2 = [];
      let selfRanked = false;
      for (const m of mates) {
        const r = await reportFor({ id: m.student_id }, term.id, scale);
        if (r.overall !== null) all2.push(r.overall);
        if (m.student_id === s.id && r.overall !== null) selfRanked = true;
        for (const x of r.subjects) { const e = classAvg.get(x.subject_id) || { t: 0, n: 0 }; e.t += x.percent; e.n += 1; classAvg.set(x.subject_id, e); }
      }
      // A student who is no longer active in the class (withdrawn, transferred) is not in `mates`,
      // so counting only the class gave a rank larger than the number of students ranked: "2 of 1".
      if (rep.overall !== null) {
        if (!selfRanked) all2.push(rep.overall);
        rank = 1 + all2.filter((v) => v > rep.overall).length;
        of = all2.length;
      }
    }
    for (const x of rep.subjects) { const e = classAvg.get(x.subject_id); x.class_average = e && e.n > 1 ? Math.round((e.t / e.n) * 10) / 10 : null; }
    let pts = 0, n = 0;
    for (const t of terms) { const r = t.id === term.id ? rep : await reportFor(s, t.id, scale); for (const x of r.subjects) { pts += x.points; n += 1; } }
    const att = await all("SELECT status, COUNT(*) AS n FROM attendance WHERE student_id = ? AND day >= ? AND day <= ? GROUP BY status", [s.id, term.starts_on, term.ends_on]);
    const attendance = { present: 0, late: 0, absent: 0, excused: 0 };
    for (const a of att) attendance[a.status] = a.n;
    const days = attendance.present + attendance.late + attendance.absent + attendance.excused;
    attendance.days = days; attendance.rate = days ? Math.round(((attendance.present + attendance.late + attendance.excused) / days) * 100) : null;
    const comments = {};
    for (const c of await all('SELECT c.kind, c.body, u.name AS author FROM report_comments c LEFT JOIN users u ON u.id = c.author_id WHERE c.student_id = ? AND c.term_id = ?', [s.id, term.id])) comments[c.kind] = { body: c.body, author: c.author };
    const br = await one('SELECT name FROM branches WHERE id = ?', [s.branch_id]);
    const cl = enr ? await one('SELECT c.name AS class_name, g.name AS grade_name FROM classes c JOIN grade_levels g ON g.id = c.grade_id WHERE c.id = ?', [enr.class_id]) : null;
    const scaleText = scale.map((r, i) => r.letter + ' ' + r.min_pct + '+').join(', ');
    return { student: { id: s.id, full_name: s.full_name, student_no: s.student_no, class_name: cl ? cl.grade_name + ' ' + cl.class_name : '', branch: br ? br.name : '' }, term, terms, report: Object.assign(rep, { class_rank: rank, ranked_of: of, cumulative_gpa: n ? Math.round((pts / n) * 100) / 100 : null, attendance, comments, scale: scaleText, scale_rows: scale, can_comment: { teacher: ['teacher', 'branch_admin', 'super_admin', 'principal'].includes(user.role), principal: ['principal', 'branch_admin', 'super_admin'].includes(user.role) } }) };
  });

  // A report card the office can hand out: one class, one term, one row per student and a pair of
  // columns per subject. The JSON report is one student at a time, so printing a class meant opening
  // every child in turn and copying numbers by hand.
  route('GET', '/classes/:id/report-cards', 'grades:read', async ({ user, params, query }) => {
    const c = await classFor(user, ID(params.id));
    if (user.role === 'teacher' && !(await teacherClassIds(user)).includes(c.id)) throw new HttpError(404, 'Class not found');
    const terms = await all('SELECT * FROM terms WHERE year_id = ? ORDER BY starts_on', [c.year_id]);
    if (!terms.length) throw new HttpError(409, 'This year has no terms yet, so there is nothing to report.');
    const term = query.term_id ? terms.find((t) => t.id === ID(query.term_id, 'term')) : terms[terms.length - 1];
    if (!term) throw new HttpError(404, 'Term not found');
    const scale = await scaleOf(c.branch_id);
    const roster = await all("SELECT s.id, s.student_no, s.full_name FROM enrollments e JOIN students s ON s.id = e.student_id WHERE e.class_id = ? AND e.status = 'active' ORDER BY s.full_name", [c.id]);
    const subjectNames = new Map();
    const overalls = [];
    const rows = [];
    for (const r of roster) {
      const rep = await reportFor({ id: r.id }, term.id, scale);
      const att = { present: 0, late: 0, absent: 0, excused: 0 };
      for (const a of await all('SELECT status, COUNT(*) AS n FROM attendance WHERE student_id = ? AND day >= ? AND day <= ? GROUP BY status', [r.id, term.starts_on, term.ends_on])) att[a.status] = a.n;
      const marked = att.present + att.late + att.absent + att.excused;
      rows.push({ r, rep, rate: marked ? Math.round(((att.present + att.late + att.excused) / marked) * 100) : null });
      for (const x of rep.subjects) subjectNames.set(x.subject_id, x.subject_name);
      if (rep.overall !== null) overalls.push(rep.overall);
    }
    const subjects = [...subjectNames.entries()].sort((a, b) => a[1].localeCompare(b[1]));
    const cols = ['student_no', 'full_name', ...subjects.flatMap(([, n]) => [n + ' %', n + ' letter']), 'overall', 'letter', 'class_rank', 'ranked_of', 'attendance_rate'];
    const out = rows.map(({ r, rep, rate }) => {
      const o = { student_no: r.student_no, full_name: r.full_name };
      const byId = new Map(rep.subjects.map((x) => [x.subject_id, x]));
      for (const [sid, n] of subjects) { const x = byId.get(sid); o[n + ' %'] = x ? x.percent : ''; o[n + ' letter'] = x ? x.letter : ''; }
      o.overall = rep.overall === null ? '' : rep.overall;
      o.letter = rep.letter === null ? '' : rep.letter;
      o.class_rank = rep.overall === null ? '' : 1 + overalls.filter((v) => v > rep.overall).length;
      o.ranked_of = rep.overall === null ? '' : overalls.length;
      o.attendance_rate = rate === null ? '' : rate;
      return o;
    });
    await audit(user, 'export', 'report_cards', c.id, term.name + ' ' + rows.length + ' students', c.branch_id);
    return { csv: toCsv(cols, out), filename: 'report-cards-' + String(term.name).replace(/[^\p{L}\p{N}]+/gu, '-') + '.csv', term: { id: term.id, name: term.name }, students: rows.length };
  });

  // ----- homework -----
  route('GET', '/classes/:id/homework', 'auth', async ({ user, params }) => {
    const c = await classFor(user, ID(params.id));
    if (user.role === 'parent' || user.role === 'student') {
      const kids = user.role === 'parent' ? await guardianChildIds(user) : (await all('SELECT id FROM students WHERE user_id = ?', [user.id])).map((r) => r.id);
      if (!kids.length || !(await one(`SELECT 1 AS ok FROM enrollments WHERE class_id = ? AND status = 'active' AND student_id IN (${kids.map(() => '?').join(',')})`, [c.id, ...kids]))) throw new HttpError(404, 'Class not found');
    } else if (user.role === 'teacher' && !(await teacherClassIds(user)).includes(c.id)) throw new HttpError(404, 'Class not found');
    else if (!can(user, 'academics:read')) throw new HttpError(403, 'Your role cannot do this');
    return { homework: await all('SELECT h.*, s.name AS subject_name FROM homework h JOIN subjects s ON s.id = h.subject_id WHERE h.class_id = ? ORDER BY h.due_on DESC, h.id DESC LIMIT 100', [c.id]) };
  });
  route('POST', '/classes/:id/homework', 'homework:write', async ({ user, params, body }) => {
    const c = await classForTeacher(user, ID(params.id));
    const sid = ID(body.subject_id, 'subject');
    if (!(await mayTeach(user, c.id, sid))) throw new HttpError(403, 'You do not teach this subject in this class');
    const due = date(body.due_on, 'due date');
    if (due < todayUtc()) throw bad('Due date cannot be in the past');
    const r = await db.query('INSERT INTO homework(branch_id,class_id,subject_id,title,details,due_on,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)', [c.branch_id, c.id, sid, str(body.title, 'title', { required: true, max: 100 }), str(body.details, 'details', { max: 1000 }), due, user.id, nowIso()]);
    for (const g of await all("SELECT DISTINCT g.user_id FROM enrollments e JOIN student_guardians sg ON sg.student_id = e.student_id JOIN guardians g ON g.id = sg.guardian_id WHERE e.class_id = ? AND e.status = 'active' AND g.user_id IS NOT NULL", [c.id])) await notify(g.user_id, c.branch_id, 'homework', 'New homework: ' + body.title, 'Due ' + due);
    await audit(user, 'create', 'homework', r.lastId, body.title, c.branch_id);
    return { id: r.lastId };
  });
  route('PUT', '/homework/:id/status', 'homework:write', async ({ user, params, body }) => {
    const h = await one('SELECT * FROM homework WHERE id = ?', [ID(params.id)]);
    if (!h) throw new HttpError(404, 'Homework not found');
    sameBranch(user, h.branch_id);
    if (!(await mayTeach(user, h.class_id, h.subject_id))) throw new HttpError(403, 'You do not teach this subject in this class');
    const sid = ID(body.student_id, 'student');
    if (!(await one("SELECT 1 AS ok FROM enrollments WHERE class_id = ? AND student_id = ? AND status = 'active'", [h.class_id, sid]))) throw bad('Student is not in this class');
    await db.query('INSERT INTO homework_status(homework_id,student_id,status,feedback,marked_at) VALUES (?,?,?,?,?) ON CONFLICT(homework_id,student_id) DO UPDATE SET status = excluded.status, feedback = excluded.feedback, marked_at = excluded.marked_at', [h.id, sid, oneOf(body.status, ['done', 'late', 'missing'], 'status'), str(body.feedback, 'feedback', { max: 300 }), nowIso()]);
    return { ok: true };
  });

  // ----- timetable -----
  route('GET', '/classes/:id/timetable', 'auth', async ({ user, params }) => {
    const c = await classFor(user, ID(params.id));
    if (user.role === 'teacher' && !(await teacherClassIds(user)).includes(c.id)) throw new HttpError(404, 'Class not found');
    return { slots: await all('SELECT t.*, s.name AS subject_name, u.name AS teacher_name FROM timetable_slots t JOIN subjects s ON s.id = t.subject_id LEFT JOIN users u ON u.id = t.teacher_id WHERE t.class_id = ? ORDER BY t.weekday, t.period', [c.id]) };
  });
  // A parent and a student get the class timetable of the child they are looking at. Staff keep the
  // schedule of the lessons they teach. Before this, the page answered 403 to both family roles,
  // so the one thing a student opens the app for in the morning did not exist.
  route('GET', '/my/timetable', 'auth', async ({ user }) => {
    if (user.role === 'parent' || user.role === 'student') {
      const ids = user.role === 'parent' ? await guardianChildIds(user) : (await all('SELECT id FROM students WHERE user_id = ?', [user.id])).map((r) => r.id);
      const children = [];
      for (const id of ids) {
        const row = await one(S_SQL + ' WHERE s.id = ?', [id]);
        const slots = row && row.class_id
          ? await all('SELECT t.*, s.name AS subject_name, u.name AS teacher_name, c.name AS class_name, g.name AS grade_name FROM timetable_slots t JOIN subjects s ON s.id = t.subject_id LEFT JOIN users u ON u.id = t.teacher_id JOIN classes c ON c.id = t.class_id JOIN grade_levels g ON g.id = c.grade_id WHERE t.class_id = ? ORDER BY t.weekday, t.period', [row.class_id])
          : [];
        children.push({ id, full_name: row ? row.full_name : '', class_name: row ? [row.grade_name, row.class_name].filter(Boolean).join(' ') : '', slots });
      }
      return { children };
    }
    if (!can(user, 'timetable:read')) throw new HttpError(403, 'Your role cannot do this');
    return { slots: await all('SELECT t.*, s.name AS subject_name, c.name AS class_name, g.name AS grade_name FROM timetable_slots t JOIN subjects s ON s.id = t.subject_id JOIN classes c ON c.id = t.class_id JOIN grade_levels g ON g.id = c.grade_id WHERE t.teacher_id = ? ORDER BY t.weekday, t.period', [user.id]) };
  });
  route('PUT', '/classes/:id/timetable', 'timetable:write', async ({ user, params, body }) => {
    const c = await classFor(user, ID(params.id));
    const wd = int(body.weekday, 'weekday', { min: 0, max: 6 }), pr = int(body.period, 'period', { min: 1, max: 10 });
    if (body.clear) { await db.query('DELETE FROM timetable_slots WHERE class_id = ? AND weekday = ? AND period = ?', [c.id, wd, pr]); return { ok: true }; }
    const sid = ID(body.subject_id, 'subject');
    const cs = await one('SELECT teacher_id FROM class_subjects WHERE class_id = ? AND subject_id = ?', [c.id, sid]);
    if (!cs) throw bad('Assign this subject to the class first (Academics)');
    const room = str(body.room, 'room', { max: 20 });
    if (room && await one('SELECT 1 AS ok FROM timetable_slots WHERE branch_id = ? AND weekday = ? AND period = ? AND room = ? COLLATE NOCASE AND class_id <> ?', [c.branch_id, wd, pr, room, c.id])) throw new HttpError(409, 'Room ' + room + ' is used by another class in this period');
    try {
      await db.query('INSERT INTO timetable_slots(branch_id,class_id,subject_id,teacher_id,weekday,period,room) VALUES (?,?,?,?,?,?,?) ON CONFLICT(class_id,weekday,period) DO UPDATE SET subject_id = excluded.subject_id, teacher_id = excluded.teacher_id, room = excluded.room', [c.branch_id, c.id, sid, cs.teacher_id, wd, pr, str(body.room, 'room', { max: 20 })]);
    } catch (e) { if (e.unique) throw new HttpError(409, 'That teacher is already teaching another class in this period'); throw e; }
    await audit(user, 'timetable', 'class', c.id, 'day ' + wd + ' period ' + pr, c.branch_id);
    return { ok: true };
  });


  // ----- HR and payroll -----
  const cents = (v, n) => { const c = Math.round(Number(v) * 100); if (!Number.isFinite(c) || c < 0 || c > 1e11) throw bad(n + ' is invalid'); return c; };
  route('GET', '/employees', 'hr:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { employees: await all("SELECT * FROM employees WHERE (? IS NULL OR branch_id = ?) AND status = ? ORDER BY full_name", [b, b, oneOf(query.status || 'active', ['active', 'left'], 'status')]) };
  });
  route('POST', '/employees', 'hr:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    const sal = cents(body.base_salary, 'Salary'); if (sal <= 0) throw bad('Salary must be above zero');
    let uid = null;
    if (body.user_id) { uid = ID(body.user_id, 'user'); if (!(await one('SELECT id FROM users WHERE id = ? AND branch_id = ?', [uid, b]))) throw bad('User must be in this branch'); }
    try {
      const r = await db.query('INSERT INTO employees(branch_id,user_id,full_name,job_title,department,hired_on,base_salary_cents,national_id,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [b, uid, str(body.full_name, 'name', { required: true, max: 100 }), str(body.job_title, 'job title', { required: true, max: 60 }), str(body.department, 'department', { max: 60 }), date(body.hired_on, 'hire date'), sal, str(body.national_id, 'national ID', { max: 20 }), 'active', nowIso()]);
      await audit(user, 'create', 'employee', r.lastId, body.full_name, b);
      return { id: r.lastId };
    } catch (e) { if (e.unique) throw new HttpError(409, 'An employee with that national ID exists'); throw e; }
  });
  async function empFor(user, id) {
    const e = await one('SELECT * FROM employees WHERE id = ?', [id]);
    if (!e) throw new HttpError(404, 'Employee not found');
    sameBranch(user, e.branch_id);
    return e;
  }
  route('PATCH', '/employees/:id', 'hr:write', async ({ user, params, body }) => {
    const e = await empFor(user, ID(params.id));
    const sal = body.base_salary === undefined ? e.base_salary_cents : cents(body.base_salary, 'Salary'); if (sal <= 0) throw bad('Salary must be above zero');
    const st = body.status === undefined ? e.status : oneOf(body.status, ['active', 'left'], 'status');
    await db.query('UPDATE employees SET job_title = ?, department = ?, base_salary_cents = ?, status = ? WHERE id = ?', [str(body.job_title === undefined ? e.job_title : body.job_title, 'job title', { required: true, max: 60 }), str(body.department === undefined ? e.department : body.department, 'department', { max: 60 }), sal, st, e.id]);
    await audit(user, 'update', 'employee', e.id, e.full_name + (sal !== e.base_salary_cents ? ' salary changed' : ''), e.branch_id);
    return { ok: true };
  });
  route('GET', '/leave', 'hr:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { leave: await all('SELECT l.*, e.full_name FROM leave_requests l JOIN employees e ON e.id = l.employee_id WHERE (? IS NULL OR l.branch_id = ?) ORDER BY l.id DESC LIMIT 200', [b, b]) };
  });
  route('POST', '/leave', 'hr:write', async ({ user, body }) => {
    const e = await empFor(user, ID(body.employee_id, 'employee'));
    const from = date(body.from_on, 'from'), to = date(body.to_on, 'to');
    if (to < from) throw bad('End date is before the start date');
    const clash = await one("SELECT id FROM leave_requests WHERE employee_id = ? AND status <> 'rejected' AND from_on <= ? AND to_on >= ?", [e.id, to, from]);
    if (clash) throw new HttpError(409, 'Overlaps another leave request');
    const r = await db.query('INSERT INTO leave_requests(branch_id,employee_id,kind,from_on,to_on,reason,status,created_at) VALUES (?,?,?,?,?,?,?,?)', [e.branch_id, e.id, oneOf(body.kind, ['annual', 'sick', 'unpaid'], 'kind'), from, to, str(body.reason, 'reason', { max: 200 }), 'pending', nowIso()]);
    return { id: r.lastId };
  });
  route('POST', '/leave/:id/decide', 'hr:write', async ({ user, params, body }) => {
    const l = await one('SELECT * FROM leave_requests WHERE id = ?', [ID(params.id)]);
    if (!l) throw new HttpError(404, 'Request not found');
    sameBranch(user, l.branch_id);
    const st = oneOf(body.status, ['approved', 'rejected'], 'status');
    const r = await db.query("UPDATE leave_requests SET status = ?, decided_by = ? WHERE id = ? AND status = 'pending'", [st, user.id, l.id]);
    if (!r.changes) throw new HttpError(409, 'Already decided');
    await audit(user, 'leave_' + st, 'leave', l.id, '', l.branch_id);
    return { ok: true };
  });
  // Unpaid pay: base / 30 per approved unpaid leave day inside the month.
  const daysIn = (from, to, month) => { const s = from > month + '-01' ? from : month + '-01', e = to < month + '-31' ? to : month + '-31'; return e < s ? 0 : Math.round(dayNum(e) - dayNum(s)) + 1; };
  route('GET', '/payroll', 'hr:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { runs: await all('SELECT r.*, (SELECT COUNT(*) FROM payslips p WHERE p.run_id = r.id) AS slips, (SELECT COALESCE(SUM(net_cents),0) FROM payslips p WHERE p.run_id = r.id) AS total_net_cents FROM payroll_runs r WHERE (? IS NULL OR r.branch_id = ?) ORDER BY r.month DESC', [b, b]) };
  });
  route('POST', '/payroll', 'hr:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    const month = str(body.month, 'month', { required: true, max: 7 });
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw bad('Month must be YYYY-MM');
    let runId;
    try { runId = (await db.query('INSERT INTO payroll_runs(branch_id,month,status,created_by,created_at) VALUES (?,?,?,?,?)', [b, month, 'draft', user.id, nowIso()])).lastId; }
    catch (e) { if (e.unique) throw new HttpError(409, 'A payroll run for ' + month + ' already exists'); throw e; }
    const emps = await all("SELECT * FROM employees WHERE branch_id = ? AND status = 'active' AND hired_on <= ?", [b, month + '-31']);
    for (const e of emps) {
      const lv = await all("SELECT from_on, to_on FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND kind = 'unpaid' AND from_on <= ? AND to_on >= ?", [e.id, month + '-31', month + '-01']);
      const days = Math.min(30, lv.reduce((t, x) => t + daysIn(x.from_on, x.to_on, month), 0));
      const ded = Math.round((e.base_salary_cents / 30) * days);
      await db.query('INSERT OR IGNORE INTO payslips(run_id,employee_id,base_cents,allowances_cents,deductions_cents,unpaid_days,net_cents) VALUES (?,?,?,?,?,?,?)', [runId, e.id, e.base_salary_cents, 0, ded, days, Math.max(0, e.base_salary_cents - ded)]);
    }
    await audit(user, 'payroll_draft', 'payroll', runId, month + ' ' + emps.length + ' employees', b);
    return { id: runId, payslips: emps.length };
  });
  async function runFor(user, id) {
    const r = await one('SELECT * FROM payroll_runs WHERE id = ?', [id]);
    if (!r) throw new HttpError(404, 'Payroll run not found');
    sameBranch(user, r.branch_id);
    return r;
  }
  route('GET', '/payroll/:id', 'hr:read', async ({ user, params }) => {
    const r = await runFor(user, ID(params.id));
    return { run: r, payslips: await all('SELECT p.*, e.full_name, e.job_title FROM payslips p JOIN employees e ON e.id = p.employee_id WHERE p.run_id = ? ORDER BY e.full_name', [r.id]) };
  });
  route('PUT', '/payroll/:id/payslips/:pid', 'hr:write', async ({ user, params, body }) => {
    const r = await runFor(user, ID(params.id));
    if (r.status !== 'draft') throw new HttpError(409, 'This payroll is final and cannot be changed');
    const p = await one('SELECT * FROM payslips WHERE id = ? AND run_id = ?', [ID(params.pid, 'payslip'), r.id]);
    if (!p) throw new HttpError(404, 'Payslip not found');
    const allow = cents(body.allowances === undefined ? p.allowances_cents / 100 : body.allowances, 'Allowances'), ded = cents(body.deductions === undefined ? p.deductions_cents / 100 : body.deductions, 'Deductions');
    const net = p.base_cents + allow - ded;
    if (net < 0) throw new HttpError(409, 'Deductions are more than pay');
    await db.query('UPDATE payslips SET allowances_cents = ?, deductions_cents = ?, net_cents = ? WHERE id = ?', [allow, ded, net, p.id]);
    await audit(user, 'payslip_edit', 'payslip', p.id, 'net ' + money(net), r.branch_id);
    return { net_cents: net };
  });
  route('POST', '/payroll/:id/finalize', 'hr:write', async ({ user, params }) => {
    const r = await runFor(user, ID(params.id));
    const u = await db.query("UPDATE payroll_runs SET status = 'final' WHERE id = ? AND status = 'draft'", [r.id]);
    if (!u.changes) throw new HttpError(409, 'Already final');
    await audit(user, 'payroll_final', 'payroll', r.id, r.month, r.branch_id);
    return { ok: true };
  });
  EXPORTS.loans = { perm: 'library:write', cols: ['title', 'barcode', 'student_no', 'full_name', 'loaned_on', 'due_on', 'returned_on', 'fine_cents', 'fine_paid'], rows: (b) => all('SELECT bk.title, c.barcode, s.student_no, s.full_name, l.loaned_on, l.due_on, l.returned_on, l.fine_cents, l.fine_paid FROM loans l JOIN book_copies c ON c.id = l.copy_id JOIN books bk ON bk.id = c.book_id JOIN students s ON s.id = l.student_id WHERE (? IS NULL OR l.branch_id = ?) ORDER BY l.id DESC', [b, b]) };
  EXPORTS.inventory = { perm: 'inventory:read', cols: ['sku', 'name', 'category', 'unit', 'qty', 'reorder_level', 'location'], rows: (b) => all('SELECT sku, name, category, unit, qty, reorder_level, location FROM inv_items WHERE (? IS NULL OR branch_id = ?) ORDER BY name', [b, b]) };
  EXPORTS.payroll = { perm: 'hr:read', cols: ['month', 'full_name', 'job_title', 'base_cents', 'allowances_cents', 'deductions_cents', 'unpaid_days', 'net_cents', 'status'], rows: (b) => all('SELECT r.month, r.status, e.full_name, e.job_title, p.base_cents, p.allowances_cents, p.deductions_cents, p.unpaid_days, p.net_cents FROM payslips p JOIN payroll_runs r ON r.id = p.run_id JOIN employees e ON e.id = p.employee_id WHERE (? IS NULL OR r.branch_id = ?) ORDER BY r.month DESC, e.full_name', [b, b]) };

  // ----- question bank and auto-marked exams (rule based marking: exact match on the correct option) -----
  const qOut = (q, withAnswer) => { const o = { id: q.id, subject_id: q.subject_id, text: q.text, options: JSON.parse(q.options), points: q.points, difficulty: q.difficulty, active: !!q.active }; if (withAnswer) o.correct_index = q.correct_index; return o; };
  route('GET', '/questions', 'grades:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    const sub = query.subject_id ? ID(query.subject_id, 'subject') : null;
    const rows = await all('SELECT * FROM questions WHERE (? IS NULL OR branch_id = ?) AND (? IS NULL OR subject_id = ?) AND active = 1 ORDER BY id DESC LIMIT 300', [b, b, sub, sub]);
    return { questions: rows.map((q) => qOut(q, true)) };
  });
  route('POST', '/questions', 'grades:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    const sid = ID(body.subject_id, 'subject');
    if (!(await one('SELECT id FROM subjects WHERE id = ? AND branch_id = ?', [sid, b]))) throw bad('Subject must be in this branch');
    if (user.role === 'teacher' && !(await one('SELECT 1 AS ok FROM class_subjects WHERE subject_id = ? AND teacher_id = ?', [sid, user.id]))) throw new HttpError(403, 'You do not teach this subject');
    if (!Array.isArray(body.options) || body.options.length < 2 || body.options.length > 6) throw bad('Give 2 to 6 answer options');
    const opts = body.options.map((o) => str(o, 'option', { required: true, max: 200 }));
    if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) throw bad('Options must be different');
    const ci = Number(body.correct_index);
    if (!Number.isInteger(ci) || ci < 0 || ci >= opts.length) throw bad('Pick which option is correct');
    const pts = body.points === undefined || body.points === '' ? 1 : Number(body.points);
    if (!(pts > 0 && pts <= 100)) throw bad('Points must be between 0 and 100');
    const r = await db.query('INSERT INTO questions(branch_id,subject_id,text,options,correct_index,points,difficulty,active,created_by,created_at) VALUES (?,?,?,?,?,?,?,1,?,?)',
      [b, sid, str(body.text, 'question', { required: true, max: 500 }), JSON.stringify(opts), ci, pts, oneOf(body.difficulty || 'medium', ['easy', 'medium', 'hard'], 'difficulty'), user.id, nowIso()]);
    await audit(user, 'create', 'question', r.lastId, '', b);
    return { id: r.lastId };
  });
  route('DELETE', '/questions/:id', 'grades:write', async ({ user, params }) => {
    const q = await one('SELECT * FROM questions WHERE id = ?', [ID(params.id)]);
    if (!q) throw new HttpError(404, 'Question not found');
    sameBranch(user, q.branch_id);
    if (await one('SELECT 1 AS ok FROM exam_items WHERE question_id = ?', [q.id])) { await db.query('UPDATE questions SET active = 0 WHERE id = ?', [q.id]); return { ok: true, archived: true }; }
    await db.query('DELETE FROM questions WHERE id = ?', [q.id]);
    return { ok: true, archived: false };
  });
  async function examFor(user, id) {
    const a = await assessmentFor(user, id);
    const ex = await one('SELECT * FROM exams WHERE assessment_id = ?', [a.id]);
    const items = await all('SELECT q.* FROM exam_items i JOIN questions q ON q.id = i.question_id WHERE i.assessment_id = ? ORDER BY i.position', [a.id]);
    return { a, status: ex ? ex.status : 'none', items };
  }
  route('GET', '/assessments/:id/exam', 'grades:read', async ({ user, params }) => {
    const e = await examFor(user, ID(params.id));
    return { assessment_id: e.a.id, status: e.status, total_points: e.items.reduce((t, q) => t + q.points, 0), questions: e.items.map((q) => qOut(q, true)) };
  });
  route('PUT', '/assessments/:id/exam', 'grades:write', async ({ user, params, body }) => {
    const e = await examFor(user, ID(params.id));
    if (!(await mayTeach(user, e.a.class_id, e.a.subject_id))) throw new HttpError(403, 'You do not teach this subject in this class');
    if (e.status === 'open' || e.status === 'closed') throw new HttpError(409, 'The paper is locked once the exam is open');
    if (!Array.isArray(body.question_ids) || !body.question_ids.length || body.question_ids.length > 100) throw bad('Pick 1 to 100 questions');
    const ids = [...new Set(body.question_ids.map((x) => ID(x, 'question')))];
    for (const qid of ids) if (!(await one('SELECT id FROM questions WHERE id = ? AND branch_id = ? AND subject_id = ? AND active = 1', [qid, e.a.branch_id, e.a.subject_id]))) throw bad('Question ' + qid + ' is not an active question of this subject');
    await db.query('INSERT INTO exams(assessment_id,status) VALUES (?,?) ON CONFLICT(assessment_id) DO NOTHING', [e.a.id, 'draft']);
    await db.query('DELETE FROM exam_items WHERE assessment_id = ?', [e.a.id]);
    let pos = 1; for (const qid of ids) await db.query('INSERT INTO exam_items(assessment_id,question_id,position) VALUES (?,?,?)', [e.a.id, qid, pos++]);
    await audit(user, 'exam_paper', 'assessment', e.a.id, ids.length + ' questions', e.a.branch_id);
    return { saved: ids.length };
  });
  route('POST', '/assessments/:id/exam/status', 'grades:write', async ({ user, params, body }) => {
    const e = await examFor(user, ID(params.id));
    if (!(await mayTeach(user, e.a.class_id, e.a.subject_id))) throw new HttpError(403, 'You do not teach this subject in this class');
    const to = oneOf(body.status, ['open', 'closed'], 'status');
    if (e.status === 'none' || !e.items.length) throw bad('Build the paper first');
    if (to === 'open' && e.status !== 'draft') throw new HttpError(409, 'Only a draft can be opened');
    if (to === 'closed' && e.status !== 'open') throw new HttpError(409, 'Only an open exam can be closed');
    await db.query('UPDATE exams SET status = ? WHERE assessment_id = ?', [to, e.a.id]);
    await audit(user, 'exam_' + to, 'assessment', e.a.id, '', e.a.branch_id);
    return { status: to };
  });
  // Rule based marking: a answer scores the question points when it equals the correct option index, else 0. No partial credit, no negative marking.
  async function markAttempt(a, items, studentId, answers, source) {
    let pts = 0; const total = items.reduce((t, q) => t + q.points, 0); const clean = {};
    for (const q of items) {
      const v = answers[q.id];
      if (v === undefined || v === null || v === '') continue;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n >= JSON.parse(q.options).length) throw bad('Answer for question ' + q.id + ' is not a valid option');
      clean[q.id] = n; if (n === q.correct_index) pts += q.points;
    }
    const score = Math.round((pts / total) * a.max_score * 100) / 100;
    await db.query('INSERT INTO exam_attempts(assessment_id,student_id,answers,points,total_points,source,submitted_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(assessment_id,student_id) DO UPDATE SET answers=excluded.answers, points=excluded.points, total_points=excluded.total_points, source=excluded.source, submitted_at=excluded.submitted_at',
      [a.id, studentId, JSON.stringify(clean), pts, total, source, nowIso()]);
    await db.query('INSERT INTO scores(assessment_id,student_id,score,note,entered_by,entered_at) VALUES (?,?,?,?,?,?) ON CONFLICT(assessment_id,student_id) DO UPDATE SET score = excluded.score, note = excluded.note, entered_by = excluded.entered_by, entered_at = excluded.entered_at',
      [a.id, studentId, score, 'auto-marked ' + pts + '/' + total, null, nowIso()]);
    return { points: pts, total, score };
  }
  route('POST', '/assessments/:id/exam/answers', 'grades:write', async ({ user, params, body }) => {
    const e = await examFor(user, ID(params.id));
    if (!(await mayTeach(user, e.a.class_id, e.a.subject_id))) throw new HttpError(403, 'You do not teach this subject in this class');
    if (e.status === 'none' || e.status === 'draft') throw new HttpError(409, 'Open the exam first');
    if (!Array.isArray(body.entries) || !body.entries.length || body.entries.length > 100) throw bad('entries must be a list of 1 to 100');
    const members = new Set((await all("SELECT student_id FROM enrollments WHERE class_id = ? AND status = 'active'", [e.a.class_id])).map((r) => r.student_id));
    const out = [];
    for (const en of body.entries) {
      const sid = ID(en.student_id, 'student');
      if (!members.has(sid)) throw bad('Student ' + sid + ' is not in this class');
      if (!en.answers || typeof en.answers !== 'object') throw bad('answers must be an object of question id to option number');
      out.push(Object.assign({ student_id: sid }, await markAttempt(e.a, e.items, sid, en.answers, 'teacher')));
    }
    await audit(user, 'exam_marked', 'assessment', e.a.id, out.length + ' papers', e.a.branch_id);
    return { marked: out };
  });
  // Item analysis: share of attempts answering each question correctly, and a flag for questions that most students missed.
  route('GET', '/assessments/:id/exam/analysis', 'grades:read', async ({ user, params }) => {
    const e = await examFor(user, ID(params.id));
    const at = await all('SELECT answers FROM exam_attempts WHERE assessment_id = ?', [e.a.id]);
    const parsed = at.map((r) => JSON.parse(r.answers));
    const questions = e.items.map((q) => {
      const right = parsed.filter((p) => p[q.id] === q.correct_index).length;
      const pct = parsed.length ? Math.round((right / parsed.length) * 1000) / 10 : null;
      return { question_id: q.id, text: q.text, correct_percent: pct, flag: pct !== null && pct < 40 ? 'hard: most students missed it' : null };
    });
    return { attempts: at.length, method: 'rules', questions };
  });
  // Student side: see the open exams for my class, read the paper (no answers), submit once.
  async function myStudent(user) {
    if (user.role !== 'student') throw new HttpError(403, 'This page is for students');
    const s = await one('SELECT * FROM students WHERE user_id = ?', [user.id]);
    if (!s) throw new HttpError(404, 'No student record');
    return s;
  }
  route('GET', '/my/exams', 'portal', async ({ user }) => {
    const s = await myStudent(user);
    return { exams: await all(`SELECT a.id, a.title, a.held_on, a.max_score, sub.name AS subject_name, (SELECT COUNT(*) FROM exam_items i WHERE i.assessment_id = a.id) AS questions,
      (SELECT points FROM exam_attempts t WHERE t.assessment_id = a.id AND t.student_id = ?) AS points
      FROM exams x JOIN assessments a ON a.id = x.assessment_id JOIN subjects sub ON sub.id = a.subject_id
      JOIN enrollments en ON en.class_id = a.class_id AND en.student_id = ? AND en.status = 'active' WHERE x.status = 'open' ORDER BY a.held_on DESC`, [s.id, s.id]) };
  });
  async function myExam(user, id) {
    const s = await myStudent(user);
    const a = await one('SELECT a.* FROM assessments a JOIN exams x ON x.assessment_id = a.id AND x.status = ? JOIN enrollments en ON en.class_id = a.class_id AND en.student_id = ? AND en.status = ? WHERE a.id = ?', ['open', s.id, 'active', id]);
    if (!a) throw new HttpError(404, 'Exam not found or not open');
    const items = await all('SELECT q.* FROM exam_items i JOIN questions q ON q.id = i.question_id WHERE i.assessment_id = ? ORDER BY i.position', [a.id]);
    return { s, a, items };
  }
  route('GET', '/my/exams/:id', 'portal', async ({ user, params }) => {
    const e = await myExam(user, ID(params.id));
    const done = await one('SELECT points, total_points FROM exam_attempts WHERE assessment_id = ? AND student_id = ?', [e.a.id, e.s.id]);
    return { title: e.a.title, submitted: !!done, result: done ? { points: done.points, total: done.total_points } : null, questions: done ? [] : e.items.map((q) => qOut(q, false)) };
  });
  route('POST', '/my/exams/:id/submit', 'portal', async ({ user, params, body }) => {
    const e = await myExam(user, ID(params.id));
    if (!body.answers || typeof body.answers !== 'object') throw bad('answers must be an object of question id to option number');
    const r = await db.query('INSERT INTO exam_attempts(assessment_id,student_id,answers,points,total_points,source,submitted_at) SELECT ?,?,?,0,1,?,? WHERE NOT EXISTS (SELECT 1 FROM exam_attempts WHERE assessment_id = ? AND student_id = ?)', [e.a.id, e.s.id, '{}', 'online', nowIso(), e.a.id, e.s.id]);
    if (!r.changes) throw new HttpError(409, 'You already submitted this exam');
    let m;
    try { m = await markAttempt(e.a, e.items, e.s.id, body.answers, 'online'); } catch (err) { await db.query('DELETE FROM exam_attempts WHERE assessment_id = ? AND student_id = ? AND answers = ?', [e.a.id, e.s.id, '{}']); throw err; }
    return { points: m.points, total: m.total, score: m.score, max_score: e.a.max_score };
  });

  // ----- library: catalogue, barcode check out and return, fines, reservations -----
  const LOAN_DAYS = 14, FINE_PER_DAY_CENTS = 100, MAX_LOANS = 3;
  const BOOK_SQL = `SELECT b.*, (SELECT COUNT(*) FROM book_copies c WHERE c.book_id = b.id AND c.status <> 'lost') AS copies,
    (SELECT COUNT(*) FROM book_copies c WHERE c.book_id = b.id AND c.status = 'available') AS available FROM books b`;
  async function addCopies(bookId, branchId, n) {
    const br = await one('SELECT code FROM branches WHERE id = ?', [branchId]);
    const have = await count('SELECT COUNT(*) AS n FROM book_copies WHERE book_id = ?', [bookId]);
    for (let i = 1; i <= n; i++) await db.query('INSERT INTO book_copies(book_id,branch_id,barcode,status) VALUES (?,?,?,?)', [bookId, branchId, br.code + '-B' + bookId + '-' + String(have + i).padStart(2, '0'), 'available']);
  }
  route('GET', '/books', 'library:read', async ({ user, query }) => {
    const b = branchOf(user, query), q = String(query.q || '').trim();
    return { books: await all(BOOK_SQL + " WHERE b.active = 1 AND (? IS NULL OR b.branch_id = ?) AND (? = '' OR b.title LIKE ? ESCAPE '\\' OR b.author LIKE ? ESCAPE '\\' OR b.isbn = ?) ORDER BY b.title LIMIT 200", [b, b, q, like(q), like(q), q]) };
  });
  route('POST', '/books', 'library:write', async ({ user, body }) => {
    const b = branchOf(user, body, true), n = body.copies === undefined || body.copies === '' ? 1 : int(body.copies, 'copies', { min: 0, max: 50 });
    const url = str(body.digital_url, 'digital link', { max: 300 });
    if (url && !/^https:\/\//.test(url)) throw bad('Digital link must start with https://');
    const r = await db.query('INSERT INTO books(branch_id,title,author,isbn,category,digital_url,active,created_at) VALUES (?,?,?,?,?,?,1,?)', [b, str(body.title, 'title', { required: true, max: 150 }), str(body.author, 'author', { max: 100 }), str(body.isbn, 'ISBN', { max: 20 }), str(body.category, 'category', { max: 50 }), url, nowIso()]);
    await addCopies(r.lastId, b, n);
    await audit(user, 'create', 'book', r.lastId, body.title, b);
    return { id: r.lastId };
  });
  async function bookFor(user, id) { const bk = await one(BOOK_SQL + ' WHERE b.id = ?', [id]); if (!bk) throw new HttpError(404, 'Book not found'); sameBranch(user, bk.branch_id); return bk; }
  route('GET', '/books/:id', 'library:read', async ({ user, params }) => {
    const bk = await bookFor(user, ID(params.id));
    const copies = await all('SELECT c.id, c.barcode, c.status, l.due_on, s.full_name AS borrower FROM book_copies c LEFT JOIN loans l ON l.copy_id = c.id AND l.returned_on IS NULL LEFT JOIN students s ON s.id = l.student_id WHERE c.book_id = ? ORDER BY c.barcode', [bk.id]);
    const res = await all("SELECT r.id, r.status, r.created_at, s.full_name FROM reservations r JOIN students s ON s.id = r.student_id WHERE r.book_id = ? AND r.status IN ('waiting','ready') ORDER BY r.id", [bk.id]);
    return { book: bk, copies, reservations: res };
  });
  route('POST', '/books/:id/copies', 'library:write', async ({ user, params, body }) => {
    const bk = await bookFor(user, ID(params.id));
    const n = int(body.count, 'count', { min: 1, max: 50 });
    await addCopies(bk.id, bk.branch_id, n);
    await audit(user, 'add_copies', 'book', bk.id, String(n), bk.branch_id);
    return { added: n };
  });
  async function studentByRef(user, body) {
    const s = body.student_id ? await one('SELECT * FROM students WHERE id = ?', [ID(body.student_id, 'student')]) : await one('SELECT * FROM students WHERE student_no = ?', [str(body.student_no, 'student number', { required: true, max: 30 })]);
    if (!s) throw new HttpError(404, 'Student not found');
    sameBranch(user, s.branch_id);
    if (s.status !== 'active') throw new HttpError(409, 'Student is not active');
    return s;
  }
  route('POST', '/loans/checkout', 'library:write', async ({ user, body }) => {
    const copy = await one('SELECT * FROM book_copies WHERE barcode = ?', [str(body.barcode, 'barcode', { required: true, max: 40 })]);
    if (!copy) throw new HttpError(404, 'No copy with that barcode');
    sameBranch(user, copy.branch_id);
    const s = await studentByRef(user, body);
    if (s.branch_id !== copy.branch_id) throw bad('Student and book are in different branches');
    const today = todayUtc();
    if (await count('SELECT COUNT(*) AS n FROM loans WHERE student_id = ? AND returned_on IS NULL AND due_on < ?', [s.id, today])) throw new HttpError(409, 'Student has an overdue book. Return it first.');
    if (await count('SELECT COUNT(*) AS n FROM loans WHERE student_id = ? AND fine_cents > 0 AND fine_paid = 0', [s.id])) throw new HttpError(409, 'Student has an unpaid library fine');
    if (await count('SELECT COUNT(*) AS n FROM loans WHERE student_id = ? AND returned_on IS NULL', [s.id]) >= MAX_LOANS) throw new HttpError(409, 'Limit is ' + MAX_LOANS + ' books at a time');
    const due = new Date(Date.parse(today) + LOAN_DAYS * 86400e3).toISOString().slice(0, 10);
    const hold = await one("SELECT id FROM reservations WHERE book_id = ? AND status = 'ready' AND student_id <> ?", [copy.book_id, s.id]);
    if (copy.status !== 'available') throw new HttpError(409, 'That copy is not available (' + copy.status + ')');
    if (hold && !(await count("SELECT COUNT(*) AS n FROM book_copies WHERE book_id = ? AND status = 'available'", [copy.book_id]))) { /* last copy taken while another student holds a ready reservation: allowed for staff, noted in audit */ await audit(user, 'loan_over_hold', 'book', copy.book_id, '', copy.branch_id); }
    // The loan row is the record and is written first (one open loan per copy is a unique index, so two
    // librarians cannot lend the same copy). The copy's status follows it.
    let r;
    try { r = await db.query('INSERT INTO loans(branch_id,copy_id,student_id,loaned_on,due_on,returned_on,fine_cents,fine_paid,created_by) VALUES (?,?,?,?,?,NULL,0,0,?)', [copy.branch_id, copy.id, s.id, today, due, ownerRef(user)]); }
    catch (e) { if (e.unique) throw new HttpError(409, 'That copy is not available (loaned)'); throw e; }
    try { await recomputeCopy(copy.id); }
    catch (e) { throw new HttpError(500, 'Loan ' + r.lastId + ' was recorded, but the copy could not be marked as on loan, so it may still show as available. Do not lend it again. Cause: ' + e.message); }
    await db.query("UPDATE reservations SET status = 'done' WHERE book_id = ? AND student_id = ? AND status IN ('waiting','ready')", [copy.book_id, s.id]);
    await audit(user, 'checkout', 'loan', r.lastId, copy.barcode, copy.branch_id);
    return { id: r.lastId, due_on: due };
  });
  route('POST', '/loans/return', 'library:write', async ({ user, body }) => {
    const copy = await one('SELECT * FROM book_copies WHERE barcode = ?', [str(body.barcode, 'barcode', { required: true, max: 40 })]);
    if (!copy) throw new HttpError(404, 'No copy with that barcode');
    sameBranch(user, copy.branch_id);
    const l = await one('SELECT * FROM loans WHERE copy_id = ? AND returned_on IS NULL', [copy.id]);
    if (!l) throw new HttpError(409, 'That copy is not on loan');
    const today = todayUtc(), late = Math.max(0, Math.round(dayNum(today) - dayNum(l.due_on))), fine = late * FINE_PER_DAY_CENTS;
    await db.query('UPDATE loans SET returned_on = ?, fine_cents = ? WHERE id = ?', [today, fine, l.id]);
    await db.query("UPDATE book_copies SET status = 'available' WHERE id = ?", [copy.id]);
    const next = await one("SELECT id FROM reservations WHERE book_id = ? AND status = 'waiting' ORDER BY id LIMIT 1", [copy.book_id]);
    if (next) await db.query("UPDATE reservations SET status = 'ready' WHERE id = ?", [next.id]);
    await audit(user, 'return', 'loan', l.id, fine ? 'fine ' + fine : '', copy.branch_id);
    return { id: l.id, days_late: late, fine_cents: fine, reservation_ready: !!next };
  });
  route('GET', '/loans', 'library:read', async ({ user, query }) => {
    const b = branchOf(user, query), st = oneOf(query.status || 'open', ['open', 'overdue', 'fines', 'all'], 'status'), today = todayUtc();
    const where = st === 'open' ? 'l.returned_on IS NULL' : st === 'overdue' ? 'l.returned_on IS NULL AND l.due_on < ?' : st === 'fines' ? 'l.fine_cents > 0 AND l.fine_paid = 0' : '1 = 1';
    const args = [b, b].concat(st === 'overdue' ? [today] : []);
    const rows = await all(`SELECT l.*, bk.title, c.barcode, s.full_name, s.student_no FROM loans l JOIN book_copies c ON c.id = l.copy_id JOIN books bk ON bk.id = c.book_id JOIN students s ON s.id = l.student_id
      WHERE (? IS NULL OR l.branch_id = ?) AND ${where} ORDER BY l.due_on LIMIT 300`, args);
    return { loans: rows.map((r) => Object.assign(r, { overdue_days: r.returned_on ? 0 : Math.max(0, Math.round(dayNum(today) - dayNum(r.due_on))) })), rule: LOAN_DAYS + ' day loans, fine ' + FINE_PER_DAY_CENTS / 100 + ' per day late, max ' + MAX_LOANS + ' books' };
  });
  route('POST', '/loans/:id/fine-paid', 'library:write', async ({ user, params }) => {
    const l = await one('SELECT * FROM loans WHERE id = ?', [ID(params.id)]);
    if (!l) throw new HttpError(404, 'Loan not found');
    sameBranch(user, l.branch_id);
    if (!l.fine_cents) throw new HttpError(409, 'No fine on this loan');
    if (l.fine_paid) throw new HttpError(409, 'Already marked paid');
    await db.query('UPDATE loans SET fine_paid = 1 WHERE id = ?', [l.id]);
    await audit(user, 'fine_paid', 'loan', l.id, String(l.fine_cents), l.branch_id);
    return { ok: true };
  });
  async function reserve(bookId, student) {
    const bk = await one('SELECT * FROM books WHERE id = ? AND active = 1', [bookId]);
    if (!bk || bk.branch_id !== student.branch_id) throw new HttpError(404, 'Book not found');
    if (await count("SELECT COUNT(*) AS n FROM book_copies WHERE book_id = ? AND status = 'available'", [bk.id])) throw new HttpError(409, 'A copy is available now. Ask at the library desk.');
    try { const r = await db.query("INSERT INTO reservations(book_id,student_id,status,created_at) VALUES (?,?,'waiting',?)", [bk.id, student.id, nowIso()]); return { id: r.lastId }; }
    catch (e) { if (e.unique) throw new HttpError(409, 'Already reserved'); throw e; }
  }
  route('POST', '/books/:id/reserve', 'library:write', async ({ user, params, body }) => reserve(ID(params.id), await studentByRef(user, body)));
  route('POST', '/my/reserve', 'portal', async ({ user, body }) => reserve(ID(body.book_id, 'book'), await myStudent(user)));
  route('GET', '/my/library', 'portal', async ({ user }) => {
    const s = await myStudent(user);
    return {
      loans: await all('SELECT l.id, l.loaned_on, l.due_on, l.returned_on, l.fine_cents, l.fine_paid, bk.title FROM loans l JOIN book_copies c ON c.id = l.copy_id JOIN books bk ON bk.id = c.book_id WHERE l.student_id = ? ORDER BY l.id DESC LIMIT 50', [s.id]),
      reservations: await all("SELECT r.id, r.status, bk.title FROM reservations r JOIN books bk ON bk.id = r.book_id WHERE r.student_id = ? AND r.status IN ('waiting','ready')", [s.id]),
      catalogue: await all(BOOK_SQL + ' WHERE b.active = 1 AND b.branch_id = ? ORDER BY b.title LIMIT 200', [s.branch_id])
    };
  });
  route('DELETE', '/reservations/:id', 'library:write', async ({ user, params }) => {
    const r = await one('SELECT r.*, b.branch_id FROM reservations r JOIN books b ON b.id = r.book_id WHERE r.id = ?', [ID(params.id)]);
    if (!r) throw new HttpError(404, 'Reservation not found');
    sameBranch(user, r.branch_id);
    await db.query("UPDATE reservations SET status = 'cancelled' WHERE id = ? AND status IN ('waiting','ready')", [r.id]);
    return { ok: true };
  });

  // ----- inventory, assets and procurement -----
  const L2_CENTS = 500000; // requests above 5,000.00 need a second approval from a super admin
  const money2 = (c) => (c / 100).toFixed(2);
  route('GET', '/suppliers', 'procure:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    const rows = await all(`SELECT s.*, (SELECT COUNT(*) FROM purchase_orders o WHERE o.supplier_id = s.id) AS orders,
      (SELECT COUNT(*) FROM purchase_orders o WHERE o.supplier_id = s.id AND o.status = 'received') AS received,
      (SELECT COUNT(*) FROM purchase_orders o WHERE o.supplier_id = s.id AND o.status = 'received' AND o.received_on <= o.expected_on) AS on_time
      FROM suppliers s WHERE s.active = 1 AND (? IS NULL OR s.branch_id = ?) ORDER BY s.name`, [b, b]);
    return { suppliers: rows.map((r) => Object.assign(r, { on_time_percent: r.received ? Math.round((r.on_time / r.received) * 100) : null })), method: 'rules' };
  });
  route('POST', '/suppliers', 'inventory:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    try {
      const r = await db.query('INSERT INTO suppliers(branch_id,name,contact,phone,email,active,created_at) VALUES (?,?,?,?,?,1,?)', [b, str(body.name, 'name', { required: true, max: 100 }), str(body.contact, 'contact', { max: 100 }), str(body.phone, 'phone', { max: 30 }), str(body.email, 'email', { max: 100 }), nowIso()]);
      await audit(user, 'create', 'supplier', r.lastId, body.name, b);
      return { id: r.lastId };
    } catch (e) { if (e.unique) throw new HttpError(409, 'That supplier exists'); throw e; }
  });
  route('GET', '/inventory/items', 'inventory:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { items: (await all('SELECT * FROM inv_items WHERE (? IS NULL OR branch_id = ?) ORDER BY name LIMIT 500', [b, b])).map((i) => Object.assign(i, { low: i.qty <= i.reorder_level })) };
  });
  route('GET', '/inventory/low', 'inventory:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { items: await all('SELECT * FROM inv_items WHERE qty <= reorder_level AND (? IS NULL OR branch_id = ?) ORDER BY qty - reorder_level, name', [b, b]) };
  });
  route('POST', '/inventory/items', 'inventory:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    try {
      const qty = body.qty === undefined || body.qty === '' ? 0 : int(body.qty, 'quantity', { min: 0, max: 1e7 });
      const r = await db.query('INSERT INTO inv_items(branch_id,sku,name,category,unit,qty,reorder_level,location,created_at) VALUES (?,?,?,?,?,?,?,?,?)', [b, str(body.sku, 'SKU', { required: true, max: 30 }), str(body.name, 'name', { required: true, max: 100 }), str(body.category, 'category', { max: 40 }), str(body.unit, 'unit', { max: 20 }) || 'pcs', qty, body.reorder_level === undefined || body.reorder_level === '' ? 0 : int(body.reorder_level, 'reorder level', { min: 0, max: 1e7 }), str(body.location, 'location', { max: 60 }), nowIso()]);
      if (qty) await db.query('INSERT INTO stock_moves(item_id,delta,reason,ref,user_id,ts) VALUES (?,?,?,?,?,?)', [r.lastId, qty, 'opening stock', '', user.id, nowIso()]);
      await audit(user, 'create', 'inv_item', r.lastId, body.name, b);
      return { id: r.lastId };
    } catch (e) { if (e.unique) throw new HttpError(409, 'That SKU exists in this branch'); throw e; }
  });
  async function itemFor(user, id) { const i = await one('SELECT * FROM inv_items WHERE id = ?', [id]); if (!i) throw new HttpError(404, 'Item not found'); sameBranch(user, i.branch_id); return i; }
  route('POST', '/inventory/items/:id/move', 'inventory:write', async ({ user, params, body }) => {
    const i = await itemFor(user, ID(params.id));
    const d = Number(body.delta);
    if (!Number.isInteger(d) || d === 0 || Math.abs(d) > 1e7) throw bad('Change must be a whole number, not zero');
    const reason = str(body.reason, 'reason', { required: true, max: 100 });
    const r = await db.query('UPDATE inv_items SET qty = qty + ? WHERE id = ? AND qty + ? >= 0', [d, i.id, d]);
    if (!r.changes) throw new HttpError(409, 'Not enough stock (have ' + i.qty + ')');
    await db.query('INSERT INTO stock_moves(item_id,delta,reason,ref,user_id,ts) VALUES (?,?,?,?,?,?)', [i.id, d, reason, '', user.id, nowIso()]);
    await audit(user, 'stock', 'inv_item', i.id, (d > 0 ? '+' : '') + d + ' ' + reason, i.branch_id);
    return { qty: i.qty + d };
  });
  route('GET', '/inventory/items/:id/moves', 'inventory:read', async ({ user, params }) => {
    const i = await itemFor(user, ID(params.id));
    return { item: i, moves: await all('SELECT m.*, u.name AS by FROM stock_moves m LEFT JOIN users u ON u.id = m.user_id WHERE m.item_id = ? ORDER BY m.id DESC LIMIT 100', [i.id]) };
  });
  const depreciate = (a) => { const yrs = Math.max(0, (Date.parse(todayUtc()) - Date.parse(a.purchased_on)) / (365.25 * 86400e3)); const value = Math.round(a.cost_cents * Math.max(0, 1 - yrs / a.life_years)); return Object.assign(a, { book_value_cents: a.status === 'disposed' ? 0 : value, method: 'straight line' }); };
  route('GET', '/assets', 'inventory:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { assets: (await all('SELECT * FROM assets WHERE (? IS NULL OR branch_id = ?) ORDER BY tag LIMIT 500', [b, b])).map(depreciate) };
  });
  route('POST', '/assets', 'inventory:write', async ({ user, body }) => {
    const b = branchOf(user, body, true), br = await one('SELECT code FROM branches WHERE id = ?', [b]);
    const cost = cents(body.cost, 'Cost'), life = int(body.life_years, 'life in years', { min: 1, max: 50 });
    const r = await db.query('INSERT INTO assets(branch_id,tag,name,category,location,cost_cents,purchased_on,life_years,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', [b, 'TMP' + Date.now() + Math.floor(Math.random() * 1e6), str(body.name, 'name', { required: true, max: 100 }), str(body.category, 'category', { max: 40 }), str(body.location, 'location', { max: 60 }), cost, date(body.purchased_on, 'purchase date'), life, 'in_use', nowIso()]);
    const tag = br.code + '-A' + String(r.lastId).padStart(5, '0');
    await db.query('UPDATE assets SET tag = ? WHERE id = ?', [tag, r.lastId]);
    await audit(user, 'create', 'asset', r.lastId, tag, b);
    return { id: r.lastId, tag };
  });
  route('POST', '/assets/:id/status', 'inventory:write', async ({ user, params, body }) => {
    const a = await one('SELECT * FROM assets WHERE id = ?', [ID(params.id)]);
    if (!a) throw new HttpError(404, 'Asset not found');
    sameBranch(user, a.branch_id);
    if (a.status === 'disposed') throw new HttpError(409, 'A disposed asset cannot change');
    const st = oneOf(body.status, ['in_use', 'stored', 'repair', 'disposed'], 'status');
    await db.query('UPDATE assets SET status = ?, location = ? WHERE id = ?', [st, body.location === undefined ? a.location : str(body.location, 'location', { max: 60 }), a.id]);
    await audit(user, 'asset_' + st, 'asset', a.id, a.tag, a.branch_id);
    return { ok: true };
  });
  // Purchase requests: pending -> (branch admin approves) -> approved, or pending_l2 above the limit -> (super admin) approved. Nobody approves their own request.
  const PR_SQL = 'SELECT p.*, u.name AS requester FROM purchase_requests p JOIN users u ON u.id = p.requested_by';
  async function prFor(user, id) {
    const p = await one(PR_SQL + ' WHERE p.id = ?', [id]);
    if (!p) throw new HttpError(404, 'Request not found');
    sameBranch(user, p.branch_id);
    if (!can(user, 'procure:read') && p.requested_by !== user.id) throw new HttpError(404, 'Request not found');
    return p;
  }
  route('GET', '/requests', 'auth', async ({ user, query }) => {
    if (!can(user, 'procure:request') && !can(user, 'procure:read')) throw new HttpError(403, 'Your role cannot do this');
    const b = branchOf(user, query), mine = !can(user, 'procure:read') || query.mine === '1';
    return { requests: await all(PR_SQL + ' WHERE (? IS NULL OR p.branch_id = ?) AND (? = 0 OR p.requested_by = ?) ORDER BY p.id DESC LIMIT 200', [b, b, mine ? 1 : 0, user.id]), level2_over: money2(L2_CENTS) };
  });
  route('POST', '/requests', 'procure:request', async ({ user, body }) => {
    if (GLOBAL.includes(user.role)) throw new HttpError(403, 'Requests are raised inside a branch');
    if (!Array.isArray(body.lines) || !body.lines.length || body.lines.length > 30) throw bad('Add 1 to 30 lines');
    let total = 0; const lines = [];
    for (const l of body.lines) {
      const qty = int(l.qty, 'quantity', { min: 1, max: 1e6 }), unit = cents(l.unit_cost, 'Unit cost');
      let item = null;
      if (l.item_id) { item = await one('SELECT id FROM inv_items WHERE id = ? AND branch_id = ?', [ID(l.item_id, 'item'), user.branch_id]); if (!item) throw bad('Item is not in your branch'); }
      lines.push({ item: item && item.id, d: str(l.description, 'description', { required: true, max: 150 }), qty, unit }); total += qty * unit;
    }
    if (total <= 0) throw bad('Total must be above zero');
    const r = await db.query("INSERT INTO purchase_requests(branch_id,requested_by,title,reason,total_cents,status,created_at) VALUES (?,?,?,?,?,'pending',?)", [user.branch_id, user.id, str(body.title, 'title', { required: true, max: 100 }), str(body.reason, 'reason', { max: 300 }), total, nowIso()]);
    for (const l of lines) await db.query('INSERT INTO pr_lines(request_id,item_id,description,qty,unit_cost_cents) VALUES (?,?,?,?,?)', [r.lastId, l.item, l.d, l.qty, l.unit]);
    await audit(user, 'create', 'purchase_request', r.lastId, money2(total), user.branch_id);
    return { id: r.lastId, total_cents: total };
  });
  route('GET', '/requests/:id', 'auth', async ({ user, params }) => {
    if (!can(user, 'procure:request') && !can(user, 'procure:read')) throw new HttpError(403, 'Your role cannot do this');
    const p = await prFor(user, ID(params.id));
    return { request: p, lines: await all('SELECT * FROM pr_lines WHERE request_id = ? ORDER BY id', [p.id]), approvals: await all('SELECT a.*, u.name AS by FROM pr_approvals a JOIN users u ON u.id = a.user_id WHERE a.request_id = ? ORDER BY a.level', [p.id]), order: await one('SELECT o.*, s.name AS supplier FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id WHERE o.request_id = ?', [p.id]) };
  });
  route('POST', '/requests/:id/decide', 'procure:approve', async ({ user, params, body }) => {
    const p = await prFor(user, ID(params.id));
    const dec = oneOf(body.decision, ['approved', 'rejected'], 'decision'), note = str(body.note, 'note', { max: 300 });
    if (p.requested_by === user.id) throw new HttpError(403, 'You cannot approve your own request');
    if (p.status !== 'pending' && p.status !== 'pending_l2') throw new HttpError(409, 'This request is already ' + p.status);
    const isSuper = user.role === 'super_admin';
    if (p.status === 'pending_l2' && !isSuper) throw new HttpError(403, 'Above ' + money2(L2_CENTS) + ': a super admin must approve');
    const level = p.status === 'pending_l2' ? 2 : 1;
    await db.query('INSERT INTO pr_approvals(request_id,level,user_id,decision,note,ts) VALUES (?,?,?,?,?,?)', [p.id, level, user.id, dec, note, nowIso()]);
    const next = dec === 'rejected' ? 'rejected' : (level === 1 && p.total_cents > L2_CENTS && !isSuper ? 'pending_l2' : 'approved');
    await db.query('UPDATE purchase_requests SET status = ? WHERE id = ?', [next, p.id]);
    await notify(p.requested_by, p.branch_id, 'procurement', 'Request ' + (next === 'pending_l2' ? 'needs a second approval' : next), p.title);
    await audit(user, 'pr_' + dec, 'purchase_request', p.id, 'level ' + level, p.branch_id);
    return { status: next };
  });
  route('POST', '/requests/:id/order', 'procure:approve', async ({ user, params, body }) => {
    const p = await prFor(user, ID(params.id));
    if (p.status !== 'approved') throw new HttpError(409, 'Only an approved request can be ordered');
    const sup = await one('SELECT id FROM suppliers WHERE id = ? AND branch_id = ? AND active = 1', [ID(body.supplier_id, 'supplier'), p.branch_id]);
    if (!sup) throw bad('Pick a supplier from this branch');
    const exp = date(body.expected_on, 'expected date');
    const r = await db.query('INSERT INTO purchase_orders(request_id,branch_id,supplier_id,status,ordered_on,expected_on,received_on) SELECT ?,?,?,?,?,?,NULL WHERE NOT EXISTS (SELECT 1 FROM purchase_orders WHERE request_id = ?)', [p.id, p.branch_id, sup.id, 'ordered', todayUtc(), exp, p.id]);
    if (!r.changes) throw new HttpError(409, 'Already ordered');
    await db.query("UPDATE purchase_requests SET status = 'ordered' WHERE id = ?", [p.id]);
    await audit(user, 'po_create', 'purchase_request', p.id, '', p.branch_id);
    return { order_id: r.lastId };
  });
  route('GET', '/orders', 'procure:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { orders: await all('SELECT o.*, s.name AS supplier, p.title, p.total_cents FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id JOIN purchase_requests p ON p.id = o.request_id WHERE (? IS NULL OR o.branch_id = ?) ORDER BY o.id DESC LIMIT 200', [b, b]) };
  });
  // Receiving adds the ordered quantity to stock for lines linked to an inventory item.
  route('POST', '/orders/:id/receive', 'inventory:write', async ({ user, params }) => {
    const o = await one('SELECT * FROM purchase_orders WHERE id = ?', [ID(params.id)]);
    if (!o) throw new HttpError(404, 'Order not found');
    sameBranch(user, o.branch_id);
    const claim = await db.query("UPDATE purchase_orders SET status = 'received', received_on = ? WHERE id = ? AND status = 'ordered'", [todayUtc(), o.id]);
    if (!claim.changes) throw new HttpError(409, 'Already received');
    let stocked = 0;
    for (const l of await all('SELECT * FROM pr_lines WHERE request_id = ? AND item_id IS NOT NULL', [o.request_id])) {
      await db.query('UPDATE inv_items SET qty = qty + ? WHERE id = ?', [l.qty, l.item_id]);
      await db.query('INSERT INTO stock_moves(item_id,delta,reason,ref,user_id,ts) VALUES (?,?,?,?,?,?)', [l.item_id, l.qty, 'received', 'PO ' + o.id, user.id, nowIso()]); stocked += l.qty;
    }
    await db.query("UPDATE purchase_requests SET status = 'received' WHERE id = ?", [o.request_id]);
    await audit(user, 'po_receive', 'purchase_order', o.id, stocked + ' units stocked', o.branch_id);
    return { received: true, units_stocked: stocked };
  });

  // ----- clinic -----
  // Medical data is the most private data here: only branch admins (the clinic duty holder) and the owner can read or write it.
  // Parents see their own child's record through /my/health. Teachers see nothing.
  const MONTHS = (dob, on) => { const a = new Date(dob + 'T00:00:00Z'), b = new Date(on + 'T00:00:00Z'); return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() - (b.getUTCDate() < a.getUTCDate() ? 1 : 0); };
  async function healthView(s) {
    const profile = (await one('SELECT * FROM health_profiles WHERE student_id = ?', [s.id])) || { student_id: s.id, blood_type: '', allergies: '', conditions: '', emergency_note: '' };
    const age = MONTHS(s.dob, todayUtc());
    const vacc = (await all('SELECT v.id, v.name, v.due_age_months, x.given_on FROM vaccines v LEFT JOIN vaccinations x ON x.vaccine_id = v.id AND x.student_id = ? WHERE v.branch_id = ? ORDER BY v.due_age_months, v.name', [s.id, s.branch_id]))
      .map((v) => Object.assign(v, { status: v.given_on ? 'given' : age >= v.due_age_months ? 'overdue' : 'not_due' }));
    const visits = await all('SELECT c.*, COALESCE(u.name, c.by_name) AS by FROM clinic_visits c LEFT JOIN actors u ON u.id = c.user_id WHERE c.student_id = ? ORDER BY c.id DESC LIMIT 50', [s.id]);
    const guardians = await all('SELECT g.full_name, g.phone, sg.relation, sg.is_primary FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? ORDER BY sg.is_primary DESC', [s.id]);
    return { student: { id: s.id, full_name: s.full_name, student_no: s.student_no, dob: s.dob }, profile, vaccinations: vacc, overdue: vacc.filter((v) => v.status === 'overdue').length, visits, emergency_contacts: guardians, method: 'rules' };
  }
  async function pupil(user, id) { const s = await one('SELECT * FROM students WHERE id = ?', [id]); if (!s) throw new HttpError(404, 'Student not found'); sameBranch(user, s.branch_id); return s; }
  route('GET', '/clinic/students/:id', 'health:read', async ({ user, params }) => healthView(await pupil(user, ID(params.id))));
  route('PUT', '/clinic/students/:id/profile', 'health:write', async ({ user, params, body }) => {
    const s = await pupil(user, ID(params.id));
    const v = [str(body.blood_type, 'blood type', { max: 5 }), str(body.allergies, 'allergies', { max: 300 }), str(body.conditions, 'conditions', { max: 300 }), str(body.emergency_note, 'emergency note', { max: 500 }), nowIso()];
    await db.query('INSERT INTO health_profiles(student_id,blood_type,allergies,conditions,emergency_note,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(student_id) DO UPDATE SET blood_type=excluded.blood_type, allergies=excluded.allergies, conditions=excluded.conditions, emergency_note=excluded.emergency_note, updated_at=excluded.updated_at', [s.id, ...v]);
    await audit(user, 'update', 'health_profile', s.id, 'profile', s.branch_id);
    return { ok: true };
  });
  route('GET', '/clinic/vaccines', 'health:read', async ({ user, query }) => { const b = branchOf(user, query); return { vaccines: await all('SELECT * FROM vaccines WHERE (? IS NULL OR branch_id = ?) ORDER BY due_age_months, name', [b, b]) }; });
  route('POST', '/clinic/vaccines', 'health:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    try { const r = await db.query('INSERT INTO vaccines(branch_id,name,due_age_months) VALUES (?,?,?)', [b, str(body.name, 'name', { required: true, max: 80 }), int(body.due_age_months, 'due age in months', { min: 0, max: 300 })]); await audit(user, 'create', 'vaccine', r.lastId, body.name, b); return { id: r.lastId }; }
    catch (e) { if (e.unique) throw new HttpError(409, 'That vaccine exists'); throw e; }
  });
  route('POST', '/clinic/students/:id/vaccinate', 'health:write', async ({ user, params, body }) => {
    const s = await pupil(user, ID(params.id));
    const v = await one('SELECT * FROM vaccines WHERE id = ? AND branch_id = ?', [ID(body.vaccine_id, 'vaccine'), s.branch_id]);
    if (!v) throw new HttpError(404, 'Vaccine not found');
    const on = date(body.given_on || todayUtc(), 'date given');
    if (on > todayUtc()) throw bad('Date given cannot be in the future');
    try { await db.query('INSERT INTO vaccinations(student_id,vaccine_id,given_on,user_id) VALUES (?,?,?,?)', [s.id, v.id, on, ownerRef(user)]); } catch (e) { if (e.unique) throw new HttpError(409, 'Already recorded'); throw e; }
    await audit(user, 'vaccinate', 'student', s.id, v.name, s.branch_id);
    return { ok: true };
  });
  // Compliance alert: every active student with a vaccine that is due by age and not recorded.
  route('GET', '/clinic/overdue', 'health:read', async ({ user, query }) => {
    const b = branchOf(user, query), today = todayUtc();
    const rows = await all(`SELECT s.id, s.full_name, s.student_no, s.dob, v.name AS vaccine, v.due_age_months FROM students s JOIN vaccines v ON v.branch_id = s.branch_id
      WHERE s.status = 'active' AND (? IS NULL OR s.branch_id = ?) AND NOT EXISTS (SELECT 1 FROM vaccinations x WHERE x.student_id = s.id AND x.vaccine_id = v.id) ORDER BY s.full_name, v.name LIMIT 2000`, [b, b]);
    return { overdue: rows.filter((r) => MONTHS(r.dob, today) >= r.due_age_months), method: 'rules' };
  });
  const OUTCOMES = ['returned_to_class', 'sent_home', 'referred'];
  route('POST', '/clinic/visits', 'health:write', async ({ user, body }) => {
    const s = await pupil(user, ID(body.student_id, 'student'));
    const r = await db.query('INSERT INTO clinic_visits(branch_id,student_id,complaint,action,medication,dose,outcome,user_id,by_name,ts) VALUES (?,?,?,?,?,?,?,?,?,?)', [s.branch_id, s.id, str(body.complaint, 'complaint', { required: true, max: 300 }), str(body.action, 'action', { max: 300 }), str(body.medication, 'medication', { max: 100 }), str(body.dose, 'dose', { max: 60 }), oneOf(body.outcome, OUTCOMES, 'outcome'), ownerRef(user), user.staff ? user.name : null, nowIso()]);
    await audit(user, 'visit', 'clinic_visit', r.lastId, body.outcome + ' for student ' + s.id, s.branch_id);
    if (body.outcome !== 'returned_to_class') for (const g of await all('SELECT g.user_id FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? AND g.user_id IS NOT NULL', [s.id])) await notify(g.user_id, s.branch_id, 'clinic', 'Clinic visit: ' + s.full_name, body.outcome === 'sent_home' ? 'Your child is being sent home. Please contact the school.' : 'Your child was referred for medical care. Please contact the school.');
    return { id: r.lastId };
  });
  route('GET', '/clinic/visits', 'health:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { visits: await all(`SELECT c.*, s.full_name, s.student_no,
      (SELECT cl.name FROM enrollments e JOIN classes cl ON cl.id = e.class_id WHERE e.student_id = s.id AND e.status = 'active' LIMIT 1) AS class_name,
      (SELECT g.name FROM enrollments e JOIN classes cl ON cl.id = e.class_id JOIN grade_levels g ON g.id = cl.grade_id WHERE e.student_id = s.id AND e.status = 'active' LIMIT 1) AS grade_name
      FROM clinic_visits c JOIN students s ON s.id = c.student_id WHERE (? IS NULL OR c.branch_id = ?) ORDER BY c.id DESC LIMIT 200`, [b, b]) };
  });
  route('GET', '/my/health', 'portal', async ({ user }) => {
    const ids = user.role === 'parent' ? await guardianChildIds(user) : (await all('SELECT id FROM students WHERE user_id = ?', [user.id])).map((r) => r.id);
    const out = [];
    for (const id of ids) { const v = await healthView(await one('SELECT * FROM students WHERE id = ?', [id])); delete v.emergency_contacts; out.push(v); }
    return { children: out };
  });
  EXPORTS.clinic_visits = { perm: 'health:read', cols: ['ts', 'student_no', 'full_name', 'complaint', 'action', 'medication', 'dose', 'outcome'], rows: (b) => all('SELECT c.ts, s.student_no, s.full_name, c.complaint, c.action, c.medication, c.dose, c.outcome FROM clinic_visits c JOIN students s ON s.id = c.student_id WHERE (? IS NULL OR c.branch_id = ?) ORDER BY c.id', [b, b]) };

  // ----- cafeteria wallet -----
  // Top-ups are recorded by staff (cash or card at the desk). Online card top-up needs a payment gateway key and is not wired.
  // Purchases are one atomic step: the balance guard is in the UPDATE, so a wallet cannot go below zero.
  async function wallet(s) {
    await db.query('INSERT OR IGNORE INTO wallets(student_id,balance_cents,daily_limit_cents,created_at) VALUES (?,0,0,?)', [s.id, nowIso()]);
    return one('SELECT * FROM wallets WHERE student_id = ?', [s.id]);
  }
  const spentToday = async (id) => (await one("SELECT COALESCE(-SUM(amount_cents),0) AS n FROM wallet_tx WHERE student_id = ? AND day = ? AND kind IN ('purchase','refund')", [id, todayUtc()])).n;
  route('GET', '/cafeteria/menu', 'cafeteria:read', async ({ user, query }) => { const b = branchOf(user, query); return { items: await all('SELECT * FROM menu_items WHERE (? IS NULL OR branch_id = ?) ORDER BY category, name', [b, b]) }; });
  route('POST', '/cafeteria/menu', 'cafeteria:write', async ({ user, body }) => {
    const b = branchOf(user, body, true), p = cents(body.price, 'Price');
    if (p <= 0) throw bad('Price must be above zero');
    try { const r = await db.query('INSERT INTO menu_items(branch_id,name,category,price_cents,allergens,active) VALUES (?,?,?,?,?,1)', [b, str(body.name, 'name', { required: true, max: 80 }), str(body.category, 'category', { max: 40 }), p, str(body.allergens, 'allergens', { max: 120 })]); await audit(user, 'create', 'menu_item', r.lastId, body.name, b); return { id: r.lastId }; }
    catch (e) { if (e.unique) throw new HttpError(409, 'That item exists'); throw e; }
  });
  route('POST', '/cafeteria/menu/:id/active', 'cafeteria:write', async ({ user, params, body }) => {
    const m = await one('SELECT * FROM menu_items WHERE id = ?', [ID(params.id)]); if (!m) throw new HttpError(404, 'Not found'); sameBranch(user, m.branch_id);
    await db.query('UPDATE menu_items SET active = ? WHERE id = ?', [body.active ? 1 : 0, m.id]); return { ok: true };
  });
  route('GET', '/cafeteria/students/:id', 'cafeteria:read', async ({ user, params }) => {
    const s = await pupil(user, ID(params.id)), w = await wallet(s);
    return { student: { id: s.id, full_name: s.full_name, student_no: s.student_no }, wallet: Object.assign(w, { spent_today_cents: await spentToday(s.id) }), transactions: await all('SELECT * FROM wallet_tx WHERE student_id = ? ORDER BY id DESC LIMIT 50', [s.id]) };
  });
  route('POST', '/cafeteria/topup', 'cafeteria:write', async ({ user, body }) => {
    const s = await pupil(user, ID(body.student_id, 'student')), amt = cents(body.amount, 'Amount');
    if (amt <= 0 || amt > 1000000) throw bad('Top-up must be between 0.01 and 10,000.00');
    await wallet(s);
    await db.query('UPDATE wallets SET balance_cents = balance_cents + ? WHERE student_id = ?', [amt, s.id]);
    await db.query('INSERT INTO wallet_tx(student_id,kind,amount_cents,day,note,user_id,ts) VALUES (?,?,?,?,?,?,?)', [s.id, 'topup', amt, todayUtc(), str(body.note, 'note', { max: 100 }) || 'desk top-up', user.id, nowIso()]);
    await audit(user, 'topup', 'wallet', s.id, money2(amt), s.branch_id);
    return { balance_cents: (await wallet(s)).balance_cents };
  });
  async function setLimit(s, v) { await wallet(s); await db.query('UPDATE wallets SET daily_limit_cents = ? WHERE student_id = ?', [v, s.id]); }
  route('POST', '/cafeteria/students/:id/limit', 'cafeteria:write', async ({ user, params, body }) => { const s = await pupil(user, ID(params.id)); await setLimit(s, cents(body.daily_limit || 0, 'Limit')); await audit(user, 'limit', 'wallet', s.id, String(body.daily_limit), s.branch_id); return { ok: true }; });
  route('POST', '/cafeteria/sale', 'cafeteria:write', async ({ user, body }) => {
    const s = await pupil(user, ID(body.student_id, 'student'));
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 30) throw bad('Add 1 to 30 items');
    let total = 0; const lines = [], allergens = [];
    for (const it of body.items) {
      const m = await one('SELECT * FROM menu_items WHERE id = ? AND branch_id = ? AND active = 1', [ID(it.menu_id, 'menu item'), s.branch_id]);
      if (!m) throw new HttpError(404, 'Menu item not found');
      const q = int(it.qty, 'quantity', { min: 1, max: 20 }); total += m.price_cents * q; lines.push({ m, q }); if (m.allergens) allergens.push(m.allergens);
    }
    // Allergy rule: block when the student's allergy text mentions any listed allergen, unless staff override.
    const prof = await one('SELECT allergies FROM health_profiles WHERE student_id = ?', [s.id]);
    const hit = prof && prof.allergies ? [...new Set(allergens.join(',').toLowerCase().split(/[,;]+/).map((x) => x.trim()).filter(Boolean))].filter((a) => prof.allergies.toLowerCase().includes(a)) : [];
    if (hit.length && !body.override_allergy) throw new HttpError(409, 'Allergy warning: ' + hit.join(', ') + '. Confirm to continue');
    const w = await wallet(s);
    if (w.daily_limit_cents && (await spentToday(s.id)) + total > w.daily_limit_cents) throw new HttpError(409, 'Over the daily limit of ' + money2(w.daily_limit_cents));
    const claim = await db.query('UPDATE wallets SET balance_cents = balance_cents - ? WHERE student_id = ? AND balance_cents >= ?', [total, s.id, total]);
    if (!claim.changes) throw new HttpError(409, 'Not enough balance (have ' + money2(w.balance_cents) + ')');
    const tx = await db.query('INSERT INTO wallet_tx(student_id,kind,amount_cents,day,note,user_id,ts) VALUES (?,?,?,?,?,?,?)', [s.id, 'purchase', -total, todayUtc(), lines.map((l) => l.q + ' x ' + l.m.name).join(', ').slice(0, 100), user.id, nowIso()]);
    for (const l of lines) await db.query('INSERT INTO sale_lines(tx_id,menu_id,qty,unit_cents) VALUES (?,?,?,?)', [tx.lastId, l.m.id, l.q, l.m.price_cents]);
    return { tx_id: tx.lastId, total_cents: total, balance_cents: w.balance_cents - total, allergy_override: hit.length > 0 };
  });
  route('POST', '/cafeteria/refund', 'cafeteria:write', async ({ user, body }) => {
    const t = await one("SELECT * FROM wallet_tx WHERE id = ? AND kind = 'purchase'", [ID(body.tx_id, 'transaction')]);
    if (!t) throw new HttpError(404, 'Purchase not found');
    const s = await pupil(user, t.student_id);
    const done = await db.query("INSERT INTO wallet_tx(student_id,kind,amount_cents,day,note,user_id,ts) SELECT ?, 'refund', ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM wallet_tx WHERE kind = 'refund' AND note = ?)", [s.id, -t.amount_cents, todayUtc(), 'refund of #' + t.id, user.id, nowIso(), 'refund of #' + t.id]);
    if (!done.changes) throw new HttpError(409, 'Already refunded');
    await db.query('UPDATE wallets SET balance_cents = balance_cents + ? WHERE student_id = ?', [-t.amount_cents, s.id]);
    await audit(user, 'refund', 'wallet', s.id, money2(-t.amount_cents), s.branch_id);
    return { balance_cents: (await wallet(s)).balance_cents };
  });
  route('GET', '/cafeteria/analytics', 'cafeteria:read', async ({ user, query }) => {
    const b = branchOf(user, query), from = addDays(todayUtc(), -29);
    const daily = await all("SELECT t.day, -SUM(t.amount_cents) AS sales_cents, COUNT(*) AS tx FROM wallet_tx t JOIN students s ON s.id = t.student_id WHERE t.kind = 'purchase' AND t.day >= ? AND (? IS NULL OR s.branch_id = ?) GROUP BY t.day ORDER BY t.day", [from, b, b]);
    const top = await all("SELECT m.name, SUM(l.qty) AS qty, SUM(l.qty * l.unit_cents) AS revenue_cents FROM sale_lines l JOIN menu_items m ON m.id = l.menu_id JOIN wallet_tx t ON t.id = l.tx_id WHERE t.day >= ? AND (? IS NULL OR m.branch_id = ?) GROUP BY m.id ORDER BY qty DESC LIMIT 10", [from, b, b]);
    const bal = await one('SELECT COALESCE(SUM(w.balance_cents),0) AS n FROM wallets w JOIN students s ON s.id = w.student_id WHERE (? IS NULL OR s.branch_id = ?)', [b, b]);
    return { since: from, daily, top_items: top, wallet_liability_cents: bal.n, method: 'sums' };
  });
  route('GET', '/my/wallet', 'portal', async ({ user }) => {
    const ids = user.role === 'parent' ? await guardianChildIds(user) : (await all('SELECT id FROM students WHERE user_id = ?', [user.id])).map((r) => r.id);
    const out = [];
    for (const id of ids) { const s = await one('SELECT * FROM students WHERE id = ?', [id]), w = await wallet(s); out.push({ student: { id, full_name: s.full_name }, wallet: Object.assign(w, { spent_today_cents: await spentToday(id) }), transactions: await all('SELECT kind, amount_cents, day, note FROM wallet_tx WHERE student_id = ? ORDER BY id DESC LIMIT 20', [id]) }); }
    return { children: out };
  });
  // Parents set the spending limit for their own children only.
  route('POST', '/my/wallet/limit', 'portal', async ({ user, body }) => {
    if (user.role !== 'parent') throw new HttpError(403, 'Only a parent sets the limit');
    const id = ID(body.student_id, 'student');
    if (!(await guardianChildIds(user)).includes(id)) throw new HttpError(404, 'Student not found');
    await setLimit(await one('SELECT * FROM students WHERE id = ?', [id]), cents(body.daily_limit || 0, 'Limit'));
    return { ok: true };
  });
  EXPORTS.cafeteria = { perm: 'cafeteria:read', cols: ['ts', 'student_no', 'full_name', 'kind', 'amount', 'note'], rows: async (b) => (await all('SELECT t.ts, s.student_no, s.full_name, t.kind, t.amount_cents, t.note FROM wallet_tx t JOIN students s ON s.id = t.student_id WHERE (? IS NULL OR s.branch_id = ?) ORDER BY t.id DESC LIMIT 5000', [b, b])).map((r) => Object.assign(r, { amount: money2(r.amount_cents) })) };

  // ----- transport -----
  // No live GPS: that needs a tracker on each bus and a vendor feed. What is here is routes, stops, rosters and driver boarding confirmations
  // entered by staff, with parent notices. The log table can take a GPS feed later.
  async function routeFor(user, id) { const r = await one('SELECT * FROM bus_routes WHERE id = ?', [id]); if (!r) throw new HttpError(404, 'Route not found'); sameBranch(user, r.branch_id); return r; }
  route('GET', '/transport/routes', 'transport:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { routes: await all('SELECT r.*, (SELECT COUNT(*) FROM bus_riders x WHERE x.route_id = r.id) AS riders, (SELECT COUNT(*) FROM bus_stops p WHERE p.route_id = r.id) AS stops FROM bus_routes r WHERE r.active = 1 AND (? IS NULL OR r.branch_id = ?) ORDER BY r.name', [b, b]) };
  });
  route('POST', '/transport/routes', 'transport:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    try { const r = await db.query('INSERT INTO bus_routes(branch_id,name,plate,driver_name,driver_phone,capacity,active) VALUES (?,?,?,?,?,?,1)', [b, str(body.name, 'name', { required: true, max: 60 }), str(body.plate, 'plate', { max: 20 }), str(body.driver_name, 'driver', { max: 80 }), str(body.driver_phone, 'driver phone', { max: 30 }), int(body.capacity, 'capacity', { min: 1, max: 100 })]); await audit(user, 'create', 'bus_route', r.lastId, body.name, b); return { id: r.lastId }; }
    catch (e) { if (e.unique) throw new HttpError(409, 'That route exists'); throw e; }
  });
  route('POST', '/transport/routes/:id/stops', 'transport:write', async ({ user, params, body }) => {
    const r = await routeFor(user, ID(params.id));
    if (!TIME_RE.test(String(body.pickup_time || ''))) throw bad('Pickup time must be HH:MM');
    try { const x = await db.query('INSERT INTO bus_stops(route_id,name,seq,pickup_time) VALUES (?,?,?,?)', [r.id, str(body.name, 'name', { required: true, max: 80 }), int(body.seq, 'stop number', { min: 1, max: 200 }), body.pickup_time]); return { id: x.lastId }; }
    catch (e) { if (e.unique) throw new HttpError(409, 'That stop number is taken'); throw e; }
  });
  route('GET', '/transport/routes/:id', 'transport:read', async ({ user, params }) => {
    const r = await routeFor(user, ID(params.id)), day = todayUtc();
    return { route: r, stops: await all('SELECT * FROM bus_stops WHERE route_id = ? ORDER BY seq', [r.id]),
      riders: await all(`SELECT s.id, s.full_name, s.student_no, p.name AS stop, p.seq,
        (SELECT group_concat(kind) FROM bus_log l WHERE l.student_id = s.id AND l.day = ?) AS today FROM bus_riders x JOIN students s ON s.id = x.student_id JOIN bus_stops p ON p.id = x.stop_id WHERE x.route_id = ? ORDER BY p.seq, s.full_name`, [day, r.id]) };
  });
  route('POST', '/transport/riders', 'transport:write', async ({ user, body }) => {
    const s = await pupil(user, ID(body.student_id, 'student')), r = await routeFor(user, ID(body.route_id, 'route'));
    const stop = await one('SELECT * FROM bus_stops WHERE id = ? AND route_id = ?', [ID(body.stop_id, 'stop'), r.id]);
    if (!stop) throw new HttpError(404, 'Stop not on this route');
    const cur = await one('SELECT route_id FROM bus_riders WHERE student_id = ?', [s.id]);
    if (!cur || cur.route_id !== r.id) { const n = (await one('SELECT COUNT(*) AS n FROM bus_riders WHERE route_id = ?', [r.id])).n; if (n >= r.capacity) throw new HttpError(409, 'This bus is full (' + r.capacity + ' seats)'); }
    await db.query('INSERT INTO bus_riders(student_id,route_id,stop_id) VALUES (?,?,?) ON CONFLICT(student_id) DO UPDATE SET route_id=excluded.route_id, stop_id=excluded.stop_id', [s.id, r.id, stop.id]);
    await audit(user, 'assign', 'bus_route', r.id, s.full_name, r.branch_id);
    return { ok: true };
  });
  route('DELETE', '/transport/riders/:id', 'transport:write', async ({ user, params }) => { const s = await pupil(user, ID(params.id)); await db.query('DELETE FROM bus_riders WHERE student_id = ?', [s.id]); return { ok: true }; });
  route('POST', '/transport/log', 'transport:write', async ({ user, body }) => {
    const s = await pupil(user, ID(body.student_id, 'student')), kind = oneOf(body.kind, ['boarded', 'dropped_off', 'absent'], 'kind');
    const x = await one('SELECT route_id FROM bus_riders WHERE student_id = ?', [s.id]);
    if (!x) throw new HttpError(409, 'This student has no bus route');
    try { await db.query('INSERT INTO bus_log(student_id,route_id,day,kind,user_id,ts) VALUES (?,?,?,?,?,?)', [s.id, x.route_id, todayUtc(), kind, user.id, nowIso()]); }
    catch (e) { if (e.unique) throw new HttpError(409, 'Already recorded today'); throw e; }
    const text = { boarded: 'got on the bus', dropped_off: 'was dropped off', absent: 'did not take the bus today' }[kind];
    for (const g of await all('SELECT g.user_id FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? AND g.user_id IS NOT NULL', [s.id])) await notify(g.user_id, s.branch_id, 'transport', 'Bus: ' + s.full_name, s.full_name + ' ' + text + ' at ' + new Date().toISOString().slice(11, 16) + ' UTC.');
    return { ok: true };
  });
  route('GET', '/my/transport', 'portal', async ({ user }) => {
    const ids = user.role === 'parent' ? await guardianChildIds(user) : (await all('SELECT id FROM students WHERE user_id = ?', [user.id])).map((r) => r.id);
    const out = [];
    for (const id of ids) {
      const s = await one('SELECT * FROM students WHERE id = ?', [id]);
      const r = await one('SELECT r.name, r.plate, r.driver_name, r.driver_phone, p.name AS stop, p.pickup_time FROM bus_riders x JOIN bus_routes r ON r.id = x.route_id JOIN bus_stops p ON p.id = x.stop_id WHERE x.student_id = ?', [id]);
      out.push({ student: { id, full_name: s.full_name }, route: r || null, today: (await all('SELECT kind, ts FROM bus_log WHERE student_id = ? AND day = ? ORDER BY id', [id, todayUtc()])) });
    }
    return { children: out };
  });
  EXPORTS.transport = { perm: 'transport:read', cols: ['route', 'stop', 'student_no', 'full_name'], rows: (b) => all('SELECT r.name AS route, p.name AS stop, s.student_no, s.full_name FROM bus_riders x JOIN bus_routes r ON r.id = x.route_id JOIN bus_stops p ON p.id = x.stop_id JOIN students s ON s.id = x.student_id WHERE (? IS NULL OR r.branch_id = ?) ORDER BY r.name, p.seq, s.full_name', [b, b]) };

  // ----- events -----
  const tokenOf = () => 'EV-' + b32enc(crypto.randomBytes(12));
  async function eventFor(user, id) { const e = await one('SELECT * FROM events WHERE id = ?', [id]); if (!e) throw new HttpError(404, 'Event not found'); sameBranch(user, e.branch_id); return e; }
  const myChildIds = async (user) => (user.role === 'parent' ? guardianChildIds(user) : (await all('SELECT id FROM students WHERE user_id = ?', [user.id])).map((r) => r.id));
  route('GET', '/events', 'events:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { events: await all("SELECT e.*, (SELECT COUNT(*) FROM event_regs r WHERE r.event_id = e.id) AS registered, (SELECT COUNT(*) FROM event_regs r WHERE r.event_id = e.id AND r.checked_in_at <> '') AS checked_in FROM events e WHERE (? IS NULL OR e.branch_id = ?) ORDER BY e.held_on DESC, e.id DESC LIMIT 200", [b, b]) };
  });
  route('POST', '/events', 'events:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    const r = await db.query('INSERT INTO events(branch_id,title,description,held_on,location,capacity,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)', [b, str(body.title, 'title', { required: true, max: 120 }), str(body.description, 'description', { max: 1000 }), date(body.held_on, 'date'), str(body.location, 'location', { max: 100 }), body.capacity === undefined || body.capacity === '' ? 0 : int(body.capacity, 'capacity', { min: 0, max: 100000 }), 'open', user.id, nowIso()]);
    await audit(user, 'create', 'event', r.lastId, body.title, b);
    return { id: r.lastId };
  });
  route('GET', '/events/:id', 'events:read', async ({ user, params }) => {
    const e = await eventFor(user, ID(params.id));
    return { event: e, registrations: await all("SELECT r.id, r.student_id, s.full_name, s.student_no, r.checked_in_at FROM event_regs r JOIN students s ON s.id = r.student_id WHERE r.event_id = ? ORDER BY s.full_name", [e.id]), media: await all('SELECT id, caption, url, created_at FROM event_media WHERE event_id = ? ORDER BY id DESC', [e.id]) };
  });
  route('POST', '/events/:id/status', 'events:write', async ({ user, params, body }) => {
    const e = await eventFor(user, ID(params.id)); await db.query('UPDATE events SET status = ? WHERE id = ?', [oneOf(body.status, ['open', 'closed', 'cancelled'], 'status'), e.id]); await audit(user, 'status', 'event', e.id, body.status, e.branch_id); return { ok: true };
  });
  async function register(e, s) {
    if (e.status !== 'open') throw new HttpError(409, 'Registration is closed');
    if (e.held_on < todayUtc()) throw new HttpError(409, 'This event has passed');
    if (e.capacity && (await count('SELECT COUNT(*) AS n FROM event_regs WHERE event_id = ?', [e.id])) >= e.capacity) throw new HttpError(409, 'This event is full');
    try { const r = await db.query('INSERT INTO event_regs(event_id,student_id,token,created_at) VALUES (?,?,?,?)', [e.id, s.id, tokenOf(), nowIso()]); return { id: r.lastId }; }
    catch (x) { if (x.unique) throw new HttpError(409, 'Already registered'); throw x; }
  }
  route('POST', '/events/:id/register', 'events:write', async ({ user, params, body }) => {
    const e = await eventFor(user, ID(params.id)), s = await pupil(user, ID(body.student_id, 'student'));
    if (s.branch_id !== e.branch_id) throw bad('Student is in another branch');
    return register(e, s);
  });
  route('POST', '/my/events/:id/register', 'portal', async ({ user, params, body }) => {
    const sid = ID(body.student_id, 'student');
    if (!(await myChildIds(user)).includes(sid)) throw new HttpError(404, 'Student not found');
    const e = await one('SELECT * FROM events WHERE id = ?', [ID(params.id)]), s = await one('SELECT * FROM students WHERE id = ?', [sid]);
    if (!e || e.branch_id !== s.branch_id) throw new HttpError(404, 'Event not found');
    return register(e, s);
  });
  route('DELETE', '/my/events/:id/register/:sid', 'portal', async ({ user, params }) => {
    const sid = ID(params.sid, 'student');
    if (!(await myChildIds(user)).includes(sid)) throw new HttpError(404, 'Student not found');
    const r = await db.query("DELETE FROM event_regs WHERE event_id = ? AND student_id = ? AND checked_in_at = ''", [ID(params.id), sid]);
    if (!r.changes) throw new HttpError(409, 'Nothing to cancel');
    return { ok: true };
  });
  route('GET', '/my/events', 'portal', async ({ user }) => {
    const out = [];
    for (const sid of await myChildIds(user)) {
      const s = await one('SELECT * FROM students WHERE id = ?', [sid]);
      const evs = await all("SELECT e.*, r.token, r.checked_in_at FROM events e LEFT JOIN event_regs r ON r.event_id = e.id AND r.student_id = ? WHERE e.branch_id = ? AND e.status <> 'cancelled' AND (e.held_on >= ? OR r.id IS NOT NULL) ORDER BY e.held_on LIMIT 50", [sid, s.branch_id, todayUtc()]);
      out.push({ student: { id: sid, full_name: s.full_name }, events: evs.map((e) => ({ id: e.id, title: e.title, description: e.description, held_on: e.held_on, location: e.location, status: e.status, registered: !!e.token, token: e.token || null, attended: !!e.checked_in_at })) });
    }
    return { children: out };
  });
  route('POST', '/events/:id/checkin', 'events:write', async ({ user, params, body }) => {
    const e = await eventFor(user, ID(params.id));
    let reg;
    if (body.token) reg = await one('SELECT * FROM event_regs WHERE token = ? AND event_id = ?', [str(body.token, 'code', { max: 60 }), e.id]);
    else if (body.code) { const c = await one("SELECT student_id, status FROM smart_ids WHERE code = ?", [str(body.code, 'code', { max: 60 })]); if (c && c.status !== 'active') throw new HttpError(409, 'This card is deactivated'); reg = c && c.student_id ? await one('SELECT * FROM event_regs WHERE event_id = ? AND student_id = ?', [e.id, c.student_id]) : null; }
    else reg = await one('SELECT * FROM event_regs WHERE event_id = ? AND student_id = ?', [e.id, ID(body.student_id, 'student')]);
    if (!reg) throw new HttpError(404, 'Not registered for this event');
    const r = await db.query("UPDATE event_regs SET checked_in_at = ? WHERE id = ? AND checked_in_at = ''", [nowIso(), reg.id]);
    const s = await one('SELECT full_name FROM students WHERE id = ?', [reg.student_id]);
    if (!r.changes) throw new HttpError(409, s.full_name + ' is already checked in');
    return { ok: true, student: s.full_name };
  });
  route('POST', '/events/:id/media', 'events:write', async ({ user, params, body }) => {
    const e = await eventFor(user, ID(params.id)), url = str(body.url, 'link', { required: true, max: 500 });
    if (!/^https:\/\/[^\s]+$/i.test(url)) throw bad('Link must start with https://');
    const r = await db.query('INSERT INTO event_media(event_id,caption,url,added_by,created_at) VALUES (?,?,?,?,?)', [e.id, str(body.caption, 'caption', { max: 150 }), url, user.id, nowIso()]);
    return { id: r.lastId };
  });
  route('DELETE', '/events/:id/media/:mid', 'events:write', async ({ user, params }) => { const e = await eventFor(user, ID(params.id)); await db.query('DELETE FROM event_media WHERE id = ? AND event_id = ?', [ID(params.mid), e.id]); return { ok: true }; });
  // Certificate data for a student who was checked in. The page prints it.
  route('GET', '/events/:id/certificate/:sid', 'events:read', async ({ user, params }) => {
    const e = await eventFor(user, ID(params.id)), s = await pupil(user, ID(params.sid, 'student'));
    const r = await one("SELECT checked_in_at FROM event_regs WHERE event_id = ? AND student_id = ? AND checked_in_at <> ''", [e.id, s.id]);
    if (!r) throw new HttpError(409, 'Only checked-in students get a certificate');
    const br = await one('SELECT name FROM branches WHERE id = ?', [s.branch_id]);
    return { certificate: { student: s.full_name, event: e.title, held_on: e.held_on, school: br ? br.name : '' } };
  });
  route('GET', '/my/events/:id/certificate/:sid', 'portal', async ({ user, params }) => {
    const sid = ID(params.sid, 'student');
    if (!(await myChildIds(user)).includes(sid)) throw new HttpError(404, 'Student not found');
    const e = await one('SELECT * FROM events WHERE id = ?', [ID(params.id)]), s = await one('SELECT * FROM students WHERE id = ?', [sid]);
    const r = e && await one("SELECT 1 AS ok FROM event_regs WHERE event_id = ? AND student_id = ? AND checked_in_at <> ''", [e.id, sid]);
    if (!r) throw new HttpError(409, 'Only checked-in students get a certificate');
    const br = await one('SELECT name FROM branches WHERE id = ?', [s.branch_id]);
    return { certificate: { student: s.full_name, event: e.title, held_on: e.held_on, school: br ? br.name : '' } };
  });
  EXPORTS.event_attendance = { perm: 'events:read', cols: ['event', 'held_on', 'student_no', 'full_name', 'checked_in_at'], rows: (b) => all("SELECT e.title AS event, e.held_on, s.student_no, s.full_name, r.checked_in_at FROM event_regs r JOIN events e ON e.id = r.event_id JOIN students s ON s.id = r.student_id WHERE (? IS NULL OR e.branch_id = ?) ORDER BY e.held_on DESC, s.full_name", [b, b]) };

  // ----- Smart ID -----
  // The card carries a random code shown as a QR. NFC cards would carry the same code, but writing and reading them needs hardware.
  // Deactivating a card is immediate: every scan checks the status in the database.
  const cardCode = () => 'MIS-' + b32enc(crypto.randomBytes(10));
  route('POST', '/smartid/issue', 'smartid:write', async ({ user, body }) => {
    let branch, sid = null, uid = null, who;
    if (body.student_id) { const s = await pupil(user, ID(body.student_id, 'student')); branch = s.branch_id; sid = s.id; who = s.full_name; }
    else { const u = await one('SELECT * FROM users WHERE id = ?', [ID(body.user_id, 'user')]); if (!u || !u.branch_id) throw new HttpError(404, 'User not found'); sameBranch(user, u.branch_id); if (u.role === 'parent') throw bad('Parents do not get cards'); branch = u.branch_id; uid = u.id; who = u.name; }
    await db.query("UPDATE smart_ids SET status = 'deactivated', reason = 'replaced', deactivated_at = ? WHERE status = 'active' AND ((? IS NOT NULL AND student_id = ?) OR (? IS NOT NULL AND user_id = ?))", [nowIso(), sid, sid, uid, uid]);
    const r = await db.query('INSERT INTO smart_ids(branch_id,student_id,user_id,code,status,issued_at) VALUES (?,?,?,?,?,?)', [branch, sid, uid, cardCode(), 'active', nowIso()]);
    await audit(user, 'issue', 'smart_id', r.lastId, who, branch);
    return { id: r.lastId, code: (await one('SELECT code FROM smart_ids WHERE id = ?', [r.lastId])).code };
  });
  route('POST', '/smartid/:id/deactivate', 'smartid:write', async ({ user, params, body }) => {
    const c = await one('SELECT * FROM smart_ids WHERE id = ?', [ID(params.id)]); if (!c) throw new HttpError(404, 'Card not found'); sameBranch(user, c.branch_id);
    const r = await db.query("UPDATE smart_ids SET status = 'deactivated', reason = ?, deactivated_at = ? WHERE id = ? AND status = 'active'", [str(body.reason, 'reason', { max: 100 }) || 'deactivated', nowIso(), c.id]);
    if (!r.changes) throw new HttpError(409, 'Already deactivated');
    await audit(user, 'deactivate', 'smart_id', c.id, body.reason || '', c.branch_id);
    return { ok: true };
  });
  route('GET', '/smartid', 'smartid:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { cards: await all("SELECT c.id, c.code, c.status, c.reason, c.issued_at, c.deactivated_at, COALESCE(s.full_name, u.name) AS holder, CASE WHEN c.student_id IS NULL THEN 'staff' ELSE 'student' END AS kind FROM smart_ids c LEFT JOIN students s ON s.id = c.student_id LEFT JOIN users u ON u.id = c.user_id WHERE (? IS NULL OR c.branch_id = ?) ORDER BY c.id DESC LIMIT 300", [b, b]) };
  });
  async function scan(user, code) {
    const c = await one('SELECT * FROM smart_ids WHERE code = ?', [str(code, 'code', { required: true, max: 60 })]);
    if (!c) throw new HttpError(404, 'Unknown card');
    sameBranch(user, c.branch_id);
    if (c.status !== 'active') throw new HttpError(409, 'Card deactivated (' + c.reason + ')');
    return c;
  }
  route('GET', '/smartid/lookup', 'smartid:read', async ({ user, query }) => {
    const c = await scan(user, query.code);
    if (c.student_id) { const s = await one('SELECT id, full_name, student_no FROM students WHERE id = ?', [c.student_id]); return { kind: 'student', student_id: s.id, name: s.full_name, student_no: s.student_no }; }
    const u = await one('SELECT id, name, role FROM users WHERE id = ?', [c.user_id]); return { kind: 'staff', user_id: u.id, name: u.name, role: u.role };
  });
  // Gate scan: marks the student present for today if nobody has marked attendance yet.
  route('POST', '/smartid/gate', 'smartid:write', async ({ user, body }) => {
    const c = await scan(user, body.code);
    if (!c.student_id) return { kind: 'staff', recorded: false, note: 'Staff gate entries are not stored' };
    const s = await one('SELECT full_name FROM students WHERE id = ?', [c.student_id]);
    const e = await one("SELECT class_id FROM enrollments WHERE student_id = ? AND status = 'active'", [c.student_id]);
    if (!e) throw new HttpError(409, s.full_name + ' is not in a class');
    const r = await db.query('INSERT OR IGNORE INTO attendance(branch_id,class_id,student_id,day,status,note,marked_by,marked_at) VALUES (?,?,?,?,?,?,?,?)', [c.branch_id, e.class_id, c.student_id, todayUtc(), 'present', 'gate scan', user.id, nowIso()]);
    return { kind: 'student', name: s.full_name, recorded: r.changes > 0, note: r.changes ? 'Marked present' : 'Attendance already recorded today' };
  });
  route('GET', '/my/card', 'portal', async ({ user }) => {
    const out = [];
    for (const sid of await myChildIds(user)) { const c = await one("SELECT code, issued_at FROM smart_ids WHERE student_id = ? AND status = 'active'", [sid]); const s = await one('SELECT full_name, student_no FROM students WHERE id = ?', [sid]); out.push({ student: { id: sid, full_name: s.full_name, student_no: s.student_no }, card: c || null }); }
    return { children: out };
  });
  EXPORTS.smart_ids = { perm: 'smartid:read', cols: ['holder', 'kind', 'status', 'reason', 'issued_at', 'deactivated_at'], rows: (b) => all("SELECT COALESCE(s.full_name, u.name) AS holder, CASE WHEN c.student_id IS NULL THEN 'staff' ELSE 'student' END AS kind, c.status, c.reason, c.issued_at, c.deactivated_at FROM smart_ids c LEFT JOIN students s ON s.id = c.student_id LEFT JOIN users u ON u.id = c.user_id WHERE (? IS NULL OR c.branch_id = ?) ORDER BY c.id", [b, b]) };

  // ----- communication center -----
  // In-app delivery is real. SMS, WhatsApp and email are queued in the outbox with the address: sending them needs a provider key.
  // Until then staff export the queue (CSV) and send by hand, then mark rows sent. The adapter point is deliver() below.
  const CHANNELS = ['in_app', 'sms', 'whatsapp', 'email'];
  async function audienceOf(branch, audience, classId) {
    const people = []; // { user_id, phone, email }
    if (audience === 'class') {
      const kids = await all("SELECT s.id, s.user_id FROM enrollments e JOIN students s ON s.id = e.student_id WHERE e.class_id = ? AND e.status = 'active'", [classId]);
      for (const k of kids) { if (k.user_id) people.push({ user_id: k.user_id, phone: '', email: '' }); for (const g of await all('SELECT g.user_id, g.phone, g.email FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ?', [k.id])) people.push({ user_id: g.user_id, phone: g.phone, email: g.email }); }
    } else {
      if (audience === 'all' || audience === 'parents') for (const g of await all("SELECT DISTINCT g.user_id, g.phone, g.email FROM guardians g JOIN student_guardians sg ON sg.guardian_id = g.id JOIN students s ON s.id = sg.student_id WHERE g.branch_id = ? AND s.status = 'active'", [branch])) people.push({ user_id: g.user_id, phone: g.phone, email: g.email });
      if (audience === 'all' || audience === 'students') for (const u of await all("SELECT id FROM users WHERE branch_id = ? AND role = 'student' AND active = 1", [branch])) people.push({ user_id: u.id, phone: '', email: '' });
      if (audience === 'all' || audience === 'staff') for (const u of await all("SELECT id FROM users WHERE branch_id = ? AND role NOT IN ('parent','student') AND active = 1", [branch])) people.push({ user_id: u.id, phone: '', email: '' });
    }
    const seen = new Set(); return people.filter((p) => { const k = (p.user_id || 'x') + '|' + p.phone + '|' + p.email; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  async function deliver(msg, p, channel) {
    // Adapter point: a provider integration would send here and set 'delivered' or 'failed'. Without a key the row waits as 'queued'.
    if (channel === 'in_app') { if (!p.user_id) return; await notify(p.user_id, msg.branch_id, msg.kind === 'emergency' ? 'emergency' : 'announcement', msg.title, msg.body); await db.query("INSERT OR IGNORE INTO outbox(message_id,user_id,channel,address,status,ts) VALUES (?,?,?,?,?,?)", [msg.id, p.user_id, 'in_app', '', 'delivered', nowIso()]); return; }
    const addr = channel === 'email' ? p.email : p.phone;
    if (!addr) return;
    await db.query("INSERT OR IGNORE INTO outbox(message_id,user_id,channel,address,status,ts) VALUES (?,?,?,?,?,?)", [msg.id, p.user_id, channel, addr, 'queued', nowIso()]);
  }
  route('POST', '/comms/send', 'comms:write', async ({ user, body }) => {
    const b = branchOf(user, body, true), kind = oneOf(body.kind || 'announcement', ['announcement', 'emergency'], 'kind'), audience = oneOf(body.audience || 'all', ['all', 'parents', 'staff', 'students', 'class'], 'audience');
    let classId = null;
    if (audience === 'class') { const c = await one('SELECT * FROM classes WHERE id = ?', [ID(body.class_id, 'class')]); if (!c || c.branch_id !== b) throw new HttpError(404, 'Class not found'); classId = c.id; }
    const channels = Array.isArray(body.channels) && body.channels.length ? body.channels.map((c) => oneOf(c, CHANNELS, 'channel')) : [];
    if (!channels.includes('in_app')) channels.unshift('in_app');
    if (kind === 'emergency' && audience !== 'all' && audience !== 'class') { /* emergencies may target any audience */ }
    const r = await db.query('INSERT INTO comm_messages(branch_id,kind,title,body,audience,class_id,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)', [b, kind, str(body.title, 'title', { required: true, max: 120 }), str(body.body, 'message', { required: true, max: 2000 }), audience, classId, user.id, nowIso()]);
    const msg = { id: r.lastId, branch_id: b, kind, title: body.title.trim(), body: body.body.trim() };
    const people = await audienceOf(b, audience, classId);
    for (const p of people) for (const ch of channels) await deliver(msg, p, ch);
    await audit(user, kind === 'emergency' ? 'emergency' : 'announce', 'comm_message', msg.id, audience + ' ' + people.length + ' people', b);
    return { id: msg.id, recipients: people.length };
  });
  const msgStats = async (id) => {
    const rows = await all('SELECT channel, status, COUNT(*) AS n FROM outbox WHERE message_id = ? GROUP BY channel, status', [id]);
    const read = (await one("SELECT COUNT(*) AS n FROM outbox o JOIN notifications n ON n.user_id = o.user_id AND n.title = (SELECT title FROM comm_messages WHERE id = o.message_id) AND n.read_at <> '' WHERE o.message_id = ? AND o.channel = 'in_app'", [id])).n;
    const acks = (await one('SELECT COUNT(*) AS n FROM msg_acks WHERE message_id = ?', [id])).n;
    return { channels: rows, in_app_read: read, acknowledged: acks };
  };
  route('GET', '/comms/messages', 'comms:read', async ({ user, query }) => {
    const b = branchOf(user, query), rows = await all('SELECT m.*, u.name AS by FROM comm_messages m JOIN users u ON u.id = m.created_by WHERE (? IS NULL OR m.branch_id = ?) ORDER BY m.id DESC LIMIT 100', [b, b]);
    for (const m of rows) { m.stats = await msgStats(m.id); }
    return { messages: rows };
  });
  route('GET', '/comms/outbox', 'comms:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { outbox: await all("SELECT o.id, o.channel, o.address, o.status, m.title, m.body, m.kind FROM outbox o JOIN comm_messages m ON m.id = o.message_id WHERE o.channel <> 'in_app' AND o.status = 'queued' AND (? IS NULL OR m.branch_id = ?) ORDER BY o.id LIMIT 500", [b, b]), note: 'SMS, WhatsApp and email need a provider key. Send these by hand and mark them sent.' };
  });
  route('POST', '/comms/outbox/:id/sent', 'comms:write', async ({ user, params }) => {
    const o = await one('SELECT o.*, m.branch_id FROM outbox o JOIN comm_messages m ON m.id = o.message_id WHERE o.id = ?', [ID(params.id)]); if (!o) throw new HttpError(404, 'Not found'); sameBranch(user, o.branch_id);
    const r = await db.query("UPDATE outbox SET status = 'sent_manually', ts = ? WHERE id = ? AND status = 'queued'", [nowIso(), o.id]); if (!r.changes) throw new HttpError(409, 'Already handled'); return { ok: true };
  });
  EXPORTS.outbox = { perm: 'comms:read', cols: ['channel', 'address', 'kind', 'title', 'body'], rows: (b) => all("SELECT o.channel, o.address, m.kind, m.title, m.body FROM outbox o JOIN comm_messages m ON m.id = o.message_id WHERE o.channel <> 'in_app' AND o.status = 'queued' AND (? IS NULL OR m.branch_id = ?) ORDER BY o.id", [b, b]) };
  route('GET', '/my/alerts', 'auth', async ({ user }) => ({ alerts: await all("SELECT m.id, m.title, m.body, m.created_at, (SELECT 1 FROM msg_acks a WHERE a.message_id = m.id AND a.user_id = ?) AS acked FROM comm_messages m JOIN outbox o ON o.message_id = m.id AND o.user_id = ? AND o.channel = 'in_app' WHERE m.kind = 'emergency' ORDER BY m.id DESC LIMIT 5", [user.id, user.id]) }));
  route('POST', '/my/alerts/:id/ack', 'auth', async ({ user, params }) => {
    const o = await one("SELECT 1 AS ok FROM outbox o JOIN comm_messages m ON m.id = o.message_id WHERE o.message_id = ? AND o.user_id = ? AND o.channel = 'in_app' AND m.kind = 'emergency'", [ID(params.id), user.id]);
    if (!o) throw new HttpError(404, 'Alert not found');
    await db.query('INSERT OR IGNORE INTO msg_acks(message_id,user_id,ts) VALUES (?,?,?)', [ID(params.id), user.id, nowIso()]); return { ok: true };
  });

  // ----- moderated parent and teacher chat -----
  // Rule based moderation: a message with a link, a phone number or a blocked word is held until a branch admin approves it.
  const BLOCKED = ['idiot', 'stupid', 'hate you', 'shut up', 'damn'];
  const moderate = (t) => { const l = t.toLowerCase(); if (/https?:\/\/|www\./.test(l)) return 'contains a link'; if (/\d[\d\s-]{7,}\d/.test(l)) return 'contains a phone number'; const w = BLOCKED.find((x) => l.includes(x)); return w ? 'blocked word' : ''; };
  async function teachesChild(teacherId, studentId) {
    return !!(await one(`SELECT 1 AS ok FROM enrollments e JOIN classes c ON c.id = e.class_id LEFT JOIN class_subjects cs ON cs.class_id = c.id WHERE e.student_id = ? AND e.status = 'active' AND (c.homeroom_id = ? OR cs.teacher_id = ?) LIMIT 1`, [studentId, teacherId, teacherId]));
  }
  async function threadFor(user, id) {
    const t = await one('SELECT * FROM chat_threads WHERE id = ?', [id]);
    if (!t) throw new HttpError(404, 'Conversation not found');
    if (t.parent_id !== user.id && t.teacher_id !== user.id && !(can(user, 'chat:moderate') && (GLOBAL.includes(user.role) || user.branch_id === t.branch_id))) throw new HttpError(404, 'Conversation not found');
    return t;
  }
  route('POST', '/chat/threads', 'chat', async ({ user, body }) => {
    const sid = ID(body.student_id, 'student'), other = ID(body.with_user_id, 'person');
    let parentId, teacherId;
    if (user.role === 'parent') { if (!(await guardianChildIds(user)).includes(sid)) throw new HttpError(404, 'Student not found'); parentId = user.id; teacherId = other; }
    else if (user.role === 'teacher') { parentId = other; teacherId = user.id; }
    else throw new HttpError(403, 'Only parents and teachers can chat');
    const ou = await one('SELECT id, role, branch_id FROM users WHERE id = ? AND active = 1', [other]);
    const tu = await one('SELECT role FROM users WHERE id = ?', [teacherId]);
    if (!ou || !tu || tu.role !== 'teacher' || !(await teachesChild(teacherId, sid))) throw new HttpError(404, 'That teacher does not teach this student');
    const linked = await one('SELECT 1 AS ok FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? AND g.user_id = ?', [sid, parentId]);
    if (!linked) throw new HttpError(404, 'That parent is not linked to this student');
    const s = await one('SELECT branch_id FROM students WHERE id = ?', [sid]);
    await db.query('INSERT OR IGNORE INTO chat_threads(branch_id,student_id,parent_id,teacher_id,created_at) VALUES (?,?,?,?,?)', [s.branch_id, sid, parentId, teacherId, nowIso()]);
    return { id: (await one('SELECT id FROM chat_threads WHERE student_id = ? AND parent_id = ? AND teacher_id = ?', [sid, parentId, teacherId])).id };
  });
  // Teachers of a child, for the parent to pick from.
  route('GET', '/chat/teachers', 'chat', async ({ user }) => {
    if (user.role === 'parent') {
      const out = [];
      for (const sid of await guardianChildIds(user)) for (const t of await all(`SELECT DISTINCT u.id, u.name FROM enrollments e JOIN classes c ON c.id = e.class_id LEFT JOIN class_subjects cs ON cs.class_id = c.id JOIN users u ON u.id IN (c.homeroom_id, cs.teacher_id) WHERE e.student_id = ? AND e.status = 'active' AND u.role = 'teacher'`, [sid])) out.push({ student_id: sid, user_id: t.id, name: t.name });
      return { people: out };
    }
    if (user.role === 'teacher') {
      const cls = await teacherClassIds(user); if (!cls.length) return { people: [] };
      return { people: await all(`SELECT DISTINCT s.id AS student_id, g.user_id, g.full_name || ' (parent of ' || s.full_name || ')' AS name FROM enrollments e JOIN students s ON s.id = e.student_id JOIN student_guardians sg ON sg.student_id = s.id JOIN guardians g ON g.id = sg.guardian_id WHERE e.status = 'active' AND g.user_id IS NOT NULL AND e.class_id IN (${cls.map(() => '?').join(',')}) ORDER BY s.full_name LIMIT 300`, cls) };
    }
    return { people: [] };
  });
  route('GET', '/chat/threads', 'chat', async ({ user }) => ({ threads: await all("SELECT t.id, t.student_id, s.full_name AS student, CASE WHEN t.parent_id = ? THEN tu.name ELSE pu.name END AS other, (SELECT body FROM chat_msgs m WHERE m.thread_id = t.id AND (m.status = 'approved' OR m.sender_id = ?) ORDER BY m.id DESC LIMIT 1) AS last FROM chat_threads t JOIN students s ON s.id = t.student_id JOIN users tu ON tu.id = t.teacher_id JOIN users pu ON pu.id = t.parent_id WHERE t.parent_id = ? OR t.teacher_id = ? ORDER BY t.id DESC LIMIT 100", [user.id, user.id, user.id, user.id]) }));
  route('GET', '/chat/threads/:id', 'chat', async ({ user, params }) => {
    const t = await threadFor(user, ID(params.id));
    return { thread: t, messages: await all("SELECT m.id, m.sender_id, u.name AS sender, m.body, m.status, m.ts FROM chat_msgs m JOIN users u ON u.id = m.sender_id WHERE m.thread_id = ? AND (m.status = 'approved' OR m.sender_id = ?) ORDER BY m.id DESC LIMIT 200", [t.id, user.id]).then((r) => r.reverse()), me: user.id };
  });
  route('POST', '/chat/threads/:id/messages', 'chat', async ({ user, params, body }) => {
    const t = await threadFor(user, ID(params.id));
    if (t.parent_id !== user.id && t.teacher_id !== user.id) throw new HttpError(403, 'Moderators read but do not post');
    const text = str(body.body, 'message', { required: true, max: 1000 }), why = moderate(text);
    const r = await db.query('INSERT INTO chat_msgs(thread_id,sender_id,body,status,reason,ts) VALUES (?,?,?,?,?,?)', [t.id, user.id, text, why ? 'held' : 'approved', why, nowIso()]);
    if (!why) await notify(user.id === t.parent_id ? t.teacher_id : t.parent_id, t.branch_id, 'chat', 'New message', text.slice(0, 80));
    return { id: r.lastId, status: why ? 'held' : 'approved', reason: why };
  });
  route('GET', '/chat/held', 'chat:moderate', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { held: await all("SELECT m.id, m.body, m.reason, m.ts, u.name AS sender, s.full_name AS student FROM chat_msgs m JOIN chat_threads t ON t.id = m.thread_id JOIN users u ON u.id = m.sender_id JOIN students s ON s.id = t.student_id WHERE m.status = 'held' AND (? IS NULL OR t.branch_id = ?) ORDER BY m.id LIMIT 200", [b, b]) };
  });
  route('POST', '/chat/messages/:id/moderate', 'chat:moderate', async ({ user, params, body }) => {
    const m = await one('SELECT m.*, t.branch_id, t.parent_id, t.teacher_id FROM chat_msgs m JOIN chat_threads t ON t.id = m.thread_id WHERE m.id = ?', [ID(params.id)]);
    if (!m) throw new HttpError(404, 'Message not found'); sameBranch(user, m.branch_id);
    const d = oneOf(body.decision, ['approved', 'rejected'], 'decision');
    const r = await db.query("UPDATE chat_msgs SET status = ?, moderated_by = ? WHERE id = ? AND status = 'held'", [d, user.id, m.id]); if (!r.changes) throw new HttpError(409, 'Already decided');
    if (d === 'approved') await notify(m.sender_id === m.parent_id ? m.teacher_id : m.parent_id, m.branch_id, 'chat', 'New message', m.body.slice(0, 80));
    await audit(user, 'moderate', 'chat_msg', m.id, d, m.branch_id); return { ok: true };
  });

  // ----- business intelligence and rule based insights -----
  // Every number is a SQL sum or count. Forecasts are straight averages or a linear trend and say so. There is no machine learning here.
  const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null);
  const monthsBack = (n) => { const out = []; const d = new Date(todayUtc() + 'T00:00:00Z'); d.setUTCDate(1); for (let i = n - 1; i >= 0; i--) { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() - i); out.push(x.toISOString().slice(0, 7)); } return out; };
  const fillMonths = (rows, key, months) => months.map((m) => ({ month: m, value: (rows.find((r) => r.month === m) || {})[key] || 0 }));
  // Approved refunds are money out. The payments table keeps the original rows, so cash reports subtract refunds from the refunds table.
  const refundsByMonth = (b, since) => all("SELECT substr(r.refunded_on,1,7) AS month, SUM(r.amount_cents) AS n FROM refunds r JOIN invoices i ON i.id = r.invoice_id WHERE (? IS NULL OR i.branch_id = ?) AND r.refunded_on >= ? GROUP BY month", [b, b, since]);
  const avg = (xs) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : 0);
  route('GET', '/bi/executive', 'bi:executive', async ({ user, query }) => {
    const b = branchOf(user, query), today = todayUtc(), from = addDays(today, -29), months = monthsBack(12), m6 = monthsBack(6);
    const by_branch = await all(`SELECT br.id, br.code, br.name,
      (SELECT COUNT(*) FROM students s WHERE s.branch_id = br.id AND s.status = 'active') AS students,
      (SELECT COUNT(*) FROM employees e WHERE e.branch_id = br.id AND e.status = 'active') AS staff,
      (SELECT COUNT(*) FROM attendance a WHERE a.branch_id = br.id AND a.day >= ? AND a.status IN ('present','late')) AS present,
      (SELECT COUNT(*) FROM attendance a WHERE a.branch_id = br.id AND a.day >= ?) AS marked,
      (SELECT COALESCE(SUM(amount_cents - discount_cents),0) FROM invoices i WHERE i.branch_id = br.id) AS billed,
      (SELECT COALESCE(SUM(paid_cents),0) FROM invoices i WHERE i.branch_id = br.id) AS collected
      FROM branches br WHERE br.active = 1 AND (? IS NULL OR br.id = ?) ORDER BY br.name`, [from, from, b, b]);
    for (const r of by_branch) { r.attendance_rate = pct(r.present, r.marked); r.collection_rate = pct(r.collected, r.billed); }
    const enr = await all("SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) AS n FROM students WHERE (? IS NULL OR branch_id = ?) AND created_at >= ? GROUP BY month", [b, b, months[0] + '-01']);
    const newPerMonth = fillMonths(enr, 'n', months);
    const active = by_branch.reduce((s, r) => s + r.students, 0), growth = avg(newPerMonth.slice(-6).map((x) => x.value));
    const cash = fillMonths(await all("SELECT strftime('%Y-%m', p.paid_on) AS month, SUM(p.amount_cents) AS n FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE (? IS NULL OR i.branch_id = ?) AND p.paid_on >= ? GROUP BY month", [b, b, m6[0] + '-01']), 'n', m6);
    const cashRef = fillMonths(await refundsByMonth(b, m6[0] + '-01'), 'n', m6);
    cash.forEach((x, i) => { x.refunded = cashRef[i].value; x.value -= cashRef[i].value; });
    const week = (await one('SELECT COALESCE(SUM(p.amount_cents),0) AS n FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE (? IS NULL OR i.branch_id = ?) AND p.paid_on >= ?', [b, b, addDays(today, -6)])).n
      - (await one('SELECT COALESCE(SUM(r.amount_cents),0) AS n FROM refunds r JOIN invoices i ON i.id = r.invoice_id WHERE (? IS NULL OR i.branch_id = ?) AND r.refunded_on >= ?', [b, b, addDays(today, -6)])).n;
    const att = await one("SELECT SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) AS p, COUNT(*) AS m FROM attendance WHERE day = ? AND (? IS NULL OR branch_id = ?)", [today, b, b]);
    const riders = await count('SELECT COUNT(*) AS n FROM bus_riders x JOIN bus_routes r ON r.id = x.route_id WHERE (? IS NULL OR r.branch_id = ?)', [b, b]);
    const boarded = await count("SELECT COUNT(*) AS n FROM bus_log l JOIN bus_routes r ON r.id = l.route_id WHERE l.day = ? AND l.kind = 'boarded' AND (? IS NULL OR r.branch_id = ?)", [today, b, b]);
    return { by_branch, today: { attendance_rate: pct(att.p || 0, att.m || 0), collections_7d_cents: week, bus_riders: riders, bus_boarded_today: boarded },
      new_students_by_month: newPerMonth, collections_by_month: cash.map((x) => ({ month: x.month, cents: x.value, refunded_cents: x.refunded })),
      forecast: { enrollment_next_year: active + growth * 12, method: 'active students plus the average of the last 6 months of new students times 12 (straight line, not machine learning)', collections_next_month_cents: avg(cash.slice(-3).map((x) => x.value)), collections_method: 'average of the last 3 months' } };
  });
  route('GET', '/bi/principal', 'bi:branch', async ({ user, query }) => {
    const b = branchOf(user, query, !GLOBAL.includes(user.role) ? false : true), from = addDays(todayUtc(), -29);
    const classes = await all(`SELECT c.id, g.name AS grade_name, c.name,
      (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id AND e.status = 'active') AS students,
      (SELECT COUNT(*) FROM attendance a WHERE a.class_id = c.id AND a.day >= ? AND a.status IN ('present','late')) AS present,
      (SELECT COUNT(*) FROM attendance a WHERE a.class_id = c.id AND a.day >= ?) AS marked
      FROM classes c JOIN grade_levels g ON g.id = c.grade_id WHERE c.branch_id = ? ORDER BY g.name, c.name`, [from, from, b]);
    for (const c of classes) c.attendance_rate = pct(c.present, c.marked);
    const subjects = await all(`SELECT sub.name AS subject, ROUND(AVG(s.score * 100.0 / a.max_score), 1) AS avg_percent, COUNT(*) AS scores FROM scores s JOIN assessments a ON a.id = s.assessment_id JOIN subjects sub ON sub.id = a.subject_id WHERE a.branch_id = ? GROUP BY sub.id ORDER BY avg_percent`, [b]);
    const workload = await all(`SELECT u.id, u.name, COUNT(*) AS periods_per_week, COUNT(DISTINCT t.class_id) AS classes FROM timetable_slots t JOIN users u ON u.id = t.teacher_id WHERE t.branch_id = ? GROUP BY u.id ORDER BY periods_per_week DESC`, [b]);
    return { classes, subjects, teacher_workload: workload, discipline: 'Not tracked: the PDF core module list has no discipline module, so there is no data to chart.' };
  });
  const bucket = (p) => (p >= 90 ? '90-100' : p >= 80 ? '80-89' : p >= 70 ? '70-79' : p >= 60 ? '60-69' : 'below 60');
  route('GET', '/bi/teacher', 'bi:teacher', async ({ user }) => {
    const ids = await teacherClassIds(user), from = addDays(todayUtc(), -29);
    if (!ids.length) return { classes: [], grade_distribution: [], at_risk: [] };
    const q = ids.map(() => '?').join(',');
    const classes = await all(`SELECT c.id, g.name AS grade_name, c.name,
      (SELECT COUNT(*) FROM attendance a WHERE a.class_id = c.id AND a.day >= ? AND a.status IN ('present','late')) AS present,
      (SELECT COUNT(*) FROM attendance a WHERE a.class_id = c.id AND a.day >= ?) AS marked,
      (SELECT COUNT(*) FROM homework_status hs JOIN homework h ON h.id = hs.homework_id WHERE h.class_id = c.id AND hs.status IN ('done','late')) AS hw_done,
      (SELECT COUNT(*) FROM homework_status hs JOIN homework h ON h.id = hs.homework_id WHERE h.class_id = c.id) AS hw_marked
      FROM classes c JOIN grade_levels g ON g.id = c.grade_id WHERE c.id IN (${q})`, [from, from, ...ids]);
    for (const c of classes) { c.attendance_rate = pct(c.present, c.marked); c.homework_completion = pct(c.hw_done, c.hw_marked); }
    const pcts = await all(`SELECT s.score * 100.0 / a.max_score AS p FROM scores s JOIN assessments a ON a.id = s.assessment_id WHERE a.class_id IN (${q})`, ids);
    const dist = ['90-100', '80-89', '70-79', '60-69', 'below 60'].map((k) => ({ band: k, students: pcts.filter((x) => bucket(x.p) === k).length }));
    return { classes, grade_distribution: dist, at_risk: (await earlyWarning(user, null, ids)).students.slice(0, 10), method: 'rules' };
  });
  route('GET', '/bi/finance', 'finance:read', async ({ user, query }) => {
    const b = branchOf(user, query), today = todayUtc(), m6 = monthsBack(6);
    const billed = fillMonths(await all("SELECT substr(due_on,1,7) AS month, SUM(amount_cents - discount_cents) AS n FROM invoices WHERE (? IS NULL OR branch_id = ?) AND due_on >= ? GROUP BY month", [b, b, m6[0] + '-01']), 'n', m6);
    const coll = fillMonths(await all("SELECT strftime('%Y-%m', p.paid_on) AS month, SUM(p.amount_cents) AS n FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE (? IS NULL OR i.branch_id = ?) AND p.paid_on >= ? GROUP BY month", [b, b, m6[0] + '-01']), 'n', m6);
    const collRef = fillMonths(await refundsByMonth(b, m6[0] + '-01'), 'n', m6);
    coll.forEach((x, i) => { x.refunded = collRef[i].value; x.value -= collRef[i].value; });
    const inv = await all('SELECT due_on, amount_cents - discount_cents - paid_cents AS bal FROM invoices WHERE (? IS NULL OR branch_id = ?) AND amount_cents - discount_cents - paid_cents > 0', [b, b]);
    const age = { 'not due': 0, '1-30 days': 0, '31-60 days': 0, '61-90 days': 0, 'over 90 days': 0 };
    for (const i of inv) { const d = dayNum(today) - dayNum(i.due_on); age[d <= 0 ? 'not due' : d <= 30 ? '1-30 days' : d <= 60 ? '31-60 days' : d <= 90 ? '61-90 days' : 'over 90 days'] += i.bal; }
    const payroll = fillMonths(await all("SELECT r.month, SUM(p.net_cents) AS n FROM payroll_runs r JOIN payslips p ON p.run_id = r.id WHERE r.status = 'final' AND (? IS NULL OR r.branch_id = ?) AND r.month >= ? GROUP BY r.month", [b, b, m6[0]]), 'n', m6);
    return { months: m6.map((m, i) => ({ month: m, billed_cents: billed[i].value, collected_cents: coll[i].value, refunded_cents: coll[i].refunded, payroll_cents: payroll[i].value, net_cents: coll[i].value - payroll[i].value })),
      aging_cents: Object.entries(age).map(([bucket, cents]) => ({ bucket, cents })), forecast: { next_month_collections_cents: avg(coll.slice(-3).map((x) => x.value)), method: 'average of the last 3 months of collections' },
      budget: 'Budget versus actual needs a budget module, which is not built.' };
  });
  route('GET', '/bi/hr', 'hr:read', async ({ user, query }) => {
    const b = branchOf(user, query), m6 = monthsBack(6), year = todayUtc().slice(0, 4);
    const dept = await all("SELECT CASE WHEN department = '' THEN 'No department' ELSE department END AS department, COUNT(*) AS n FROM employees WHERE status = 'active' AND (? IS NULL OR branch_id = ?) GROUP BY 1 ORDER BY n DESC", [b, b]);
    const st = await one("SELECT SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active, SUM(CASE WHEN status = 'left' THEN 1 ELSE 0 END) AS gone FROM employees WHERE (? IS NULL OR branch_id = ?)", [b, b]);
    const leaves = await all("SELECT kind, SUM(CAST(julianday(to_on) - julianday(from_on) AS INTEGER) + 1) AS days, COUNT(*) AS n FROM leave_requests WHERE status = 'approved' AND substr(from_on,1,4) = ? AND (? IS NULL OR branch_id = ?) GROUP BY kind", [year, b, b]);
    const payroll = fillMonths(await all("SELECT r.month, SUM(p.net_cents) AS n FROM payroll_runs r JOIN payslips p ON p.run_id = r.id WHERE r.status = 'final' AND (? IS NULL OR r.branch_id = ?) AND r.month >= ? GROUP BY r.month", [b, b, m6[0]]), 'n', m6);
    return { headcount: st.active || 0, left: st.gone || 0, attrition_percent: pct(st.gone || 0, (st.active || 0) + (st.gone || 0)), attrition_note: 'Share of all staff records marked left. There is no leaving date, so this is not a yearly rate.', by_department: dept, leave_days_this_year: leaves, payroll_by_month: payroll.map((x) => ({ month: x.month, net_cents: x.value })), training: 'Training completion is not tracked: there is no training module.' };
  });
  // Early warning: four plain signals. A flag goes to a person (counselor, principal, teacher). Nothing happens automatically.
  async function earlyWarning(user, branchId, classIds) {
    const today = todayUtc(), from = addDays(today, -29), where = [], args = [];
    if (classIds) { where.push(`s.id IN (SELECT e.student_id FROM enrollments e WHERE e.status = 'active' AND e.class_id IN (${classIds.map(() => '?').join(',')}))`); args.push(...classIds); }
    if (branchId) { where.push('s.branch_id = ?'); args.push(branchId); }
    const kids = await all(`SELECT s.id, s.full_name, s.student_no, (SELECT c.name FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE e.student_id = s.id AND e.status = 'active' LIMIT 1) AS class_name FROM students s WHERE s.status = 'active'${where.length ? ' AND ' + where.join(' AND ') : ''} LIMIT 3000`, args);
    if (!kids.length) return { students: [], rules: '' };
    const ids = kids.map((k) => k.id), q = ids.map(() => '?').join(',');
    const abs = new Map((await all(`SELECT student_id, COUNT(*) AS n FROM attendance WHERE status = 'absent' AND day >= ? AND student_id IN (${q}) GROUP BY student_id`, [from, ...ids])).map((r) => [r.student_id, r.n]));
    const gr = new Map((await all(`SELECT s.student_id, AVG(s.score * 100.0 / a.max_score) AS p, COUNT(*) AS n FROM scores s JOIN assessments a ON a.id = s.assessment_id WHERE s.student_id IN (${q}) GROUP BY s.student_id`, ids)).map((r) => [r.student_id, r]));
    const fee = new Map((await all(`SELECT student_id, SUM(amount_cents - discount_cents - paid_cents) AS n FROM invoices WHERE due_on < ? AND amount_cents - discount_cents - paid_cents > 0 AND student_id IN (${q}) GROUP BY student_id`, [addDays(today, -60), ...ids])).map((r) => [r.student_id, r.n]));
    const hw = new Map((await all(`SELECT hs.student_id, COUNT(*) AS n FROM homework_status hs WHERE hs.status = 'missing' AND hs.marked_at >= ? AND hs.student_id IN (${q}) GROUP BY hs.student_id`, [from, ...ids])).map((r) => [r.student_id, r.n]));
    const out = [];
    for (const k of kids) {
      const reasons = [];
      if ((abs.get(k.id) || 0) >= 4) reasons.push(abs.get(k.id) + ' absences in 30 days');
      const g = gr.get(k.id); if (g && g.n >= 2 && g.p < 50) reasons.push('average grade ' + Math.round(g.p) + '%');
      if (fee.get(k.id)) reasons.push('fees more than 60 days overdue');
      if ((hw.get(k.id) || 0) >= 3) reasons.push(hw.get(k.id) + ' missing homework in 30 days');
      if (reasons.length) out.push(Object.assign(k, { signals: reasons.length, level: reasons.length >= 3 ? 'high' : reasons.length === 2 ? 'medium' : 'low', reasons }));
    }
    out.sort((x, y) => y.signals - x.signals || x.full_name.localeCompare(y.full_name));
    return { students: out, rules: 'Rule based, not machine learning. Signals: 4 or more absences in 30 days, average grade under 50% (2+ scores), fees over 60 days overdue, 3 or more missing homework in 30 days. Flags are for a person to review. Nothing is done automatically.' };
  }
  route('GET', '/insights/early-warning', 'insights', async ({ user, query }) => {
    if (user.role === 'teacher') return earlyWarning(user, null, await teacherClassIds(user));
    const b = branchOf(user, query, user.role !== 'super_admin'); return earlyWarning(user, b, null);
  });

  const LIMITS = new Map();
  function limited(key, max, windowMs) {
    const now = Date.now(), e = LIMITS.get(key);
    if (!e || now > e.reset) { LIMITS.set(key, { n: 1, reset: now + windowMs }); if (LIMITS.size > 5000) LIMITS.clear(); return false; }
    return ++e.n > max;
  }
  fin = require('./finance-plus').mount({ db, route, one, all, count, ID, str, int, oneOf, bad, HttpError, nowIso, notify, audit, sameBranch, branchOf, date, todayUtc, money, guardianChildIds });
  require('./sis-plus').mount({ db, route, one, all, count, ID, str, int, oneOf, bad, HttpError, nowIso, notify, audit, sameBranch, branchOf, date, todayUtc, studentFor, guardianChildIds });
  require('./hr-plus').mount({ db, route, one, all, count, ID, str, int, oneOf, bad, HttpError, nowIso, audit, sameBranch, branchOf, date, todayUtc, empFor, cents });
  require('./portal-plus').mount({ db, route, one, all, ID, str, oneOf, bad, HttpError, nowIso, notify, threadFor, checkDob, date, todayUtc });
  require('./admin-plus').mount({ db, route, one, all, ID, str, int, oneOf, bad, HttpError, nowIso, notify, audit, sameBranch, branchOf, date, todayUtc, studentFor, studentFields, insertStudent, enrollInto, dropStudent, classFor, like, checkDob });
  require('./teacher-plus').mount({ db, route, one, all, ID, str, oneOf, bad, HttpError, nowIso, notify, audit, branchOf, sameBranch, date, classFor, mayTeach });
  require('./driver-plus').mount({ db, route, one, all, ID, str, oneOf, bad, HttpError, nowIso, notify, audit, routeFor, sameBranch, hashPw, checkPw, sign, verify, secret, limited, todayUtc, validatePassword, validateUsername });
  require('./timetable-plus').mount({ db, route, one, all, count, ID, str, int, oneOf, bad, HttpError, nowIso, notify, audit, classFor, sameBranch, branchOf, date });
  require('./lms')({ db, route, one, all, count, ID, str, int, oneOf, bad, HttpError, nowIso, notify, audit, classFor, sameBranch, branchOf, mayTeach, myStudent, guardianChildIds, teacherClassIds, GLOBAL, toCsv });
  async function handle({ method, path, query = {}, headers = {}, body }) {
    try {
      await init();
      path = path.replace(/^\/api(\/v1)?/, '').replace(/\/+$/, '') || '/';
      for (const r of routes) {
        if (r.method !== method) continue;
        const m = r.re.exec(path);
        if (!m) continue;
        if (path.startsWith('/cron/')) cronAuth(headers);
        let user = null;
        if (r.perm) { user = await authenticate(headers); need(user, r.perm); if (limited('u' + user.id, 300, 60000)) throw new HttpError(429, 'Slow down: too many requests'); }
        else if (method !== 'GET' && limited('ip' + String(headers['x-forwarded-for'] || '').split(',')[0], 60, 60000)) throw new HttpError(429, 'Slow down: too many requests');
        if (method !== 'GET' && (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body))) body = {};
        const out = await r.fn({ user, params: m.groups || {}, query, body: body || {}, headers });
        if (out && out.csv !== undefined) return { status: 200, headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="' + out.filename + '"' }, text: out.csv };
        return { status: 200, json: out };
      }
      return { status: 404, json: { error: 'Not found' } };
    } catch (e) {
      if (e instanceof HttpError) return { status: e.status, json: { error: e.message } };
      console.error('server error', e && e.message);
      return { status: 500, json: { error: 'Server error' } };
    }
  }
  return { handle };
}

module.exports = { PERMS, createApp, hashPw, checkPw, toCsv, hotp, totpCheck, b32enc, b32dec };
