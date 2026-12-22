import React, { useCallback, useEffect, useRef, useState } from 'react';
import Footer from '../components/Footer';
import ApplicationCountdown from '../components/ApplicationCountdown';
import MathCaptcha, { type MathCaptchaHandle } from '../components/MathCaptcha';
import api from '../services/api';
import { SEOHelmet } from '../hooks/useSEO';
import { emptyForm, toPayload, type ApplicationFormState } from '../utils/applicationForm';
import { ChoiceQuestion, GuidanceQuestion, TextQuestion, type SetAnswer } from '../components/apply/Questions';
import { inputBlur, inputClass, inputFocus } from '../components/apply/inputStyle';
import { errorMessage } from '../components/cohorts/ui';

const ApplyPage = () => {
  const [form, setForm] = useState<ApplicationFormState>(emptyForm);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [checkingWindow, setCheckingWindow] = useState(true);
  // Which cohort is taking applications (from the admin Cohorts page)
  const [intake, setIntake] = useState<{ state: 'scheduled' | 'open' | 'closed'; number?: number; opens_at?: string } | null>(null);
  const [content, setContent] = useState<Record<string, string>>({});

  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const captchaRef = useRef<MathCaptchaHandle>(null);

  useEffect(() => {
    const loadContent = api.get('/content')
      .then(res => setContent(res.data?.data || {}))
      .catch(err => console.error('Failed to load content:', err));
    // If the intake can't be loaded, show the form: the server still refuses closed applications
    const loadIntake = api.get('/cohorts/intake')
      .then(res => setIntake(res.data?.data || null))
      .catch(err => console.error('Failed to load intake:', err));
    Promise.all([loadContent, loadIntake]).finally(() => setCheckingWindow(false));
  }, []);

  // useCallback: the countdown's effect depends on this function
  const openNow = useCallback(() => setIntake(prev => (prev ? { ...prev, state: 'open' } : prev)), []);

  const set: SetAnswer = (name, value) => {
    setForm(prev => ({ ...prev, [name]: value }));
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await api.post('/mentees', {
        ...toPayload(form),
        captcha_token: captchaToken,
        captcha_answer: captchaAnswer,
      });

      if (response.data.success) {
        setSubmitted(true);
      }
    } catch (err) {
      setError(errorMessage(err, 'Something went wrong. Please try again.'));
      captchaRef.current?.refresh();
    } finally {
      setLoading(false);
    }
  };


  if (submitted) {
    return (
      <>
        <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4 mt-20">
          <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-xl border border-gray-200">
            <div className="text-center">
              <div
                className="mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-4"
                style={{ background: 'rgba(255, 145, 72, 0.15)' }}
              >
                <svg
                  className="w-10 h-10"
                  style={{ color: '#FF9148' }}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h2 className="text-3xl font-bold mb-3" style={{ color: '#E8722E' }}>
                Application Submitted!
              </h2>
              <p className="text-gray-600 mb-6">
                Thank you, <span className="font-semibold text-gray-800">{form.first_name}</span>! We'll review
                your application and email you at{' '}
                <span className="font-semibold text-gray-800">{form.email}</span>.
              </p>
              {content.apply_whatsapp_link && (
                <div className="mb-6 rounded-xl border border-green-200 bg-green-50 p-4 text-left">
                  <p className="font-semibold text-gray-800 mb-1">Final step: stay connected</p>
                  <p className="text-sm text-gray-600 mb-3">
                    Join our general WhatsApp group for updates, announcements and guidance while we review applications.
                    Joining the group does not affect the outcome of your application.
                  </p>
                  <a
                    href={content.apply_whatsapp_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
                  >
                    Join the WhatsApp group
                  </a>
                </div>
              )}
              <button
                onClick={() => window.location.href = '/'}
                className="w-full text-white py-3 rounded-lg font-semibold transition"
                style={{ background: 'linear-gradient(135deg, #FF9148, #E8722E)' }}
              >
                Return to Home
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (checkingWindow) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="w-10 h-10 border-4 border-gray-200 border-t-[#FF9148] rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <>
      {/* SEO Meta Tags */}
      <SEOHelmet pageName="apply" />

      <div
        className="min-h-screen py-12 px-4"
        style={{
          backgroundImage: `linear-gradient(rgba(0, 0, 0, 0.3), rgba(0, 0, 0, 0.3)), url("${content.apply_bg_image || '/img/corporate image 3.jpeg'}")`,
          backgroundAttachment: 'fixed',
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      >
        {intake?.state === 'scheduled' && intake.opens_at ? (
          <div>
            <h1 className="text-center text-4xl font-bold text-white mb-6 drop-shadow">Cohort {intake.number}</h1>
            <ApplicationCountdown targetDate={new Date(intake.opens_at)} onComplete={openNow} />
          </div>
        ) : intake?.state === 'closed' ? (
          <div className="max-w-xl mx-auto bg-white shadow-2xl rounded-2xl p-10 text-center relative z-10">
            <h1 className="text-3xl font-bold text-gray-800 mb-4">Mentee Application</h1>
            <p className="text-gray-600 whitespace-pre-line">
              {content.apply_closed_message || 'Applications are currently closed. Follow us for the next intake.'}
            </p>
          </div>
        ) : (
        <div className="max-w-2xl mx-auto bg-white shadow-2xl rounded-2xl overflow-hidden relative z-10">

          {/* Form Header */}
          <div
            className="p-8 text-white"
            style={{ background: 'linear-gradient(135deg, #FF9148 0%, #E8722E 100%)' }}
          >
            <h1 className="text-4xl font-bold mb-2">Mentee Application</h1>
            <p className="opacity-90">
              {intake?.number ? `Applying for Cohort ${intake.number}` : 'Join our mentorship program'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-8 space-y-6">

            {/* Error Banner */}
            {error && (
              <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded">
                <div className="flex">
                  <svg className="h-5 w-5 text-red-400 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                  </svg>
                  <div className="ml-3">
                    <p className="text-sm text-red-700 font-medium">Error</p>
                    <p className="text-sm text-red-600 mt-1">{error}</p>
                  </div>
                </div>
              </div>
            )}

            <p className="text-sm text-gray-500">
              Kindly complete this application with accurate information. Questions marked <span className="text-red-500">*</span> are required.
            </p>

            <TextQuestion name="first_name" form={form} set={set} required autoComplete="given-name" />
            <TextQuestion name="middle_name" form={form} set={set} autoComplete="additional-name" />
            <TextQuestion name="last_name" form={form} set={set} required autoComplete="family-name" />
            <ChoiceQuestion name="gender" form={form} set={set} />
            <TextQuestion name="phone" form={form} set={set} required type="tel" autoComplete="tel" placeholder="+260 97 000 0000" />
            <TextQuestion name="email" form={form} set={set} required type="email" autoComplete="email" />
            <ChoiceQuestion name="applicant_status" form={form} set={set} />
            <ChoiceQuestion name="year_of_study" form={form} set={set} />
            <TextQuestion name="field_of_study" form={form} set={set} required />
            <TextQuestion name="background" form={form} set={set} required long />
            <ChoiceQuestion name="institution" form={form} set={set} />
            <TextQuestion name="location" form={form} set={set} required placeholder="Lusaka, Zambia" />
            <TextQuestion name="goals" form={form} set={set} required long />
            <GuidanceQuestion form={form} set={set} />
            <ChoiceQuestion name="weekly_time" form={form} set={set} />
            <ChoiceQuestion name="has_internet" form={form} set={set} />
            <ChoiceQuestion name="heard_about" form={form} set={set} />

            {/* Captcha */}
            <MathCaptcha
              ref={captchaRef}
              answer={captchaAnswer}
              onAnswerChange={setCaptchaAnswer}
              onTokenChange={setCaptchaToken}
              inputClassName={`${inputClass} max-w-[7rem]`}
              inputFocus={inputFocus}
              inputBlur={inputBlur}
            />

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 rounded-lg font-semibold text-lg text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={
                loading
                  ? { background: '#d1d5db' }
                  : { background: 'linear-gradient(135deg, #FF9148, #E8722E)' }
              }
            >
              {loading ? (
                <span className="flex items-center justify-center">
                  <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Submitting...
                </span>
              ) : (
                'Submit Application'
              )}
            </button>

          </form>
        </div>
        )}
      </div>

      <Footer />
    </>
  );
};

export default ApplyPage;