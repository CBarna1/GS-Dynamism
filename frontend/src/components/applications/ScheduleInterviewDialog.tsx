import { useState } from 'react';
import api from '../../services/api';
import {
  isoToZambiaInput, validateMeetingLink, zambiaInputToIso, type ApplicationRow, type Panelist,
} from '../../utils/applications';
import Modal from '../cohorts/Modal';
import { errorMessage, inputClass, primaryButton, primaryStyle, secondaryButton } from '../cohorts/ui';

interface Props {
  rows: ApplicationRow[];
  panelists: Panelist[];
  onClose: () => void;
  onManagePanelists: () => void;
  /** Called after saving: the message to show and who could not be emailed. */
  onDone: (scheduled: number, failed: Array<{ name: string }>) => void;
}

/**
 * Schedule (or edit) interviews: each applicant gets their own time (Zambia time);
 * the meeting link, length and panel are shared. Saves one applicant per request.
 */
export default function ScheduleInterviewDialog({ rows, panelists, onClose, onManagePanelists, onDone }: Props) {
  const first = rows[0]?.interview && !rows[0].interview.cancelled_at ? rows[0].interview : null;
  const editing = rows.length === 1 && first !== null;
  const [times, setTimes] = useState<Record<number, string>>(
    () => Object.fromEntries(rows.map((r) => [r.id, r.interview && !r.interview.cancelled_at ? isoToZambiaInput(r.interview.starts_at) : ''])),
  );
  const [link, setLink] = useState(first?.meeting_link ?? '');
  const [minutes, setMinutes] = useState(first?.duration_minutes ?? 45);
  const [panel, setPanel] = useState<Set<number>>(
    () => new Set(first ? first.panelists.map((p) => p.id).filter((id) => panelists.some((p) => p.id === id)) : []),
  );
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  const problem = (() => {
    if (rows.some((r) => !times[r.id])) return 'Choose a date and time for each applicant';
    const linkProblem = validateMeetingLink(link);
    if (linkProblem) return linkProblem;
    if (!(minutes >= 15 && minutes <= 180)) return 'Interview length must be 15 to 180 minutes';
    if (panel.size === 0) return 'Choose at least one panelist';
    return null;
  })();

  const save = async () => {
    setError('');
    let scheduled = 0;
    const failed: Array<{ name: string }> = [];
    for (const [i, row] of rows.entries()) {
      setProgress(`Scheduling ${i + 1} of ${rows.length}…`);
      try {
        const res = await api.post(`/applications/${row.id}/interview`, {
          starts_at: zambiaInputToIso(times[row.id]),
          duration_minutes: minutes,
          meeting_link: link.trim(),
          panelist_ids: [...panel],
        });
        scheduled += 1;
        failed.push(...res.data.data.failed);
      } catch (err) {
        // Stop at the first refusal so the admin can fix it; earlier ones are saved
        setProgress('');
        setError(`${row.first_name} ${row.last_name}: ${errorMessage(err, 'Could not schedule.')}${scheduled ? ` (${scheduled} already scheduled)` : ''}`);
        if (scheduled) onDone(scheduled, failed);
        return;
      }
    }
    setProgress('');
    onDone(scheduled, failed);
  };

  const togglePanelist = (id: number) => setPanel((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  return (
    <Modal title={editing ? 'Edit interview' : `Schedule ${rows.length} interview${rows.length === 1 ? '' : 's'}`} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <div>
          <p className="mb-1 font-medium text-gray-700">Date and time (Zambia time)</p>
          <div className="max-h-48 space-y-2 overflow-y-auto">
            {rows.map((r) => (
              <label key={r.id} className="flex items-center justify-between gap-3">
                <span className="truncate text-gray-800">{r.first_name} {r.last_name}</span>
                <input type="datetime-local" className={`${inputClass} w-56`} value={times[r.id]}
                  onChange={(e) => setTimes((t) => ({ ...t, [r.id]: e.target.value }))} />
              </label>
            ))}
          </div>
        </div>

        <label className="block">
          <span className="mb-1 block font-medium text-gray-700">Meeting link (Google Meet or Zoom)</span>
          <input className={inputClass} placeholder="https://meet.google.com/…" value={link} onChange={(e) => setLink(e.target.value)} />
        </label>

        <label className="flex items-center gap-3">
          <span className="font-medium text-gray-700">Length</span>
          <input type="number" min={15} max={180} step={5} className={`${inputClass} w-24`} value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))} />
          <span className="text-gray-500">minutes</span>
        </label>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="font-medium text-gray-700">Panelists</span>
            <button type="button" className="text-orange-600 hover:underline" onClick={onManagePanelists}>Manage panelists</button>
          </div>
          {panelists.length === 0 && <p className="text-gray-500">Add panelists first.</p>}
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {panelists.map((p) => (
              <label key={p.id} className="flex items-center gap-2">
                <input type="checkbox" checked={panel.has(p.id)} onChange={() => togglePanelist(p.id)} />
                <span className="truncate">{p.name}</span>
              </label>
            ))}
          </div>
        </div>

        <p className="text-gray-500">
          The applicant and each panelist get an email with a calendar invite{editing ? ' showing the changes' : ''}, then reminders 24 hours and 1 hour before.
          Panelists see only the applicant's name, the time and the link.
        </p>

        {progress && <p className="text-blue-700">{progress}</p>}
        {(error || (problem && Object.values(times).some(Boolean))) && <p className="text-red-600">{error || problem}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" className={secondaryButton} onClick={onClose} disabled={Boolean(progress)}>Cancel</button>
          <button type="button" className={primaryButton} style={primaryStyle} disabled={Boolean(problem) || Boolean(progress)} onClick={save}>
            {editing ? 'Save and notify' : 'Schedule and send invitations'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
