import React from 'react';
import ApplicationDetail from './ApplicationDetail.jsx';
import { api, useLoad, Screen, Card, Badge, t } from '../ui.jsx';

const cap = (s) => (s ? t(s[0].toUpperCase() + s.slice(1)) : '');
const STATUSES = ['', 'submitted', 'review', 'interview', 'accepted', 'waitlisted', 'rejected'];

export function Admissions({ query, parts }) {
  if (parts && parts[1]) return <ApplicationDetail id={parts[1]} />;
  const status = query.get('status') || '';
  const st = useLoad(() => api('GET', '/applications' + (status ? '?status=' + status : '')), [status]);
  return (
    <div><h1>{t('Admissions')}</h1>
      <div className="row">{STATUSES.map((s) => <a key={s} className={'btn' + (s === status ? '' : ' alt')} href={'#/admissions' + (s ? '?status=' + s : '')}>{s ? cap(s) : t('All')}</a>)}</div>
      <Screen state={st}>{(d) => (
        <Card>{d.applications.length ? d.applications.map((a) => (
          <div className="item" key={a.id}><div className="main"><a className="t" href={'#/admissions/' + a.id}>{a.applicant_name}</a>
            <div className="muted small">{[a.grade_name, a.year_name, a.guardian_phone].filter(Boolean).join(' · ')}</div></div>
            <Badge>{cap(a.status)}</Badge></div>
        )) : <p className="muted">{t('No applications.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

export function Library({ query }) {
  const q = query.get('q') || '';
  const st = useLoad(() => api('GET', '/books?q=' + encodeURIComponent(q)), [q]);
  return (
    <div><h1>{t('Library')}</h1>
      <form className="row" onSubmit={(e) => { e.preventDefault(); location.hash = '#/library?q=' + encodeURIComponent(e.target.q.value); }}>
        <div className="field"><input name="q" defaultValue={q} placeholder={t('Search title or author')} aria-label={t('Search')} /></div>
        <button className="btn" type="submit">{t('Search')}</button>
      </form>
      <Screen state={st}>{(d) => (
        <Card>{d.books.length ? d.books.map((b) => (
          <div className="item" key={b.id}><div className="main"><span className="t">{b.title}</span>
            <div className="muted small">{[b.author, b.category, t('Available') + ': ' + b.available + '/' + b.copies].filter(Boolean).join(' · ')}</div></div></div>
        )) : <p className="muted">{t('No books found.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

export function Clinic() {
  const st = useLoad(() => api('GET', '/clinic/visits'), []);
  return (
    <div><h1>{t('Clinic')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.visits.length ? d.visits.map((v) => (
          <div className="item" key={v.id}><div className="main"><a className="t" href={'#/student/' + v.student_id}>{v.full_name}</a>
            <div className="muted small">{[v.student_no, (v.ts || '').slice(0, 16).replace('T', ' '), v.complaint, v.outcome && v.outcome.replace(/_/g, ' ')].filter(Boolean).join(' · ')}</div></div></div>
        )) : <p className="muted">{t('No visits yet.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}
