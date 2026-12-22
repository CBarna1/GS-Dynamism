import { useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { AuthContext } from '../context/AuthContext';
import { errorMessage } from '../components/cohorts/ui';
import { loginPathFor, type PortalRole } from './nav';

/**
 * Loads `path` for a portal page. A 401 (expired or closed account) signs out and
 * goes to the login page. `reload()` fetches again.
 */
export function usePortalData<T>(path: string, role: PortalRole) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const auth = useContext(AuthContext);
  const navigate = useNavigate();

  useEffect(() => {
    api.get(path).then((res) => {
      setData(res.data.data);
      setError('');
    }).catch((err) => {
      if (err?.response?.status === 401) {
        auth?.logout();
        navigate(loginPathFor(role));
        return;
      }
      setError(errorMessage(err, 'Could not load this page. Please try again.'));
    });
    // auth and navigate are stable for the page's lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, role, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, reload };
}
