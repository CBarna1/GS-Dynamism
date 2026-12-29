import { useEffect, useState, type ReactNode } from 'react';
import { Download, FileText, Trash2, Upload } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../components/cohorts/ui';
import { downloadFile } from '../utils/download';
import { documentFrom, formatSize, type PortalDocument } from './types';

/**
 * Upload, list, download and delete portal documents. `query` scopes the list
 * (admins: ?cohort_id=); `uploadFields` are sent with each upload; `targets` lets
 * a mentor share with one mentee instead of all.
 */
export default function DocumentsPanel({ query = '', uploadFields = {}, canUpload = true, targets, intro, onChange, header }: {
  query?: string;
  uploadFields?: Record<string, string | number>;
  canUpload?: boolean;
  targets?: Array<{ id: number; name: string }>;
  intro?: string;
  /** Called after an upload or a delete. */
  onChange?: () => void;
  /** Shown above the upload form (e.g. the mentee's storage use). */
  header?: ReactNode;
}) {
  const [docs, setDocs] = useState<PortalDocument[] | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState('');
  const [saving, setSaving] = useState(false);
  const reload = () => {
    setVersion((v) => v + 1);
    onChange?.();
  };

  useEffect(() => {
    api.get(`/documents${query}`).then((res) => {
      setDocs(res.data.data);
      setError('');
    }).catch((err) => setError(errorMessage(err, 'Could not load documents.')));
  }, [query, version]);

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setSaving(true);
    setError('');
    try {
      const form = new FormData();
      form.append('title', title);
      for (const [k, v] of Object.entries(uploadFields)) form.append(k, String(v));
      if (target) form.append('mentee_id', target);
      form.append('file', file);
      await api.post('/documents', form);
      setNotice(`"${title || file.name}" uploaded.`);
      setTitle('');
      setFile(null);
      setTarget('');
      (e.target as HTMLFormElement).reset();
      reload();
    } catch (err) {
      setError(errorMessage(err, 'Could not upload the document.'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (doc: PortalDocument) => {
    if (!window.confirm(`Delete "${doc.title}"?`)) return;
    try {
      await api.delete(`/documents/${doc.id}`);
      setNotice(`"${doc.title}" deleted.`);
      reload();
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the document.'));
    }
  };

  return (
    <div className="space-y-5">
      {intro && <p className="text-stone-600">{intro}</p>}
      {header}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800">{notice}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>}

      {canUpload && (
        <form onSubmit={upload} className="grid gap-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm md:grid-cols-[1fr_1fr_auto] md:items-end">
          <div>
            <label htmlFor="doc-title" className="mb-1 block text-sm font-medium text-stone-700">Title</label>
            <input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="e.g. Updated CV"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 focus:border-orange-400 focus:outline-none" />
          </div>
          <div>
            <label htmlFor="doc-file" className="mb-1 block text-sm font-medium text-stone-700">File (PDF, Word, PowerPoint, Excel or image, up to 10 MB)</label>
            <input id="doc-file" type="file" required accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-sm text-stone-700 file:mr-3 file:rounded-lg file:border-0 file:bg-orange-50 file:px-3 file:py-2 file:font-medium file:text-orange-700" />
          </div>
          <button type="submit" disabled={saving || !file}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 font-semibold text-white hover:bg-orange-600 disabled:opacity-50">
            <Upload className="h-4 w-4" aria-hidden="true" /> {saving ? 'Uploading…' : 'Upload'}
          </button>
          {targets && (
            <div className="md:col-span-3">
              <label htmlFor="doc-target" className="mb-1 block text-sm font-medium text-stone-700">Share with</label>
              <select id="doc-target" value={target} onChange={(e) => setTarget(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2">
                <option value="">All my mentees</option>
                {targets.map((t) => <option key={t.id} value={t.id}>{t.name} only</option>)}
              </select>
            </div>
          )}
        </form>
      )}

      {!docs && !error && <p className="text-stone-500">Loading…</p>}
      {docs && docs.length === 0 && <p className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-stone-500">No documents yet.</p>}
      {docs && docs.length > 0 && (
        <ul className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white shadow-sm">
          {docs.map((doc) => (
            <li key={doc.id} className="flex flex-wrap items-center gap-4 p-4">
              <span className="rounded-lg bg-orange-50 p-2 text-orange-600"><FileText className="h-5 w-5" aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-stone-900">{doc.title}</p>
                <p className="text-sm text-stone-500">{documentFrom(doc)} · {formatSize(doc.size)} · {new Date(doc.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
              </div>
              <button type="button" onClick={() => downloadFile(`/documents/${doc.id}/file`, doc.file_name)}
                className="inline-flex items-center gap-2 rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-50">
                <Download className="h-4 w-4" aria-hidden="true" /> Download
              </button>
              {doc.can_delete && (
                <button type="button" onClick={() => remove(doc)} aria-label={`Delete ${doc.title}`}
                  className="rounded-lg p-2 text-stone-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
