'use strict';
// Bus driver login. The users table allows only 8 roles and cannot be changed safely on a live database,
// so drivers have their own small account table, their own token, and can reach three routes only.
const schema = [
  `CREATE TABLE IF NOT EXISTS bus_drivers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), route_id INTEGER NOT NULL REFERENCES bus_routes(id) UNIQUE,
    name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, pass_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`
];
const DRIVER_HOURS = 14;

function mount(c) {
  const { db, route, one, all, ID, str, oneOf, bad, HttpError, nowIso, notify, audit, routeFor, sameBranch, hashPw, checkPw, sign, verify, secret, limited, todayUtc, validatePassword, validateUsername } = c;

  async function driverOf(headers) {
    const m = /^Bearer (.+)$/.exec(headers.authorization || headers.Authorization || '');
    const p = m && verify(secret, m[1]);
    if (!p || !p.drv) throw new HttpError(401, 'Please sign in');
    const d = await one('SELECT d.*, r.name AS route_name, r.plate FROM bus_drivers d JOIN bus_routes r ON r.id = d.route_id WHERE d.id = ? AND d.active = 1', [p.drv]);
    if (!d) throw new HttpError(401, 'Please sign in');
    return d;
  }

  // office side: one driver login per bus route
  route('POST', '/transport/routes/:id/driver', 'transport:write', async ({ user, params, body }) => {
    const r = await routeFor(user, ID(params.id)), username = validateUsername(body.username);
    validatePassword(body.password);
    const name = str(body.name, 'name', { required: true, max: 80 }), hash = await hashPw(body.password);
    try {
      const ex = await one('SELECT id FROM bus_drivers WHERE route_id = ?', [r.id]);
      if (ex) await db.query('UPDATE bus_drivers SET name = ?, username = ?, pass_hash = ?, active = 1 WHERE id = ?', [name, username, hash, ex.id]);
      else await db.query('INSERT INTO bus_drivers(branch_id,route_id,name,username,pass_hash,created_at) VALUES (?,?,?,?,?,?)', [r.branch_id, r.id, name, username, hash, nowIso()]);
    } catch (e) { if (e.unique) throw new HttpError(409, 'That username is taken'); throw e; }
    await audit(user, 'driver_login', 'bus_route', r.id, username, r.branch_id);
    return { ok: true };
  });
  route('DELETE', '/transport/routes/:id/driver', 'transport:write', async ({ user, params }) => {
    const r = await routeFor(user, ID(params.id));
    await db.query('UPDATE bus_drivers SET active = 0 WHERE route_id = ?', [r.id]);
    await audit(user, 'driver_login_off', 'bus_route', r.id, '', r.branch_id);
    return { ok: true };
  });
  route('GET', '/transport/routes/:id/driver', 'transport:read', async ({ user, params }) => {
    const r = await routeFor(user, ID(params.id));
    return { driver: await one('SELECT name, username, active FROM bus_drivers WHERE route_id = ?', [r.id]) || null };
  });

  // driver side
  route('POST', '/driver/login', null, async ({ body, headers }) => {
    const ip = String(headers['x-forwarded-for'] || '').split(',')[0];
    if (limited('drvlogin' + ip, 10, 60000)) throw new HttpError(429, 'Too many tries. Wait a minute.');
    const d = await one('SELECT * FROM bus_drivers WHERE username = ? AND active = 1', [String(body.username || '').toLowerCase().trim()]);
    const ok = await checkPw(String(body.password || ''), d ? d.pass_hash : 'pbkdf2$1$AAAA$AAAA');
    if (!d || !ok) throw new HttpError(401, 'Wrong username or password');
    const exp = Date.now() + DRIVER_HOURS * 3600e3;
    return { token: sign(secret, { drv: d.id, exp }), name: d.name };
  });
  route('GET', '/driver/route', null, async ({ headers }) => {
    const d = await driverOf(headers), day = todayUtc();
    return { driver: d.name, route: { id: d.route_id, name: d.route_name, plate: d.plate },
      stops: await all('SELECT id, name, seq, pickup_time FROM bus_stops WHERE route_id = ? ORDER BY seq', [d.route_id]),
      riders: await all(`SELECT s.id, s.full_name, p.name AS stop, p.seq, (SELECT group_concat(kind) FROM bus_log l WHERE l.student_id = s.id AND l.day = ?) AS today
        FROM bus_riders x JOIN students s ON s.id = x.student_id JOIN bus_stops p ON p.id = x.stop_id WHERE x.route_id = ? ORDER BY p.seq, s.full_name`, [day, d.route_id]) };
  });
  route('POST', '/driver/log', null, async ({ headers, body }) => {
    const d = await driverOf(headers), kind = oneOf(body.kind, ['boarded', 'dropped_off', 'absent'], 'kind');
    const s = await one('SELECT s.* FROM students s JOIN bus_riders x ON x.student_id = s.id WHERE s.id = ? AND x.route_id = ?', [ID(body.student_id, 'student'), d.route_id]);
    if (!s) throw new HttpError(404, 'This student is not on your bus');
    try { await db.query('INSERT INTO bus_log(student_id,route_id,day,kind,user_id,ts) VALUES (?,?,?,?,NULL,?)', [s.id, d.route_id, todayUtc(), kind, nowIso()]); }
    catch (e) { if (e.unique) throw new HttpError(409, 'Already recorded today'); throw e; }
    const text = { boarded: 'got on the bus', dropped_off: 'was dropped off', absent: 'did not take the bus today' }[kind];
    for (const g of await all('SELECT g.user_id FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? AND g.user_id IS NOT NULL', [s.id])) await notify(g.user_id, s.branch_id, 'transport', 'Bus: ' + s.full_name, s.full_name + ' ' + text + ' at ' + new Date().toISOString().slice(11, 16) + ' UTC');
    return { ok: true };
  });
}
module.exports = { schema, mount };
