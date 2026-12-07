import React, { useState, useEffect } from 'react';
import { api, useLoad, Screen, Card, Err, t, useClassLabel, fmtDate } from '../ui.jsx';

function Scores({ id }) {
  const st = useLoad(() => api('GET', '/assessments/' + id), [id]);
  const [vals, setVals] = useState({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { setVals({}); setMsg(''); setErr(''); }, [id]);
  const save = async (d) => {
    setErr(''); setMsg('');
    const scores = d.roster.map((r) => ({ student_id: r.student_id, score: vals[r.student_id] !== undefined ? vals[r.student_id] : r.score }))
      .filter((s) => s.score !== null && s.score !== undefined && s.score !== '');
    if (!scores.length) { setErr(t('Enter at least one score.')); return; }
    try { const r = await api('PUT', '/assessments/' + id + '/scores', { scores }); setMsg(t('Saved.') + ' ' + r.saved); } catch (e) { setErr(e.message); }
  };
  return (
    <Screen state={st}>{(d) => (
      <div>
        <p><a href={'#/grades?class=' + d.assessment.class_id}>{t('Back')}</a></p>
        <h1>{d.assessment.title}</h1>
        <p className="muted">{t('Maximum') + ': ' + d.assessment.max_score}</p>
        <Card>
          {d.roster.map((r) => (
            <div className="item" key={r.student_id}><div className="main"><span className="t">{r.full_name}</span></div>
              <input type="number" min="0" max={d.assessment.max_score} step="any" aria-label={r.full_name} style={{ width: 90 }}
                value={vals[r.student_id] !== undefined ? vals[r.student_id] : (r.score === null || r.score === undefined ? '' : r.score)}
                onChange={(e) => setVals({ ...vals, [r.student_id]: e.target.value })} /></div>
          ))}
          <Err>{err}</Err>{msg && <p role="status">{msg}</p>}
          <button className="btn" onClick={() => save(d)}>{t('Save')}</button>
        </Card>
      </div>
    )}</Screen>
  );
}

function List({ cls, setCls }) {
  const cl = useLoad(() => api('GET', '/classes?current=1'), []);
  const as = useLoad(() => (cls ? api('GET', '/classes/' + cls + '/assessments') : Promise.resolve({ assessments: [] })), [cls]);
  return (
    <div><h1>{t('Grades')}</h1>
      <Screen state={cl}>{(d) => (
        <div className="field"><select aria-label={t('Class')} value={cls} onChange={(e) => setCls(e.target.value)}>
          <option value="">{t('Choose a class')}</option>
          {d.classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</select></div>
      )}</Screen>
      {cls && <Screen state={as}>{(d) => (
        <Card>{d.assessments.length ? d.assessments.map((a) => (
          <div className="item" key={a.id}><div className="main"><a className="t" href={'#/grades/' + a.id}>{a.title}</a>
            <div className="muted small">{[a.subject_name, fmtDate(a.held_on), '/' + a.max_score].filter(Boolean).join(' · ')}</div></div></div>
        )) : <p className="muted">{t('No assessments yet. An assessment appears here once a mark is recorded for it.')}</p>}</Card>
      )}</Screen>}
    </div>
  );
}

export default function Grades({ parts, query }) {
  const classLabel = useClassLabel();
  const [cls, setCls] = useState(query.get('class') || '');
  if (parts[1]) return <Scores id={parts[1]} />;
  return <List cls={cls} setCls={setCls} />;
}
