import { describe, expect, it } from 'vitest';
import { formatSize, documentFrom, type PortalDocument } from './types';

const doc = (over: Partial<PortalDocument>): PortalDocument => ({
  id: 1, title: 't', file_name: 'f.pdf', size: 10, owner_role: 'mentee', owner_name: 'Grace Phiri', for_mentee: null, created_at: '2027-01-01', can_delete: false, ...over,
});

describe('documents', () => {
  it('formats sizes', () => {
    expect(formatSize(500)).toBe('500 B');
    expect(formatSize(2048)).toBe('2 KB');
    expect(formatSize(3 * 1024 * 1024)).toBe('3 MB');
  });
  it('says who shared a document', () => {
    expect(documentFrom(doc({}))).toBe('Grace Phiri (mentee)');
    expect(documentFrom(doc({ owner_role: 'mentor', owner_name: 'Tom Banda', for_mentee: 'Grace Phiri' }))).toBe('Tom Banda (mentor), for Grace Phiri');
    expect(documentFrom(doc({ owner_role: 'mentor', owner_name: 'Tom Banda' }))).toBe('Tom Banda (mentor), for all their mentees');
    expect(documentFrom(doc({ owner_role: 'admin' }))).toBe('Guiding Stars team');
  });
});

describe('storageUse', () => {
  it('describes how much of the limit is used', async () => {
    const { storageUse } = await import('./types');
    const MB = 1024 * 1024;
    expect(storageUse(1.5 * MB, 50 * MB)).toEqual({ label: '1.5 MB of 50 MB used', percent: 3, near: false });
    expect(storageUse(45 * MB, 50 * MB)).toEqual({ label: '45 MB of 50 MB used', percent: 90, near: true });
    expect(storageUse(60 * MB, 50 * MB).percent).toBe(100);
  });
});

describe('formatSize for large and round sizes', () => {
  it('uses GB from 1 GB and drops a trailing .0', () => {
    expect(formatSize(50 * 1024 * 1024)).toBe('50 MB');
    expect(formatSize(2048 * 1024 * 1024)).toBe('2 GB');
    expect(formatSize(469664.4 * 1024 * 1024)).toBe('458.7 GB');
  });
});
