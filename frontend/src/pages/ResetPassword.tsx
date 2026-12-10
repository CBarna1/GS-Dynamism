// src/pages/ResetPassword.tsx
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../services/api';

function ResetPassword() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState(token ? '' : 'This reset link is invalid.');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const response = await api.post('/auth/reset-password', { token, password, confirmPassword });
      const loginPath: string = response.data.loginPath || '/mentee/login';
      setSuccess(response.data.message || 'Your password has been reset.');
      const loginUrl: string | undefined = response.data.loginUrl;
      // Admins sign in on www, mentors and mentees on learn: leave this host if needed
      const crossHost = loginUrl && new URL(loginUrl, window.location.href).origin !== window.location.origin;
      setTimeout(() => (crossHost ? window.location.assign(loginUrl!) : navigate(loginPath)), 2500);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to reset password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const inputProps = {
    className: 'w-full px-4 py-3 border border-gray-300 rounded-lg outline-none transition text-gray-800',
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => (e.target.style.borderColor = '#FF9148'),
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => (e.target.style.borderColor = '#d1d5db'),
    minLength: 6,
    required: true,
    disabled: loading || Boolean(success),
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-12 bg-gray-50">
      <div className="max-w-md w-full bg-white shadow-xl rounded-2xl overflow-hidden border border-gray-100">
        <div className="p-8 text-white" style={{ background: 'linear-gradient(135deg, #FF9148 0%, #E8722E 100%)' }}>
          <h1 className="text-2xl font-bold mb-1">Choose a New Password</h1>
          <p className="opacity-90 text-sm">Enter and confirm your new password below.</p>
        </div>

        {success ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-green-700 font-semibold">{success}</p>
            <p className="text-sm text-gray-500">Taking you to the sign-in page…</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-8 space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2" htmlFor="new-password">New Password</label>
              <input id="new-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" {...inputProps} />
              <p className="text-xs text-gray-500 mt-1">Minimum 6 characters</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2" htmlFor="confirm-password">Confirm New Password</label>
              <input id="confirm-password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="••••••••" {...inputProps} />
            </div>

            {error && (
              <p className="text-sm text-red-600">
                {error}{' '}
                {/expired|invalid/i.test(error) && (
                  <Link to="/forgot-password" className="font-semibold underline">Request a new link</Link>
                )}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || !token}
              className="w-full text-white py-3 rounded-lg font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ background: 'linear-gradient(135deg, #FF9148, #E8722E)' }}
            >
              {loading ? 'Saving…' : 'Reset Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default ResetPassword;
