export interface PortalDocument {
  id: number;
  title: string;
  file_name: string;
  size: number;
  owner_role: 'admin' | 'mentor' | 'mentee';
  owner_name: string | null;
  for_mentee: string | null;
  created_at: string;
  can_delete: boolean;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const oneDecimal = (n: number) => n.toFixed(1).replace(/\.0$/, '');
  if (bytes < 1024 * 1024 * 1024) return `${oneDecimal(bytes / (1024 * 1024))} MB`;
  return `${oneDecimal(bytes / (1024 * 1024 * 1024))} GB`;
}

/** Who shared it, and with whom. */
export function documentFrom(doc: PortalDocument): string {
  const who = doc.owner_name || 'Unknown';
  if (doc.owner_role === 'admin') return 'Guiding Stars team';
  if (doc.owner_role === 'mentor') return doc.for_mentee ? `${who} (mentor), for ${doc.for_mentee}` : `${who} (mentor), for all their mentees`;
  return `${who} (mentee)`;
}

/** A mentee's storage use against their limit: a label, a 0–100 percentage and whether it is nearly full (80%+). */
export function storageUse(used: number, limit: number): { label: string; percent: number; near: boolean } {
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  return { label: `${formatSize(used)} of ${formatSize(limit)} used`, percent, near: percent >= 80 };
}
