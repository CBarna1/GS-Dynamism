import { useState } from 'react';
import { ChevronDown, ChevronUp, Pencil, Trash2 } from 'lucide-react';
import StatusChip from './StatusChip';
import SubmissionView from './SubmissionView';
import GradeForm from './GradeForm';
import { boardCounts, formatDate, type Board } from './types';

/** One challenge with each mentee's work, for the person who grades it. */
export default function BoardCard({ board, onEdit, onDelete, onChanged }: {
  board: Board;
  onEdit: () => void;
  onDelete: () => void;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [openMentee, setOpenMentee] = useState<number | null>(null);
  const counts = boardCounts(board);

  return (
    <article className="rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold text-stone-900">{board.title}</h3>
          <p className="mt-1 text-sm text-stone-500">
            {board.criteria.length} {board.criteria.length === 1 ? 'criterion' : 'criteria'}
            {board.due_at ? ` · due ${formatDate(board.due_at)}` : ''}
          </p>
          <p className="mt-2 text-sm text-stone-600">
            {counts.passed} passed · {counts.submitted} to grade · {counts.needs_work} need more work · {counts.not_submitted} not submitted
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={onEdit} className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800" aria-label={`Edit ${board.title}`}>
            <Pencil className="h-4 w-4" />
          </button>
          <button type="button" onClick={onDelete} className="rounded-lg p-2 text-stone-500 hover:bg-red-50 hover:text-red-600" aria-label={`Delete ${board.title}`}>
            <Trash2 className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
            className="ml-1 flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-50">
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />} Mentees ({board.mentees.length})
          </button>
        </div>
      </div>
      {open && (
        <div className="border-t border-stone-100">
          {board.description && <p className="whitespace-pre-wrap px-5 pt-4 text-sm text-stone-700">{board.description}</p>}
          <ul className="list-inside list-disc px-5 pt-2 text-sm text-stone-600">
            {board.criteria.map((c) => <li key={c}>{c}</li>)}
          </ul>
          {board.mentees.length === 0 && <p className="px-5 py-4 text-sm text-stone-500">No mentees have this challenge yet.</p>}
          <ul className="mt-3 divide-y divide-stone-100">
            {board.mentees.map((m) => (
              <li key={m.id} className="px-5 py-3">
                <button type="button" className="flex w-full items-center justify-between gap-3 text-left"
                  onClick={() => setOpenMentee(openMentee === m.id ? null : m.id)} disabled={!m.submission}>
                  <span className="font-medium text-stone-800">{m.name}</span>
                  <StatusChip submission={m.submission} />
                </button>
                {openMentee === m.id && m.submission && (
                  <div className="mt-3 grid gap-4 md:grid-cols-2">
                    <SubmissionView submission={m.submission} criteria={board.criteria} />
                    <GradeForm key={`${m.submission.id}-${m.submission.submitted_at}`} submission={m.submission} criteria={board.criteria} onGraded={onChanged} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
