'use strict';
// Teacher portal: weekly lesson plans with review, and one grading queue.
const schema = [
  `CREATE TABLE IF NOT EXISTS lesson_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), class_id INTEGER NOT NULL REFERENCES classes(id), subject_id INTEGER NOT NULL REFERENCES subjects(id),
    teacher_id INTEGER NOT NULL REFERENCES users(id), week_of TEXT NOT NULL, topic TEXT NOT NULL, objectives TEXT NOT NULL DEFAULT '', activities TEXT NOT NULL DEFAULT '', resources TEXT NOT NULL DEFAULT '',
    homework_note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','returned')), review_note TEXT NOT NULL DEFAULT '',
    reviewed_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (class_id, subject_id, teacher_id, week_of))`,
  `CREATE INDEX IF NOT EXISTS plan_week ON lesson_plans(branch_id, week_of)`
];

function mount(c) {
  const { db, route, one, all, ID, str, oneOf, bad, HttpError, nowIso, notify, audit, branchOf, sameBranch, date, classFor, mayTeach } = c;
  const REVIEW = ['super_admin', 'branch_admin', 'principal'];
  const weekStart = (d) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return x.toISOString().slice(0, 10); }; // week starts on Sunday

  route('GET', '/lesson-plans', 'academics:read', async ({ user, query }) => {
    const b = branchOf(user, query), args = [b, b];
    let extra = '';
    if (user.role === 'teacher') { extra += ' AND p.teacher_id = ?'; args.push(user.id); }
    else if (!REVIEW.includes(user.role) && user.role !== 'executive') throw new HttpError(403, 'Not allowed');
    if (query.week) { extra += ' AND p.week_of = ?'; args.push(weekStart(date(query.week, 'week'))); }
    if (query.status) { extra += ' AND p.status = ?'; args.push(oneOf(query.status, ['draft', 'submitted', 'approved', 'returned'], 'status')); }
    return { plans: await all('SELECT p.*, c.name AS class_name, g.name AS grade_name, s.name AS subject_name, u.name AS teacher_name FROM lesson_plans p JOIN classes c ON c.id = p.class_id JOIN grade_levels g ON g.id = c.grade_id JOIN subjects s ON s.id = p.subject_id JOIN users u ON u.id = p.teacher_id WHERE (? IS NULL OR p.branch_id = ?)' + extra + ' ORDER BY p.week_of DESC, p.id DESC LIMIT 200', args) };
  });
  route('POST', '/lesson-plans', 'academics:read', async ({ user, body }) => {
    if (user.role !== 'teacher') throw new HttpError(403, 'Only teachers write lesson plans');
    const cl = await classFor(user, ID(body.class_id, 'class')), sid = ID(body.subject_id, 'subject');
    if (!(await mayTeach(user, cl.id, sid))) throw new HttpError(403, 'You do not teach this subject in this class');
    const week = weekStart(date(body.week_of, 'week')), now = nowIso();
    const f = { topic: str(body.topic, 'topic', { required: true, max: 150 }), objectives: str(body.objectives, 'objectives', { max: 1000 }), activities: str(body.activities, 'activities', { max: 1500 }), resources: str(body.resources, 'resources', { max: 500 }), homework_note: str(body.homework_note, 'homework', { max: 500 }) };
    try {
      const r = await db.query('INSERT INTO lesson_plans(branch_id,class_id,subject_id,teacher_id,week_of,topic,objectives,activities,resources,homework_note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', [cl.branch_id, cl.id, sid, user.id, week, f.topic, f.objectives, f.activities, f.resources, f.homework_note, now, now]);
      return { id: r.lastId, week_of: week };
    } catch (e) { if (e.unique) throw new HttpError(409, 'You already have a plan for this class and subject that week'); throw e; }
  });
  async function planFor(user, id) {
    const p = await one('SELECT * FROM lesson_plans WHERE id = ?', [id]);
    if (!p) throw new HttpError(404, 'Plan not found');
    sameBranch(user, p.branch_id);
    if (user.role === 'teacher' && p.teacher_id !== user.id) throw new HttpError(404, 'Plan not found');
    return p;
  }
  route('PUT', '/lesson-plans/:id', 'academics:read', async ({ user, params, body }) => {
    if (user.role !== 'teacher') throw new HttpError(403, 'Only the teacher edits the plan');
    const p = await planFor(user, ID(params.id));
    if (p.status === 'submitted' || p.status === 'approved') throw new HttpError(409, 'This plan is ' + p.status + '. Ask for it to be returned to edit.');
    const f = { topic: str(body.topic === undefined ? p.topic : body.topic, 'topic', { required: true, max: 150 }), objectives: str(body.objectives === undefined ? p.objectives : body.objectives, 'objectives', { max: 1000 }), activities: str(body.activities === undefined ? p.activities : body.activities, 'activities', { max: 1500 }), resources: str(body.resources === undefined ? p.resources : body.resources, 'resources', { max: 500 }), homework_note: str(body.homework_note === undefined ? p.homework_note : body.homework_note, 'homework', { max: 500 }) };
    await db.query("UPDATE lesson_plans SET topic = ?, objectives = ?, activities = ?, resources = ?, homework_note = ?, status = 'draft', updated_at = ? WHERE id = ?", [f.topic, f.objectives, f.activities, f.resources, f.homework_note, nowIso(), p.id]);
    return { ok: true };
  });
  route('POST', '/lesson-plans/:id/submit', 'academics:read', async ({ user, params }) => {
    if (user.role !== 'teacher') throw new HttpError(403, 'Only the teacher submits');
    const p = await planFor(user, ID(params.id));
    const r = await db.query("UPDATE lesson_plans SET status = 'submitted', updated_at = ? WHERE id = ? AND status IN ('draft','returned')", [nowIso(), p.id]);
    if (!r.changes) throw new HttpError(409, 'Already submitted');
    for (const a of await all("SELECT id FROM users WHERE role IN ('branch_admin','principal') AND branch_id = ? AND active = 1", [p.branch_id])) await notify(a.id, p.branch_id, 'plan', 'Lesson plan to review', p.topic);
    return { ok: true };
  });
  route('POST', '/lesson-plans/:id/review', 'academics:read', async ({ user, params, body }) => {
    if (!REVIEW.includes(user.role)) throw new HttpError(403, 'Only the principal or an administrator can review');
    const p = await planFor(user, ID(params.id));
    const dec = oneOf(body.decision, ['approved', 'returned'], 'decision'), note = str(body.note, 'note', { max: 400 });
    if (dec === 'returned' && !note) throw bad('Say what to change');
    const r = await db.query("UPDATE lesson_plans SET status = ?, review_note = ?, reviewed_by = ?, updated_at = ? WHERE id = ? AND status = 'submitted'", [dec, note, user.id, nowIso(), p.id]);
    if (!r.changes) throw new HttpError(409, 'This plan is not waiting for review');
    await notify(p.teacher_id, p.branch_id, 'plan', 'Lesson plan ' + dec, note || p.topic);
    await audit(user, 'review_plan', 'lesson_plan', p.id, dec, p.branch_id);
    return { ok: true };
  });
  route('DELETE', '/lesson-plans/:id', 'academics:read', async ({ user, params }) => {
    const p = await planFor(user, ID(params.id));
    if (user.role !== 'teacher' || p.status === 'approved') throw new HttpError(409, 'Only a teacher can delete a plan that is not approved');
    await db.query('DELETE FROM lesson_plans WHERE id = ?', [p.id]);
    return { ok: true };
  });

  // One list of everything waiting to be marked: homework hand-ins and written quiz answers.
  route('GET', '/teacher/queue', 'homework:write', async ({ user, query }) => {
    const b = branchOf(user, query), mineOnly = user.role === 'teacher';
    const scope = mineOnly ? ' AND EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.class_id = CLS AND cs.subject_id = SUBJ AND cs.teacher_id = ' + Number(user.id) + ')' : '';
    const hw = await all("SELECT h.id AS homework_id, h.title, h.due_on, COALESCE(hx.max_score, 10) AS max_score, c.name AS class_name, sb.name AS subject_name, s.id AS student_id, s.full_name, u.submitted_at, u.late FROM hw_submissions u JOIN homework h ON h.id = u.homework_id LEFT JOIN homework_ext hx ON hx.homework_id = h.id JOIN classes c ON c.id = h.class_id JOIN subjects sb ON sb.id = h.subject_id JOIN students s ON s.id = u.student_id WHERE u.graded_at = '' AND (? IS NULL OR h.branch_id = ?)" + scope.replace('CLS', 'h.class_id').replace('SUBJ', 'h.subject_id') + ' ORDER BY u.submitted_at LIMIT 200', [b, b]);
    const written = await all("SELECT a.id AS attempt_id, q.id AS quiz_id, q.title, co.title AS course_title, c.name AS class_name, s.id AS student_id, s.full_name, a.submitted_at FROM lms_attempt_ext x JOIN lms_attempts a ON a.id = x.attempt_id JOIN lms_quizzes q ON q.id = a.quiz_id JOIN courses co ON co.id = q.course_id JOIN classes c ON c.id = co.class_id JOIN students s ON s.id = a.student_id WHERE x.pending = 1 AND (? IS NULL OR co.branch_id = ?)" + scope.replace('CLS', 'co.class_id').replace('SUBJ', 'co.subject_id') + ' ORDER BY a.submitted_at LIMIT 200', [b, b]);
    return { homework: hw, written, total: hw.length + written.length };
  });
}
module.exports = { schema, mount };
