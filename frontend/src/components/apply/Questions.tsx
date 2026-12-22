/** Questions of the mentee application form (labels and options from utils/applicationForm). */
import React from 'react';
import { LABELS, OPTIONS, OTHER, type ApplicationFormState, type ChoiceKey } from '../../utils/applicationForm';
import { inputBlur, inputClass, inputFocus } from './inputStyle';

export type SetAnswer = <K extends keyof ApplicationFormState>(name: K, value: ApplicationFormState[K]) => void;

const ACCENT = { accentColor: '#E8722E' };

function Question({ label, required, htmlFor, hint, children }: { label: string; required?: boolean; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  const title = (
    <>
      {label} {required ? <span className="text-red-500">*</span> : <span className="text-gray-400 text-xs">(Optional)</span>}
    </>
  );
  return htmlFor ? (
    <div>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-gray-700 mb-2">{title}</label>
      {children}
    </div>
  ) : (
    <fieldset>
      <legend className="block text-sm font-medium text-gray-700 mb-2">{title}</legend>
      {hint && <p className="text-xs text-gray-500 -mt-1 mb-2">{hint}</p>}
      {children}
    </fieldset>
  );
}

type TextKey = 'first_name' | 'middle_name' | 'last_name' | 'phone' | 'email' | 'field_of_study' | 'background' | 'location' | 'goals';

export function TextQuestion({ name, form, set, required, long, type = 'text', placeholder, autoComplete }: {
  name: TextKey; form: ApplicationFormState; set: SetAnswer; required?: boolean; long?: boolean;
  type?: string; placeholder?: string; autoComplete?: string;
}) {
  const common = {
    id: `apply-${name}`,
    name,
    required,
    value: form[name],
    placeholder,
    autoComplete,
    maxLength: long ? 5000 : 255,
    onFocus: inputFocus,
    onBlur: inputBlur,
  };
  return (
    <Question label={LABELS[name]} required={required} htmlFor={common.id}>
      {long ? (
        <textarea {...common} rows={4} className={`${inputClass} resize-y`} onChange={(e) => set(name, e.target.value)} />
      ) : (
        <input {...common} type={type} className={inputClass} onChange={(e) => set(name, e.target.value)} />
      )}
    </Question>
  );
}

function OtherText({ name, value, set, required }: { name: keyof ApplicationFormState; value: string; set: SetAnswer; required: boolean }) {
  return (
    <input
      type="text"
      aria-label="Other (please specify)"
      required={required}
      maxLength={255}
      value={value}
      placeholder="Please specify"
      onChange={(e) => set(name, e.target.value as never)}
      onFocus={inputFocus}
      onBlur={inputBlur}
      className={`${inputClass} mt-2`}
    />
  );
}

type SingleKey = Exclude<ChoiceKey, 'guidance_areas'>;

/** One option (radio buttons); "Other" opens a text box. */
export function ChoiceQuestion({ name, form, set }: { name: SingleKey; form: ApplicationFormState; set: SetAnswer }) {
  const value = form[name];
  const otherKey = `${name}_other` as keyof ApplicationFormState;
  return (
    <Question label={LABELS[name]} required>
      <div className="space-y-2">
        {OPTIONS[name].map((option) => (
          <label key={option} className="flex items-center gap-3 text-gray-700 cursor-pointer">
            <input type="radio" name={name} value={option} required checked={value === option} onChange={() => set(name, option)} className="h-4 w-4" style={ACCENT} />
            {option}
          </label>
        ))}
      </div>
      {value === OTHER && <OtherText name={otherKey} value={String(form[otherKey] ?? '')} set={set} required />}
    </Question>
  );
}

/** Tick all that apply; at least one is required (checked again on the server). */
export function GuidanceQuestion({ form, set }: { form: ApplicationFormState; set: SetAnswer }) {
  const picked = form.guidance_areas;
  const toggle = (option: string) => set('guidance_areas', picked.includes(option) ? picked.filter((p) => p !== option) : [...picked, option]);
  return (
    <Question label={LABELS.guidance_areas} required hint="Tick all that apply.">
      <div className="space-y-2">
        {OPTIONS.guidance_areas.map((option, i) => (
          <label key={option} className="flex items-center gap-3 text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              value={option}
              checked={picked.includes(option)}
              onChange={() => toggle(option)}
              // The browser asks for at least one tick before submitting
              required={i === 0 && picked.length === 0}
              className="h-4 w-4"
              style={ACCENT}
            />
            {option}
          </label>
        ))}
      </div>
      {picked.includes(OTHER) && <OtherText name="guidance_areas_other" value={form.guidance_areas_other} set={set} required />}
    </Question>
  );
}
