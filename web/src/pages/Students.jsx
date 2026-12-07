import React from 'react';
import { api, useLoad, Screen, Card, t, Avatar } from '../ui.jsx';
import StudentNew from './StudentNew.jsx';

export default function Students({ query, parts }) {
  if (parts && parts[1] === 'new') return <StudentNew />;
  const q = query.get('q') || '';
  const st = useLoad(() => api('GET', '/students?q=' + encodeURIComponent(q)), [q]);
  return (
    <div><h1>{t('Students')}</h1>
      <p><a className="btn alt" href="#/students/new">{t('Add student')}</a></p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); location.hash = '#/students?q=' + encodeURIComponent(e.target.q.value); }}>
        <div className="field"><input name="q" defaultValue={q} placeholder={t('Search name or number')} aria-label={t('Search')} /></div>
        <button className="btn" type="submit">{t('Search')}</button>
      </form>
      <Screen state={st}>{(d) => (
        <Card>{d.students.length ? d.students.map((s) => (
          <div className="item" key={s.id}><Avatar name={s.full_name} /><div className="main"><a className="t" href={'#/student/' + s.id}>{s.full_name}</a>
            <div className="muted small">{s.student_no + ' · ' + (s.grade_name ? s.grade_name + ' ' + s.class_name : t('no class'))}</div></div></div>
        )) : <p className="muted">{t('No students match that search. Clear it to see everyone.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}
