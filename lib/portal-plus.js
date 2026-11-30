'use strict';
// Live chat by polling (unread counts, new-message poll) and the public admissions form.
const schema = [
  `CREATE TABLE IF NOT EXISTS chat_reads (thread_id INTEGER NOT NULL REFERENCES chat_threads(id), user_id INTEGER NOT NULL REFERENCES users(id), last_id INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (thread_id, user_id))`
];

function mount(c) {
  const { db, route, one, all, ID, str, oneOf, bad, HttpError, nowIso, notify, threadFor, checkDob, date, todayUtc } = c;

  route('GET', '/chat/unread', 'chat', async ({ user }) => {
    const rows = await all("SELECT t.id AS thread_id, COUNT(m.id) AS unread FROM chat_threads t JOIN chat_msgs m ON m.thread_id = t.id AND m.status = 'approved' AND m.sender_id <> ? LEFT JOIN chat_reads r ON r.thread_id = t.id AND r.user_id = ? WHERE (t.parent_id = ? OR t.teacher_id = ?) AND m.id > COALESCE(r.last_id, 0) GROUP BY t.id", [user.id, user.id, user.id, user.id]);
    return { total: rows.reduce((a, r) => a + r.unread, 0), threads: rows };
  });
  route('POST', '/chat/threads/:id/read', 'chat', async ({ user, params }) => {
    const t = await threadFor(user, ID(params.id));
    if (t.parent_id !== user.id && t.teacher_id !== user.id) return { ok: true };
    const m = await one("SELECT MAX(id) AS id FROM chat_msgs WHERE thread_id = ? AND status = 'approved'", [t.id]);
    await db.query('INSERT INTO chat_reads(thread_id,user_id,last_id) VALUES (?,?,?) ON CONFLICT(thread_id, user_id) DO UPDATE SET last_id = MAX(last_id, excluded.last_id)', [t.id, user.id, (m && m.id) || 0]);
    return { ok: true };
  });
  // Cheap poll: only messages after a given id. The page calls this every few seconds while a conversation is open.
  route('GET', '/chat/threads/:id/poll', 'chat', async ({ user, params, query }) => {
    const t = await threadFor(user, ID(params.id)), after = Math.max(0, Number(query.after) || 0);
    const rows = await all("SELECT m.id, m.sender_id, u.name AS sender, m.body, m.status, m.ts FROM chat_msgs m JOIN users u ON u.id = m.sender_id WHERE m.thread_id = ? AND m.id > ? AND (m.status = 'approved' OR m.sender_id = ?) ORDER BY m.id LIMIT 100", [t.id, after, user.id]);
    return { messages: rows, me: user.id };
  });

  // Public admissions form. No login. Honeypot, per-phone and per-branch daily caps, and a status check that needs the phone number.
  route('GET', '/public/admissions', null, async () => {
    const today = todayUtc(), out = [];
    for (const b of await all('SELECT id, name, city FROM branches ORDER BY name LIMIT 50')) {
      const y = await one('SELECT id, name FROM academic_years WHERE branch_id = ? AND ends_on >= ? ORDER BY starts_on LIMIT 1', [b.id, today]);
      if (!y) continue;
      const grades = await all('SELECT id, name FROM grade_levels WHERE branch_id = ? ORDER BY id', [b.id]);
      if (grades.length) out.push({ branch: b, year: y, grades });
    }
    return { schools: out };
  });
  route('POST', '/public/apply', null, async ({ body }) => {
    if (body.website) return { ok: true, reference: 'APP-0' };
    const bid = ID(body.branch_id, 'branch'), gid = ID(body.grade_id, 'grade');
    const b = await one('SELECT id FROM branches WHERE id = ?', [bid]);
    const y = b && await one('SELECT id FROM academic_years WHERE branch_id = ? AND ends_on >= ? ORDER BY starts_on LIMIT 1', [bid, todayUtc()]);
    const g = b && await one('SELECT id FROM grade_levels WHERE id = ? AND branch_id = ?', [gid, bid]);
    if (!b || !y || !g) throw bad('This school is not taking applications right now');
    const dob = date(body.dob, 'date of birth'); checkDob(dob);
    const phone = str(body.guardian_phone, 'phone', { required: true, max: 30 }).replace(/[^\d+]/g, '');
    if (phone.replace(/\D/g, '').length < 7) throw bad('Phone number looks wrong');
    const since = new Date(Date.now() - 86400e3).toISOString();
    if ((await one("SELECT COUNT(*) AS n FROM applications WHERE guardian_phone = ? AND created_at > ? AND notes LIKE 'Online form%'", [phone, since])).n >= 3) throw new HttpError(429, 'Too many applications from this phone today. Call the school.');
    if ((await one("SELECT COUNT(*) AS n FROM applications WHERE branch_id = ? AND created_at > ? AND notes LIKE 'Online form%'", [bid, since])).n >= 200) throw new HttpError(429, 'The form is busy. Try again tomorrow.');
    const name = str(body.applicant_name, 'child name', { required: true, max: 100 }), now = nowIso();
    let id;
    try {
      id = (await db.query('INSERT INTO applications(branch_id,year_id,grade_id,applicant_name,dob,gender,guardian_name,guardian_phone,guardian_email,status,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [bid, y.id, g.id, name, dob, oneOf(body.gender, ['male', 'female'], 'gender'), str(body.guardian_name, 'your name', { required: true, max: 100 }), phone, str(body.guardian_email, 'email', { max: 120 }), 'submitted', 'Online form. ' + str(body.notes, 'notes', { max: 500 }), now, now])).lastId;
    } catch (e) { if (e.unique) throw new HttpError(409, 'An application for this child already exists. Call the school to check it.'); throw e; }
    for (const a of await all("SELECT id FROM users WHERE role = 'branch_admin' AND branch_id = ? AND active = 1", [bid])) await notify(a.id, bid, 'admissions', 'New online application', name);
    return { ok: true, reference: 'APP-' + id };
  });
  route('GET', '/public/apply-status', null, async ({ query }) => {
    const m = /^APP-(\d{1,9})$/.exec(String(query.reference || '').trim().toUpperCase());
    const phone = String(query.phone || '').replace(/[^\d+]/g, '');
    const a = m && phone ? await one('SELECT status, applicant_name, interview_at FROM applications WHERE id = ? AND guardian_phone = ?', [Number(m[1]), phone]) : null;
    if (!a) throw new HttpError(404, 'No application found for that reference and phone');
    return { status: a.status, child: a.applicant_name, interview_at: a.interview_at || '' };
  });
}
module.exports = { schema, mount };
