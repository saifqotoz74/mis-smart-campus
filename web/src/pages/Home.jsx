import React from 'react';
import { api, useLoad, Screen, Card, Stat, t } from '../ui.jsx';
import { money } from '../lib/nav.js';

export default function Home({ user }) {
  const st = useLoad(() => api('GET', '/dashboard'), []);
  const risk = useLoad(() => ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher'].includes(user.role) ? api('GET', '/insights/attendance-risk') : Promise.resolve(null), []);
  if (['parent', 'student'].includes(user.role)) { location.hash = '#/portal'; return null; }
  return (
    <Screen state={st}>{(d) => {
      const a = d.attendance_today || {}, marked = Object.values(a).reduce((x, y) => x + y, 0);
      return (
        <div><h1>{t('Today')}</h1>
          <div className="stats">
            <Stat n={d.students} label="Active students" />
            {d.branches !== undefined ? <Stat n={d.branches} label="Branches" /> : null}
            {d.attendance_today ? <Stat n={(a.present || 0) + (a.late || 0) + ' / ' + marked} label="Present today (marked)" /> : null}
            {d.open_applications !== undefined ? <Stat n={d.open_applications} label="Open applications" /> : null}
            {d.fees_outstanding_cents !== undefined ? <Stat n={money(d.fees_outstanding_cents)} label="Fees outstanding" /> : null}
            {d.fees_overdue_cents ? <Stat n={money(d.fees_overdue_cents)} label="Overdue" cls="neg" /> : null}
          </div>
          {d.my_classes ? <Card><h2>{t('My classes')}</h2>{d.my_classes.length ? d.my_classes.map((k) => <div className="item" key={k.id}><div className="main"><b>{k.grade_name + ' ' + k.name}</b></div></div>) : <p className="muted">{t('No classes yet.')}</p>}</Card> : null}
          {risk.data ? <Card><h2>{t('Attendance watch (rule based)')}</h2><p className="muted small">{t(risk.data.rules)}</p>
            {risk.data.students.length ? risk.data.students.slice(0, 8).map((x) => <div className="item" key={x.id}><div className="main"><a className="t" href={'#/student/' + x.id}>{x.full_name}</a><div className="muted small">{x.class_name + ' · ' + x.absent_14d + ' ' + t('absent in 14 days') + ' · ' + x.rate + '% ' + t('in 30 days')}</div></div></div>) : <p className="muted">{t('No students flagged.')}</p>}</Card> : null}
        </div>
      );
    }}</Screen>
  );
}
