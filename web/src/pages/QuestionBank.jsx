import React, { useState } from 'react';
import { api, useLoad, Screen, Form, Field, Card, Badge, t } from '../ui.jsx';

// Teacher question bank: filter by subject, add multiple choice questions, delete (or archive when used in an exam).
export default function QuestionBank({ query }) {
  const sub = query.get('subject') || '';
  const [n, setN] = useState(0);
  const [msg, setMsg] = useState('');
  const subs = useLoad(() => api('GET', '/subjects'), []);
  const qs = useLoad(() => api('GET', '/questions' + (sub ? '?subject_id=' + sub : '')), [sub, n]);
  return (
    <div><h1>{t('Question bank')}</h1>
      <Screen state={subs}>{(sd) => (
        <div>
          <form className="row" onSubmit={(e) => { e.preventDefault(); location.hash = '#/questions' + (e.target.subject.value ? '?subject=' + e.target.subject.value : ''); }}>
            <div className="field"><select name="subject" defaultValue={sub} aria-label={t('Subject')}>
              <option value="">{t('All subjects')}</option>
              {sd.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></div>
            <button className="btn alt" type="submit">{t('Show')}</button>
          </form>
          {msg && <p className="muted" role="status">{msg}</p>}
          <Screen state={qs}>{(d) => (
            <Card>{d.questions.length ? d.questions.map((q) => (
              <div className="item" key={q.id}><div className="main">
                <span className="t">{q.text}</span>
                <div className="small">{q.options.map((o, i) => <div key={i}>{(i === q.correct_index ? '✓ ' : '· ') + o}</div>)}</div>
                <div className="muted small">{q.points + ' ' + t('pts')} <Badge>{q.difficulty}</Badge></div>
              </div>
                <button className="btn alt" type="button" onClick={async () => {
                  if (!window.confirm(t('Delete this question?'))) return;
                  try { const r = await api('DELETE', '/questions/' + q.id); setMsg(r.archived ? t('Used in an exam, so it was archived.') : t('Deleted.')); setN(n + 1); } catch (e) { setMsg(e.message); }
                }}>{t('Delete')}</button></div>
            )) : <p className="muted">{t('No questions yet. Add the first one with the form below.')}</p>}</Card>
          )}</Screen>
          <h2>{t('Add question')}</h2>
          <Card>
            <Form label="Add question" onSubmit={async (v) => {
              const options = [v.o1, v.o2, v.o3, v.o4].map((o) => String(o || '').trim()).filter(Boolean);
              const chosen = [v.o1, v.o2, v.o3, v.o4][Number(v.correct) - 1];
              if (!String(chosen || '').trim()) throw new Error(t('The correct answer must be one of the filled options'));
              const correct_index = [v.o1, v.o2, v.o3, v.o4].slice(0, Number(v.correct)).filter((o) => String(o || '').trim()).length - 1;
              await api('POST', '/questions', { subject_id: Number(v.subject_id), text: v.text, options, correct_index, points: v.points || 1, difficulty: v.difficulty });
              setMsg(t('Question added.')); setN(n + 1);
            }}>
              <Field label="Subject" name="subject_id" options={sd.subjects.map((s) => [String(s.id), s.name])} />
              <Field label="Question" name="text" area required />
              <Field label="Option 1" name="o1" />
              <Field label="Option 2" name="o2" />
              <Field label="Option 3 (optional)" name="o3" />
              <Field label="Option 4 (optional)" name="o4" />
              <Field label="Correct option" name="correct" options={[['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]} />
              <Field label="Points" name="points" type="number" min="1" defaultValue="1" />
              <Field label="Difficulty" name="difficulty" defaultValue="medium" options={[['easy', t('Easy')], ['medium', t('Medium')], ['hard', t('Hard')]]} />
            </Form>
          </Card>
        </div>
      )}</Screen>
    </div>
  );
}
