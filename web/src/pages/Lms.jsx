import React from 'react';
import { api, useLoad, Screen, Card, Badge, t } from '../ui.jsx';

export function Courses() {
  const st = useLoad(() => api('GET', '/lms/courses'), []);
  return (
    <div><h1>{t('Courses')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.courses.length ? d.courses.map((c) => (
          <div className="item" key={c.id}><div className="main"><a className="t" href={'/#/lms/' + c.id}>{c.title}</a>
            <div className="muted small">{[c.subject_name, c.class_name].filter(Boolean).join(' · ')}</div></div>
            {c.status && <Badge>{c.status}</Badge>}</div>
        )) : <p className="muted">{t('No courses yet.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

const STATE_CLS = { overdue: 'bad', graded: 'ok', submitted: 'ok' };
export function MyHomework() {
  const st = useLoad(() => api('GET', '/my/homework'), []);
  return (
    <div><h1>{t('My homework')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.homework.length ? d.homework.map((h) => (
          <div className="item" key={h.id}><div className="main"><a className="t" href={'/#/myhw/' + h.id}>{h.title}</a>
            <div className="muted small">{[h.subject_name, t('Due') + ' ' + h.due_on, h.score != null ? h.score + '/' + h.max_score : ''].filter(Boolean).join(' · ')}</div></div>
            <Badge c={STATE_CLS[h.state] || ''}>{t(h.state[0].toUpperCase() + h.state.slice(1))}</Badge></div>
        )) : <p className="muted">{t('No homework.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

export function MyExams() {
  const st = useLoad(() => api('GET', '/my/exams'), []);
  return (
    <div><h1>{t('My exams')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.exams.length ? d.exams.map((e) => (
          <div className="item" key={e.id}><div className="main"><a className="t" href={'/#/myexams/' + e.id}>{e.title}</a>
            <div className="muted small">{[e.subject_name, e.held_on, e.questions + ' ' + t('questions'), e.points != null ? e.points + '/' + e.max_score : ''].filter(Boolean).join(' · ')}</div></div></div>
        )) : <p className="muted">{t('No open exams.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}
