import React, { useState } from 'react';
import { api, useLoad, Screen, Form, Field, Card, Badge, t, useClassLabel, fmtDate, fmtDateTime } from '../ui.jsx';

const FLOW = { submitted: ['review', 'rejected'], review: ['interview', 'accepted', 'waitlisted', 'rejected'], interview: ['accepted', 'waitlisted', 'rejected'], waitlisted: ['accepted', 'rejected'], rejected: ['review'], accepted: [], enrolled: [] };
const cap = (s) => t(s[0].toUpperCase() + s.slice(1));

function Enroll({ a, onDone }) {
  const cl = useLoad(() => api('GET', '/classes?year_id=' + a.year_id), [a.id]);
  return (
    <Screen state={cl}>{(d) => {
      const opts = d.classes.filter((c) => c.grade_id === a.grade_id);
      return (
        <Card>
          <Form label="Enroll" onSubmit={async (v) => {
            if (!v.class_id) throw new Error(t('Choose a class'));
            const r = await api('POST', '/applications/' + a.id + '/enroll', { class_id: Number(v.class_id) });
            location.hash = '#/student/' + r.student_id;
          }}>
            <Field label="Class" name="class_id" options={[['', t('Choose a class')], ...opts.map((c) => [String(c.id), classLabel(c)])]} />
          </Form>
        </Card>
      );
    }}</Screen>
  );
}

// One application: details, move it along the admissions flow, enroll when accepted.
export default function ApplicationDetail({ id }) {
  const classLabel = useClassLabel();
  const [n, setN] = useState(0);
  const st = useLoad(() => api('GET', '/applications/' + encodeURIComponent(id)), [id, n]);
  return (
    <div>
      <p><a href="#/admissions">{t('Admissions')}</a></p>
      <Screen state={st}>{(d) => {
        const a = d.application, next = FLOW[a.status] || [];
        return (
          <div>
            <h1>{a.applicant_name}</h1>
            <p className="muted">{[a.grade_name, a.year_name].join(' · ')} <Badge>{cap(a.status)}</Badge></p>
            <Card>
              <p>{t('Date of birth') + ': ' + fmtDate(a.dob) + ' · ' + (a.gender === 'female' ? t('Female') : t('Male'))}</p>
              <p>{t('Guardian') + ': ' + [a.guardian_name, a.guardian_phone, a.guardian_email].filter(Boolean).join(' · ')}</p>
              {a.score != null && a.score !== '' && <p>{t('Score') + ': ' + a.score}</p>}
              {a.interview_at && <p>{t('Interview') + ': ' + fmtDateTime(a.interview_at)}</p>}
              {a.notes && <p>{a.notes}</p>}
            </Card>
            {next.length > 0 && (<>
              <h2>{t('Move to')}</h2>
              <Card>
                <Form label="Update" onSubmit={async (v) => {
                  const body = { status: v.status, notes: v.notes };
                  if (v.score !== '') body.score = v.score;
                  if (v.status === 'interview') body.interview_at = v.interview_at;
                  await api('POST', '/applications/' + a.id + '/status', body);
                  setN(n + 1);
                }}>
                  <Field label="Status" name="status" options={next.map((s) => [s, cap(s)])} />
                  <Field label="Interview time (needed for interview)" name="interview_at" type="datetime-local" />
                  <Field label="Score (0 to 100)" name="score" type="number" min="0" max="100" defaultValue={a.score == null ? '' : a.score} />
                  <Field label="Notes" name="notes" area defaultValue={a.notes || ''} />
                </Form>
              </Card>
            </>)}
            {a.status === 'accepted' && (<><h2>{t('Enroll')}</h2><Enroll a={a} /></>)}
            {a.status === 'enrolled' && a.student_id && <p><a className="btn" href={'#/student/' + a.student_id}>{t('Open student')}</a></p>}
          </div>
        );
      }}</Screen>
    </div>
  );
}
