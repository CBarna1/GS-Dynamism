import { describe, expect, it } from 'vitest';
import { OPTIONS, answerRows, emptyForm, toPayload } from './applicationForm';

describe('application form', () => {
  it('has the same options as the Google form (and the backend list)', () => {
    expect(OPTIONS.gender).toEqual(['Male', 'Female', 'Prefer not to say']);
    expect(OPTIONS.applicant_status).toEqual(['Student', 'Graduand/Graduate', 'Emerging Professional', 'Other']);
    expect(OPTIONS.year_of_study).toEqual(['First Year', 'Second Year', 'Third Year', 'Fourth Year', 'Not Applicable', 'Other']);
    expect(OPTIONS.institution).toEqual(['CBU', 'UNZA', 'UNILUS', 'Evelyn Hone', 'Mulungushi University', 'Kwame Nkrumah University', 'Not Applicable', 'Other']);
    expect(OPTIONS.guidance_areas).toEqual(['Personal Development', 'Career Growth', 'Networking', 'Leadership Skills', 'Marketing & Branding', 'Other']);
    expect(OPTIONS.weekly_time).toEqual(['Less than 1 hour', '1–2 hours', '3–5 hours', 'More than 5 hours']);
    expect(OPTIONS.has_internet).toEqual(['Yes', 'No']);
    expect(OPTIONS.heard_about).toEqual(['Social Media', 'Family/Friends', 'Website', 'Other']);
  });

  it('sends "Other" text only for questions answered "Other"', () => {
    const form = { ...emptyForm(), institution: 'Other', institution_other: 'ZCAS', heard_about: 'Website', heard_about_other: 'left over', guidance_areas: ['Networking'], guidance_areas_other: 'left over' };
    const payload = toPayload(form);
    expect(payload.institution_other).toBe('ZCAS');
    expect(payload.heard_about_other).toBe('');
    expect(payload.guidance_areas_other).toBe('');
    expect(payload.guidance_areas).toEqual(['Networking']);
  });

  it('lists every answer for the admin in question order, with readable values', () => {
    const rows = answerRows({
      first_name: 'Jane', middle_name: null, last_name: 'Doe', gender: 'Female', phone: '0977', email: 'j@x.com',
      applicant_status: 'emerging_professional', applicant_status_other: null, year_of_study: 'Not Applicable',
      field_of_study: 'Banking', background: 'Degree', institution: 'UNZA', location: 'Lusaka, Zambia', goals: 'Grow',
      guidance_areas: ['Networking', 'Public speaking'], weekly_time: '1–2 hours', has_internet: false, heard_about: 'Website',
    });
    expect(rows.map(([label]) => label)[0]).toBe('Middle Name');
    expect(Object.fromEntries(rows)).toMatchObject({
      'Middle Name': '—',
      'What is your current academic/professional status?': 'Emerging Professional',
      'What areas do you need the most guidance or mentorship in?': 'Networking, Public speaking',
      'Do you have access to reliable internet and the necessary technology for virtual meetings?': 'No',
      'Please provide details about your highest level of education': 'Degree',
    });
  });

  it('shows "Other: …" for a typed applicant type and dashes for applications made before the new form', () => {
    const rows = Object.fromEntries(answerRows({ applicant_status: 'other', applicant_status_other: 'Intern' }));
    expect(rows['What is your current academic/professional status?']).toBe('Other: Intern');
    expect(rows['Your Gender']).toBe('—');
    expect(rows['Do you have access to reliable internet and the necessary technology for virtual meetings?']).toBe('—');
  });
});
