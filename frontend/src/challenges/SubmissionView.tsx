import { Download } from 'lucide-react';
import { downloadFile } from '../utils/download';
import { formatDate, type Submission } from './types';

/** The mentee's work: text, file, grade and notes. */
export default function SubmissionView({ submission, criteria }: { submission: Submission; criteria: string[] }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-stone-500">Handed in {formatDate(submission.submitted_at)}</p>
      {submission.body && <p className="whitespace-pre-wrap rounded-lg bg-stone-50 p-3 text-stone-800">{submission.body}</p>}
      {submission.has_file && (
        <button type="button" onClick={() => downloadFile(`/challenges/submissions/${submission.id}/file`, submission.file_name || 'file')}
          className="inline-flex items-center gap-2 rounded-lg border border-stone-300 px-3 py-1.5 font-medium text-stone-700 hover:bg-stone-50">
          <Download className="h-4 w-4" aria-hidden="true" /> {submission.file_name}
        </button>
      )}
      {submission.criteria_met && (
        <ul className="space-y-1">
          {criteria.map((c, i) => (
            <li key={c} className={submission.criteria_met?.[i] ? 'text-emerald-700' : 'text-amber-700'}>
              {submission.criteria_met?.[i] ? '✓' : '✗'} {c}
            </li>
          ))}
        </ul>
      )}
      {submission.feedback && <p className="rounded-lg border-l-4 border-orange-300 bg-orange-50 p-3 text-stone-800"><span className="font-semibold">Feedback:</span> {submission.feedback}</p>}
      {submission.checked_at && (
        <p className="text-xs text-stone-600">Checked by supervisor {formatDate(submission.checked_at)}{submission.supervisor_note ? `: ${submission.supervisor_note}` : ''}</p>
      )}
    </div>
  );
}
