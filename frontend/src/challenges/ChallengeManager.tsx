import { useState } from 'react';
import { Plus } from 'lucide-react';
import BoardCard from './BoardCard';
import ChallengeForm from './ChallengeForm';
import { useChallengeBoards } from './useChallengeBoards';
import type { Board } from './types';

/** List, create, edit, delete and grade challenges. Used by admins (per cohort) and mentors. */
export default function ChallengeManager({ listPath, extra, emptyText }: {
  listPath: string | null;
  extra?: Record<string, unknown>;
  emptyText: string;
}) {
  const { boards, loading, error, notice, setNotice, load, create, update, remove } = useChallengeBoards(listPath, extra);
  const [editing, setEditing] = useState<Board | 'new' | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (fn: () => Promise<boolean>) => {
    setSaving(true);
    if (await fn()) setEditing(null);
    setSaving(false);
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss">×</button>
        </div>
      )}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>}

      {editing ? (
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-semibold text-stone-900">{editing === 'new' ? 'New challenge' : `Edit "${editing.title}"`}</h2>
          <ChallengeForm
            initial={editing === 'new' ? undefined : editing}
            saving={saving}
            onCancel={() => setEditing(null)}
            onSave={(input) => save(() => (editing === 'new' ? create(input) : update(editing.id, input)))}
          />
        </section>
      ) : (
        <button type="button" onClick={() => setEditing('new')} disabled={!listPath}
          className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 font-semibold text-white hover:bg-orange-600 disabled:opacity-50">
          <Plus className="h-4 w-4" aria-hidden="true" /> New challenge
        </button>
      )}

      {loading && <p className="text-stone-500">Loading…</p>}
      {!loading && boards.length === 0 && <p className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-stone-500">{emptyText}</p>}
      {boards.map((b) => (
        <BoardCard key={b.id} board={b} onChanged={load} onEdit={() => setEditing(b)}
          onDelete={() => window.confirm(`Delete "${b.title}" and all work handed in for it?`) && remove(b)} />
      ))}
    </div>
  );
}
