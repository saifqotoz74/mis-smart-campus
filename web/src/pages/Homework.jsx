import React from 'react';
import { api, useLoad, Screen, Card, Badge, Form, Field, t, useClassLabel, fmtDate, fmtDateTime } from '../ui.jsx';

function Handins({ id }) {
  const [n, setN] = React.useState(0), [msg, setMsg] = React.useState('');
  const st = useLoad(() => api('GET', '/homework/' + id + '/submissions'), [id, n]);
  return (
    <div><p><a className="backlink" href="#/homework">{t('Homework')}</a></p>
      <Screen state={st}>{(d) => (
        <div><h1>{d.homework.title}</h1>
          <p className="muted">{t('Due') + ' ' + fmtDate(d.homework.due_on) + ' · ' + t('Out of') + ' ' + d.homework.max_score}</p>
          {d.homework.rubric && <p className="small">{d.homework.rubric}</p>}
          {msg && <p className="muted" role="status">{msg}</p>}
          <Card>{d.submissions.map((s) => (
            <div className="item" key={s.student_id}><div className="main"><span className="t">{s.full_name}</span>
              {s.submitted_at ? <div className="muted small">{t('Handed in') + ' ' + fmtDateTime(s.submitted_at)}{s.late ? ' · ' + t('Late') : ''}{s.file_name ? ' · ' + s.file_name : ''}</div> : <div className="muted small">{t('Not handed in')}</div>}
              {s.body && <p className="small">{s.body}</p>}
              {s.submitted_at && d.homework.can_grade && (
                <Form label={s.graded_at ? 'Update grade' : 'Save grade'} onSubmit={async (v) => { await api('PUT', '/homework/' + id + '/submissions/' + s.student_id, { score: v.score, feedback: v.feedback }); setMsg(s.full_name + ': ' + t('graded')); setN((x) => x + 1); }}>
                  <Field label="Score" name="score" type="number" step="0.5" min="0" max={d.homework.max_score} defaultValue={s.score === null || s.score === undefined ? '' : s.score} required />
                  <Field label="Feedback" name="feedback" defaultValue={s.feedback || ''} />
                </Form>
              )}</div>
              {s.graded_at ? <Badge c="ok">{s.score + '/' + d.homework.max_score}</Badge> : null}</div>
          ))}</Card>
        </div>
      )}</Screen>
    </div>
  );
}

function ClassHw({ cid }) {
  const [n, setN] = React.useState(0), [k, setK] = React.useState(0);
  const st = useLoad(async () => { const [h, c] = await Promise.all([api('GET', '/classes/' + cid + '/homework'), api('GET', '/classes/' + cid)]); return { h: h.homework, c }; }, [cid, n]);
  return (
    <Screen state={st}>{(d) => (
      <div>
        <Card>{d.h.length ? d.h.map((x) => (
          <div className="item" key={x.id}><div className="main"><span className="t">{x.title}</span>
            <div className="muted small">{x.subject_name + ' · ' + t('Due') + ' ' + fmtDate(x.due_on)}</div>
            {x.details && <div className="small">{x.details}</div>}
            <p><a className="btn alt" href={'#/homework/sub/' + x.id}>{t('Hand-ins')}</a></p></div></div>
        )) : <p className="muted">{t('No homework yet. Set the first one with the form below.')}</p>}</Card>
        <h2>{t('Set homework')}</h2>
        <Card><Form key={k} label="Set homework" onSubmit={async (v) => { await api('POST', '/classes/' + cid + '/homework', { title: v.title, subject_id: Number(v.subject_id), due_on: v.due_on, details: v.details }); setK(k + 1); setN(n + 1); }}>
          <Field label="Title" name="title" required />
          <Field label="Subject" name="subject_id" options={d.c.subjects.map((x) => [x.subject_id, x.name])} />
          <Field label="Due date" name="due_on" type="date" hint="Order: month / day / year" required />
          <Field label="Details" name="details" area />
        </Form></Card>
      </div>
    )}</Screen>
  );
}

export default function Homework({ parts }) {
  const classLabel = useClassLabel();
  if (parts && parts[1] === 'sub' && parts[2]) return <Handins id={parts[2]} />;
  const cid = parts && parts[1];
  const st = useLoad(() => api('GET', '/classes'), []);
  return (
    <div><h1>{t('Homework')}</h1>
      <Screen state={st}>{(d) => (
        <div className="field"><label htmlFor="f-cls">{t('Class')}</label>
          <select id="f-cls" value={cid || ''} onChange={(e) => { location.hash = '#/homework' + (e.target.value ? '/' + e.target.value : ''); }}>
            <option value="">{t('Choose a class')}</option>
            {d.classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}
          </select></div>
      )}</Screen>
      {cid && <ClassHw cid={cid} />}
    </div>
  );
}
