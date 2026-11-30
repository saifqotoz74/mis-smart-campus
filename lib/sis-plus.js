'use strict';
// SIS: document vault, custom fields, behaviour history.
const schema = [
  `CREATE TABLE IF NOT EXISTS student_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL REFERENCES students(id), kind TEXT NOT NULL, title TEXT NOT NULL, filename TEXT NOT NULL,
    mime TEXT NOT NULL, size INTEGER NOT NULL, data TEXT NOT NULL, expires_on TEXT NOT NULL DEFAULT '', uploaded_by INTEGER REFERENCES users(id), uploaded_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sdoc_student ON student_documents(student_id)`,
  `CREATE TABLE IF NOT EXISTS custom_fields (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), label TEXT NOT NULL COLLATE NOCASE,
    kind TEXT NOT NULL CHECK (kind IN ('text','number','date','choice')), choices TEXT NOT NULL DEFAULT '', required INTEGER NOT NULL DEFAULT 0 CHECK (required IN (0,1)),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)), UNIQUE (branch_id, label))`,
  `CREATE TABLE IF NOT EXISTS student_field_values (
    student_id INTEGER NOT NULL REFERENCES students(id), field_id INTEGER NOT NULL REFERENCES custom_fields(id), value TEXT NOT NULL, PRIMARY KEY (student_id, field_id))`,
  `CREATE TABLE IF NOT EXISTS behaviour_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), student_id INTEGER NOT NULL REFERENCES students(id),
    kind TEXT NOT NULL CHECK (kind IN ('praise','concern','incident')), points INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '',
    action_taken TEXT NOT NULL DEFAULT '', happened_on TEXT NOT NULL, visible_to_parent INTEGER NOT NULL DEFAULT 1 CHECK (visible_to_parent IN (0,1)),
    recorded_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS beh_student ON behaviour_notes(student_id, happened_on)`
];
const DOC_KINDS = ['birth_certificate', 'national_id', 'passport', 'transfer_certificate', 'medical', 'photo', 'other'];
const MIMES = ['application/pdf', 'image/jpeg', 'image/png'];
const MAX_BYTES = 700000;

function mount(c) {
  const { db, route, one, all, ID, str, int, oneOf, bad, HttpError, nowIso, notify, audit, branchOf, sameBranch, date, todayUtc, studentFor, guardianChildIds } = c;
  const ADMIN = ['super_admin', 'branch_admin'];
  const STAFF_DOCS = ['super_admin', 'branch_admin', 'principal', 'executive'];
  const needRole = (u, roles, msg) => { if (!roles.includes(u.role)) throw new HttpError(403, msg || 'Not allowed'); };

  // Document vault. Files are stored in the database (PDF, JPG or PNG up to 700 KB), staff only.
  route('GET', '/students/:id/documents', 'students:read', async ({ user, params }) => {
    needRole(user, STAFF_DOCS, 'Only school office staff can open the document vault');
    const s = await studentFor(user, ID(params.id));
    const rows = await all('SELECT id, kind, title, filename, mime, size, expires_on, uploaded_at FROM student_documents WHERE student_id = ? ORDER BY uploaded_at DESC', [s.id]);
    const t = todayUtc();
    return { documents: rows.map((r) => ({ ...r, expired: !!r.expires_on && r.expires_on < t })), kinds: DOC_KINDS };
  });
  route('POST', '/students/:id/documents', 'students:write', async ({ user, params, body }) => {
    needRole(user, ADMIN, 'Only an administrator can upload documents');
    const s = await studentFor(user, ID(params.id));
    const kind = oneOf(body.kind, DOC_KINDS, 'document type'), title = str(body.title, 'title', { required: true, max: 120 });
    const filename = str(body.filename, 'file name', { required: true, max: 120 }).replace(/[^\w.\- ()]/g, '_'), mime = oneOf(body.mime, MIMES, 'file type');
    const data = String(body.data || '');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw bad('The file is empty or not valid');
    const size = Math.floor(data.length * 3 / 4) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0);
    if (size > MAX_BYTES) throw bad('File is too large. The limit is 700 KB.');
    const exp = body.expires_on ? date(body.expires_on, 'expiry date') : '';
    const r = await db.query('INSERT INTO student_documents(student_id,kind,title,filename,mime,size,data,expires_on,uploaded_by,uploaded_at) VALUES (?,?,?,?,?,?,?,?,?,?)', [s.id, kind, title, filename, mime, size, data, exp, user.id, nowIso()]);
    await audit(user, 'upload_document', 'student', s.id, kind, s.branch_id);
    return { ok: true, id: r.lastId !== undefined ? r.lastId : (await one('SELECT MAX(id) AS id FROM student_documents')).id };
  });
  route('GET', '/students/:id/documents/:doc', 'students:read', async ({ user, params }) => {
    needRole(user, STAFF_DOCS, 'Only school office staff can open the document vault');
    const s = await studentFor(user, ID(params.id));
    const d = await one('SELECT * FROM student_documents WHERE id = ? AND student_id = ?', [ID(params.doc, 'document'), s.id]);
    if (!d) throw new HttpError(404, 'Document not found');
    await audit(user, 'open_document', 'student', s.id, d.kind, s.branch_id);
    return { id: d.id, title: d.title, filename: d.filename, mime: d.mime, size: d.size, data: d.data };
  });
  route('DELETE', '/students/:id/documents/:doc', 'students:write', async ({ user, params }) => {
    needRole(user, ADMIN);
    const s = await studentFor(user, ID(params.id));
    const d = await one('SELECT id FROM student_documents WHERE id = ? AND student_id = ?', [ID(params.doc, 'document'), s.id]);
    if (!d) throw new HttpError(404, 'Document not found');
    await db.query('DELETE FROM student_documents WHERE id = ?', [d.id]);
    await audit(user, 'delete_document', 'student', s.id, '', s.branch_id);
    return { ok: true };
  });
  // Documents that expire within 60 days, or have expired.
  route('GET', '/documents/expiring', 'students:write', async ({ user, query }) => {
    needRole(user, ADMIN);
    const b = branchOf(user, query);
    const limit = new Date(Date.now() + 60 * 86400e3).toISOString().slice(0, 10);
    return { documents: await all("SELECT d.id, d.student_id, s.full_name, d.kind, d.title, d.expires_on FROM student_documents d JOIN students s ON s.id = d.student_id WHERE d.expires_on <> '' AND d.expires_on <= ? AND (? IS NULL OR s.branch_id = ?) AND s.status = 'active' ORDER BY d.expires_on LIMIT 200", [limit, b, b]) };
  });

  // Custom fields: the school defines extra student fields, no code change.
  route('GET', '/custom-fields', 'students:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { fields: (await all('SELECT * FROM custom_fields WHERE (? IS NULL OR branch_id = ?) ORDER BY label', [b, b])).map((f) => ({ ...f, choices: f.choices ? f.choices.split('|') : [] })) };
  });
  route('POST', '/custom-fields', 'students:write', async ({ user, body }) => {
    needRole(user, ADMIN);
    const b = branchOf(user, body, true);
    const label = str(body.label, 'label', { required: true, max: 60 }), kind = oneOf(body.kind, ['text', 'number', 'date', 'choice'], 'field type');
    let choices = '';
    if (kind === 'choice') {
      const list = (Array.isArray(body.choices) ? body.choices : String(body.choices || '').split(',')).map((x) => String(x).trim()).filter(Boolean);
      if (list.length < 2 || list.length > 20 || list.some((x) => x.includes('|') || x.length > 40)) throw bad('Give 2 to 20 choices, each up to 40 characters');
      choices = list.join('|');
    }
    if (await one('SELECT 1 AS x FROM custom_fields WHERE branch_id = ? AND label = ?', [b, label])) throw new HttpError(409, 'A field with this name already exists');
    await db.query('INSERT INTO custom_fields(branch_id,label,kind,choices,required) VALUES (?,?,?,?,?)', [b, label, kind, choices, body.required ? 1 : 0]);
    await audit(user, 'create_custom_field', 'custom_field', 0, label, b);
    return { ok: true };
  });
  route('PUT', '/custom-fields/:id', 'students:write', async ({ user, params, body }) => {
    needRole(user, ADMIN);
    const f = await one('SELECT * FROM custom_fields WHERE id = ?', [ID(params.id)]);
    if (!f) throw new HttpError(404, 'Field not found');
    sameBranch(user, f.branch_id);
    await db.query('UPDATE custom_fields SET active = ?, required = ? WHERE id = ?', [body.active === undefined ? f.active : (body.active ? 1 : 0), body.required === undefined ? f.required : (body.required ? 1 : 0), f.id]);
    return { ok: true };
  });
  route('GET', '/students/:id/fields', 'students:read', async ({ user, params }) => {
    const s = await studentFor(user, ID(params.id));
    const rows = await all('SELECT f.id AS field_id, f.label, f.kind, f.choices, f.required, v.value FROM custom_fields f LEFT JOIN student_field_values v ON v.field_id = f.id AND v.student_id = ? WHERE f.branch_id = ? AND f.active = 1 ORDER BY f.label', [s.id, s.branch_id]);
    return { fields: rows.map((r) => ({ ...r, choices: r.choices ? r.choices.split('|') : [], value: r.value === null ? '' : r.value })) };
  });
  route('PUT', '/students/:id/fields', 'students:write', async ({ user, params, body }) => {
    const s = await studentFor(user, ID(params.id));
    const defs = await all('SELECT * FROM custom_fields WHERE branch_id = ? AND active = 1', [s.branch_id]);
    const vals = body.values && typeof body.values === 'object' ? body.values : {};
    for (const f of defs) {
      if (!(String(f.id) in vals)) continue;
      const raw = String(vals[f.id] === null ? '' : vals[f.id]).trim();
      let v = raw;
      if (!raw) { if (f.required) throw bad(f.label + ' is required'); await db.query('DELETE FROM student_field_values WHERE student_id = ? AND field_id = ?', [s.id, f.id]); continue; }
      if (f.kind === 'number') { if (!Number.isFinite(Number(raw))) throw bad(f.label + ' must be a number'); v = String(Number(raw)); }
      else if (f.kind === 'date') v = date(raw, f.label);
      else if (f.kind === 'choice') { if (!f.choices.split('|').includes(raw)) throw bad(f.label + ' has an invalid choice'); }
      else if (raw.length > 300) throw bad(f.label + ' is too long');
      await db.query('INSERT INTO student_field_values(student_id,field_id,value) VALUES (?,?,?) ON CONFLICT(student_id, field_id) DO UPDATE SET value = excluded.value', [s.id, f.id, v]);
    }
    await audit(user, 'student_fields', 'student', s.id, '', s.branch_id);
    return { ok: true };
  });

  // Behaviour history: praise, concerns and incidents with points. Parents see what is marked visible.
  route('GET', '/students/:id/behaviour', 'auth', async ({ user, params }) => {
    needRole(user, ['super_admin', 'branch_admin', 'principal', 'executive', 'teacher', 'parent', 'student']);
    const s = await studentFor(user, ID(params.id));
    const parentView = user.role === 'parent' || user.role === 'student';
    const rows = await all('SELECT n.id, n.kind, n.points, n.title, n.details, n.action_taken, n.happened_on, n.visible_to_parent, u.name AS by_name FROM behaviour_notes n LEFT JOIN users u ON u.id = n.recorded_by WHERE n.student_id = ?' + (parentView ? ' AND n.visible_to_parent = 1' : '') + ' ORDER BY n.happened_on DESC, n.id DESC LIMIT 200', [s.id]);
    return { notes: rows, total_points: rows.reduce((a, r) => a + r.points, 0), counts: { praise: rows.filter((r) => r.kind === 'praise').length, concern: rows.filter((r) => r.kind === 'concern').length, incident: rows.filter((r) => r.kind === 'incident').length } };
  });
  route('POST', '/students/:id/behaviour', 'attendance:write', async ({ user, params, body }) => {
    const s = await studentFor(user, ID(params.id));
    const kind = oneOf(body.kind, ['praise', 'concern', 'incident'], 'type');
    const pts = int(body.points === undefined || body.points === '' ? (kind === 'praise' ? 1 : kind === 'concern' ? -1 : -3) : body.points, 'points', { min: -20, max: 20 });
    if (kind === 'praise' && pts < 0) throw bad('Praise cannot have negative points');
    if (kind !== 'praise' && pts > 0) throw bad('A concern or incident cannot have positive points');
    const title = str(body.title, 'title', { required: true, max: 120 }), details = str(body.details, 'details', { max: 1000 }), action = str(body.action_taken, 'action taken', { max: 300 });
    const on = body.happened_on ? date(body.happened_on, 'date') : todayUtc();
    if (on > todayUtc()) throw bad('The date cannot be in the future');
    const vis = body.visible_to_parent === false || body.visible_to_parent === 0 ? 0 : 1;
    await db.query('INSERT INTO behaviour_notes(branch_id,student_id,kind,points,title,details,action_taken,happened_on,visible_to_parent,recorded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [s.branch_id, s.id, kind, pts, title, details, action, on, vis, user.id, nowIso()]);
    if (vis && kind !== 'praise') {
      for (const g of await all('SELECT g.user_id FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? AND g.user_id IS NOT NULL', [s.id])) await notify(g.user_id, s.branch_id, 'behaviour', 'Behaviour note: ' + s.full_name, title);
    }
    if (vis && kind === 'praise') {
      for (const g of await all('SELECT g.user_id FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? AND g.user_id IS NOT NULL', [s.id])) await notify(g.user_id, s.branch_id, 'behaviour', 'Good news: ' + s.full_name, title);
    }
    await audit(user, 'behaviour_note', 'student', s.id, kind, s.branch_id);
    return { ok: true };
  });
  route('DELETE', '/behaviour/:id', 'students:write', async ({ user, params }) => {
    needRole(user, ADMIN);
    const n = await one('SELECT * FROM behaviour_notes WHERE id = ?', [ID(params.id)]);
    if (!n) throw new HttpError(404, 'Note not found');
    sameBranch(user, n.branch_id);
    await db.query('DELETE FROM behaviour_notes WHERE id = ?', [n.id]);
    await audit(user, 'delete_behaviour', 'student', n.student_id, '', n.branch_id);
    return { ok: true };
  });
}
module.exports = { schema, mount };
