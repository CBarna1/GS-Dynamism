/**
 * The mentee application form: the 17 questions of the Cohort 7 Google form.
 * The backend checks every answer against the same lists
 * (backend/lib/applicationForm.js): keep the two the same.
 */

export const OTHER = 'Other';

export const OPTIONS = {
  gender: ['Male', 'Female', 'Prefer not to say'],
  applicant_status: ['Student', 'Graduand/Graduate', 'Emerging Professional', OTHER],
  year_of_study: ['First Year', 'Second Year', 'Third Year', 'Fourth Year', 'Not Applicable', OTHER],
  institution: ['CBU', 'UNZA', 'UNILUS', 'Evelyn Hone', 'Mulungushi University', 'Kwame Nkrumah University', 'Not Applicable', OTHER],
  guidance_areas: ['Personal Development', 'Career Growth', 'Networking', 'Leadership Skills', 'Marketing & Branding', OTHER],
  weekly_time: ['Less than 1 hour', '1–2 hours', '3–5 hours', 'More than 5 hours'],
  has_internet: ['Yes', 'No'],
  heard_about: ['Social Media', 'Family/Friends', 'Website', OTHER],
} as const;

export type ChoiceKey = keyof typeof OPTIONS;

export const LABELS = {
  first_name: 'Please enter your First name',
  middle_name: 'Middle Name',
  last_name: 'Surname',
  gender: 'Your Gender',
  phone: 'Phone Number (Active WhatsApp Number)',
  email: 'Email Address',
  applicant_status: 'What is your current academic/professional status?',
  year_of_study: 'If applicable, kindly state your current year of study.',
  field_of_study: 'What is your current job or field of study?',
  background: 'Please provide details about your highest level of education',
  institution: 'If applicable, please state the university or college you are currently attending or attended.',
  location: 'Where are you currently located? (City, Country)',
  goals: 'Why do you want to join the Guiding Stars Mentorship Program? Briefly describe your motivation for applying.',
  guidance_areas: 'What areas do you need the most guidance or mentorship in?',
  weekly_time: 'How much time can you commit to the program each week?',
  has_internet: 'Do you have access to reliable internet and the necessary technology for virtual meetings?',
  heard_about: 'How did you hear about the Guiding Stars Mentorship Program?',
} as const;

/** What the applicant has filled in so far ("…_other" holds the typed text for "Other"). */
export interface ApplicationFormState {
  first_name: string; middle_name: string; last_name: string; gender: string; phone: string; email: string;
  applicant_status: string; applicant_status_other: string; year_of_study: string; year_of_study_other: string;
  field_of_study: string; background: string; institution: string; institution_other: string; location: string;
  goals: string; guidance_areas: string[]; guidance_areas_other: string; weekly_time: string; has_internet: string;
  heard_about: string; heard_about_other: string;
}

export const emptyForm = (): ApplicationFormState => ({
  first_name: '', middle_name: '', last_name: '', gender: '', phone: '', email: '',
  applicant_status: '', applicant_status_other: '', year_of_study: '', year_of_study_other: '',
  field_of_study: '', background: '', institution: '', institution_other: '', location: '',
  goals: '', guidance_areas: [], guidance_areas_other: '', weekly_time: '', has_internet: '',
  heard_about: '', heard_about_other: '',
});

/** The body to POST: leftover "Other" text is dropped when "Other" is no longer chosen. */
export function toPayload(form: ApplicationFormState) {
  const otherText = (chosen: boolean, text: string) => (chosen ? text : '');
  return {
    ...form,
    applicant_status_other: otherText(form.applicant_status === OTHER, form.applicant_status_other),
    year_of_study_other: otherText(form.year_of_study === OTHER, form.year_of_study_other),
    institution_other: otherText(form.institution === OTHER, form.institution_other),
    heard_about_other: otherText(form.heard_about === OTHER, form.heard_about_other),
    guidance_areas_other: otherText(form.guidance_areas.includes(OTHER), form.guidance_areas_other),
  };
}

/** A stored application as the admin API returns it (older applications have nulls). */
export interface StoredAnswers {
  middle_name?: string | null; gender?: string | null; applicant_status?: string | null; applicant_status_other?: string | null;
  year_of_study?: string | null; field_of_study?: string | null; background?: string | null; institution?: string | null;
  location?: string | null; goals?: string | null; guidance_areas?: string[] | null; weekly_time?: string | null;
  has_internet?: boolean | null; heard_about?: string | null;
  [key: string]: unknown;
}

const APPLICANT_TYPES: Record<string, string> = { student: 'Student', graduand: 'Graduand/Graduate', emerging_professional: 'Emerging Professional' };

export function applicantType(a: StoredAnswers): string | null {
  if (a.applicant_status === 'other') return `Other: ${a.applicant_status_other || ''}`.trim();
  return (a.applicant_status && APPLICANT_TYPES[a.applicant_status]) || null;
}

/** [question, answer] pairs for the admin, in form order; name, phone and email are shown elsewhere. */
export function answerRows(a: StoredAnswers): Array<[string, string]> {
  const dash = (v: string | null | undefined) => (v && String(v).trim() ? String(v) : '—');
  return [
    [LABELS.middle_name, dash(a.middle_name)],
    [LABELS.gender, dash(a.gender)],
    [LABELS.applicant_status, dash(applicantType(a))],
    [LABELS.year_of_study, dash(a.year_of_study)],
    [LABELS.field_of_study, dash(a.field_of_study)],
    [LABELS.background, dash(a.background)],
    [LABELS.institution, dash(a.institution)],
    [LABELS.location, dash(a.location)],
    [LABELS.goals, dash(a.goals)],
    [LABELS.guidance_areas, dash((a.guidance_areas || []).join(', '))],
    [LABELS.weekly_time, dash(a.weekly_time)],
    [LABELS.has_internet, a.has_internet == null ? '—' : a.has_internet ? 'Yes' : 'No'],
    [LABELS.heard_about, dash(a.heard_about)],
  ];
}
