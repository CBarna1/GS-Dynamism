import { describe, expect, it } from 'vitest';
import { submissionStatus, parseCriteria, boardCounts, type Board, type Submission } from './types';

const sub = (passed: boolean | null): Submission => ({
  id: 1, body: 'x', file_name: null, has_file: false, submitted_at: '2027-01-01', criteria_met: null,
  feedback: null, passed, graded_at: null, checked_at: null, supervisor_note: null,
});

describe('challenge helpers', () => {
  it('works out where a submission stands', () => {
    expect(submissionStatus(null)).toBe('not_submitted');
    expect(submissionStatus(sub(null))).toBe('submitted');
    expect(submissionStatus(sub(false))).toBe('needs_work');
    expect(submissionStatus(sub(true))).toBe('passed');
  });
  it('reads criteria one per line', () => {
    expect(parseCriteria(' One page \n\nNo typos\n')).toEqual(['One page', 'No typos']);
  });
  it('counts a board', () => {
    const board = { mentees: [{ id: 1, name: 'a', submission: sub(true) }, { id: 2, name: 'b', submission: null }] } as Board;
    expect(boardCounts(board)).toEqual({ not_submitted: 1, submitted: 0, needs_work: 0, passed: 1 });
  });
});
