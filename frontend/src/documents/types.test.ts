import { describe, expect, it } from 'vitest';
import { formatSize, documentFrom, type PortalDocument } from './types';

const doc = (over: Partial<PortalDocument>): PortalDocument => ({
  id: 1, title: 't', file_name: 'f.pdf', size: 10, owner_role: 'mentee', owner_name: 'Grace Phiri', for_mentee: null, created_at: '2027-01-01', can_delete: false, ...over,
});

describe('documents', () => {
  it('formats sizes', () => {
    expect(formatSize(500)).toBe('500 B');
    expect(formatSize(2048)).toBe('2 KB');
    expect(formatSize(3 * 1024 * 1024)).toBe('3.0 MB');
  });
  it('says who shared a document', () => {
    expect(documentFrom(doc({}))).toBe('Grace Phiri (mentee)');
    expect(documentFrom(doc({ owner_role: 'mentor', owner_name: 'Tom Banda', for_mentee: 'Grace Phiri' }))).toBe('Tom Banda (mentor), for Grace Phiri');
    expect(documentFrom(doc({ owner_role: 'admin' }))).toBe('Guiding Stars team');
  });
});
