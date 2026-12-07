import React from 'react';
import { api, useLoad, Screen, Card, Badge, t, fmtDate } from '../ui.jsx';
import { money } from '../lib/nav.js';

export default function MyLibrary({ user }) {
  const [n, setN] = React.useState(0), [err, setErr] = React.useState(''), [msg, setMsg] = React.useState(''), [q, setQ] = React.useState('');
  // GET /my/library is guarded by the student check every /my/* route shares,
  // so asking it as staff returns that guard's exams sentence. Staff get the
  // library screen they can actually use instead.
  const isStudent = !!user && user.role === 'student';
  const st = useLoad(() => (isStudent ? api('GET', '/my/library') : Promise.resolve(null)), [n, isStudent]);
  if (!isStudent) return (
    <div><h1>{t('Library')}</h1>
      <Card><p>{t('This page shows a student their own loans and reservations.')}</p>
        <p><a className="btn" href="#/library">{t('Open the library')}</a></p></Card>
    </div>
  );
  const reserve = async (b) => { setErr(''); setMsg(''); try { await api('POST', '/my/reserve', { book_id: b.id }); setMsg(t('Reserved') + ': ' + b.title); setN((x) => x + 1); } catch (e) { setErr(e.message); } };
  return (
    <div><h1>{t('Library')}</h1>
      {err && <div className="err" role="alert">{err}</div>}
      {msg && <p className="muted" role="status">{msg}</p>}
      <Screen state={st}>{(d) => (
        <div>
          <h2>{t('My books')}</h2>
          <Card>{d.loans.length ? d.loans.map((l) => (
            <div className="item" key={l.id}><div className="main"><span className="t">{l.title}</span>
              <div className="muted small">{t('Due') + ' ' + fmtDate(l.due_on)}{l.returned_on ? ' · ' + t('Returned') + ' ' + fmtDate(l.returned_on) : ''}{l.fine_cents ? ' · ' + t('Fine') + ' ' + money(l.fine_cents) + (l.fine_paid ? ' (' + t('paid') + ')' : '') : ''}</div></div>
              {!l.returned_on && <Badge>{t('Out')}</Badge>}</div>
          )) : <p className="muted">{t('No loans yet. A book borrowed at the library desk appears here.')}</p>}</Card>
          {d.reservations.length > 0 && (<div><h2>{t('Reservations')}</h2><Card>{d.reservations.map((r) => <div className="item" key={r.id}><div className="main"><span className="t">{r.title}</span></div><Badge c={r.status === 'ready' ? 'ok' : ''}>{r.status === 'ready' ? t('Ready to collect') : t('Waiting')}</Badge></div>)}</Card></div>)}
          <h2>{t('Catalogue')}</h2>
          <div className="field"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search title or author')} aria-label={t('Search')} /></div>
          <Card>{d.catalogue.filter((b) => !q || (b.title + ' ' + (b.author || '')).toLowerCase().includes(q.toLowerCase())).map((b) => (
            <div className="item" key={b.id}><div className="main"><span className="t">{b.title}</span>
              <div className="muted small">{[b.author, t('Available') + ': ' + b.available + '/' + b.copies].filter(Boolean).join(' · ')}</div>
              {b.digital_url && <p><a href={b.digital_url} target="_blank" rel="noopener noreferrer">{t('Read online')}</a></p>}
              {!b.available && b.copies > 0 && <p><button type="button" className="btn alt" onClick={() => reserve(b)}>{t('Reserve')}</button></p>}</div></div>
          ))}</Card>
        </div>
      )}</Screen>
    </div>
  );
}
