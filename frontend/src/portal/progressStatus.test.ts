import { describe, expect, it } from 'vitest';
import { emptyNote, noteFromEntry, notePayload } from './progressStatus';

describe('progress note form', () => {
  it('starts on track, dated today', () => {
    const note = emptyNote(new Date('2026-12-23T10:00:00Z'));
    expect(note).toEqual({ entry_date: '2026-12-23', description: '', status: 'on_track', notes: '' });
  });

  it('loads an existing note for editing', () => {
    expect(noteFromEntry({ entry_date: '2026-12-20', description: 'Goals', status: 'needs_attention', notes: null }))
      .toEqual({ entry_date: '2026-12-20', description: 'Goals', status: 'needs_attention', notes: '' });
  });

  it('trims what is sent and refuses an empty description', () => {
    expect(notePayload({ entry_date: '2026-12-20', description: '  Goals ', status: 'on_track', notes: '  ' }))
      .toEqual({ ok: true, body: { entry_date: '2026-12-20', description: 'Goals', status: 'on_track', notes: '' } });
    expect(notePayload({ entry_date: '2026-12-20', description: '   ', status: 'on_track', notes: '' }))
      .toEqual({ ok: false, error: 'Describe the progress' });
  });
});
