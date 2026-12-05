// src/pages/ChangeAdminPassword.tsx
import { useState } from 'react';
import api from '../services/api';

export default function ChangeAdminPassword() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setError('');
    setSuccess('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (form.newPassword.length < 6) {
      setError('New password must be at least 6 characters long');
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      setError('New passwords do not match');
      return;
    }
    if (form.currentPassword === form.newPassword) {
      setError('New password must be different from the current password');
      return;
    }

    setLoading(true);
    try {
      await api.put('/auth/change-password', form);
      setSuccess('Your password has been changed. Use the new password next time you sign in.');
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to change password');
    } finally {
      setLoading(false);
    }
  };

  const field = (name: keyof typeof form, label: string, hint?: string) => (
    <div>
      <label htmlFor={name} className="block text-sm font-medium text-gray-700 mb-2">{label}</label>
      <input
        id={name}
        name={name}
        type="password"
        value={form[name]}
        onChange={handleChange}
        required
        minLength={name === 'currentPassword' ? undefined : 6}
        autoComplete={name === 'currentPassword' ? 'current-password' : 'new-password'}
        disabled={loading}
        className="w-full px-4 py-3 border border-gray-300 rounded-lg outline-none transition text-gray-800"
        onFocus={(e) => (e.target.style.borderColor = '#FF9148')}
        onBlur={(e) => (e.target.style.borderColor = '#d1d5db')}
      />
      {hint && <p className="text-xs text-gray-500 mt-1">{hint}</p>}
    </div>
  );

  return (
    <div className="max-w-xl mx-auto p-4 md:p-6">
      <h1 className="text-3xl font-bold text-gray-800 mb-2">Change Password</h1>
      <p className="text-gray-500 mb-6">Update the password for your admin account.</p>

      <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-md p-6 space-y-5 border border-gray-100">
        {field('currentPassword', 'Current Password')}
        {field('newPassword', 'New Password', 'Minimum 6 characters')}
        {field('confirmPassword', 'Confirm New Password')}

        {error && <p className="text-sm text-red-600 bg-red-50 border-l-4 border-red-500 p-3 rounded">{error}</p>}
        {success && <p className="text-sm text-green-700 bg-green-50 border-l-4 border-green-500 p-3 rounded">{success}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full text-white py-3 rounded-lg font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed"
          style={{ background: 'linear-gradient(135deg, #FF9148, #E8722E)' }}
        >
          {loading ? 'Saving…' : 'Change Password'}
        </button>
      </form>
    </div>
  );
}
