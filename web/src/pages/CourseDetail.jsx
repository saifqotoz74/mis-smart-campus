import React, { useState } from 'react';
import { api, useLoad, Screen, Card, Badge, Stat, t } from '../ui.jsx';

// One course: lessons (students can mark done) and quizzes (taking a quiz opens classic).
export default function CourseDetail({ id }) {
  const [n, setN] = useState(0);
  const [err, setErr] = useState('');
  const st = useLoad(() => api('GET', '/lms/courses/' + encodeURIComponent(id)), [id, n]);
  const done = async (lid) => {
    setErr('');
    try { await api('POST', '/lms/lessons/' + lid + '/complete', {}); setN(n + 1); } catch (e) { setErr(e.message); }
  };
  return (
    <div>
      <p><a href="#/lms">{t('Courses')}</a></p>
      <Screen state={st}>{(d) => {
        const c = d.course, p = d.progress;
        return (
          <div>
            <h1>{c.title}</h1>
            <p className="muted">{[c.subject_name, c.grade_name, c.class_name].filter(Boolean).join(' · ')} {c.status && <Badge>{t(c.status[0].toUpperCase() + c.status.slice(1))}</Badge>}</p>
            {c.description && <p>{c.description}</p>}
            {p && (<div className="stats">
              <Stat n={p.percent + '%'} label="Progress" />
              <Stat n={p.lessons_done + '/' + p.lessons} label="Lessons" />
              <Stat n={p.quizzes_passed + '/' + p.quizzes} label="Quizzes passed" />
            </div>)}
            {err && <div className="err" role="alert">{err}</div>}
            <h2>{t('Lessons')}</h2>
            <Card>{d.lessons.length ? d.lessons.map((l) => (
              <div className="item" key={l.id}><div className="main">
                <span className="t">{l.position + '. ' + l.title}</span>
                <div className="muted small">{[l.kind ? t(l.kind[0].toUpperCase() + l.kind.slice(1)) : '', l.minutes ? l.minutes + ' ' + t('min') : ''].filter(Boolean).join(' · ')}</div>
                {l.body && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{l.body}</div>}
                {l.url && <div className="small"><a href={l.url} target="_blank" rel="noopener noreferrer">{t('Open link')}</a></div>}
                {d.student_id && !l.done && <p><button className="btn alt" type="button" onClick={() => done(l.id)}>{t('Mark done')}</button></p>}
              </div>{d.student_id && <Badge c={l.done ? 'ok' : ''}>{l.done ? t('Done') : t('To do')}</Badge>}</div>
            )) : <p className="muted">{t('No lessons yet. Lessons are added by the teacher who owns the course.')}</p>}</Card>
            <h2>{t('Quizzes')}</h2>
            <Card>{d.quizzes.length ? d.quizzes.map((z) => (
              <div className="item" key={z.id}><div className="main">
                <a className="t" href={'#/lms/quiz/' + z.id}>{z.title}</a>
                <div className="muted small">{[z.questions + ' ' + t('questions'), t('Pass') + ' ' + z.pass_pct + '%', z.best != null ? t('Best') + ' ' + z.best + '%' : ''].filter(Boolean).join(' · ')}</div>
              </div>{d.student_id && <Badge c={z.passed ? 'ok' : ''}>{z.passed ? t('Passed') : t('Not passed')}</Badge>}</div>
            )) : <p className="muted">{t('No quizzes yet. Quizzes are added by the teacher who owns the course.')}</p>}</Card>
            <p><a className="btn alt" href={'/#/lms/c/' + c.id}>{t('Open in classic version')}</a></p>
          </div>
        );
      }}</Screen>
    </div>
  );
}
