import { useEffect, useState } from 'react';
import api from '../../services/api';
import { downloadFile } from '../../utils/download';
import { endCohortStep, type CohortRow, type CohortSummary } from '../../utils/cohorts';
import Modal from './Modal';
import { errorMessage, inputClass, primaryButton, primaryStyle, secondaryButton } from './ui';

interface Props {
  cohort: CohortRow;
  onClose: () => void;
  onEnded: (message: string) => void;
}

/** Guided end of cohort: 1) download backup, 2) type the number, 3) block + anonymise. */
export default function EndCohortDialog({ cohort, onClose, onEnded }: Props) {
  const [summary, setSummary] = useState<CohortSummary | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [typedNumber, setTypedNumber] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/cohorts/${cohort.id}/summary`)
      .then((res) => setSummary(res.data.data))
      .catch((err) => setError(errorMessage(err, 'Could not load the cohort summary.')));
  }, [cohort.id]);

  const step = endCohortStep({ downloaded, savedConfirmed, typedNumber }, cohort.number);

  const download = async () => {
    setDownloading(true);
    setError('');
    try {
      await downloadFile(`/cohorts/${cohort.id}/export.csv`, `guiding-stars-cohort-${cohort.number}.csv`);
      setDownloaded(true);
    } catch (err) {
      setError(errorMessage(err, 'The download failed. Try again before ending the cohort.'));
    } finally {
      setDownloading(false);
    }
  };

  const end = async () => {
    setRunning(true);
    setError('');
    try {
      const res = await api.post(`/cohorts/${cohort.id}/end`, { confirm_number: typedNumber.trim() });
      onEnded(`Cohort ${cohort.number} ended. ${res.data.data.anonymised} mentees anonymised.`);
    } catch (err) {
      setError(errorMessage(err, 'Could not end the cohort.'));
      setRunning(false);
    }
  };

  const stepClass = (n: number) =>
    `rounded-xl border p-4 ${step >= n ? 'border-orange-300 bg-orange-50/40' : 'border-gray-200 opacity-50'}`;

  return (
    <Modal title={`End Cohort ${cohort.number}`} onClose={onClose}>
      <div className="space-y-4 text-sm text-gray-700">
        <div className={stepClass(1)}>
          <p className="mb-2 font-semibold text-gray-800">1. Download the backup</p>
          {summary ? (
            <p className="mb-3">
              {summary.mentees} mentees, {summary.matches} matches, {summary.progress_entries} progress entries
              and {summary.messages} messages. Matches, progress entries and messages are kept (active matches are marked completed, so mentors are
              free for the next cohort); mentees&apos; personal details are erased.
            </p>
          ) : (
            <p className="mb-3 text-gray-500">Loading…</p>
          )}
          <button type="button" className={primaryButton} style={primaryStyle} disabled={downloading} onClick={download}>
            {downloading ? 'Downloading…' : downloaded ? 'Downloaded ✓ (download again)' : 'Download export'}
          </button>
          <label className="mt-3 flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={savedConfirmed} disabled={!downloaded}
              onChange={(e) => setSavedConfirmed(e.target.checked)} />
            <span>I have saved this file somewhere safe. It will be the only copy of these details.</span>
          </label>
        </div>

        <div className={stepClass(2)}>
          <p className="mb-2 font-semibold text-gray-800">2. Confirm</p>
          <p className="mb-2">
            This blocks every mentee in Cohort {cohort.number} and <strong>permanently erases</strong> their names, emails,
            phone numbers and application answers. It cannot be undone.
          </p>
          <label htmlFor="confirm-number" className="mb-1 block font-medium">Type <strong>{cohort.number}</strong> to confirm</label>
          <input id="confirm-number" className={inputClass} inputMode="numeric" value={typedNumber}
            disabled={step < 2} onChange={(e) => setTypedNumber(e.target.value)} />
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}

        <div className="flex justify-end gap-3 pt-1">
          <button type="button" className={secondaryButton} onClick={onClose}>Cancel</button>
          <button type="button" className={`${primaryButton} bg-red-600 hover:bg-red-700`} disabled={step < 3 || running} onClick={end}>
            {running ? 'Ending…' : `3. End Cohort ${cohort.number}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
