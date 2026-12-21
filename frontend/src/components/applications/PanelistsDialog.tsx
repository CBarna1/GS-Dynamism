import { useState } from 'react';
import api from '../../services/api';
import type { Panelist } from '../../utils/applications';
import Modal from '../cohorts/Modal';
import { errorMessage, inputClass, primaryButton, primaryStyle, secondaryButton } from '../cohorts/ui';

interface Props {
  panelists: Panelist[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}

/** Add, edit and remove interview panelists (name + email). */
export default function PanelistsDialog({ panelists, onClose, onChanged }: Props) {
  const [editing, setEditing] = useState<Panelist | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const startEdit = (p: Panelist | null) => {
    setEditing(p);
    setName(p?.name ?? '');
    setEmail(p?.email ?? '');
    setError('');
  };

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await onChanged();
      startEdit(null);
    } catch (err) {
      setError(errorMessage(err, 'Something went wrong.'));
    } finally {
      setBusy(false);
    }
  };

  const save = () => act(() => (editing
    ? api.put(`/applications/panelists/${editing.id}`, { name, email })
    : api.post('/applications/panelists', { name, email })));

  const remove = (p: Panelist) => {
    if (!window.confirm(`Remove ${p.name}? Past interviews keep their name.`)) return;
    act(() => api.delete(`/applications/panelists/${p.id}`));
  };

  return (
    <Modal title="Interview panelists" onClose={onClose}>
      <div className="space-y-4">
        {panelists.length === 0 && <p className="text-sm text-gray-600">No panelists yet. Add the people who sit on interview panels.</p>}
        <ul className="divide-y rounded-lg border">
          {panelists.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium text-gray-800">{p.name}</p>
                <p className="truncate text-sm text-gray-500">{p.email}</p>
              </div>
              <div className="flex shrink-0 gap-3 text-sm">
                <button type="button" className="text-orange-600 hover:underline" disabled={busy} onClick={() => startEdit(p)}>Edit</button>
                <button type="button" className="text-red-600 hover:underline" disabled={busy} onClick={() => remove(p)}>Remove</button>
              </div>
            </li>
          ))}
        </ul>

        <div className="space-y-2 rounded-lg bg-gray-50 p-3">
          <p className="text-sm font-medium text-gray-700">{editing ? `Edit ${editing.name}` : 'Add a panelist'}</p>
          <input className={inputClass} placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} />
          <input className={inputClass} type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="button" className={primaryButton} style={primaryStyle} disabled={busy || !name.trim() || !email.trim()} onClick={save}>
              {editing ? 'Save' : 'Add'}
            </button>
            {editing && <button type="button" className={secondaryButton} onClick={() => startEdit(null)}>Cancel</button>}
          </div>
        </div>
      </div>
    </Modal>
  );
}
