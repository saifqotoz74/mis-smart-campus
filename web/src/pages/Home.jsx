import React from 'react';
import { api, useLoad, Screen, Card, Stat, t } from '../ui.jsx';
import { money, navFor } from '../lib/nav.js';

const WATCH_ROLES = ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher'];
// A register nobody has marked only counts as late once the morning has gone.
const REGISTER_LATE_AFTER_HOUR = 10;
// Isolates a number run so bidi cannot flip "12 / 16" into "16 / 12" in Arabic.
const ltr = (s) => '\u2066' + s + '\u2069';

export default function Home({ user }) {
  const st = useLoad(() => api('GET', '/dashboard'), []);
  const risk = useLoad(() => (WATCH_ROLES.includes(user.role) ? api('GET', '/insights/attendance-risk') : Promise.resolve(null)), []);
  if (['parent', 'student'].includes(user.role)) { location.hash = '#/portal'; return null; }
  const can = (k) => navFor(user.role).some((n) => n[0] === k);
  return (
    <Screen state={st}>{(d) => {
      const a = d.attendance_today || {};
      const marked = Object.values(a).reduce((x, y) => x + y, 0);
      const present = (a.present || 0) + (a.late || 0);
      const students = d.students || 0;
      const watch = (risk.data && risk.data.students) || [];
      const overdue = d.fees_overdue_cents || 0;
      const apps = d.open_applications || 0;
      // One ordered list. The band is about today, so today's unfinished work
      // outranks a chronic condition a tile already carries. Reorder by moving
      // a line; the first one whose condition holds is the one shown.
      const band = [
        { on: students > 0 && marked === 0 && new Date().getHours() >= REGISTER_LATE_AFTER_HOUR && can('attendance'),
          line: t("Today's register is not marked yet."), href: '#/attendance', label: t('Mark attendance') },
        { on: watch.length > 0,
          line: watch.length + ' ' + t('pupils to follow up'), to: 'watch', label: t('Review list') },
        { on: overdue > 0 && can('fees'),
          line: money(overdue) + ' ' + t('Overdue'), href: '#/fees?state=overdue', label: t('Open Fees') },
        { on: apps > 0 && can('admissions'),
          line: apps + ' ' + t('applications waiting'), href: '#/admissions', label: t('Admissions') },
      ].find((x) => x.on);
      return (
        <div><h1>{t('Today')}</h1>
          {band
            ? <section className="band"><div className="band-text"><div className="kicker">{t('Needs attention')}</div><p>{band.line}</p></div>
                {band.to ? <button className="btn" type="button" onClick={() => { const el = document.getElementById('needs-attention'); if (el) { el.scrollIntoView({ block: 'start' }); el.focus(); } }}>{band.label}</button>
                  : <a className="btn" href={band.href}>{band.label}</a>}</section>
            : <section className="band calm"><p>{t('Nothing needs attention today.')}</p></section>}
          <div className="stats quiet">
            <Stat n={students} label="Active students" />
            {d.branches !== undefined ? <Stat n={d.branches} label="Branches" /> : null}
            {d.attendance_today ? <Stat n={ltr(present + ' / ' + marked)} label="Present today (marked)" /> : null}
            {d.fees_outstanding_cents !== undefined ? <Stat n={money(d.fees_outstanding_cents)} label="Fees outstanding" /> : null}
            {d.open_applications !== undefined ? <Stat n={d.open_applications} label="Open applications" /> : null}
          </div>
          {watch.length ? <Card><h2 id="needs-attention" tabIndex={-1}>{t('Needs attention')}</h2>
            <p className="muted small">{t('How this is decided')}: {t(risk.data.rules)}</p>
            {watch.slice(0, 8).map((x) => (
              <div className="item" key={x.id}><div className="main">
                <a className="t" href={'#/student/' + x.id}>{x.full_name}</a>
                <div className="muted small">{x.class_name + ' · ' + x.absent_14d + ' ' + t('absent in 14 days') + ' · ' + x.rate + '% ' + t('in 30 days')}</div></div>
                <span className="actions">
                  <a className="btn" href={'#/student/' + x.id}>{t('Open pupil')}</a>
                  {can('attendance') ? <a className="btn alt" href="#/attendance">{t('Mark attendance')}</a> : null}
                </span></div>
            ))}
          </Card> : null}
          {d.my_classes ? <Card><h2>{t('My classes')}</h2>{d.my_classes.length ? d.my_classes.map((k) => <div className="item" key={k.id}><div className="main"><b>{k.grade_name + ' ' + k.name}</b></div></div>) : <p className="muted">{t('No classes are assigned to you yet. They appear here once the timetable names you.')}</p>}</Card> : null}
        </div>
      );
    }}</Screen>
  );
}
