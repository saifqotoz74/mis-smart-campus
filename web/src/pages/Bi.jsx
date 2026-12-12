import React from 'react';
import { api, useLoad, Screen, Card, Stat, t, Phrase } from '../ui.jsx';
import { money } from '../lib/nav.js';

const pc = (v) => (v == null ? '-' : v + '%');

function Executive() {
  const st = useLoad(() => api('GET', '/bi/executive'), []);
  return (
    <Screen state={st}>{(d) => (
      <div>
        <div className="stats">
          <Stat n={pc(d.today.attendance_rate)} label="Attendance today" />
          <Stat n={money(d.today.collections_7d_cents)} label="Collected, 7 days" />
          <Stat n={d.today.bus_boarded_today + '/' + d.today.bus_riders} label="Bus riders boarded" />
        </div>
        <h2>{t('Branches')}</h2>
        <Card>{d.by_branch.map((b) => (
          <div className="item" key={b.id}><div className="main"><span className="t">{b.name}</span>
            <div className="muted small">{<Phrase p={[t('Students') + ': ' + b.students, t('Staff') + ': ' + b.staff, t('Attendance') + ': ' + pc(b.attendance_rate), t('Collection') + ': ' + pc(b.collection_rate)]} />}</div></div></div>
        ))}</Card>
        <p className="muted small">{t(d.forecast.method)}</p>
      </div>
    )}</Screen>
  );
}

export default function Bi({ user }) {
  const exec = ['super_admin', 'executive'].includes(user.role);
  return (
    <div><h1>{t('Dashboards')}</h1>
      {exec ? <Executive /> : <p className="muted">{t('This dashboard still works in the classic version.')}</p>}
      <p><a className="btn alt" href="/#/bi">{t('Open in classic version')}</a></p>
    </div>
  );
}
