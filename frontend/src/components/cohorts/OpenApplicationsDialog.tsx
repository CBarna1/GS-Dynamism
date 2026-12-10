import { useState } from 'react';
import api from '../../services/api';
import { isoToLocalInput, localInputToIso, type CohortRow } from '../../utils/cohorts';
import Modal from './Modal';
import { errorMessage, inputClass, primaryButton, primaryStyle, secondaryButton } from './ui';

interface Props {
  /** Number the new intake will get (highest existing + 1). Ignored when editing. */
  nextNumber: number;
  /** When set, edit this cohort's dates instead of opening a new intake. */
  editing?: CohortRow | null;
  onClose: () => void;
  onSaved: () => void;
}

/** "Open applications" for the next cohort, or "Edit dates" of the open/scheduled one. */
export default function OpenApplicationsDialog({ nextNumber, editing, onClose, onSaved }: Props) {
  const number = editing ? editing.number : nextNumber;
  const [opensAt, setOpensAt] = useState(isoToLocalInput(editing?.applications_open_at ?? null));
  const [closesAt, setClosesAt] = useState(isoToLocalInput(editing?.applications_close_at ?? null));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!opensAt || !closesAt) {
      setError('Choose both an open and a close date.');
      return;
    }
    setSaving(true);
    setError('');
    const body = { number, opens_at: localInputToIso(opensAt), closes_at: localInputToIso(closesAt) };
    try {
      if (editing) await api.put(`/cohorts/${editing.id}/dates`, body);
      else await api.post('/cohorts/open', body);
      onSaved();
    } catch (err) {
      setError(errorMessage(err, 'Could not save the dates.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={editing ? `Edit dates for Cohort ${number}` : 'Open applications'} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Cohort</label>
          <p className="rounded-lg bg-gray-100 px-3 py-2 font-semibold text-gray-800">Cohort {number}</p>
          {!editing && (
            <p className="mt-1 text-xs text-gray-500">Applications can only be opened for the next cohort.</p>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="opens" className="mb-1 block text-sm font-medium text-gray-700">Applications open</label>
            <input id="opens" type="datetime-local" className={inputClass} value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
          </div>
          <div>
            <label htmlFor="closes" className="mb-1 block text-sm font-medium text-gray-700">Applications close</label>
            <input id="closes" type="datetime-local" className={inputClass} value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
          </div>
        </div>
        <p className="text-xs text-gray-500">Everyone who applies in this window is added to Cohort {number} automatically.</p>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" className={secondaryButton} onClick={onClose}>Cancel</button>
          <button type="button" className={primaryButton} style={primaryStyle} disabled={saving} onClick={save}>
            {saving ? 'Saving…' : editing ? 'Save dates' : `Open Cohort ${number}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
