'use strict';
// Users and admin: visitors log, alumni, CSV import of students, approvals for grade changes and refunds.
const schema = [
  `CREATE TABLE IF NOT EXISTS visitors (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), full_name TEXT NOT NULL, id_no TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
    purpose TEXT NOT NULL, host TEXT NOT NULL DEFAULT '', student_id INTEGER REFERENCES students(id), badge TEXT NOT NULL DEFAULT '', in_at TEXT NOT NULL, out_at TEXT NOT NULL DEFAULT '', recorded_by INTEGER REFERENCES users(id))`,
  `CREATE INDEX IF NOT EXISTS visitor_day ON visitors(branch_id, in_at)`,
  `CREATE TABLE IF NOT EXISTS alumni_profiles (
    student_id INTEGER PRIMARY KEY REFERENCES students(id), email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', employer TEXT NOT NULL DEFAULT '', study TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS change_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), kind TEXT NOT NULL CHECK (kind IN ('grade_change','refund')),
    student_id INTEGER NOT NULL REFERENCES students(id), ref_id INTEGER NOT NULL, amount REAL NOT NULL, reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')), requested_by INTEGER NOT NULL REFERENCES users(id), decided_by INTEGER REFERENCES users(id),
    decision_note TEXT NOT NULL DEFAULT '', old_value REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL, decided_at TEXT NOT NULL DEFAULT '')`,
  `CREATE INDEX IF NOT EXISTS cr_branch ON change_requests(branch_id, status)`,
  `CREATE TABLE IF NOT EXISTS refunds (
    id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id INTEGER NOT NULL REFERENCES invoices(id), request_id INTEGER REFERENCES change_requests(id), amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    refunded_on TEXT NOT NULL, approved_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`
];

function mount(c) {
  const { db, route, one, all, ID, str, int, oneOf, bad, HttpError, nowIso, notify, audit, sameBranch, branchOf, date, todayUtc, studentFor, studentFields, insertStudent, enrollInto, dropStudent, classFor, like, checkDob } = c;
  const need = (u, roles, msg) => { if (!roles.includes(u.role)) throw new HttpError(403, msg || 'Not allowed'); };

  // ---- visitors ----
  route('GET', '/visitors', 'visitors:read', async ({ user, query }) => {
    const b = branchOf(user, query), day = query.day ? date(query.day, 'day') : todayUtc();
    const rows = await all("SELECT v.*, s.full_name AS student FROM visitors v LEFT JOIN students s ON s.id = v.student_id WHERE (? IS NULL OR v.branch_id = ?) AND substr(v.in_at,1,10) = ? ORDER BY v.id DESC LIMIT 300", [b, b, day]);
    return { day, visitors: rows, inside: rows.filter((r) => !r.out_at).length };
  });
  route('POST', '/visitors', 'office:manage', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    let sid = null;
    if (body.student_id) { const s = await studentFor(user, ID(body.student_id, 'student')); if (s.branch_id !== b) throw bad('Student is in another branch'); sid = s.id; }
    const phone = str(body.phone, 'phone', { max: 30 }), idno = str(body.id_no, 'ID number', { max: 30 });
    if (!phone && !idno) throw bad('Give a phone number or an ID number');
    const r = await db.query('INSERT INTO visitors(branch_id,full_name,id_no,phone,purpose,host,student_id,badge,in_at,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?)', [b, str(body.full_name, 'name', { required: true, max: 100 }), idno, phone, str(body.purpose, 'purpose', { required: true, max: 200 }), str(body.host, 'person visited', { max: 100 }), sid, str(body.badge, 'badge', { max: 20 }), nowIso(), user.id]);
    await audit(user, 'visitor_in', 'visitor', r.lastId, body.full_name, b);
    return { id: r.lastId };
  });
  route('POST', '/visitors/:id/out', 'office:manage', async ({ user, params }) => {
    const v = await one('SELECT * FROM visitors WHERE id = ?', [ID(params.id)]);
    if (!v) throw new HttpError(404, 'Visitor not found');
    sameBranch(user, v.branch_id);
    const r = await db.query("UPDATE visitors SET out_at = ? WHERE id = ? AND out_at = ''", [nowIso(), v.id]);
    if (!r.changes) throw new HttpError(409, 'Already checked out');
    return { ok: true };
  });

  // ---- alumni ----
  route('GET', '/alumni', 'visitors:read', async ({ user, query }) => {
    const b = branchOf(user, query), q = str(query.q, 'q', { max: 100 }), args = [b, b];
    let extra = '';
    if (q) { extra = " AND (s.full_name LIKE ? ESCAPE '\\' OR a.employer LIKE ? ESCAPE '\\' OR a.study LIKE ? ESCAPE '\\')"; args.push(like(q), like(q), like(q)); }
    const rows = await all("SELECT s.id, s.full_name, s.student_no, (SELECT MAX(substr(e.ended_on,1,4)) FROM enrollments e WHERE e.student_id = s.id) AS left_year, a.email, a.phone, a.employer, a.study, a.note FROM students s LEFT JOIN alumni_profiles a ON a.student_id = s.id WHERE s.status = 'graduated' AND (? IS NULL OR s.branch_id = ?)" + extra + ' ORDER BY s.full_name LIMIT 300', args);
    return { alumni: rows };
  });
  route('PUT', '/alumni/:id', 'office:manage', async ({ user, params, body }) => {
    const s = await studentFor(user, ID(params.id));
    if (s.status !== 'graduated') throw new HttpError(409, 'Only graduated students have an alumni profile');
    const f = { email: str(body.email, 'email', { max: 120 }), phone: str(body.phone, 'phone', { max: 30 }), employer: str(body.employer, 'employer', { max: 120 }), study: str(body.study, 'studies', { max: 120 }), note: str(body.note, 'note', { max: 500 }) };
    await db.query('INSERT INTO alumni_profiles(student_id,email,phone,employer,study,note,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(student_id) DO UPDATE SET email = excluded.email, phone = excluded.phone, employer = excluded.employer, study = excluded.study, note = excluded.note, updated_at = excluded.updated_at', [s.id, f.email, f.phone, f.employer, f.study, f.note, nowIso()]);
    await audit(user, 'alumni_profile', 'student', s.id, '', s.branch_id);
    return { ok: true };
  });

  // ---- CSV import of students (dry run first, then import) ----
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; }
      else cell += ch;
    }
    row.push(cell); if (row.some((x) => x.trim())) rows.push(row);
    return rows;
  }
  route('POST', '/students/import', 'office:manage', async ({ user, body }) => {
    const b = branchOf(user, body, true), text = String(body.csv || '');
    if (!text.trim()) throw bad('Paste or choose a CSV file');
    if (text.length > 400000) throw bad('The file is too large. Import up to 1000 rows at a time.');
    let cls = null;
    if (body.class_id) { cls = await classFor(user, ID(body.class_id, 'class')); if (cls.branch_id !== b) throw bad('Class is in another branch'); }
    const rows = parseCsv(text);
    const head = rows.shift().map((x) => x.trim().toLowerCase().replace(/\s+/g, '_'));
    for (const need2 of ['full_name', 'dob', 'gender']) if (!head.includes(need2)) throw bad('The first row must have the columns full_name, dob and gender');
    if (rows.length > 1000) throw bad('Import up to 1000 rows at a time');
    const dry = body.dry_run !== false;
    const errors = [], good = [];
    const seen = new Set(), taken = new Set((await all("SELECT national_id FROM students WHERE branch_id = ? AND national_id <> ''", [b])).map((x) => x.national_id));
    rows.forEach((r, i) => {
      const o = {}; head.forEach((k, j) => { o[k] = (r[j] || '').trim(); });
      try { const f = studentFields({ full_name: o.full_name, dob: o.dob, gender: (o.gender || '').toLowerCase(), national_id: o.national_id, nationality: o.nationality, medical_notes: o.medical_notes }); checkDob(f.dob); if (f.national_id && (seen.has(f.national_id) || taken.has(f.national_id))) throw bad('National ID is already used'); seen.add(f.national_id); good.push(f); }
      catch (e) { errors.push({ row: i + 2, error: e.message }); }
    });
    if (dry || errors.length) return { dry_run: true, rows: rows.length, valid: good.length, errors: errors.slice(0, 50), imported: 0 };
    // All or nothing: if one row fails, the rows already added are removed again.
    const made = [];
    try {
      for (const f of good) { const s = await insertStudent(b, f); made.push(s); if (cls) await enrollInto(s, cls); }
    } catch (e) {
      for (const s of made.reverse()) { await db.query('DELETE FROM enrollments WHERE student_id = ?', [s.id]); await dropStudent(s.id); }
      throw new HttpError(e.status || 409, 'Import stopped and nothing was added: ' + (e.message || 'a row failed'));
    }
    await audit(user, 'import_students', 'branch', b, made.length + ' students', b);
    return { dry_run: false, rows: rows.length, valid: good.length, errors: [], imported: made.length };
  });

  // ---- approvals: a second person must agree before a score changes or money goes back ----
  route('POST', '/approvals', 'auth', async ({ user, body }) => {
    // change_requests.requested_by is NOT NULL and references users(id); a staff identity has no users row.
    if (user.staff) throw new HttpError(403, body.kind === 'refund' ? 'Refund requests are filed by a finance user or an administrator. Ask one of them to file it for you.' : 'Score changes are asked for by a teacher or an administrator. Ask one of them to ask for it.');
    const kind = oneOf(body.kind, ['grade_change', 'refund'], 'type'), reason = str(body.reason, 'reason', { required: true, max: 300 });
    let branch, student, ref, amount, old = 0;
    if (kind === 'grade_change') {
      need(user, ['teacher', 'branch_admin', 'super_admin'], 'Only teachers and administrators can ask for a grade change');
      const a = await one('SELECT * FROM assessments WHERE id = ?', [ID(body.assessment_id, 'assessment')]);
      if (!a) throw new HttpError(404, 'Assessment not found');
      sameBranch(user, a.branch_id);
      if (user.role === 'teacher' && a.created_by !== user.id) throw new HttpError(403, 'Only the teacher who made this assessment can ask for a change');
      const sc = await one('SELECT score FROM scores WHERE assessment_id = ? AND student_id = ?', [a.id, ID(body.student_id, 'student')]);
      if (!sc) throw new HttpError(404, 'That student has no score yet');
      const nv = Number(body.new_score);
      if (!Number.isFinite(nv) || nv < 0 || nv > a.max_score) throw bad('New score must be between 0 and ' + a.max_score);
      if (nv === sc.score) throw bad('The score is already ' + nv);
      branch = a.branch_id; student = ID(body.student_id, 'student'); ref = a.id; amount = nv; old = sc.score;
    } else {
      // The permission the money route itself needs, so whoever can take a payment can ask for a refund.
      { const P = require('./app').PERMS[user.role] || []; if (!P.includes('*') && !P.includes('finance:write')) throw new HttpError(403, 'Only finance and administrators can ask for a refund'); }
      const i = await one('SELECT * FROM invoices WHERE id = ?', [ID(body.invoice_id, 'invoice')]);
      if (!i) throw new HttpError(404, 'Invoice not found');
      sameBranch(user, i.branch_id);
      const amt = Number(body.amount);
      if (!Number.isFinite(amt) || amt <= 0 || Math.round(amt * 100) > i.paid_cents) throw bad('The refund must be above zero and not more than what was paid (' + (i.paid_cents / 100).toFixed(2) + ')');
      branch = i.branch_id; student = i.student_id; ref = i.id; amount = Math.round(amt * 100) / 100; old = i.paid_cents / 100;
    }
    if (await one("SELECT id FROM change_requests WHERE kind = ? AND ref_id = ? AND student_id = ? AND status = 'pending'", [kind, ref, student])) throw new HttpError(409, 'A request for this is already waiting');
    const r = await db.query('INSERT INTO change_requests(branch_id,kind,student_id,ref_id,amount,reason,requested_by,old_value,created_at) VALUES (?,?,?,?,?,?,?,?,?)', [branch, kind, student, ref, amount, reason, user.id, old, nowIso()]);
    for (const a of await all("SELECT id FROM users WHERE role = 'branch_admin' AND branch_id = ? AND active = 1 AND id <> ?", [branch, user.id])) await notify(a.id, branch, 'approval', 'Approval needed: ' + kind.replace('_', ' '), reason.slice(0, 80));
    await audit(user, 'request_' + kind, 'request', r.lastId, reason.slice(0, 60), branch);
    return { id: r.lastId };
  });
  route('GET', '/approvals', 'approvals:read', async ({ user, query }) => {
    const b = branchOf(user, query), st = query.status ? oneOf(query.status, ['pending', 'approved', 'rejected'], 'status') : null;
    const mine = ['teacher', 'finance'].includes(user.role);
    const rows = await all("SELECT r.*, s.full_name AS student, ru.name AS requested_name, du.name AS decided_name FROM change_requests r JOIN students s ON s.id = r.student_id LEFT JOIN actors ru ON ru.id = r.requested_by LEFT JOIN actors du ON du.id = r.decided_by WHERE (? IS NULL OR r.branch_id = ?) AND (? IS NULL OR r.status = ?)" + (mine ? ' AND r.requested_by = ' + Number(user.id) : '') + ' ORDER BY r.id DESC LIMIT 200', [b, b, st, st]);
    return { requests: rows };
  });
  route('POST', '/approvals/:id/decide', 'office:manage', async ({ user, params, body }) => {
    const r = await one('SELECT * FROM change_requests WHERE id = ?', [ID(params.id)]);
    if (!r) throw new HttpError(404, 'Request not found');
    sameBranch(user, r.branch_id);
    if (r.requested_by === user.id) throw new HttpError(403, 'Someone else must approve your request');
    const dec = oneOf(body.decision, ['approved', 'rejected'], 'decision'), note = str(body.note, 'note', { max: 300 });
    const claim = await db.query("UPDATE change_requests SET status = ?, decided_by = ?, decision_note = ?, decided_at = ? WHERE id = ? AND status = 'pending'", [dec, user.id, note, nowIso(), r.id]);
    if (!claim.changes) throw new HttpError(409, 'Already decided');
    // The decision is recorded and the requester told before the money is attempted, so a failure after the
    // refund row is written still leaves the approval in the audit log and in the requester's notices.
    let told = false;
    const tell = async () => {
      if (told) return; told = true;
      await notify(r.requested_by, r.branch_id, 'approval', 'Request ' + dec, (r.kind === 'refund' ? 'Refund ' : 'Grade change ') + dec + (note ? ': ' + note : ''));
      await audit(user, 'decide_' + r.kind, 'request', r.id, dec + (r.kind === 'grade_change' ? ' ' + r.old_value + ' to ' + r.amount : ' ' + r.amount), r.branch_id);
    };
    if (dec === 'approved') {
      if (r.kind === 'grade_change') {
        const u = await db.query('UPDATE scores SET score = ?, entered_by = ?, entered_at = ? WHERE assessment_id = ? AND student_id = ?', [r.amount, user.id, nowIso(), r.ref_id, r.student_id]);
        if (!u.changes) { await db.query("UPDATE change_requests SET status = 'pending', decided_by = NULL WHERE id = ?", [r.id]); throw new HttpError(409, 'The score no longer exists'); }
      } else {
        const cents = Math.round(r.amount * 100);
        // The refund row is written first (guarded in the INSERT: not more than what was paid and not yet
        // refunded), then the invoice total is worked out from the rows.
        const ins = await db.query('INSERT INTO refunds(invoice_id,request_id,amount_cents,refunded_on,approved_by,created_at) SELECT ?,?,?,?,?,? WHERE ? <= (SELECT COALESCE(SUM(amount_cents),0) FROM payments WHERE invoice_id = ?) - (SELECT COALESCE(SUM(amount_cents),0) FROM refunds WHERE invoice_id = ?)', [r.ref_id, r.id, cents, todayUtc(), user.id, nowIso(), cents, r.ref_id, r.ref_id]);
        if (!ins.changes) { await db.query("UPDATE change_requests SET status = 'pending', decided_by = NULL WHERE id = ?", [r.id]); throw new HttpError(409, 'The invoice no longer has that much paid'); }
        await tell();
        try { await db.query('UPDATE invoices SET paid_cents = (SELECT COALESCE(SUM(amount_cents),0) FROM payments WHERE invoice_id = invoices.id) - (SELECT COALESCE(SUM(amount_cents),0) FROM refunds WHERE invoice_id = invoices.id) WHERE id = ?', [r.ref_id]); }
        catch (e) { throw new HttpError(500, 'The refund was recorded, but the invoice total could not be updated, so the balance shown may be wrong. Do not approve it again. Cause: ' + e.message); }
      }
    }
    await tell();
    return { ok: true };
  });
}
module.exports = { schema, mount };
