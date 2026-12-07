import React from 'react';
import ApplicationDetail from './ApplicationDetail.jsx';
import { api, useLoad, Screen, Card, Badge, Form, Field, t, fmtDate, fmtDateTime } from '../ui.jsx';
import { money } from '../lib/nav.js';

const cap = (s) => (s ? t(s[0].toUpperCase() + s.slice(1)) : '');
const STATUSES = ['', 'submitted', 'review', 'interview', 'accepted', 'waitlisted', 'rejected'];

export function Admissions({ query, parts }) {
  if (parts && parts[1]) return <ApplicationDetail id={parts[1]} />;
  const status = query.get('status') || '';
  const st = useLoad(() => api('GET', '/applications' + (status ? '?status=' + status : '')), [status]);
  return (
    <div><h1>{t('Admissions')}</h1>
      <div className="row">{STATUSES.map((s) => <a key={s} className={'btn' + (s === status ? '' : ' alt')} href={'#/admissions' + (s ? '?status=' + s : '')}>{s ? t(cap(s)) : t('All')}</a>)}</div>
      <Screen state={st}>{(d) => (
        <Card>{d.applications.length ? d.applications.map((a) => (
          <div className="item" key={a.id}><div className="main"><a className="t" href={'#/admissions/' + a.id}>{a.applicant_name}</a>
            <div className="muted small">{[a.grade_name, a.year_name, a.guardian_phone].filter(Boolean).join(' · ')}</div></div>
            <Badge>{t(cap(a.status))}</Badge></div>
        )) : <p className="muted">{t('No applications yet. An application appears here once a family submits it.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

function LibDesk({ onDone }) {
  const [msg, setMsg] = React.useState('');
  const [k, setK] = React.useState(0);
  const done = (m) => { setMsg(m); setK((x) => x + 1); onDone(); };
  return (
    <Card>
      <h2>{t('Library desk')}</h2>
      {msg && <p className="ok" role="status">{msg}</p>}
      <h3>{t('Check out')}</h3>
      <Form key={'o' + k} secondary label="Check out" onSubmit={async (v) => {
        const r = await api('POST', '/loans/checkout', { barcode: v.barcode.trim(), student_no: v.student_no.trim() });
        done(t('Checked out. Due') + ' ' + fmtDate(r.due_on));
      }}>
        <Field label="Book barcode" name="barcode" required />
        <Field label="Student number" name="student_no" required />
      </Form>
      <h3>{t('Return')}</h3>
      <Form key={'r' + k} secondary label="Return" onSubmit={async (v) => {
        const r = await api('POST', '/loans/return', { barcode: v.barcode.trim() });
        done(t('Returned.') + (r.fine_cents ? ' ' + t('Late') + ': ' + r.days_late + ' ' + t('days') + ', ' + t('fine') + ' ' + money(r.fine_cents) : '') + (r.reservation_ready ? ' ' + t('A reservation is now ready.') : ''));
      }}>
        <Field label="Book barcode" name="barcode" required />
      </Form>
      <h3>{t('Add book')}</h3>
      <Form key={'b' + k} label="Add book" onSubmit={async (v) => {
        await api('POST', '/books', { title: v.title, author: v.author, isbn: v.isbn, category: v.category, copies: v.copies });
        done(t('Book added.'));
      }}>
        <Field label="Title" name="title" required />
        <Field label="Author" name="author" />
        <Field label="ISBN" name="isbn" />
        <Field label="Category" name="category" />
        <Field label="Copies" name="copies" type="number" min="0" max="50" defaultValue="1" />
      </Form>
    </Card>
  );
}

function Loans({ n, onDone }) {
  const [status, setStatus] = React.useState('open');
  const st = useLoad(() => api('GET', '/loans?status=' + status), [status, n]);
  const [err, setErr] = React.useState('');
  return (
    <div><h2>{t('Loans')}</h2>
      <div className="row">{['open', 'overdue', 'fines'].map((s) => <button key={s} type="button" className={'btn' + (s === status ? '' : ' alt')} onClick={() => setStatus(s)}>{t(cap(s))}</button>)}</div>
      {err && <div className="err" role="alert">{err}</div>}
      <Screen state={st}>{(d) => (
        <Card>{d.loans.length ? d.loans.map((l) => (
          <div className="item" key={l.id}><div className="main"><span className="t">{l.title}</span>
            <div className="muted small">{[l.full_name, l.student_no, l.barcode, t('Due') + ' ' + fmtDate(l.due_on)].join(' · ')}</div>
            {l.fine_cents > 0 && !l.fine_paid && <p><button className="btn alt" type="button" onClick={async () => { setErr(''); try { await api('POST', '/loans/' + l.id + '/fine-paid'); onDone(); } catch (e) { setErr(e.message); } }}>{t('Mark fine paid')} ({money(l.fine_cents)})</button></p>}</div>
            {l.overdue_days > 0 ? <Badge c="bad">{l.overdue_days + ' ' + t('days late')}</Badge> : null}</div>
        )) : <p className="muted">{t('Nothing here. No loan is overdue right now.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

export function Library({ query }) {
  const q = query.get('q') || '';
  const [n, setN] = React.useState(0);
  const st = useLoad(() => api('GET', '/books?q=' + encodeURIComponent(q)), [q, n]);
  const bump = () => setN((x) => x + 1);
  return (
    <div><h1>{t('Library')}</h1>
      <h2>{t('Books')}</h2>
      <form className="row" onSubmit={(e) => { e.preventDefault(); location.hash = '#/library?q=' + encodeURIComponent(e.target.q.value); }}>
        <div className="field"><input name="q" defaultValue={q} placeholder={t('Search title or author')} aria-label={t('Search')} /></div>
        <button className="btn alt" type="submit">{t('Search')}</button>
      </form>
      <Screen state={st}>{(d) => (
        <Card>{d.books.length ? d.books.map((b) => (
          <div className="item" key={b.id}><div className="main"><span className="t">{b.title}</span>
            <div className="muted small">{[b.author, b.category, t('Available') + ': ' + b.available + '/' + b.copies].filter(Boolean).join(' · ')}</div></div></div>
        )) : <p className="muted">{t('No books match that search. Try another title or author, or clear the search.')}</p>}</Card>
      )}</Screen>
      <LibDesk onDone={bump} />
      <Loans n={n} onDone={bump} />
    </div>
  );
}

export function Clinic() {
  const [n, setN] = React.useState(0), [msg, setMsg] = React.useState(''), [k, setK] = React.useState(0);
  const st = useLoad(() => api('GET', '/clinic/visits'), [n]);
  return (
    <div><h1>{t('Clinic')}</h1>
      <Card>
        <h2>{t('Record a visit')}</h2>
        {msg && <p className="muted" role="status">{msg}</p>}
        <Form key={k} label="Save visit" onSubmit={async (v) => {
          const no = v.student_no.trim();
          const r = await api('GET', '/students?q=' + encodeURIComponent(no));
          const s = r.students.find((x) => x.student_no === no);
          if (!s) throw new Error(t('No student with that number'));
          await api('POST', '/clinic/visits', { student_id: s.id, complaint: v.complaint, action: v.action, medication: v.medication, dose: v.dose, outcome: v.outcome });
          setMsg(t('Visit saved for') + ' ' + s.full_name + (v.outcome === 'returned_to_class' ? '' : '. ' + t('Parents were notified.')));
          setK((x) => x + 1); setN((x) => x + 1);
        }}>
          <Field label="Student number" name="student_no" required />
          <Field label="Complaint" name="complaint" required />
          <Field label="Action taken" name="action" />
          <Field label="Medication" name="medication" />
          <Field label="Dose" name="dose" />
          <Field label="Outcome" name="outcome" options={[['returned_to_class', t('Returned to class')], ['sent_home', t('Sent home')], ['referred', t('Referred')]]} />
        </Form>
      </Card>
      <Screen state={st}>{(d) => (
        <Card>{d.visits.length ? d.visits.map((v) => (
          <div className="item" key={v.id}><div className="main"><a className="t" href={'#/student/' + v.student_id}>{v.full_name}</a>
            <div className="muted small">{[v.student_no, fmtDateTime(v.ts), v.complaint, v.outcome && v.outcome.replace(/_/g, ' ')].filter(Boolean).join(' · ')}</div></div></div>
        )) : <p className="muted">{t('No visits yet. A visit is recorded when a pupil comes to the clinic.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}
