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

describe('challengeCountsLine', () => {
  it('lists the non-zero counts in a fixed order', async () => {
    const { challengeCountsLine } = await import('./types');
    expect(challengeCountsLine({ total: 4, passed: 1, waiting: 1, needs_work: 2, not_submitted: 0 }))
      .toBe('1 passed · 1 waiting for grading · 2 need more work');
    expect(challengeCountsLine({ total: 2, passed: 0, waiting: 0, needs_work: 1, not_submitted: 1 }))
      .toBe('1 needs more work · 1 not handed in');
    expect(challengeCountsLine({ total: 0, passed: 0, waiting: 0, needs_work: 0, not_submitted: 0 })).toBe('No challenges yet');
  });
});
