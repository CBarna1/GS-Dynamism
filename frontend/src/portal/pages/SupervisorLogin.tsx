import { useContext, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import api from '../../services/api';
import { errorMessage } from '../../components/cohorts/ui';
import { siteUrl } from '../hosts';

const field = 'w-full rounded-lg border border-gray-300 px-4 py-3 focus:border-orange-400 focus:outline-none';

export default function SupervisorLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const auth = useContext(AuthContext);

  // Opening this page signs out another portal's session on this device
  useEffect(() => {
    if (auth?.token && auth.role !== 'supervisor') auth.logout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/login', { email, password, expectedRole: 'supervisor' });
      if (!auth?.login(res.data.token, 'supervisor')) {
        setError('This account cannot sign in here.');
        return;
      }
      navigate('/supervisor/portal');
    } catch (err) {
      setError(errorMessage(err, 'Login failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4"
      style={{ backgroundImage: 'linear-gradient(rgba(0,0,0,0.45), rgba(0,0,0,0.45)), url("/img/corporate image 3.jpeg")', backgroundSize: 'cover', backgroundPosition: 'center' }}>
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <a href={siteUrl('/home')} className="inline-block hover:opacity-80"><img src="/img/HORIZONTAL.png" alt="Guiding Stars" className="mx-auto mb-4 h-24" /></a>
          <h1 className="text-4xl font-bold text-white">Guiding Stars</h1>
          <p className="text-white/80">Supervisor Portal</p>
        </div>
        <div className="rounded-2xl bg-white p-8 shadow-2xl">
          <h2 className="mb-6 text-center text-2xl font-bold text-gray-800">Supervisor Sign In</h2>
          {error && <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>}
          <form onSubmit={submit} className="space-y-6">
            <div>
              <label htmlFor="sv-email" className="mb-2 block text-sm font-medium text-gray-700">Email Address</label>
              <input id="sv-email" type="email" className={field} value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div>
              <label htmlFor="sv-password" className="mb-2 block text-sm font-medium text-gray-700">Password</label>
              <input id="sv-password" type="password" className={field} value={password} onChange={(e) => setPassword(e.target.value)} required />
              <div className="mt-2 text-right">
                <Link to="/forgot-password?type=supervisor" className="text-sm font-medium text-orange-500 hover:underline">Forgot password?</Link>
              </div>
            </div>
            <button type="submit" disabled={loading} className="w-full rounded-lg bg-orange-500 py-3 font-bold text-white hover:bg-orange-600 disabled:opacity-50">
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
          <p className="mt-6 border-t border-gray-200 pt-6 text-center text-sm">
            <a href={siteUrl('/home')} className="text-gray-500 hover:text-gray-700">Back to home</a>
          </p>
        </div>
      </div>
    </div>
  );
}
