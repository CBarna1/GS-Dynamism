import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';
import { formatZambiaTime, validateUpload } from '../utils/applications';
import { errorMessage } from '../components/cohorts/ui';

interface Round2Status {
  first_name: string;
  cohort_number: number;
  deadline: string | null;
  open: boolean;
  documents: Record<'cv' | 'ps', { original_name: string; updated_at: string } | null>;
}

const KINDS: Array<{ kind: 'cv' | 'ps'; label: string }> = [
  { kind: 'cv', label: 'CV' },
  { kind: 'ps', label: 'Personal statement' },
];

/** Public page behind the private link emailed to shortlisted applicants (no account needed). */
export default function Round2Upload() {
  const { token = '' } = useParams();
  const [status, setStatus] = useState<Round2Status | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState<'cv' | 'ps' | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/round2/${token}`);
      setStatus(res.data.data);
    } catch {
      setInvalid(true);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const upload = async (kind: 'cv' | 'ps', file: File | undefined) => {
    if (!file) return;
    const problem = validateUpload(file);
    setErrors((e) => ({ ...e, [kind]: problem ?? '' }));
    if (problem) return;
    setBusy(kind);
    try {
      const form = new FormData();
      form.append('file', file);
      await api.post(`/round2/${token}/${kind}`, form);
      await load();
    } catch (err) {
      setErrors((e) => ({ ...e, [kind]: errorMessage(err, 'The upload failed. Please try again.') }));
      await load();
    } finally {
      setBusy(null);
    }
  };

  const both = status && status.documents.cv && status.documents.ps;

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-12">
      <div className="mx-auto max-w-xl overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="p-8 text-white" style={{ background: 'linear-gradient(135deg, #FF9148 0%, #E8722E 100%)' }}>
          <img src="/img/HORIZONTAL.png" alt="Guiding Stars" className="mb-4 h-10" />
          <h1 className="text-3xl font-bold">Round 2{status ? ` — Cohort ${status.cohort_number}` : ''}</h1>
          <p className="mt-1 opacity-90">Upload your CV and personal statement</p>
        </div>

        <div className="space-y-6 p-8 text-gray-700">
          {invalid && (
            <p className="rounded-lg bg-red-50 px-4 py-3 text-red-700">
              This link is not valid. Check the link in your email or contact admissions@guidingstarszm.com.
            </p>
          )}
          {!invalid && !status && <p className="text-gray-500">Loading…</p>}

          {status && (
            <>
              <p>Hello {status.first_name},</p>
              {status.open ? (
                <p>
                  Upload both documents as PDF or Word files (up to 5 MB each) by{' '}
                  <strong>{formatZambiaTime(status.deadline)}</strong>. You can replace a file until then.
                </p>
              ) : (
                <p className="rounded-lg bg-gray-100 px-4 py-3 font-medium">Round 2 is closed.</p>
              )}

              {KINDS.map(({ kind, label }) => {
                const current = status.documents[kind];
                return (
                  <div key={kind} className="rounded-xl border border-gray-200 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-800">{label}</p>
                        <p className={`truncate text-sm ${current ? 'text-green-700' : 'text-gray-500'}`}>
                          {current ? `✓ ${current.original_name}` : 'Not uploaded yet'}
                        </p>
                      </div>
                      {status.open && (
                        <label className={`shrink-0 cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold text-white ${busy ? 'opacity-50' : ''}`}
                          style={{ background: 'linear-gradient(135deg, #FF9148, #E8722E)' }}>
                          {busy === kind ? 'Uploading…' : current ? 'Replace' : 'Upload'}
                          <input type="file" className="hidden" disabled={busy !== null}
                            accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                            onChange={(e) => { upload(kind, e.target.files?.[0]); e.target.value = ''; }} />
                        </label>
                      )}
                    </div>
                    {errors[kind] && <p className="mt-2 text-sm text-red-600">{errors[kind]}</p>}
                  </div>
                );
              })}

              {both && status.open && (
                <p className="rounded-lg bg-green-50 px-4 py-3 text-green-800">
                  Thank you, we have both documents. We'll be in touch about the next step.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
