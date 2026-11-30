'use strict';
// HR: recruitment, performance reviews, training.
const schema = [
  `CREATE TABLE IF NOT EXISTS job_openings (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), title TEXT NOT NULL, department TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
    positions INTEGER NOT NULL DEFAULT 1 CHECK (positions BETWEEN 1 AND 50), status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')), created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS candidates (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), opening_id INTEGER NOT NULL REFERENCES job_openings(id),
    full_name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
    stage TEXT NOT NULL DEFAULT 'applied' CHECK (stage IN ('applied','screening','interview','offer','hired','rejected')), rating INTEGER NOT NULL DEFAULT 0 CHECK (rating BETWEEN 0 AND 5),
    employee_id INTEGER REFERENCES employees(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS cand_open ON candidates(opening_id, stage)`,
  `CREATE TABLE IF NOT EXISTS performance_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), employee_id INTEGER NOT NULL REFERENCES employees(id), period TEXT NOT NULL,
    quality INTEGER NOT NULL CHECK (quality BETWEEN 1 AND 5), teamwork INTEGER NOT NULL CHECK (teamwork BETWEEN 1 AND 5), punctuality INTEGER NOT NULL CHECK (punctuality BETWEEN 1 AND 5),
    initiative INTEGER NOT NULL CHECK (initiative BETWEEN 1 AND 5), goals TEXT NOT NULL DEFAULT '', comments TEXT NOT NULL DEFAULT '', reviewer_id INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
    UNIQUE (employee_id, period))`,
  `CREATE TABLE IF NOT EXISTS trainings (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), title TEXT NOT NULL, provider TEXT NOT NULL DEFAULT '', held_on TEXT NOT NULL, hours INTEGER NOT NULL CHECK (hours BETWEEN 1 AND 200),
    valid_months INTEGER NOT NULL DEFAULT 0 CHECK (valid_months BETWEEN 0 AND 120), created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS training_attendees (
    training_id INTEGER NOT NULL REFERENCES trainings(id), employee_id INTEGER NOT NULL REFERENCES employees(id), status TEXT NOT NULL DEFAULT 'enrolled' CHECK (status IN ('enrolled','completed','absent')),
    completed_on TEXT NOT NULL DEFAULT '', PRIMARY KEY (training_id, employee_id))`
];
const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];
const NEXT = { applied: ['screening', 'rejected'], screening: ['interview', 'rejected'], interview: ['offer', 'rejected'], offer: ['rejected'], hired: [], rejected: ['applied'] };

function mount(c) {
  const { db, route, one, all, ID, str, int, oneOf, bad, HttpError, nowIso, audit, sameBranch, branchOf, date, todayUtc, empFor, cents } = c;
  const ADMIN = ['super_admin', 'branch_admin'];
  const adminOnly = (u) => { if (!ADMIN.includes(u.role)) throw new HttpError(403, 'Only an administrator can do this'); };
  const addMonths = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
  async function openingFor(user, id) { const o = await one('SELECT * FROM job_openings WHERE id = ?', [id]); if (!o) throw new HttpError(404, 'Opening not found'); sameBranch(user, o.branch_id); return o; }
  async function candFor(user, id) { const x = await one('SELECT * FROM candidates WHERE id = ?', [id]); if (!x) throw new HttpError(404, 'Candidate not found'); sameBranch(user, x.branch_id); return x; }

  // Recruitment
  route('GET', '/openings', 'hr:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { openings: await all("SELECT o.*, (SELECT COUNT(*) FROM candidates c WHERE c.opening_id = o.id) AS candidates, (SELECT COUNT(*) FROM candidates c WHERE c.opening_id = o.id AND c.stage = 'hired') AS hired FROM job_openings o WHERE (? IS NULL OR o.branch_id = ?) ORDER BY o.status, o.id DESC LIMIT 100", [b, b]) };
  });
  route('POST', '/openings', 'hr:write', async ({ user, body }) => {
    adminOnly(user);
    const b = branchOf(user, body, true);
    await db.query('INSERT INTO job_openings(branch_id,title,department,description,positions,created_at) VALUES (?,?,?,?,?,?)', [b, str(body.title, 'title', { required: true, max: 100 }), str(body.department, 'department', { max: 60 }), str(body.description, 'description', { max: 2000 }), int(body.positions === undefined || body.positions === '' ? 1 : body.positions, 'positions', { min: 1, max: 50 }), nowIso()]);
    await audit(user, 'create_opening', 'opening', 0, body.title, b);
    return { ok: true };
  });
  route('POST', '/openings/:id/status', 'hr:write', async ({ user, params, body }) => {
    adminOnly(user);
    const o = await openingFor(user, ID(params.id));
    await db.query('UPDATE job_openings SET status = ? WHERE id = ?', [oneOf(body.status, ['open', 'closed'], 'status'), o.id]);
    return { ok: true };
  });
  route('GET', '/openings/:id/candidates', 'hr:read', async ({ user, params }) => {
    const o = await openingFor(user, ID(params.id));
    return { opening: o, candidates: await all('SELECT * FROM candidates WHERE opening_id = ? ORDER BY CASE stage WHEN \'rejected\' THEN 1 ELSE 0 END, id DESC', [o.id]), stages: STAGES };
  });
  route('POST', '/openings/:id/candidates', 'hr:write', async ({ user, params, body }) => {
    adminOnly(user);
    const o = await openingFor(user, ID(params.id));
    if (o.status !== 'open') throw new HttpError(409, 'This opening is closed');
    const name = str(body.full_name, 'name', { required: true, max: 100 }), phone = str(body.phone, 'phone', { max: 30 }), email = str(body.email, 'email', { max: 120 });
    if (!phone && !email) throw bad('Give a phone number or an email');
    if (await one('SELECT id FROM candidates WHERE opening_id = ? AND full_name = ? AND phone = ?', [o.id, name, phone])) throw new HttpError(409, 'This candidate is already on the list');
    const now = nowIso();
    await db.query('INSERT INTO candidates(branch_id,opening_id,full_name,phone,email,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', [o.branch_id, o.id, name, phone, email, str(body.note, 'note', { max: 500 }), now, now]);
    return { ok: true };
  });
  route('POST', '/candidates/:id/stage', 'hr:write', async ({ user, params, body }) => {
    adminOnly(user);
    const x = await candFor(user, ID(params.id));
    const to = oneOf(body.stage, STAGES, 'stage');
    if (!NEXT[x.stage].includes(to)) throw new HttpError(409, 'Cannot move from ' + x.stage + ' to ' + to);
    const rating = body.rating === undefined || body.rating === '' ? x.rating : int(body.rating, 'rating', { min: 0, max: 5 });
    await db.query('UPDATE candidates SET stage = ?, rating = ?, note = ?, updated_at = ? WHERE id = ?', [to, rating, body.note === undefined ? x.note : str(body.note, 'note', { max: 500 }), nowIso(), x.id]);
    await audit(user, 'candidate_' + to, 'candidate', x.id, x.full_name, x.branch_id);
    return { ok: true };
  });
  // Hiring turns an accepted offer into an employee record.
  route('POST', '/candidates/:id/hire', 'hr:write', async ({ user, params, body }) => {
    adminOnly(user);
    const x = await candFor(user, ID(params.id));
    if (x.stage !== 'offer') throw new HttpError(409, 'Only a candidate at the offer stage can be hired');
    const o = await one('SELECT * FROM job_openings WHERE id = ?', [x.opening_id]);
    const sal = cents(body.base_salary, 'Salary'); if (sal <= 0) throw bad('Salary must be above zero');
    const hired = await one("SELECT COUNT(*) AS n FROM candidates WHERE opening_id = ? AND stage = 'hired'", [o.id]);
    if (hired.n >= o.positions) throw new HttpError(409, 'All positions for this opening are filled');
    const r = await db.query('INSERT INTO employees(branch_id,user_id,full_name,job_title,department,hired_on,base_salary_cents,national_id,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', [x.branch_id, null, x.full_name, o.title, o.department, date(body.hired_on || todayUtc(), 'start date'), sal, '', 'active', nowIso()]);
    await db.query("UPDATE candidates SET stage = 'hired', employee_id = ?, updated_at = ? WHERE id = ?", [r.lastId, nowIso(), x.id]);
    if (hired.n + 1 >= o.positions) await db.query("UPDATE job_openings SET status = 'closed' WHERE id = ?", [o.id]);
    await audit(user, 'hire', 'employee', r.lastId, x.full_name, x.branch_id);
    return { ok: true, employee_id: r.lastId };
  });

  // Performance reviews: one per employee per period, scored 1 to 5 on four points.
  route('GET', '/employees/:id/reviews', 'hr:read', async ({ user, params }) => {
    const e = await empFor(user, ID(params.id));
    const rows = await all('SELECT r.*, u.name AS reviewer FROM performance_reviews r LEFT JOIN users u ON u.id = r.reviewer_id WHERE r.employee_id = ? ORDER BY r.period DESC', [e.id]);
    return { reviews: rows.map((r) => ({ ...r, average: Math.round((r.quality + r.teamwork + r.punctuality + r.initiative) * 25) / 100 })) };
  });
  route('POST', '/employees/:id/reviews', 'hr:write', async ({ user, params, body }) => {
    adminOnly(user);
    const e = await empFor(user, ID(params.id));
    const period = str(body.period, 'period', { required: true, max: 20 });
    if (!/^\d{4}(-(Q[1-4]|H[12]))?$/.test(period)) throw bad('Period looks like 2026, 2026-Q1 or 2026-H2');
    const sc = (k, l) => int(body[k], l, { min: 1, max: 5 });
    try {
      await db.query('INSERT INTO performance_reviews(branch_id,employee_id,period,quality,teamwork,punctuality,initiative,goals,comments,reviewer_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [e.branch_id, e.id, period, sc('quality', 'quality'), sc('teamwork', 'teamwork'), sc('punctuality', 'punctuality'), sc('initiative', 'initiative'), str(body.goals, 'goals', { max: 1000 }), str(body.comments, 'comments', { max: 1000 }), user.id, nowIso()]);
    } catch (x) { if (x.unique) throw new HttpError(409, 'This employee already has a review for ' + period); throw x; }
    await audit(user, 'review', 'employee', e.id, period, e.branch_id);
    return { ok: true };
  });
  route('GET', '/hr/reviews-summary', 'hr:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { employees: await all("SELECT e.id, e.full_name, e.job_title, COUNT(r.id) AS reviews, ROUND(AVG((r.quality + r.teamwork + r.punctuality + r.initiative) / 4.0), 2) AS average, MAX(r.period) AS latest FROM employees e LEFT JOIN performance_reviews r ON r.employee_id = e.id WHERE e.status = 'active' AND (? IS NULL OR e.branch_id = ?) GROUP BY e.id ORDER BY e.full_name", [b, b]) };
  });

  // Training: sessions, attendees, completion, and certificates that expire.
  route('GET', '/trainings', 'hr:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { trainings: await all("SELECT t.*, (SELECT COUNT(*) FROM training_attendees a WHERE a.training_id = t.id) AS attendees, (SELECT COUNT(*) FROM training_attendees a WHERE a.training_id = t.id AND a.status = 'completed') AS completed FROM trainings t WHERE (? IS NULL OR t.branch_id = ?) ORDER BY t.held_on DESC LIMIT 100", [b, b]) };
  });
  route('POST', '/trainings', 'hr:write', async ({ user, body }) => {
    adminOnly(user);
    const b = branchOf(user, body, true);
    await db.query('INSERT INTO trainings(branch_id,title,provider,held_on,hours,valid_months,created_at) VALUES (?,?,?,?,?,?,?)', [b, str(body.title, 'title', { required: true, max: 120 }), str(body.provider, 'provider', { max: 100 }), date(body.held_on, 'date'), int(body.hours, 'hours', { min: 1, max: 200 }), int(body.valid_months === undefined || body.valid_months === '' ? 0 : body.valid_months, 'valid months', { min: 0, max: 120 }), nowIso()]);
    await audit(user, 'create_training', 'training', 0, body.title, b);
    return { ok: true };
  });
  async function trainingFor(user, id) { const t = await one('SELECT * FROM trainings WHERE id = ?', [id]); if (!t) throw new HttpError(404, 'Training not found'); sameBranch(user, t.branch_id); return t; }
  route('GET', '/trainings/:id', 'hr:read', async ({ user, params }) => {
    const t = await trainingFor(user, ID(params.id));
    return { training: t, attendees: await all('SELECT a.*, e.full_name, e.job_title FROM training_attendees a JOIN employees e ON e.id = a.employee_id WHERE a.training_id = ? ORDER BY e.full_name', [t.id]) };
  });
  route('POST', '/trainings/:id/attendees', 'hr:write', async ({ user, params, body }) => {
    adminOnly(user);
    const t = await trainingFor(user, ID(params.id));
    const ids = (Array.isArray(body.employee_ids) ? body.employee_ids : [body.employee_id]).map((x) => ID(x, 'employee'));
    if (!ids.length || ids.length > 200) throw bad('Choose employees');
    let added = 0;
    for (const id of ids) {
      const e = await empFor(user, id);
      if (e.branch_id !== t.branch_id) throw bad('Employee is in another branch');
      if (e.status !== 'active') continue;
      const r = await db.query('INSERT OR IGNORE INTO training_attendees(training_id,employee_id) VALUES (?,?)', [t.id, e.id]);
      added += r.changes ? 1 : 0;
    }
    return { ok: true, added };
  });
  route('POST', '/trainings/:id/attendees/:eid', 'hr:write', async ({ user, params, body }) => {
    adminOnly(user);
    const t = await trainingFor(user, ID(params.id));
    const st = oneOf(body.status, ['enrolled', 'completed', 'absent'], 'status');
    const r = await db.query('UPDATE training_attendees SET status = ?, completed_on = ? WHERE training_id = ? AND employee_id = ?', [st, st === 'completed' ? (body.completed_on ? date(body.completed_on, 'completion date') : t.held_on) : '', t.id, ID(params.eid, 'employee')]);
    if (!r.changes) throw new HttpError(404, 'Not on this training');
    return { ok: true };
  });
  route('GET', '/employees/:id/trainings', 'hr:read', async ({ user, params }) => {
    const e = await empFor(user, ID(params.id));
    const rows = await all('SELECT t.id, t.title, t.provider, t.held_on, t.hours, t.valid_months, a.status, a.completed_on FROM training_attendees a JOIN trainings t ON t.id = a.training_id WHERE a.employee_id = ? ORDER BY t.held_on DESC', [e.id]);
    const today = todayUtc();
    return { trainings: rows.map((r) => { const exp = r.status === 'completed' && r.valid_months ? addMonths(r.completed_on, r.valid_months) : ''; return { ...r, expires_on: exp, expired: !!exp && exp < today }; }), total_hours: rows.filter((r) => r.status === 'completed').reduce((a, r) => a + r.hours, 0) };
  });
  // Certificates that expired or expire within 60 days.
  route('GET', '/hr/training-expiry', 'hr:read', async ({ user, query }) => {
    const b = branchOf(user, query), today = todayUtc(), soon = addMonths(today, 2);
    const rows = await all("SELECT e.id AS employee_id, e.full_name, t.title, a.completed_on, t.valid_months FROM training_attendees a JOIN trainings t ON t.id = a.training_id JOIN employees e ON e.id = a.employee_id WHERE a.status = 'completed' AND t.valid_months > 0 AND e.status = 'active' AND (? IS NULL OR e.branch_id = ?)", [b, b]);
    return { expiring: rows.map((r) => ({ ...r, expires_on: addMonths(r.completed_on, r.valid_months) })).filter((r) => r.expires_on <= soon).map((r) => ({ ...r, expired: r.expires_on < today })).sort((a, b2) => a.expires_on.localeCompare(b2.expires_on)) };
  });
}
module.exports = { schema, mount };
