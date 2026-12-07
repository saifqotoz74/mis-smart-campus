import LmsQuiz from './LmsQuiz.jsx';
import React from 'react';
import ExamTake from './ExamTake.jsx';
import CourseDetail from './CourseDetail.jsx';
import { api, useLoad, Screen, Card, Badge, Form, Field, t, fmtDate } from '../ui.jsx';

export function Courses({ parts, user }) {
  if (parts && parts[1] === 'quiz' && parts[2]) return <LmsQuiz id={parts[2]} />;
  if (parts && parts[1] && parts[1] !== 'quiz' && parts[1] !== 'c') return <CourseDetail id={parts[1]} />;
  const st = useLoad(() => api('GET', '/lms/courses'), []);
  return (
    <div><h1>{t('Courses')}</h1>
      <Screen state={st}>{(d) => (
        d.courses.length ? <div className="ccards">{d.courses.map((c, i) => (
          <a className="ccard" key={c.id} href={'#/lms/' + c.id}><div className={'cbanner cb' + (i % 6)}><span>{(c.subject_name || c.title).slice(0, 2).toUpperCase()}</span></div>
            <div className="cbody"><b>{c.title}</b>
              <span className="muted small">{[c.subject_name, c.class_name].filter(Boolean).join(' · ')}</span>
              <span className="muted small">{[c.lessons !== undefined && c.lessons + ' ' + t('lessons'), c.learners !== undefined && c.learners + ' ' + t('learners')].filter(Boolean).join(' · ')}</span>
              {c.avg_progress !== null && c.avg_progress !== undefined ? <div className="pbar"><div style={{ width: c.avg_progress + '%' }} /></div> : null}
              {c.status && c.status !== 'published' ? <Badge>{t(c.status[0].toUpperCase() + c.status.slice(1))}</Badge> : null}</div></a>))}</div> : <Card><p className="muted">{user && user.role === 'student' ? t('You are not enrolled in a course yet. Your courses appear here once a teacher adds you.') : t('You have no courses yet. They appear here once they are set up for your classes.')}</p></Card>
      )}</Screen>
    </div>
  );
}

const STATE_CLS = { overdue: 'bad', graded: 'ok', submitted: 'ok' };

function HwItem({ h, onDone }) {
  const [open, setOpen] = React.useState(false);
  const [msg, setMsg] = React.useState('');
  const editable = h.state !== 'graded';
  return (
    <div className="item"><div className="main">
      <span className="t">{h.title}</span>
      <div className="muted small">{[h.subject_name, t('Due') + ' ' + fmtDate(h.due_on), h.score != null ? h.score + '/' + h.max_score : ''].filter(Boolean).join(' · ')}</div>
      {h.details && <div className="small">{h.details}</div>}
      {h.rubric && <div className="small muted">{t('How it is marked') + ' (' + h.max_score + '): ' + h.rubric}</div>}
      {h.feedback && <div className="small">{t('Feedback') + ': ' + h.feedback}</div>}
      {msg && <div className="small" role="status">{msg}</div>}
      {editable && !open && <p><button className="btn alt" type="button" onClick={() => setOpen(true)}>{t(h.submitted_at ? 'Change answer' : 'Hand in')}</button></p>}
      {editable && open && (
        <Form label="Hand in" onSubmit={async (v) => {
          if (!String(v.body || '').trim()) throw new Error(t('Write an answer'));
          const r = await api('POST', '/my/homework/' + h.id + '/submit', { body: v.body });
          setMsg(r.late ? t('Handed in late.') : t('Handed in.')); setOpen(false); onDone();
        }}>
          <Field label="Your answer" name="body" area defaultValue={h.body || ''} />
          <p className="muted small">{t('To attach a photo or file, use the classic version.')} <a href="/#/myhw">{t('Open classic')}</a></p>
        </Form>
      )}
    </div>
      <Badge c={STATE_CLS[h.state] || ''}>{t(h.state[0].toUpperCase() + h.state.slice(1))}</Badge></div>
  );
}

export function MyHomework() {
  const [n, setN] = React.useState(0);
  const st = useLoad(() => api('GET', '/my/homework'), [n]);
  return (
    <div><h1>{t('My homework')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.homework.length ? d.homework.map((h) => <HwItem key={h.id} h={h} onDone={() => setN(n + 1)} />) : <p className="muted">{t('No homework set for you right now. It appears here when a teacher sets it.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

export function MyExams({ parts }) {
  if (parts && parts[1]) return <ExamTake id={parts[1]} />;
  const st = useLoad(() => api('GET', '/my/exams'), []);
  return (
    <div><h1>{t('My exams')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.exams.length ? d.exams.map((e) => (
          <div className="item" key={e.id}><div className="main"><a className="t" href={'#/myexams/' + e.id}>{e.title}</a>
            <div className="muted small">{[e.subject_name, fmtDate(e.held_on), e.questions + ' ' + t('questions'), e.points != null ? e.points + '/' + e.max_score : ''].filter(Boolean).join(' · ')}</div></div></div>
        )) : <p className="muted">{t('No open exams right now. A teacher opens one before its date.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}
