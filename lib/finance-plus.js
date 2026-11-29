'use strict';
// Fees: installment plans, scholarships and discounts, reminders.
const schema = [
  `CREATE TABLE IF NOT EXISTS invoice_installments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id INTEGER NOT NULL REFERENCES invoices(id), seq INTEGER NOT NULL, due_on TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), UNIQUE (invoice_id, seq))`,
  `CREATE TABLE IF NOT EXISTS installment_notices (installment_id INTEGER NOT NULL REFERENCES invoice_installments(id), kind TEXT NOT NULL CHECK (kind IN ('soon','overdue')), sent_at TEXT NOT NULL, PRIMARY KEY (installment_id, kind))`,
  `CREATE TABLE IF NOT EXISTS scholarships (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), name TEXT NOT NULL COLLATE NOCASE, kind TEXT NOT NULL CHECK (kind IN ('percent','fixed')),
    value INTEGER NOT NULL CHECK (value > 0), active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)), UNIQUE (branch_id, name))`,
  `CREATE TABLE IF NOT EXISTS student_scholarships (
    student_id INTEGER NOT NULL REFERENCES students(id), scholarship_id INTEGER NOT NULL REFERENCES scholarships(id), note TEXT NOT NULL DEFAULT '', granted_by INTEGER REFERENCES users(id), granted_at TEXT NOT NULL, PRIMARY KEY (student_id, scholarship_id))`
];

function mount(c) {
  const { db, route, one, all, count, ID, str, int, oneOf, bad, HttpError, nowIso, notify, audit, sameBranch, branchOf, date, todayUtc, money, guardianChildIds } = c;
  const ADMIN = ['super_admin', 'branch_admin'];
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);

  // Installments are a schedule over the amount payable. Payments are applied to them oldest first.
  function schedule(rows, paid, today) {
    let left = paid;
    return rows.map((r) => { const p = Math.min(left, r.amount_cents); left -= p; const bal = r.amount_cents - p; return { ...r, paid_cents: p, balance_cents: bal, state: bal === 0 ? 'paid' : r.due_on < today ? 'overdue' : p > 0 ? 'partial' : 'open' }; });
  }
  async function invoiceFor(user, id) {
    const i = await one('SELECT * FROM invoices WHERE id = ?', [id]);
    if (!i) throw new HttpError(404, 'Invoice not found');
    sameBranch(user, i.branch_id);
    return i;
  }
  route('GET', '/invoices/:id/installments', 'finance:read', async ({ user, params }) => {
    const i = await invoiceFor(user, ID(params.id));
    const rows = await all('SELECT * FROM invoice_installments WHERE invoice_id = ? ORDER BY seq', [i.id]);
    return { installments: schedule(rows, i.paid_cents, todayUtc()), payable_cents: i.amount_cents - i.discount_cents, paid_cents: i.paid_cents };
  });
  route('POST', '/invoices/:id/installments', 'finance:write', async ({ user, params, body }) => {
    const i = await invoiceFor(user, ID(params.id));
    if (await count('SELECT COUNT(*) AS n FROM invoice_installments WHERE invoice_id = ?', [i.id])) throw new HttpError(409, 'This invoice already has an installment plan. Remove it first.');
    const n = int(body.count, 'number of installments', { min: 2, max: 12 }), gap = int(body.interval_days === undefined || body.interval_days === '' ? 30 : body.interval_days, 'days between installments', { min: 7, max: 120 });
    const first = date(body.first_due, 'first due date');
    const payable = i.amount_cents - i.discount_cents;
    if (payable <= 0 || i.paid_cents >= payable) throw new HttpError(409, 'Nothing left to split');
    if (first < todayUtc()) throw bad('The first due date cannot be in the past');
    if (payable < n) throw bad('Too many installments for this amount');
    const base = Math.floor(payable / n);
    for (let k = 0; k < n; k++) {
      const amt = k === n - 1 ? payable - base * (n - 1) : base;
      await db.query('INSERT INTO invoice_installments(invoice_id,seq,due_on,amount_cents) VALUES (?,?,?,?)', [i.id, k + 1, addDays(first, gap * k), amt]);
    }
    await audit(user, 'installments', 'invoice', i.id, n + ' parts', i.branch_id);
    return { ok: true, installments: n };
  });
  route('DELETE', '/invoices/:id/installments', 'finance:write', async ({ user, params }) => {
    const i = await invoiceFor(user, ID(params.id));
    await db.query('DELETE FROM installment_notices WHERE installment_id IN (SELECT id FROM invoice_installments WHERE invoice_id = ?)', [i.id]);
    await db.query('DELETE FROM invoice_installments WHERE invoice_id = ?', [i.id]);
    await audit(user, 'remove_installments', 'invoice', i.id, '', i.branch_id);
    return { ok: true };
  });
  // Money position that respects installments: what is due now is the unpaid part of installments already due.
  route('GET', '/finance/installments', 'finance:read', async ({ user, query }) => {
    const b = branchOf(user, query), today = todayUtc(), soon = addDays(today, 7);
    const invs = await all('SELECT i.id, i.paid_cents, i.student_id, s.full_name FROM invoices i JOIN students s ON s.id = i.student_id WHERE (? IS NULL OR i.branch_id = ?) AND EXISTS (SELECT 1 FROM invoice_installments x WHERE x.invoice_id = i.id)', [b, b]);
    let overdue = 0, dueSoon = 0, plans = 0; const late = [];
    for (const i of invs) {
      plans++;
      const sch = schedule(await all('SELECT * FROM invoice_installments WHERE invoice_id = ? ORDER BY seq', [i.id]), i.paid_cents, today);
      for (const r of sch) {
        if (r.state === 'overdue') { overdue += r.balance_cents; late.push({ invoice_id: i.id, student: i.full_name, seq: r.seq, due_on: r.due_on, balance_cents: r.balance_cents }); }
        else if (r.state !== 'paid' && r.due_on <= soon) dueSoon += r.balance_cents;
      }
    }
    return { plans, overdue_cents: overdue, due_within_7_days_cents: dueSoon, late: late.slice(0, 50) };
  });
  async function remind() {
    const today = todayUtc(), soon = addDays(today, 3); let sent = 0;
    const invs = await all('SELECT i.id, i.paid_cents, i.branch_id, i.student_id, s.full_name FROM invoices i JOIN students s ON s.id = i.student_id WHERE EXISTS (SELECT 1 FROM invoice_installments x WHERE x.invoice_id = i.id)');
    for (const i of invs) {
      const sch = schedule(await all('SELECT * FROM invoice_installments WHERE invoice_id = ? ORDER BY seq', [i.id]), i.paid_cents, today);
      for (const r of sch) {
        const kind = r.state === 'overdue' ? 'overdue' : r.state !== 'paid' && r.due_on <= soon ? 'soon' : null;
        if (!kind) continue;
        const ins = await db.query('INSERT INTO installment_notices(installment_id,kind,sent_at) VALUES (?,?,?) ON CONFLICT DO NOTHING', [r.id, kind, nowIso()]);
        if (!ins.changes) continue;
        const gs = await all('SELECT DISTINCT g.user_id FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? AND g.user_id IS NOT NULL', [i.student_id]);
        for (const g of gs) { await notify(g.user_id, i.branch_id, 'fees', kind === 'overdue' ? 'Fee installment overdue: ' + i.full_name : 'Fee installment due ' + r.due_on + ': ' + i.full_name, money(r.balance_cents)); sent++; }
      }
    }
    return sent;
  }
  route('GET', '/cron/installments', null, async () => ({ reminded: await remind() }));

  // ----- scholarships -----
  route('GET', '/scholarships', 'finance:read', async ({ user, query }) => {
    const b = branchOf(user, query);
    return { scholarships: await all('SELECT s.*, (SELECT COUNT(*) FROM student_scholarships x WHERE x.scholarship_id = s.id) AS holders FROM scholarships s WHERE (? IS NULL OR s.branch_id = ?) ORDER BY s.active DESC, s.name', [b, b]) };
  });
  route('POST', '/scholarships', 'finance:write', async ({ user, body }) => {
    if (!ADMIN.includes(user.role)) throw new HttpError(403, 'Only an administrator creates scholarship types');
    const b = branchOf(user, body, true), kind = oneOf(body.kind, ['percent', 'fixed'], 'kind');
    const value = kind === 'percent' ? int(body.value, 'percent', { min: 1, max: 100 }) : Math.round(Number(body.value) * 100);
    if (!Number.isInteger(value) || value <= 0 || value > 1e10) throw bad('Value must be above zero');
    try {
      const r = await db.query('INSERT INTO scholarships(branch_id,name,kind,value) VALUES (?,?,?,?)', [b, str(body.name, 'name', { required: true, max: 60 }), kind, value]);
      await audit(user, 'create', 'scholarship', r.lastId, body.name, b);
      return { id: r.lastId };
    } catch (e) { if (e.unique) throw new HttpError(409, 'A scholarship with that name exists'); throw e; }
  });
  route('PUT', '/scholarships/:id', 'finance:write', async ({ user, params, body }) => {
    if (!ADMIN.includes(user.role)) throw new HttpError(403, 'Only an administrator changes scholarship types');
    const s = await one('SELECT * FROM scholarships WHERE id = ?', [ID(params.id)]);
    if (!s) throw new HttpError(404, 'Not found');
    sameBranch(user, s.branch_id);
    await db.query('UPDATE scholarships SET active = ? WHERE id = ?', [body.active ? 1 : 0, s.id]);
    return { ok: true };
  });
  // Total discount a student earns on an invoice: percentages first on the full amount, then fixed sums, never above the amount.
  async function earned(studentId, amount) {
    const rows = await all('SELECT s.kind, s.value FROM student_scholarships x JOIN scholarships s ON s.id = x.scholarship_id WHERE x.student_id = ? AND s.active = 1', [studentId]);
    let d = 0;
    for (const r of rows) d += r.kind === 'percent' ? Math.round((amount * r.value) / 100) : r.value;
    return Math.min(d, amount);
  }
  async function applyTo(studentId) {
    let n = 0;
    for (const i of await all('SELECT * FROM invoices WHERE student_id = ?', [studentId])) {
      const want = Math.min(await earned(studentId, i.amount_cents), i.amount_cents - i.paid_cents);
      if (want > i.discount_cents && !(await count('SELECT COUNT(*) AS n FROM invoice_installments WHERE invoice_id = ?', [i.id]))) { await db.query('UPDATE invoices SET discount_cents = ? WHERE id = ?', [want, i.id]); n++; }
    }
    return n;
  }
  route('GET', '/students/:id/scholarships', 'finance:read', async ({ user, params }) => {
    const s = await one('SELECT id, branch_id FROM students WHERE id = ?', [ID(params.id)]);
    if (!s) throw new HttpError(404, 'Student not found');
    sameBranch(user, s.branch_id);
    return { scholarships: await all('SELECT s.id, s.name, s.kind, s.value, s.active, x.note, x.granted_at FROM student_scholarships x JOIN scholarships s ON s.id = x.scholarship_id WHERE x.student_id = ?', [s.id]) };
  });
  route('POST', '/students/:id/scholarships', 'finance:write', async ({ user, params, body }) => {
    if (!ADMIN.includes(user.role)) throw new HttpError(403, 'Only an administrator grants a scholarship. Finance staff can see it but not give it.');
    const st = await one('SELECT id, branch_id FROM students WHERE id = ?', [ID(params.id)]);
    if (!st) throw new HttpError(404, 'Student not found');
    sameBranch(user, st.branch_id);
    const sc = await one('SELECT * FROM scholarships WHERE id = ? AND active = 1', [ID(body.scholarship_id, 'scholarship')]);
    if (!sc || sc.branch_id !== st.branch_id) throw new HttpError(404, 'Scholarship not found');
    const r = await db.query('INSERT INTO student_scholarships(student_id,scholarship_id,note,granted_by,granted_at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING', [st.id, sc.id, str(body.note, 'note', { max: 200 }), user.id, nowIso()]);
    if (!r.changes) throw new HttpError(409, 'The student already has this scholarship');
    const applied = await applyTo(st.id);
    await audit(user, 'grant_scholarship', 'student', st.id, sc.name, st.branch_id);
    return { ok: true, invoices_updated: applied };
  });
  route('DELETE', '/students/:id/scholarships/:sid', 'finance:write', async ({ user, params }) => {
    if (!ADMIN.includes(user.role)) throw new HttpError(403, 'Only an administrator removes a scholarship');
    const st = await one('SELECT id, branch_id FROM students WHERE id = ?', [ID(params.id)]);
    if (!st) throw new HttpError(404, 'Student not found');
    sameBranch(user, st.branch_id);
    await db.query('DELETE FROM student_scholarships WHERE student_id = ? AND scholarship_id = ?', [st.id, ID(params.sid)]);
    await audit(user, 'remove_scholarship', 'student', st.id, '', st.branch_id);
    return { ok: true, note: 'Discounts already given on invoices stay. Change them on the invoice if needed.' };
  });
  // Used when fee plan invoices are created.
  async function applyAfterGenerate(planId) {
    let n = 0;
    for (const i of await all('SELECT id, student_id, amount_cents FROM invoices WHERE plan_id = ? AND discount_cents = 0', [planId])) {
      const d = await earned(i.student_id, i.amount_cents);
      if (d > 0) { await db.query('UPDATE invoices SET discount_cents = ? WHERE id = ?', [d, i.id]); n++; }
    }
    return n;
  }
  async function overdueInstallments(b) {
    const today = todayUtc(); let t = 0;
    for (const i of await all('SELECT i.id, i.paid_cents FROM invoices i WHERE (? IS NULL OR i.branch_id = ?) AND EXISTS (SELECT 1 FROM invoice_installments x WHERE x.invoice_id = i.id)', [b, b]))
      for (const r of schedule(await all('SELECT * FROM invoice_installments WHERE invoice_id = ? ORDER BY seq', [i.id]), i.paid_cents, today)) if (r.state === 'overdue') t += r.balance_cents;
    return t;
  }
  return { applyAfterGenerate, schedule, overdueInstallments };
}
module.exports = { schema, mount };
