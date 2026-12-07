import React, { useState } from 'react';
import StudentEdit from './StudentEdit.jsx';
import { api, useLoad, Screen, Card, Stat, Badge, t } from '../ui.jsx';

export default function StudentDetail({ parts }) {
  const id = parts[1];
  const [n, setN] = useState(0);
  const st = useLoad(() => (id ? api('GET', '/students/' + encodeURIComponent(id)) : Promise.resolve(null)), [id, n]);
  if (!id) return (
    <div><h1>{t('Student')}</h1>
      <p className="muted">{t('Open a student from the Students list.')}</p>
      <p><a className="btn" href="#/students">{t('Students')}</a></p>
    </div>
  );
  return (
    <Screen state={st}>{(d) => {
      const s = d.student;
      const att = d.attendance_30d || {};
      return (
        <div>
          <p><a href="#/students">{t('Students')}</a></p>
          <h1>{s.full_name}</h1>
          <p className="muted">{s.student_no + ' · ' + (s.grade_name ? s.grade_name + ' ' + s.class_name : t('no class'))} <Badge>{t(s.status[0].toUpperCase() + s.status.slice(1))}</Badge></p>
          <div className="stats">
            <Stat n={att.present || 0} label="Present" />
            <Stat n={att.absent || 0} label="Absent" cls="bad" />
            <Stat n={att.late || 0} label="Late" />
          </div>
          <h2>{t('Guardians')}</h2>
          <Card>{d.guardians.length ? d.guardians.map((g) => (
            <div className="item" key={g.id}><div className="main"><span className="t">{g.full_name}</span>
              <div className="muted small">{[g.relation, g.phone, g.email].filter(Boolean).join(' · ')}</div></div></div>
          )) : <p className="muted">{t('No guardians on record. Add them from Edit student.')}</p>}</Card>
          <h2>{t('Enrollment history')}</h2>
          <Card>{d.enrollments.map((e) => (
            <div className="item" key={e.id}><div className="main"><span className="t">{e.year_name + ' · ' + e.class_name}</span></div></div>
          ))}</Card>
          {d.fees && d.fees.billed != null && (<><h2>{t('Fees')}</h2>
            <Card><p>{t('Billed') + ': ' + (d.fees.billed / 100).toFixed(2) + ' · ' + t('Paid') + ': ' + (d.fees.paid / 100).toFixed(2)}</p></Card></>)}
          <StudentEdit key={n} s={s} onDone={() => setN(n + 1)} />
          <p><a className="btn alt" href={'/#/student/' + s.id}>{t('Open in classic version')}</a></p>
        </div>
      );
    }}</Screen>
  );
}
