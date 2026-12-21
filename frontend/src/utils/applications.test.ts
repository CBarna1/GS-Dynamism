import { describe, expect, test } from 'vitest';
import { failureMessage, rowsForTab, stageLabel, validateUpload, TABS } from './applications';

const rows = [
  { id: 1, stage: 'applied' as const },
  { id: 2, stage: 'shortlisted' as const },
  { id: 3, stage: 'documents_submitted' as const },
  { id: 4, stage: 'accepted' as const },
  { id: 6, stage: 'interview_scheduled' as const },
  { id: 5, stage: 'not_accepted' as const },
];

describe('tabs', () => {
  test('each stage belongs to exactly one tab', () => {
    expect(TABS.map((t) => t.label)).toEqual(['Applied', 'Shortlisted', 'Documents in', 'Interview', 'Decided']);
    expect(rowsForTab(rows, 'applied').map((r) => r.id)).toEqual([1]);
    expect(rowsForTab(rows, 'shortlisted').map((r) => r.id)).toEqual([2]);
    expect(rowsForTab(rows, 'documents').map((r) => r.id)).toEqual([3]);
    expect(rowsForTab(rows, 'decided').map((r) => r.id)).toEqual([4, 5]);
    expect(rowsForTab(rows, 'interview').map((r) => r.id)).toEqual([6]);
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

describe('interviews', () => {
  test('Zambia time input ↔ UTC, independent of the browser time zone', async () => {
    const { zambiaInputToIso, isoToZambiaInput } = await import('./applications');
    expect(zambiaInputToIso('2027-02-01T10:00')).toBe('2027-02-01T08:00:00.000Z');
    expect(isoToZambiaInput('2027-02-01T08:00:00.000Z')).toBe('2027-02-01T10:00');
    expect(zambiaInputToIso('2027-02-01T01:00')).toBe('2027-01-31T23:00:00.000Z');
    expect(isoToZambiaInput('2027-01-31T23:00:00.000Z')).toBe('2027-02-01T01:00');
    expect(zambiaInputToIso('')).toBe('');
  });
  test('meeting link', async () => {
    const { validateMeetingLink } = await import('./applications');
    const msg = 'Enter the meeting link starting with https://';
    expect(validateMeetingLink('https://meet.google.com/abc')).toBeNull();
    expect(validateMeetingLink('http://x')).toBe(msg);
    expect(validateMeetingLink('javascript:alert(1)')).toBe(msg);
    expect(validateMeetingLink('')).toBe(msg);
  });
});

describe('fix: bulk scheduling and batches', () => {
  test('scheduleAll stops at a refusal, keeps what was saved, returns the rest', async () => {
    const { scheduleAll } = await import('./applications');
    const rows = [{ id: 1, first_name: 'A', last_name: 'One' }, { id: 2, first_name: 'B', last_name: 'Two' }, { id: 3, first_name: 'C', last_name: 'Three' }];
    const post = async (id: number) => {
      if (id === 2) throw Object.assign(new Error('x'), { response: { data: { message: 'Choose a time in the future' } } });
      return { failed: id === 1 ? [{ name: 'Pat' }] : [] };
    };
    const out = await scheduleAll(rows, post);
    expect(out.scheduled).toBe(1);
    expect(out.failed).toEqual([{ name: 'Pat' }]);
    expect(out.stopped).toBe('B Two: Choose a time in the future');
    expect(out.remaining.map((r) => r.id)).toEqual([2, 3]);
    const all = await scheduleAll([rows[0], rows[2]], post);
    expect(all.stopped).toBeNull();
    expect(all.remaining).toEqual([]);
  });
  test('inBatches', async () => {
    const { inBatches } = await import('./applications');
    expect(inBatches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(inBatches([], 10)).toEqual([]);
  });
});
