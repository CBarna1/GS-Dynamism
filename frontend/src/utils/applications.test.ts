import { describe, expect, test } from 'vitest';
import { failureMessage, rowsForTab, stageLabel, validateUpload, TABS } from './applications';

const rows = [
  { id: 1, stage: 'applied' as const },
  { id: 2, stage: 'shortlisted' as const },
  { id: 3, stage: 'documents_submitted' as const },
  { id: 4, stage: 'accepted' as const },
  { id: 5, stage: 'not_accepted' as const },
];

describe('tabs', () => {
  test('each stage belongs to exactly one tab', () => {
    expect(TABS.map((t) => t.label)).toEqual(['Applied', 'Shortlisted', 'Documents in', 'Decided']);
    expect(rowsForTab(rows, 'applied').map((r) => r.id)).toEqual([1]);
    expect(rowsForTab(rows, 'shortlisted').map((r) => r.id)).toEqual([2]);
    expect(rowsForTab(rows, 'documents').map((r) => r.id)).toEqual([3]);
    expect(rowsForTab(rows, 'decided').map((r) => r.id)).toEqual([4, 5]);
  });
  test('labels', () => {
    expect(stageLabel('documents_submitted')).toBe('Documents submitted');
    expect(stageLabel('not_accepted')).toBe('Not accepted');
  });
});

describe('failureMessage', () => {
  test('names who did not get the email', () => {
    expect(failureMessage([], 'Shortlisted 5.')).toBe('Shortlisted 5.');
    expect(failureMessage([{ name: 'Jane Doe' }], 'Shortlisted 5.')).toBe('Shortlisted 5. The email to Jane Doe could not be sent.');
    expect(failureMessage([{ name: 'A B' }, { name: 'C D' }, { name: 'E F' }], 'Sent 2.'))
      .toBe('Sent 2. The emails to A B, C D and E F could not be sent.');
  });
});

describe('validateUpload', () => {
  test('type and size', () => {
    expect(validateUpload({ name: 'cv.pdf', size: 1000 })).toBeNull();
    expect(validateUpload({ name: 'CV.PDF', size: 1000 })).toBeNull();
    expect(validateUpload({ name: 'statement.docx', size: 1000 })).toBeNull();
    expect(validateUpload({ name: 'statement.doc', size: 1000 })).toBeNull();
    expect(validateUpload({ name: 'virus.exe', size: 1000 })).toBe('Upload a PDF or Word document');
    expect(validateUpload({ name: 'cv.pdf', size: 5 * 1024 * 1024 + 1 })).toBe('Files must be 5 MB or smaller');
  });
});

describe('fix: failures are shown as warnings', () => {
  test('noticeTone', async () => {
    const { noticeTone } = await import('./applications');
    expect(noticeTone([])).toBe('success');
    expect(noticeTone([{ name: 'A B' }])).toBe('warning');
  });
});
