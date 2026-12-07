import React from 'react';
import { api, useLoad, Screen, Form, Field, Card, t } from '../ui.jsx';

export default function StudentNew() {
  const cl = useLoad(() => api('GET', '/classes?current=1'), []);
  return (
    <div>
      <p><a href="#/students">{t('Students')}</a></p>
      <h1>{t('Add student')}</h1>
      <Screen state={cl}>{(d) => (
        <Card>
          <Form label="Save" onSubmit={async (v) => {
            const body = { full_name: v.full_name, dob: v.dob, gender: v.gender, national_id: v.national_id, nationality: v.nationality, medical_notes: v.medical_notes };
            if (v.class_id) body.class_id = Number(v.class_id);
            const r = await api('POST', '/students', body);
            location.hash = '#/student/' + r.id;
          }}>
            <Field label="Full name" name="full_name" required />
            <Field label="Date of birth" name="dob" type="date" hint="Order: month / day / year" required />
            <Field label="Gender" name="gender" options={[['male', t('Male')], ['female', t('Female')]]} />
            <Field label="National ID" name="national_id" />
            <Field label="Nationality" name="nationality" />
            <Field label="Medical notes" name="medical_notes" area />
            <Field label="Class" name="class_id" options={[['', t('No class yet')], ...d.classes.map((c) => [String(c.id), (c.grade_name || '') + ' ' + c.name])]} />
          </Form>
        </Card>
      )}</Screen>
    </div>
  );
}
