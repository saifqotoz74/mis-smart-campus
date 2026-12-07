import React, { useEffect, useState, useCallback } from 'react';
import { api } from './lib/api.js';
import { t, lang } from './lib/i18n.js';

// Load data for a screen. Returns { data, error, loading, reload }.
export function useLoad(fn, deps = []) {
  const [st, setSt] = useState({ data: null, error: '', loading: true });
  const run = useCallback(() => { setSt((s) => ({ ...s, loading: true, error: '' })); fn().then((data) => setSt({ data, error: '', loading: false }), (e) => setSt({ data: null, error: e.message, loading: false })); }, deps); // eslint-disable-line
  useEffect(run, [run]);
  return { ...st, reload: run };
}
// A class name is not unique across branches: anyone who can see more than one branch gets the code beside it.
export function useClassLabel() {
  const st = useLoad(() => api('GET', '/branches'), []);
  const list = (st.data && st.data.branches) || [];
  const code = {};
  if (list.length > 1) list.forEach((b) => { code[b.id] = b.code; });
  return (c) => [c.grade_name, c.name].filter(Boolean).join(' ') + (code[c.branch_id] ? ' · ' + code[c.branch_id] : '');
}
// Dates a person reads: 27 Nov 2026 in English, 27 نوفمبر 2026 in Arabic, Latin digits like every other figure in the Arabic UI.
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
function dateParts(v) {
  if (v === null || v === undefined || v === '') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(v));
  return m ? { y: m[1], mo: Number(m[2]), d: Number(m[3]), hh: m[4], mm: m[5] } : null;
}
export function fmtDate(v) {
  const p = dateParts(v);
  if (!p) return v === null || v === undefined ? '' : String(v);
  return p.d + ' ' + (lang() === 'ar' ? MONTHS_AR : MONTHS_EN)[p.mo - 1] + ' ' + p.y;
}
export function fmtDateTime(v) {
  const p = dateParts(v);
  if (!p) return v === null || v === undefined ? '' : String(v);
  const day = fmtDate(v);
  return p.hh ? day + (lang() === 'ar' ? '، ' : ', ') + p.hh + ':' + p.mm : day;
}
export const Card = ({ children, className = '' }) => <div className={'card ' + className}>{children}</div>;
// A range of two dates, with no word between the ends.
export const fmtRange = (a, b) => fmtDate(a) + ' \u2013 ' + fmtDate(b);
// A meta line: only the segments that exist, with the separator inserted between
// them, so no line can start or end on a lone dot and a label stays with its value.
export const Phrase = ({ p = [] }) => {
  const parts = p.filter((x) => x !== null && x !== undefined && String(x).trim() !== '');
  return <>{parts.map((x, i) => <span className="seg" key={i}>{x}</span>)}</>;
};
export const Avatar = ({ name = '', size }) => { const w = String(name).trim().split(/\s+/).filter(Boolean); const ini = ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 6; return <span className={'avatar av' + h} style={size ? { width: size, height: size, fontSize: size * .36 } : undefined} aria-hidden="true">{ini}</span>; };
export const Stat = ({ n, label, cls = '', note = null }) => <div className="stat"><b className={cls}>{n}</b><span>{t(label)}</span>{note ? <div className="statnote">{note}</div> : null}</div>;
export const Badge = ({ children, c = '' }) => <span className={'badge ' + c}>{children}</span>;
export const Err = ({ children }) => (children ? <div className="err" role="alert">{children}</div> : null);
export function Screen({ state, children }) {
  if (state.loading && !state.data) return <p className="muted" aria-live="polite">{t('Loading')}...</p>;
  if (state.error) return <div><Err>{state.error}</Err><button className="btn alt" onClick={state.reload}>{t('Try again')}</button></div>;
  return children(state.data);
}
export function Field({ label, name, type = 'text', options, area, hint, ...rest }) {
  const id = 'f-' + name;
  return (
    <div className="field"><label htmlFor={id}>{t(label)}</label>
      {options ? <select id={id} name={name} {...rest}>{options.map(([v, tx]) => <option key={v} value={v}>{tx}</option>)}</select>
        : area ? <textarea id={id} name={name} {...rest} /> : <input id={id} name={name} type={type} autoComplete="off" {...rest} />}
      {hint ? <p className="hint">{t(hint)}</p> : null}
    </div>
  );
}
// Form that posts values to onSubmit and shows errors in place.
// A page has one filled action. A second form on the same page asks for
// secondary so it does not compete with the page's primary.
export function Form({ children, onSubmit, label = 'Save', secondary = false }) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  return (
    <form noValidate onSubmit={async (e) => { e.preventDefault(); setErr(''); setBusy(true); try { await onSubmit(Object.fromEntries(new FormData(e.target).entries())); } catch (x) { setErr(x.message); } finally { setBusy(false); } }}>
      {children}<Err>{err}</Err><button className={'btn' + (secondary ? ' alt' : '')} type="submit" disabled={busy}>{t(label)}</button>
    </form>
  );
}
export { api, t };
