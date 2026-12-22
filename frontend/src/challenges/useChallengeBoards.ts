import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';
import { errorMessage } from '../components/cohorts/ui';
import type { Board, ChallengeInput } from './types';

/**
 * Loads the boards at `listPath` and creates / edits / deletes challenges.
 * `extra` is merged into new challenges (admins pass the cohort).
 */
export function useChallengeBoards(listPath: string | null, extra: Record<string, unknown> = {}) {
  const [boards, setBoards] = useState<Board[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const extraKey = JSON.stringify(extra);

  const load = useCallback(async () => {
    if (!listPath) { setBoards([]); setLoading(false); return; }
    try {
      const res = await api.get(listPath);
      setBoards(res.data.data);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Could not load challenges.'));
    } finally {
      setLoading(false);
    }
  }, [listPath]);

  useEffect(() => { load(); }, [load]);

  const run = async (action: () => Promise<unknown>, message: string) => {
    setError('');
    try {
      await action();
      setNotice(message);
      await load();
      return true;
    } catch (err) {
      setError(errorMessage(err, 'Something went wrong.'));
      return false;
    }
  };

  const create = (input: ChallengeInput) => run(() => api.post('/challenges', { ...JSON.parse(extraKey), ...input }), `"${input.title}" created.`);
  const update = (id: number, input: ChallengeInput) => run(() => api.put(`/challenges/${id}`, input), 'Challenge saved.');
  const remove = (board: Board) => run(() => api.delete(`/challenges/${board.id}`), `"${board.title}" deleted.`);

  return { boards, loading, error, notice, setNotice, load, create, update, remove };
}
