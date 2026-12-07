import React, { useState } from 'react';
import { api, useLoad, Screen, Form, Field, Card, t, useClassLabel } from '../ui.jsx';

// Edit details and change class for one student. Same API as classic.
export default function StudentEdit({ s, onDone }) {
  const classLabel = useClassLabel();
  const [open, setOpen] = useState(false);
  const cl = useLoad(() => (open ? api('GET', '/classes?current=1') : Promise.resolve(null)), [open]);
  if (!open) return <p><button className="btn alt" type="button" onClick={() => setOpen(true)}>{t('Edit student')}</button></p>;
  return (
    <div>
      <h2>{t('Edit student')}</h2>
      <Card>
        <Form onSubmit={async (v) => {
          await api('PATCH', '/students/' + s.id, { full_name: v.full_name, dob: v.dob, gender: v.gender, national_id: v.national_id, nationality: v.nationality, medical_notes: v.medical_notes });
          onDone();
        }}>
          <Field label="Full name" name="full_name" required defaultValue={s.full_name || ''} />
          <Field label="Date of birth" name="dob" type="date" hint="Order: month / day / year" required defaultValue={s.dob || ''} />
          <Field label="Gender" name="gender" defaultValue={s.gender || 'male'} options={[['male', t('Male')], ['female', t('Female')]]} />
          <Field label="National ID" name="national_id" defaultValue={s.national_id || ''} />
          <Field label="Nationality" name="nationality" defaultValue={s.nationality || ''} />
          <Field label="Medical notes" name="medical_notes" area defaultValue={s.medical_notes || ''} />
        </Form>
      </Card>
      <h2>{t('Change class')}</h2>
      <Screen state={cl}>{(d) => d && (
        <Card>
          <Form label="Enroll" onSubmit={async (v) => {
            if (!v.class_id) throw new Error(t('Choose a class'));
            await api('POST', '/students/' + s.id + '/enroll', { class_id: Number(v.class_id) });
            onDone();
          }}>
            <Field label="Class" name="class_id" options={[['', t('Choose a class')], ...d.classes.map((c) => [String(c.id), classLabel(c)])]} />
          </Form>
        </Card>
      )}</Screen>
    </div>
  );
}
