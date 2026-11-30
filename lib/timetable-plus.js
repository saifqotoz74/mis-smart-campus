'use strict';
// Timetable extras: periods per week, automatic generation, rooms, teacher absence with substitute assignment.
const schema = [
  `CREATE TABLE IF NOT EXISTS class_load (
    class_id INTEGER NOT NULL REFERENCES classes(id), subject_id INTEGER NOT NULL REFERENCES subjects(id), periods INTEGER NOT NULL CHECK (periods BETWEEN 1 AND 10), PRIMARY KEY (class_id, subject_id))`,
  `CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), name TEXT NOT NULL COLLATE NOCASE, capacity INTEGER NOT NULL DEFAULT 30 CHECK (capacity BETWEEN 1 AND 500),
    kind TEXT NOT NULL DEFAULT 'classroom' CHECK (kind IN ('classroom','lab','hall','gym','other')), UNIQUE (branch_id, name))`,
  `CREATE TABLE IF NOT EXISTS teacher_absences (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), teacher_id INTEGER NOT NULL REFERENCES users(id), on_date TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, UNIQUE (teacher_id, on_date))`,
  `CREATE TABLE IF NOT EXISTS substitutions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), absence_id INTEGER NOT NULL REFERENCES teacher_absences(id), slot_id INTEGER NOT NULL REFERENCES timetable_slots(id),
    on_date TEXT NOT NULL, substitute_id INTEGER REFERENCES users(id), created_at TEXT NOT NULL, UNIQUE (slot_id, on_date))`,
  `CREATE INDEX IF NOT EXISTS sub_date ON substitutions(branch_id, on_date)`,
  `CREATE INDEX IF NOT EXISTS sub_user ON substitutions(substitute_id, on_date)`
];

function mount(c) {
  const { db, route, one, all, count, ID, str, int, oneOf, bad, HttpError, nowIso, notify, audit, classFor, sameBranch, branchOf, date } = c;
  const weekday = (d) => new Date(d + 'T00:00:00Z').getUTCDay();

  // ----- rooms -----
  route('GET', '/rooms', 'timetable:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    const rooms = await all('SELECT * FROM rooms WHERE (? IS NULL OR branch_id = ?) ORDER BY name', [b, b]);
    for (const r of rooms) { r.periods_used = await count('SELECT COUNT(*) AS n FROM timetable_slots WHERE branch_id = ? AND room = ? COLLATE NOCASE', [r.branch_id, r.name]); r.usage_pct = Math.round((r.periods_used / 40) * 100); }
    return { rooms, note: 'Usage counts weekly periods out of 40 (5 days, 8 periods).' };
  });
  route('POST', '/rooms', 'timetable:write', async ({ user, body }) => {
    const b = branchOf(user, body, true);
    try {
      const r = await db.query('INSERT INTO rooms(branch_id,name,capacity,kind) VALUES (?,?,?,?)', [b, str(body.name, 'name', { required: true, max: 20 }), int(body.capacity === undefined || body.capacity === '' ? 30 : body.capacity, 'capacity', { min: 1, max: 500 }), oneOf(body.kind || 'classroom', ['classroom', 'lab', 'hall', 'gym', 'other'], 'kind')]);
      await audit(user, 'create', 'room', r.lastId, body.name, b);
      return { id: r.lastId };
    } catch (e) { if (e.unique) throw new HttpError(409, 'A room with that name exists'); throw e; }
  });
  route('DELETE', '/rooms/:id', 'timetable:write', async ({ user, params }) => {
    const r = await one('SELECT * FROM rooms WHERE id = ?', [ID(params.id)]);
    if (!r) throw new HttpError(404, 'Room not found');
    sameBranch(user, r.branch_id);
    if (await count('SELECT COUNT(*) AS n FROM timetable_slots WHERE branch_id = ? AND room = ? COLLATE NOCASE', [r.branch_id, r.name])) throw new HttpError(409, 'The timetable still uses this room');
    await db.query('DELETE FROM rooms WHERE id = ?', [r.id]);
    return { ok: true };
  });

  // ----- periods per week and automatic generation -----
  route('GET', '/classes/:id/load', 'timetable:read', async ({ user, params }) => {
    const cl = await classFor(user, ID(params.id));
    return { subjects: await all('SELECT cs.subject_id, s.name, cs.teacher_id, u.name AS teacher_name, COALESCE(l.periods, 0) AS periods FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id LEFT JOIN users u ON u.id = cs.teacher_id LEFT JOIN class_load l ON l.class_id = cs.class_id AND l.subject_id = cs.subject_id WHERE cs.class_id = ? ORDER BY s.name', [cl.id]), total: await count('SELECT COALESCE(SUM(periods),0) AS n FROM class_load WHERE class_id = ?', [cl.id]) };
  });
  route('PUT', '/classes/:id/load', 'timetable:write', async ({ user, params, body }) => {
    const cl = await classFor(user, ID(params.id));
    if (!Array.isArray(body.loads)) throw bad('loads must be a list');
    let total = 0;
    const rows = body.loads.map((x) => ({ subject_id: ID(x.subject_id, 'subject'), periods: int(x.periods === '' || x.periods === undefined ? 0 : x.periods, 'periods', { min: 0, max: 10 }) }));
    for (const r of rows) { total += r.periods; if (!(await one('SELECT 1 AS ok FROM class_subjects WHERE class_id = ? AND subject_id = ?', [cl.id, r.subject_id]))) throw bad('A subject is not taught in this class'); }
    if (total > 40) throw bad('A week has 40 periods (5 days of 8). You asked for ' + total + '.');
    for (const r of rows) {
      if (r.periods === 0) await db.query('DELETE FROM class_load WHERE class_id = ? AND subject_id = ?', [cl.id, r.subject_id]);
      else await db.query('INSERT INTO class_load(class_id,subject_id,periods) VALUES (?,?,?) ON CONFLICT(class_id,subject_id) DO UPDATE SET periods = excluded.periods', [cl.id, r.subject_id, r.periods]);
    }
    await audit(user, 'class_load', 'class', cl.id, total + ' periods', cl.branch_id);
    return { total };
  });
  route('POST', '/classes/:id/timetable/generate', 'timetable:write', async ({ user, params, body }) => {
    const cl = await classFor(user, ID(params.id));
    const days = int(body.days === undefined ? 5 : body.days, 'days', { min: 1, max: 7 }), per = int(body.periods === undefined ? 8 : body.periods, 'periods', { min: 1, max: 10 });
    const loads = await all('SELECT l.subject_id, l.periods, cs.teacher_id, s.name FROM class_load l JOIN class_subjects cs ON cs.class_id = l.class_id AND cs.subject_id = l.subject_id JOIN subjects s ON s.id = l.subject_id WHERE l.class_id = ?', [cl.id]);
    if (!loads.length) throw bad('Set the periods per week for each subject first');
    const taken = new Set((await all('SELECT weekday, period FROM timetable_slots WHERE class_id = ?', [cl.id])).map((r) => r.weekday + ':' + r.period));
    const mine = new Map(); // subject -> periods already placed
    for (const r of await all('SELECT subject_id, COUNT(*) AS n FROM timetable_slots WHERE class_id = ? GROUP BY subject_id', [cl.id])) mine.set(r.subject_id, r.n);
    const busy = new Set();
    const tIds = [...new Set(loads.map((l) => l.teacher_id).filter(Boolean))];
    if (tIds.length) for (const r of await all(`SELECT teacher_id, weekday, period FROM timetable_slots WHERE teacher_id IN (${tIds.map(() => '?').join(',')})`, tIds)) busy.add(r.teacher_id + ':' + r.weekday + ':' + r.period);
    const perDay = new Map(); // subject:day -> count
    for (const r of await all('SELECT subject_id, weekday, COUNT(*) AS n FROM timetable_slots WHERE class_id = ? GROUP BY subject_id, weekday', [cl.id])) perDay.set(r.subject_id + ':' + r.weekday, r.n);
    // hardest first: teachers with the fullest weeks, then biggest loads
    const need = loads.map((l) => ({ ...l, left: Math.max(0, l.periods - (mine.get(l.subject_id) || 0)) })).sort((a, b) => b.left - a.left);
    let placed = 0;
    for (const l of need) {
      while (l.left > 0) {
        let best = null;
        for (let d = 0; d < days; d++) for (let p = 1; p <= per; p++) {
          if (taken.has(d + ':' + p)) continue;
          if (l.teacher_id && busy.has(l.teacher_id + ':' + d + ':' + p)) continue;
          const spread = perDay.get(l.subject_id + ':' + d) || 0;
          const score = spread * 100 + p + d * 0.1; // spread over days, earlier periods first
          if (!best || score < best.score) best = { d, p, score };
        }
        if (!best) break;
        await db.query('INSERT INTO timetable_slots(branch_id,class_id,subject_id,teacher_id,weekday,period,room) VALUES (?,?,?,?,?,?,?)', [cl.branch_id, cl.id, l.subject_id, l.teacher_id, best.d, best.p, '']);
        taken.add(best.d + ':' + best.p); if (l.teacher_id) busy.add(l.teacher_id + ':' + best.d + ':' + best.p);
        perDay.set(l.subject_id + ':' + best.d, (perDay.get(l.subject_id + ':' + best.d) || 0) + 1);
        l.left--; placed++;
      }
    }
    await audit(user, 'timetable_generate', 'class', cl.id, placed + ' periods', cl.branch_id);
    return { placed, unplaced: need.filter((l) => l.left > 0).map((l) => ({ subject: l.name, missing: l.left })), note: 'Only empty cells were filled. Nothing already on the timetable was changed.' };
  });

  // ----- absences and substitutes -----
  async function freeSubstitute(branchId, onDate, slot, exclude) {
    const wd = weekday(onDate);
    const cands = await all(`SELECT u.id, u.name FROM users u WHERE u.role = 'teacher' AND u.active = 1 AND u.branch_id = ? AND u.id <> ?
      AND NOT EXISTS (SELECT 1 FROM teacher_absences a WHERE a.teacher_id = u.id AND a.on_date = ?)
      AND NOT EXISTS (SELECT 1 FROM timetable_slots t WHERE t.teacher_id = u.id AND t.weekday = ? AND t.period = ?)
      AND NOT EXISTS (SELECT 1 FROM substitutions s WHERE s.substitute_id = u.id AND s.on_date = ? AND (SELECT period FROM timetable_slots x WHERE x.id = s.slot_id) = ?)`, [branchId, exclude, onDate, wd, slot.period, onDate, slot.period]);
    const from = new Date(Date.parse(onDate + 'T00:00:00Z') - 30 * 86400e3).toISOString().slice(0, 10);
    for (const u of cands) {
      u.same_subject = (await count('SELECT COUNT(*) AS n FROM class_subjects WHERE teacher_id = ? AND subject_id = ?', [u.id, slot.subject_id])) ? 1 : 0;
      u.recent = await count('SELECT COUNT(*) AS n FROM substitutions WHERE substitute_id = ? AND on_date >= ?', [u.id, from]);
    }
    cands.sort((a, b) => b.same_subject - a.same_subject || a.recent - b.recent || a.name.localeCompare(b.name));
    return cands;
  }
  route('POST', '/timetable/absences', 'timetable:write', async ({ user, body }) => {
    const t = await one("SELECT id, name, branch_id FROM users WHERE id = ? AND role = 'teacher'", [ID(body.teacher_id, 'teacher')]);
    if (!t) throw new HttpError(404, 'Teacher not found');
    sameBranch(user, t.branch_id);
    const on = date(body.on_date, 'date');
    const r = await db.query('INSERT INTO teacher_absences(branch_id,teacher_id,on_date,reason,created_by,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(teacher_id,on_date) DO NOTHING', [t.branch_id, t.id, on, str(body.reason, 'reason', { max: 200 }), user.id, nowIso()]);
    if (!r.changes) throw new HttpError(409, 'This absence is already recorded');
    const ab = await one('SELECT id FROM teacher_absences WHERE teacher_id = ? AND on_date = ?', [t.id, on]);
    const slots = await all('SELECT * FROM timetable_slots WHERE teacher_id = ? AND weekday = ? ORDER BY period', [t.id, weekday(on)]);
    const out = [], byClass = {};
    for (const s of slots) {
      const cands = await freeSubstitute(t.branch_id, on, s, t.id);
      const sub = cands[0] || null;
      await db.query('INSERT INTO substitutions(branch_id,absence_id,slot_id,on_date,substitute_id,created_at) VALUES (?,?,?,?,?,?)', [t.branch_id, ab.id, s.id, on, sub ? sub.id : null, nowIso()]);
      if (sub) await notify(sub.id, t.branch_id, 'timetable', 'Cover requested ' + on, 'Period ' + s.period + ' (covering ' + t.name + ')');
      out.push({ period: s.period, substitute: sub ? sub.name : null });
      (byClass[s.class_id] = byClass[s.class_id] || []).push('period ' + s.period + (sub ? ' (cover: ' + sub.name + ')' : ' (cover not arranged yet)'));
    }
    // One notice per parent per class, listing the affected periods.
    for (const cid of Object.keys(byClass)) {
      const text = t.name + ' is away on ' + on + '. ' + byClass[cid].join(', ') + '.';
      const parents = await all("SELECT DISTINCT g.user_id AS uid FROM enrollments e JOIN student_guardians sg ON sg.student_id = e.student_id JOIN guardians g ON g.id = sg.guardian_id WHERE e.class_id = ? AND e.status = 'active' AND g.user_id IS NOT NULL", [Number(cid)]);
      for (const pa of parents) await notify(pa.uid, t.branch_id, 'timetable', 'Class change on ' + on, text);
    }
    await audit(user, 'absence', 'user', t.id, on, t.branch_id);
    return { id: ab.id, periods: slots.length, assigned: out.filter((x) => x.substitute).length, unfilled: out.filter((x) => !x.substitute).length, detail: out };
  });
  route('GET', '/timetable/substitutions', 'timetable:read', async ({ user, query }) => {
    const b = branchOf(user, query), on = date(query.date || new Date().toISOString().slice(0, 10), 'date');
    let extra = '', args = [];
    if (user.role === 'teacher') { extra = ' AND (s.substitute_id = ? OR a.teacher_id = ?)'; args = [user.id, user.id]; }
    const rows = await all(`SELECT s.id, s.on_date, s.substitute_id, t.period, t.room, a.teacher_id AS absent_id, au.name AS absent_name, su.name AS substitute_name, sb.name AS subject_name, cl.name AS class_name, g.name AS grade_name, a.reason
      FROM substitutions s JOIN teacher_absences a ON a.id = s.absence_id JOIN timetable_slots t ON t.id = s.slot_id JOIN users au ON au.id = a.teacher_id LEFT JOIN users su ON su.id = s.substitute_id
      JOIN subjects sb ON sb.id = t.subject_id JOIN classes cl ON cl.id = t.class_id JOIN grade_levels g ON g.id = cl.grade_id WHERE (? IS NULL OR s.branch_id = ?) AND s.on_date = ?${extra} ORDER BY t.period, cl.name`, [b, b, on, ...args]);
    return { date: on, substitutions: rows };
  });
  route('PUT', '/timetable/substitutions/:id', 'timetable:write', async ({ user, params, body }) => {
    const s = await one('SELECT s.*, t.period, t.subject_id, a.teacher_id AS absent_id FROM substitutions s JOIN timetable_slots t ON t.id = s.slot_id JOIN teacher_absences a ON a.id = s.absence_id WHERE s.id = ?', [ID(params.id)]);
    if (!s) throw new HttpError(404, 'Not found');
    sameBranch(user, s.branch_id);
    if (body.substitute_id === null || body.substitute_id === '') { await db.query('UPDATE substitutions SET substitute_id = NULL WHERE id = ?', [s.id]); return { ok: true }; }
    const sid = ID(body.substitute_id, 'substitute');
    const ok = (await freeSubstitute(s.branch_id, s.on_date, { period: s.period, subject_id: s.subject_id }, s.absent_id)).concat(s.substitute_id ? [{ id: s.substitute_id }] : []);
    if (!ok.some((x) => x.id === sid)) throw new HttpError(409, 'That teacher is not free in this period on this date');
    await db.query('UPDATE substitutions SET substitute_id = ? WHERE id = ?', [sid, s.id]);
    if (sid !== s.substitute_id) await notify(sid, s.branch_id, 'timetable', 'Cover requested ' + s.on_date, 'Period ' + s.period);
    await audit(user, 'substitute', 'substitution', s.id, '', s.branch_id);
    return { ok: true };
  });
  route('GET', '/timetable/substitutions/:id/options', 'timetable:write', async ({ user, params }) => {
    const s = await one('SELECT s.*, t.period, t.subject_id, a.teacher_id AS absent_id FROM substitutions s JOIN timetable_slots t ON t.id = s.slot_id JOIN teacher_absences a ON a.id = s.absence_id WHERE s.id = ?', [ID(params.id)]);
    if (!s) throw new HttpError(404, 'Not found');
    sameBranch(user, s.branch_id);
    return { options: (await freeSubstitute(s.branch_id, s.on_date, { period: s.period, subject_id: s.subject_id }, s.absent_id)).map((u) => ({ id: u.id, name: u.name, same_subject: !!u.same_subject, recent: u.recent })) };
  });
  route('DELETE', '/timetable/absences/:id', 'timetable:write', async ({ user, params }) => {
    const a = await one('SELECT * FROM teacher_absences WHERE id = ?', [ID(params.id)]);
    if (!a) throw new HttpError(404, 'Not found');
    sameBranch(user, a.branch_id);
    await db.query('DELETE FROM substitutions WHERE absence_id = ?', [a.id]);
    await db.query('DELETE FROM teacher_absences WHERE id = ?', [a.id]);
    await audit(user, 'cancel_absence', 'user', a.teacher_id, a.on_date, a.branch_id);
    return { ok: true };
  });
  route('GET', '/timetable/absences', 'timetable:write', async ({ user, query }) => {
    const b = branchOf(user, query), from = query.from ? date(query.from, 'from') : new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10);
    return { absences: await all('SELECT a.id, a.on_date, a.reason, u.name AS teacher_name, (SELECT COUNT(*) FROM substitutions s WHERE s.absence_id = a.id) AS periods, (SELECT COUNT(*) FROM substitutions s WHERE s.absence_id = a.id AND s.substitute_id IS NULL) AS unfilled FROM teacher_absences a JOIN users u ON u.id = a.teacher_id WHERE (? IS NULL OR a.branch_id = ?) AND a.on_date >= ? ORDER BY a.on_date DESC, u.name', [b, b, from]) };
  });
}
module.exports = { schema, mount };
