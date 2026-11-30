// One API client for the whole app. Same /api/v1 the classic UI and the Flutter app use.
const KEY = 'mis-session';
let session = null;
try { session = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { session = null; }
const listeners = new Set();
export const getSession = () => session;
export function setSession(s) { session = s; if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); else sessionStorage.removeItem(KEY); listeners.forEach((f) => f(s)); }
export const onSession = (f) => { listeners.add(f); return () => listeners.delete(f); };
let branch = sessionStorage.getItem('mis-branch') || '';
export const getBranch = () => branch;
export const setBranch = (b) => { branch = b || ''; sessionStorage.setItem('mis-branch', branch); };
const GLOBAL = ['super_admin', 'executive'];

export async function api(method, path, body, raw) {
  const isGlobal = session && GLOBAL.includes(session.user.role);
  let url = '/api/v1' + path;
  if (isGlobal && branch && method === 'GET' && !path.includes('branch_id=')) url += (path.includes('?') ? '&' : '?') + 'branch_id=' + branch;
  if (isGlobal && branch && body && typeof body === 'object' && !body.branch_id) body = { branch_id: Number(branch), ...body };
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session.token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (raw && res.ok) return res;
  let j = {};
  try { j = await res.json(); } catch { /* not json */ }
  if (res.status === 401 && session && !path.startsWith('/login')) { setSession(null); throw new Error('Session ended. Please sign in again.'); }
  if (!res.ok) throw new Error(j.error || 'Request failed (' + res.status + ')');
  return j;
}

// Swap the token for a new one when under 3 hours are left (server caps at 7 days from sign-in).
let refreshing = false;
export async function refreshSession() {
  if (!session || refreshing) return;
  let exp = 0;
  try { exp = JSON.parse(atob(session.token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))).exp; } catch { return; }
  if (exp - Date.now() > 3 * 3600e3) return;
  refreshing = true;
  try { const r = await fetch('/api/v1/session/refresh', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.token }, body: '{}' }); if (r.ok) { const j = await r.json(); setSession({ ...session, token: j.token, user: j.user }); } } catch { /* later */ } finally { refreshing = false; }
}
