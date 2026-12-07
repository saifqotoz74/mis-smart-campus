import React, { useState } from 'react';
import { api, useLoad, Screen, Card, t, useClassLabel } from '../ui.jsx';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function Slots({ path }) {
  const st = useLoad(() => api('GET', path), [path]);
  return (
    <Screen state={st}>{(d) => {
      const by = {};
      d.slots.forEach((s) => { (by[s.weekday] = by[s.weekday] || []).push(s); });
      const days = Object.keys(by).sort((a, b) => a - b);
      return days.length ? days.map((w) => (
        <div key={w}><h2>{t(DAYS[w] || 'Day ' + w)}</h2>
          <Card>{by[w].map((s) => (
            <div className="item" key={s.id}><div className="main"><span className="t">{t('Period') + ' ' + s.period + ' · ' + s.subject_name}</span>
              <div className="muted small">{[s.class_name && ((s.grade_name || '') + ' ' + s.class_name), s.teacher_name, s.room].filter(Boolean).join(' · ')}</div></div></div>
          ))}</Card></div>
      )) : <p className="muted">{t('No timetable yet. A class gets its timetable once lessons are scheduled for it.')}</p>;
    }}</Screen>
  );
}

export default function Timetable({ user }) {
  const classLabel = useClassLabel();
  const cl = useLoad(() => api('GET', '/classes?current=1'), []);
  const [cls, setCls] = useState('');
  return (
    <div><h1>{t('Timetable')}</h1>
      {user.role === 'teacher' && !cls && <><h2>{t('My timetable')}</h2><Slots path="/my/timetable" /></>}
      <Screen state={cl}>{(d) => (
        <div className="field"><select aria-label={t('Class')} value={cls} onChange={(e) => setCls(e.target.value)}>
          <option value="">{user.role === 'teacher' ? t('Choose a class') : t('Choose a class')}</option>
          {d.classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</select></div>
      )}</Screen>
      {cls && <Slots path={'/classes/' + cls + '/timetable'} />}
    </div>
  );
}
