// src/pages/ForgotPassword.tsx
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { portalUrl, siteUrl } from '../portal/hosts';

type AccountType = 'admin' | 'mentor' | 'mentee' | 'supervisor';

const LOGIN_PATHS: Record<AccountType, string> = {
  admin: '/login',
  mentor: '/mentor/login',
  mentee: '/mentee/login',
  supervisor: '/supervisor/login',
};

function ForgotPassword() {
  const [searchParams] = useSearchParams();
  const typeParam = searchParams.get('type');
  const accountType: AccountType | undefined =
    typeParam === 'admin' || typeParam === 'mentor' || typeParam === 'mentee' || typeParam === 'supervisor' ? typeParam : undefined;

  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const validateEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');

    if (!email || !validateEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email: email.trim(), accountType });
      // Same message whether or not the account exists, to avoid revealing accounts
      setMessage('If an account exists for that email, a reset link has been sent. Please check your inbox (and spam folder).');
    } catch (err: any) {
      console.error('ForgotPassword error:', err?.response || err);
      setError(err?.response?.data?.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-12 bg-gray-50">
      <div className="max-w-md w-full bg-white shadow-xl rounded-2xl overflow-hidden border border-gray-100">
        <div className="p-8 text-white" style={{ background: 'linear-gradient(135deg, #FF9148 0%, #E8722E 100%)' }}>
          <h1 className="text-2xl font-bold mb-1">Forgot Your Password?</h1>
          <p className="opacity-90 text-sm">Enter your email and we'll send you a link to reset it.</p>
        </div>

        <form onSubmit={handleSubmit} className="p-8 space-y-5" aria-live="polite">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2" htmlFor="forgot-email">
              Email Address
            </label>
            <input
              id="forgot-email"
              type="email"
              placeholder="your.email@example.com"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg outline-none transition text-gray-800"
              onFocus={(e) => (e.target.style.borderColor = '#FF9148')}
              onBlur={(e) => (e.target.style.borderColor = '#d1d5db')}
              onChange={(e) => setEmail(e.target.value)}
              value={email}
              required
              disabled={loading}
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          {message && (
            <p className="text-sm text-green-700 bg-green-50 border-l-4 border-green-500 p-3 rounded">{message}</p>
          )}

          <button
            type="submit"
            className="w-full text-white py-3 rounded-lg font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ background: 'linear-gradient(135deg, #FF9148, #E8722E)' }}
            disabled={loading}
          >
            {loading ? 'Sending…' : 'Send Reset Link'}
          </button>

          <p className="text-center text-sm text-gray-600">
            Remembered it?{' '}
            <a
              href={accountType === 'admin' ? siteUrl(LOGIN_PATHS.admin) : portalUrl(accountType ? LOGIN_PATHS[accountType] : '/mentee/login')}
              className="font-semibold"
              style={{ color: '#FF9148' }}
            >
              Back to sign in
            </a>
          </p>
        </form>
      </div>
    </div>
  );
}

export default ForgotPassword;
