import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Trash2, UserPlus } from 'lucide-react';
import api from '../services/api';
import { errorMessage, inputClass } from '../components/cohorts/ui';
import { menteeTypeLabel } from '../utils/menteeTypes';
import { formatDate } from '../challenges/types';

interface SupervisorRow {
  id: number; first_name: string; last_name: string; email: string;
  mentees: Array<{ id: number; name: string; applicant_status: string | null }>;
  too_few: boolean;
  reports: Array<{ id: number; body: string; created_at: string }>;
}
interface MenteeOption { id: number; name: string; supervisor_id: number | null; applicant_status: string | null }

/** Admin: supervisor accounts, which mentees each looks after (2 to 4), and their reports. */
export default function Supervisors() {
  const [supervisors, setSupervisors] = useState<SupervisorRow[]>([]);
  const [mentees, setMentees] = useState<MenteeOption[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({ first_name: '', last_name: '', email: '' });
  const [showForm, setShowForm] = useState(false);
  const [notify, setNotify] = useState(true);

  // Bumping `version` reloads the page data
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    api.get('/supervisors').then((res) => {
      setSupervisors(res.data.data.supervisors);
      setMentees(res.data.data.mentees);
      // No setError('') here: a reload follows every action and must not wipe its warning
    }).catch((err) => setError(errorMessage(err, 'Could not load supervisors.')));
  }, [version]);

  const run = async (action: () => Promise<{ data?: { data?: { email_warning?: string } } } | unknown>, message: string) => {
    setError('');
    try {
      const res = await action() as { data?: { data?: { email_warning?: string } } };
      const warning = res?.data?.data?.email_warning;
      // A warning replaces the success message, which would claim the email went out
      if (warning) setError(warning);
      setNotice(warning ? '' : message);
      load();
      return true;
    } catch (err) {
      setError(errorMessage(err, 'Something went wrong.'));
      return false;
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run(() => api.post('/supervisors', form), `${form.first_name} added. They have been emailed a link to choose a password.`)) {
      setForm({ first_name: '', last_name: '', email: '' });
      setShowForm(false);
    }
  };

  const assign = (menteeId: number, supervisorId: string) => {
    const emailing = notify && Boolean(supervisorId);
    return run(
      () => api.put('/supervisors/assign', { mentee_id: menteeId, supervisor_id: supervisorId ? Number(supervisorId) : null, notify: emailing }),
      emailing ? 'Supervisor assigned. The supervisor and the mentee have been emailed.' : 'Supervisor updated.',
    );
  };

  const nameOf = (id: number | null) => {
    const s = supervisors.find((x) => x.id === id);
    return s ? `${s.first_name} ${s.last_name}` : '';
  };

  return (
    <div className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-gray-800 md:text-3xl">Supervisors</h2>
            <p className="mt-1 text-gray-600">Supervisors help mentees with their challenges, check the work is really theirs and report to you. Each looks after 2 to 4 mentees.</p>
          </div>
          <button type="button" onClick={() => setShowForm(!showForm)}
            className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 font-semibold text-white hover:bg-orange-600">
            <UserPlus className="h-4 w-4" /> Add supervisor
          </button>
        </div>

        {notice && (
          <div className="flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-green-800">
            <span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="Dismiss">×</button>
          </div>
        )}
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>}

        {showForm && (
          <form onSubmit={create} className="grid gap-3 rounded-2xl bg-white p-5 shadow sm:grid-cols-4">
            <input className={inputClass} placeholder="First name" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} required />
            <input className={inputClass} placeholder="Last name" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} required />
            <input className={inputClass} type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            <button type="submit" className="rounded-lg bg-orange-500 px-4 py-2 font-semibold text-white hover:bg-orange-600">Create and email</button>
          </form>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {supervisors.length === 0 && <p className="text-gray-500">No supervisors yet.</p>}
          {supervisors.map((s) => (
            <section key={s.id} className="rounded-2xl bg-white p-5 shadow">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-gray-900">{s.first_name} {s.last_name}</h3>
                  <p className="text-sm text-gray-500">{s.email}</p>
                </div>
                <button type="button" aria-label={`Remove ${s.first_name}`} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                  onClick={() => window.confirm(`Remove ${s.first_name} ${s.last_name}? Their mentees will have no supervisor.`) && run(() => api.delete(`/supervisors/${s.id}`), 'Supervisor removed.')}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 text-sm font-medium text-gray-700">Mentees ({s.mentees.length} of 4)</p>
              {s.too_few && (
                <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><AlertTriangle className="h-3.5 w-3.5" /> Needs at least 2 mentees</p>
              )}
              <ul className="mt-2 space-y-1 text-sm text-gray-700">
                {s.mentees.map((m) => <li key={m.id}>{m.name} <span className="text-gray-400">· {menteeTypeLabel(m.applicant_status)}</span></li>)}
              </ul>
              {s.reports.length > 0 && (
                <details className="mt-4">
                  <summary className="cursor-pointer text-sm font-medium text-orange-600">Reports ({s.reports.length})</summary>
                  <ul className="mt-2 space-y-2">
                    {s.reports.map((r) => (
                      <li key={r.id} className="rounded-lg bg-gray-50 p-3 text-sm">
                        <p className="text-xs text-gray-500">{formatDate(r.created_at)}</p>
                        <p className="whitespace-pre-wrap text-gray-800">{r.body}</p>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          ))}
        </div>

        <section className="overflow-x-auto rounded-2xl bg-white shadow">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
            <h3 className="font-semibold text-gray-900">Assign mentees</h3>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
              Email the supervisor and mentee when I assign a supervisor
            </label>
          </div>
          <table className="mt-3 w-full min-w-[520px] text-left text-sm">
            <thead className="border-b bg-gray-50 text-xs uppercase text-gray-500">
              <tr><th className="px-5 py-3">Mentee</th><th className="px-5 py-3">Type</th><th className="px-5 py-3">Supervisor</th></tr>
            </thead>
            <tbody>
              {mentees.length === 0 && <tr><td colSpan={3} className="px-5 py-6 text-center text-gray-500">No accepted mentees yet.</td></tr>}
              {mentees.map((m) => (
                <tr key={m.id} className="border-b last:border-0">
                  <td className="px-5 py-2 font-medium text-gray-800">{m.name}</td>
                  <td className="px-5 py-2 text-gray-600">{menteeTypeLabel(m.applicant_status)}</td>
                  <td className="px-5 py-2">
                    <select aria-label={`Supervisor for ${m.name}`} className="rounded-lg border border-gray-300 px-2 py-1.5" value={m.supervisor_id ?? ''}
                      onChange={(e) => assign(m.id, e.target.value)}>
                      <option value="">{m.supervisor_id ? `Remove ${nameOf(m.supervisor_id)}` : 'None'}</option>
                      {supervisors.map((s) => (
                        <option key={s.id} value={s.id} disabled={s.mentees.length >= 4 && s.id !== m.supervisor_id}>
                          {s.first_name} {s.last_name} ({s.mentees.length}/4)
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
