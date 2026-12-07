import React from 'react';
import { api, useLoad, Screen, Card, Badge, Form, Field, t, fmtDate } from '../ui.jsx';
import { findStudent } from './Services.jsx';

export default function EventDetail({ id }) {
  const [n, setN] = React.useState(0), [err, setErr] = React.useState(''), [msg, setMsg] = React.useState('');
  const st = useLoad(() => api('GET', '/events/' + id), [id, n]);
  const bump = () => setN((x) => x + 1);
  const act = async (fn, ok) => { setErr(''); setMsg(''); try { await fn(); if (ok) setMsg(ok); bump(); } catch (e) { setErr(e.message); } };
  return (
    <div><p><a className="backlink" href="#/events">{t('Events')}</a></p>
      <Screen state={st}>{(d) => { const e = d.event; return (
        <div><h1>{e.title}</h1>
          <p className="muted">{[fmtDate(e.held_on), e.location, e.capacity ? t('Seats') + ': ' + e.capacity : ''].filter(Boolean).join(' · ')} <Badge>{t(e.status[0].toUpperCase() + e.status.slice(1))}</Badge></p>
          {e.description && <p>{e.description}</p>}
          {err && <div className="err" role="alert">{err}</div>}
          {msg && <p className="muted" role="status">{msg}</p>}
          <p>{['open', 'closed', 'cancelled'].filter((s) => s !== e.status).map((s) => <button key={s} type="button" className="btn alt" onClick={() => { if (s !== 'cancelled' || window.confirm(t('Cancel this event?'))) act(() => api('POST', '/events/' + id + '/status', { status: s })); }}>{t({ open: 'Open registration', closed: 'Close registration', cancelled: 'Cancel event' }[s])}</button>)}</p>
          <h2>{t('Registered')} ({d.registrations.length})</h2>
          <Card>{d.registrations.length ? d.registrations.map((r) => (
            <div className="item" key={r.id}><div className="main"><a className="t" href={'#/student/' + r.student_id}>{r.full_name}</a>
              <div className="muted small">{r.student_no}</div>
              {!r.checked_in_at && <p><button type="button" className="btn alt" onClick={() => act(() => api('POST', '/events/' + id + '/checkin', { student_id: r.student_id }), r.full_name + ': ' + t('checked in'))}>{t('Check in')}</button></p>}</div>
              {r.checked_in_at ? <Badge c="ok">{t('Checked in')}</Badge> : null}</div>
          )) : <p className="muted">{t('Nobody registered yet. Register a student with the form below.')}</p>}
            <Form label="Register" onSubmit={async (v) => { const s = await findStudent(v.student_no); await api('POST', '/events/' + id + '/register', { student_id: s.id }); setMsg(s.full_name + ': ' + t('registered')); bump(); }}>
              <Field label="Student number" name="student_no" required />
            </Form></Card>
          <h2>{t('Photos and links')}</h2>
          <Card>{d.media.map((m) => (
            <div className="item" key={m.id}><div className="main"><a className="t" href={m.url} target="_blank" rel="noopener noreferrer">{m.caption || m.url}</a>
              <p><button type="button" className="btn danger" onClick={() => { if (window.confirm(t('Remove this link?'))) act(() => api('DELETE', '/events/' + id + '/media/' + m.id)); }}>{t('Remove')}</button></p></div></div>
          ))}
            <Form secondary label="Add link" onSubmit={async (v) => { await api('POST', '/events/' + id + '/media', { url: v.url, caption: v.caption }); bump(); }}>
              <Field label="Link (https://)" name="url" required />
              <Field label="Caption" name="caption" />
            </Form></Card>
          <p className="muted small">{t('Certificates are printed from the classic version.')} <a href={'/#/events/' + id}>{t('Open classic')}</a></p>
        </div>
      ); }}</Screen>
    </div>
  );
}
