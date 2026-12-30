import React, { useEffect, useState, Fragment, useContext } from 'react';
import ApplicationAnswers from '../components/applications/ApplicationAnswers';
import { MENTEE_TYPES } from '../utils/menteeTypes';
import type { StoredAnswers } from '../utils/applicationForm';
import { Dialog, Transition } from '@headlessui/react';
import { useSearchParams } from 'react-router-dom';
import api from '../services/api';
import Sidebar from '../components/Sidebar';
import { AuthContext } from '../context/AuthContext';
import { SEOHelmet } from '../hooks/useSEO';
import { filterMentees, parseCohortParam, type CohortRow } from '../utils/cohorts';
import { errorMessage } from '../components/cohorts/ui';

interface Mentee {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  background: string;
  goals: string;
  preferences: string;
  application_status: string;
  enrollment_date: string | null;
  notes?: string;
  mentor_id?: number | null;
  cohort_id: number | null;
  cohort_number: number | null;
  priority: boolean;
  previous_cohort_number: number | null;
  anonymised_at: string | null;
  applicant_status?: string | null;
}

const displayName = (m: Mentee) =>
  m.anonymised_at ? `Former mentee #${m.id}` : `${m.first_name} ${m.last_name}`;

const PriorityBadge = ({ mentee }: { mentee: Mentee }) =>
  mentee.priority ? (
    <span
      className="ml-2 inline-block px-2 py-0.5 text-xs font-semibold rounded-full whitespace-nowrap"
      style={{ background: 'rgba(255,145,72,0.15)', color: '#E8722E' }}
      title={mentee.previous_cohort_number
        ? `Previously not accepted in Cohort ${mentee.previous_cohort_number}`
        : 'Previously not accepted'}
    >
      Priority · re-applicant
    </span>
  ) : null;

interface MentorOption {
  id: number;
  User: { first_name: string; last_name: string; email: string };
}

const STATUS_FILTERS = ['all', 'pending', 'approved', 'active', 'rejected'];

const Mentees = () => {
  const [mentees, setMentees] = useState<Mentee[]>([]);
  const [mentors, setMentors] = useState<MentorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedMentee, setSelectedMentee] = useState<Mentee | null>(null);
  const [formData, setFormData] = useState({
    application_status: '',
    applicant_status: '',
    notes: '',
    mentor_id: '',
    cohort_id: '',
  });
  const [cohorts, setCohorts] = useState<CohortRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkCohortId, setBulkCohortId] = useState('');
  const [submitLoading, setSubmitLoading] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();
  const [activeFilter, setActiveFilter] = useState(
    searchParams.get('status') || 'all'
  );

  const context = useContext(AuthContext);
  const token = context?.token;
  const isAuthLoading = context?.isLoading;

  useEffect(() => {
    if (!isAuthLoading && token) fetchData();
  }, [token, isAuthLoading]);

  useEffect(() => {
    const param = searchParams.get('status');
    if (param) setActiveFilter(param);
  }, [searchParams]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const config = { headers: { Authorization: `Bearer ${token}` } };
      const [menteesRes, mentorsRes, cohortsRes] = await Promise.all([
        api.get('/mentees', config),
        api.get('/mentors', config),
        api.get('/cohorts', config),
      ]);
      setMentees(menteesRes.data.data || []);
      setMentors(mentorsRes.data.data || []);
      setCohorts(cohortsRes.data.data?.cohorts || []);
      setSelectedIds(new Set());
      setError('');
    } catch (err: any) {
      if (err.response?.status === 401) {
        setError('Session expired. Please log in again.');
      } else {
        setError('Failed to load data: ' + (err.response?.data?.message || err.message));
      }
    } finally {
      setLoading(false);
    }
  };

  const cohortFilter = parseCohortParam(searchParams.get('cohort'));
  const priorityOnly = searchParams.get('priority') === '1';
  const filteredMentees = filterMentees(mentees, { cohort: cohortFilter, priorityOnly, status: activeFilter });
  const openCohorts = cohorts.filter(c => c.status !== 'ended');

  /** Changes one URL filter and keeps the others. */
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (value === null) next.delete(key); else next.set(key, value);
    setSearchParams(next);
  };

  const handleFilterChange = (filter: string) => {
    setActiveFilter(filter);
    setParam('status', filter === 'all' ? null : filter);
  };

  const selectable = filteredMentees.filter(m => !m.anonymised_at);
  const allSelected = selectable.length > 0 && selectable.every(m => selectedIds.has(m.id));
  const toggleSelected = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleAll = () => setSelectedIds(allSelected ? new Set() : new Set(selectable.map(m => m.id)));

  const handleBulkAssign = async () => {
    if (!bulkCohortId || selectedIds.size === 0) return;
    setError('');
    try {
      const res = await api.put('/mentees/cohort', { mentee_ids: [...selectedIds], cohort_id: Number(bulkCohortId) });
      const number = cohorts.find(c => c.id === Number(bulkCohortId))?.number;
      setSuccess(`${res.data.data.updated} mentees assigned to Cohort ${number}.`);
      setBulkCohortId('');
      fetchData();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError('Failed to assign: ' + errorMessage(err, 'please try again.'));
    }
  };

  const openModal = (mentee: Mentee) => {
    setSelectedMentee(mentee);
    setFormData({
      application_status: mentee.application_status,
      applicant_status: mentee.applicant_status || '',
      notes: mentee.notes || '',
      mentor_id: mentee.mentor_id?.toString() || '',
      cohort_id: mentee.cohort_id?.toString() || '',
    });
    setIsModalOpen(true);
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMentee || !token) return;
    setSubmitLoading(true);
    setError('');
    try {
      const { cohort_id, applicant_status, ...others } = formData;
      // The type is only sent once one is chosen (the server refuses an empty type)
      const rest = applicant_status ? { ...others, applicant_status } : others;
      // Only send a cohort change (assigning goes through the cohort rules on the server)
      const body = cohort_id && Number(cohort_id) !== selectedMentee.cohort_id
        ? { ...rest, cohort_id: Number(cohort_id) }
        : rest;
      const res = await api.put(`/mentees/${selectedMentee.id}`, body, {
        headers: { Authorization: `Bearer ${token}` },
      });
      // The update saved, but tell the admin if the approval/rejection email failed
      if (res.data.email_warning) setError(`Mentee updated, but ${res.data.email_warning.charAt(0).toLowerCase()}${res.data.email_warning.slice(1)}`);
      else setSuccess('Mentee updated successfully!');
      setIsModalOpen(false);
      fetchData();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError('Failed to update: ' + (err.response?.data?.message || err.message));
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleDelete = async (mentee: Mentee) => {
    if (!token) return;
    if (!window.confirm(`Delete ${displayName(mentee)} permanently? Their record, pairings, messages, progress notes, challenge work and documents are all removed. This cannot be undone.`)) return;
    try {
      await api.delete(`/mentees/${mentee.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSuccess('Mentee deleted successfully!');
      fetchData();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError('Failed to delete: ' + (err.response?.data?.message || err.message));
    }
  };

  // Accepted, but they have not chosen a password yet
  const awaitingPassword = (m: Mentee) => m.application_status === 'approved' && !m.anonymised_at;

  const handleResendWelcome = async (mentee: Mentee) => {
    if (!token) return;
    setError('');
    setSuccess('');
    try {
      const res = await api.post(`/mentees/${mentee.id}/resend-welcome`, {}, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.data.data?.email_sent) {
        setSuccess(`A new welcome link has been sent to ${mentee.email}. It works for 7 days, and any earlier link no longer works.`);
        setTimeout(() => setSuccess(''), 6000);
      } else {
        setError(res.data.data?.email_warning || 'The welcome email could not be sent.');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } }; message?: string };
      setError('Failed to resend: ' + (e.response?.data?.message || e.message));
    }
  };

  const statusBadgeStyle = (status: string) => {
    switch (status) {
      case 'active':   return { background: 'rgba(255,145,72,0.15)', color: '#E8722E' };
      case 'pending':  return { background: '#fef9c3', color: '#854d0e' };
      case 'approved': return { background: '#dcfce7', color: '#166534' };
      case 'rejected': return { background: '#fee2e2', color: '#991b1b' };
      default:         return { background: '#f3f4f6', color: '#374151' };
    }
  };

  const inputFocus = (
    e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    e.target.style.borderColor = '#FF9148';
    e.target.style.boxShadow = '0 0 0 3px rgba(255,145,72,0.15)';
  };
  const inputBlur = (
    e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    e.target.style.borderColor = '#d1d5db';
    e.target.style.boxShadow = 'none';
  };

  if (isAuthLoading || (loading && mentees.length === 0)) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div
          className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2"
          style={{ borderColor: '#FF9148' }}
        />
      </div>
    );
  }

  return (
    // overflow-x-hidden on the root prevents ANY child from causing page-wide scroll
    <div
      className="min-h-screen overflow-x-hidden"
      style={{
        backgroundImage: 'linear-gradient(rgba(0, 0, 0, 0.3), rgba(0, 0, 0, 0.3)), url("/img/corporate image 3.jpeg")',
        backgroundAttachment: 'fixed',
        backgroundSize: 'cover',
        backgroundPosition: 'center'
      }}
    >
      {/* SEO Meta Tags */}
      <SEOHelmet pageName="mentees" />
      <Sidebar />

      {/*
        On mobile: full width (sidebar is fixed/overlaid, not in flow)
        On desktop (lg+): small offset from sidebar for spacing
        overflow-x-hidden here too so nothing inside leaks out
      */}
      <div className="lg:ml-4 w-full overflow-x-hidden">
        <main className="p-4 md:p-6 overflow-x-hidden w-full flex justify-center">
          <div className="w-full max-w-7xl">

            {/* Header */}
            <div className="mb-6 md:mb-8">
              <h2 className="text-2xl md:text-3xl font-bold text-white">
                Mentees & Applications
              </h2>
              <p className="text-gray-300 mt-2">
                Manage mentee applications and assignments
              </p>
            </div>

            {/* Alerts */}
            {error && (
              <div className="mb-6 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg flex items-center justify-between">
                <span className="text-sm">{error}</span>
                <button
                  onClick={() => setError('')}
                  className="text-red-700 hover:text-red-900 text-xl ml-4 flex-shrink-0"
                >
                  ×
                </button>
              </div>
            )}
            {success && (
              <div
                className="mb-6 border px-4 py-3 rounded-lg flex items-center justify-between"
                style={{
                  background: 'rgba(255,145,72,0.1)',
                  borderColor: 'rgba(255,145,72,0.3)',
                  color: '#E8722E',
                }}
              >
                <span className="text-sm">{success}</span>
                <button
                  onClick={() => setSuccess('')}
                  className="text-xl ml-4 flex-shrink-0"
                  style={{ color: '#E8722E' }}
                >
                  ×
                </button>
              </div>
            )}

            {/* Stats Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6 md:mb-8">
            {[
              { label: 'Total', value: mentees.length, color: '#1f2937' },
              {
                label: 'Pending',
                value: mentees.filter(m => m.application_status === 'pending').length,
                color: '#ca8a04',
              },
              {
                label: 'Active',
                value: mentees.filter(m => m.application_status === 'active').length,
                color: '#FF9148',
              },
              {
                label: 'Approved',
                value: mentees.filter(m => m.application_status === 'approved').length,
                color: '#16a34a',
              },
            ].map(({ label, value, color }) => (
              <div key={label} className="bg-white p-4 rounded-lg shadow-md min-w-0">
                <p className="text-sm text-gray-500 truncate">{label}</p>
                <p className="text-2xl font-bold mt-1" style={{ color }}>
                  {value}
                </p>
              </div>
            ))}
            </div>

            {/* Filter Tabs */}
            <div className="bg-white rounded-lg shadow-md mb-6">
              <div className="flex flex-wrap border-b border-gray-200">
                {STATUS_FILTERS.map(filter => (
                  <button
                    key={filter}
                    onClick={() => handleFilterChange(filter)}
                    className="px-4 py-3 text-sm font-medium capitalize transition-colors whitespace-nowrap"
                    style={
                      activeFilter === filter
                        ? { borderBottom: '2px solid #FF9148', color: '#FF9148' }
                        : { color: '#6b7280' }
                    }
                  >
                    {filter === 'all'
                      ? `All (${mentees.length})`
                      : `${filter} (${
                          mentees.filter(m => m.application_status === filter).length
                        })`}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                <label className="text-sm text-gray-600" htmlFor="cohort-filter">Cohort</label>
                <select
                  id="cohort-filter"
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm"
                  value={String(cohortFilter)}
                  onChange={e => setParam('cohort', e.target.value === 'all' ? null : e.target.value)}
                >
                  <option value="all">All cohorts</option>
                  <option value="none">Not assigned</option>
                  {cohorts.map(c => (
                    <option key={c.id} value={c.number}>Cohort {c.number}</option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-sm text-gray-600">
                  <input
                    type="checkbox"
                    checked={priorityOnly}
                    onChange={e => setParam('priority', e.target.checked ? '1' : null)}
                  />
                  Priority re-applicants only
                </label>
                {selectedIds.size > 0 && (
                  <div className="flex items-center gap-2 ml-auto">
                    <span className="text-sm text-gray-600">{selectedIds.size} selected</span>
                    <select
                      aria-label="Assign to cohort"
                      className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm"
                      value={bulkCohortId}
                      onChange={e => setBulkCohortId(e.target.value)}
                    >
                      <option value="">Assign to cohort ▾</option>
                      {openCohorts.map(c => (
                        <option key={c.id} value={c.id}>Cohort {c.number}</option>
                      ))}
                    </select>
                    <button
                      onClick={handleBulkAssign}
                      disabled={!bulkCohortId}
                      className="px-3 py-1.5 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
                      style={{ background: 'linear-gradient(135deg, #FF9148, #E8722E)' }}
                    >
                      Assign
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Mentees List */}
            {filteredMentees.length === 0 ? (
              <div className="bg-white rounded-lg shadow-md p-8 text-center">
                <svg
                  className="mx-auto h-12 w-12 text-gray-300 mb-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                  />
                </svg>
                <h3 className="text-lg font-medium text-gray-900 mb-2">
                  No {activeFilter === 'all' ? '' : activeFilter} mentees found
                </h3>
                {activeFilter !== 'all' && (
                  <button
                    className="underline"
                    style={{ color: '#FF9148' }}
                    onClick={() => handleFilterChange('all')}
                  >
                    View all mentees
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block bg-white rounded-xl shadow-md overflow-hidden">
                  <div className="overflow-x-auto">
                  <table className="w-full divide-y divide-gray-200" style={{ tableLayout: 'fixed' }}>
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-3 w-10">
                          <input type="checkbox" aria-label="Select all" checked={allSelected} onChange={toggleAll} />
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-1/4">Name</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-1/5">Email</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-24">Cohort</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-1/6">Status</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-1/5">Motivation</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-1/5">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {filteredMentees.map(mentee => (
                        <tr key={mentee.id} className={mentee.anonymised_at ? 'bg-gray-50 text-gray-400' : 'hover:bg-gray-50'}>
                          <td className="px-4 py-4">
                            {!mentee.anonymised_at && (
                              <input
                                type="checkbox"
                                aria-label={`Select ${displayName(mentee)}`}
                                checked={selectedIds.has(mentee.id)}
                                onChange={() => toggleSelected(mentee.id)}
                              />
                            )}
                          </td>
                          <td className={`px-4 py-4 text-sm font-medium truncate ${mentee.anonymised_at ? 'text-gray-400' : 'text-gray-900'}`}>
                            {displayName(mentee)}
                            <PriorityBadge mentee={mentee} />
                          </td>
                          <td className="px-4 py-4 text-sm text-gray-500 truncate">
                            {mentee.anonymised_at ? '—' : mentee.email}
                          </td>
                          <td className="px-4 py-4 text-sm text-gray-500 whitespace-nowrap">
                            {mentee.cohort_number ? `Cohort ${mentee.cohort_number}` : '—'}
                          </td>
                          <td className="px-4 py-4">
                            <span
                              className="px-2 py-1 text-xs font-semibold rounded-full whitespace-nowrap"
                              style={statusBadgeStyle(mentee.application_status)}
                            >
                              {mentee.application_status.toUpperCase()}
                            </span>
                          </td>
                          <td className="px-4 py-4 text-sm text-gray-500 truncate">
                            {mentee.anonymised_at ? '—' : mentee.goals?.substring(0, 60) || 'N/A'}
                          </td>
                          <td className="px-4 py-4 text-sm font-medium">
                            {mentee.anonymised_at ? (
                              <div className="flex items-center gap-3">
                                <span className="text-gray-400">Account closed</span>
                                <button
                                  onClick={() => handleDelete(mentee)}
                                  className="font-semibold text-red-500 hover:text-red-700 transition whitespace-nowrap"
                                >
                                  Delete
                                </button>
                              </div>
                            ) : (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <button
                                onClick={() => openModal(mentee)}
                                className="font-semibold transition whitespace-nowrap"
                                style={{ color: '#FF9148' }}
                                onMouseEnter={e =>
                                  (e.currentTarget.style.color = '#E8722E')
                                }
                                onMouseLeave={e =>
                                  (e.currentTarget.style.color = '#FF9148')
                                }
                              >
                                View / Update
                              </button>
                              {awaitingPassword(mentee) && (
                                <button
                                  onClick={() => handleResendWelcome(mentee)}
                                  className="font-semibold text-gray-600 hover:text-gray-900 transition whitespace-nowrap"
                                  title="Email a new 7-day link to choose their password"
                                >
                                  Resend link
                                </button>
                              )}
                              <button
                                onClick={() => handleDelete(mentee)}
                                className="font-semibold text-red-500 hover:text-red-700 transition whitespace-nowrap"
                              >
                                Delete
                              </button>
                            </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden space-y-4">
                {filteredMentees.map(mentee => (
                  <div key={mentee.id} className={`rounded-lg shadow-md p-4 ${mentee.anonymised_at ? 'bg-gray-50' : 'bg-white'}`}>
                    <div className="flex items-start justify-between mb-3">
                      <div className="min-w-0 flex-1">
                        <h3 className={`font-semibold truncate ${mentee.anonymised_at ? 'text-gray-400' : 'text-gray-900'}`}>
                          {!mentee.anonymised_at && (
                            <input
                              type="checkbox"
                              className="mr-2"
                              aria-label={`Select ${displayName(mentee)}`}
                              checked={selectedIds.has(mentee.id)}
                              onChange={() => toggleSelected(mentee.id)}
                            />
                          )}
                          {displayName(mentee)}
                        </h3>
                        <PriorityBadge mentee={mentee} />
                        <p className="text-sm text-gray-500 mt-1 truncate">
                          {mentee.anonymised_at ? 'Account closed' : mentee.email}
                          {mentee.cohort_number ? ` · Cohort ${mentee.cohort_number}` : ''}
                        </p>
                      </div>
                      <span
                        className="px-2 py-1 text-xs font-semibold rounded-full whitespace-nowrap ml-2 flex-shrink-0"
                        style={statusBadgeStyle(mentee.application_status)}
                      >
                        {mentee.application_status.toUpperCase()}
                      </span>
                    </div>
                    <div className="mb-4">
                      <p className="text-xs text-gray-500">Motivation</p>
                      <p className="text-sm text-gray-900 line-clamp-2">
                        {mentee.anonymised_at ? '—' : mentee.goals || 'N/A'}
                      </p>
                    </div>
                    {mentee.anonymised_at && (
                      <button
                        onClick={() => handleDelete(mentee)}
                        className="w-full py-2 rounded-lg text-sm font-semibold text-red-600 border border-red-200 hover:bg-red-50 transition"
                      >
                        Delete permanently
                      </button>
                    )}
                    {!mentee.anonymised_at && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => openModal(mentee)}
                        className="flex-1 py-2 rounded-lg text-sm font-semibold text-white transition"
                        style={{ background: 'linear-gradient(135deg, #FF9148, #E8722E)' }}
                      >
                        View / Update
                      </button>
                      {awaitingPassword(mentee) && (
                        <button
                          onClick={() => handleResendWelcome(mentee)}
                          className="px-3 py-2 rounded-lg text-sm font-semibold text-gray-700 border border-gray-300 hover:bg-gray-50 transition"
                          title="Email a new 7-day link to choose their password"
                        >
                          Resend link
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(mentee)}
                        className="px-4 py-2 rounded-lg text-sm font-semibold text-red-600 border border-red-200 hover:bg-red-50 transition"
                      >
                        Delete
                      </button>
                    </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Modal */}
          <Transition appear show={isModalOpen} as={Fragment}>
            <Dialog
              as="div"
              className="relative z-50"
              onClose={() => setIsModalOpen(false)}
            >
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0"
                enterTo="opacity-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100"
                leaveTo="opacity-0"
              >
                <div className="fixed inset-0 bg-black bg-opacity-30" />
              </Transition.Child>

              <div className="fixed inset-0 overflow-y-auto">
                <div className="flex min-h-full items-center justify-center p-4">
                  <Transition.Child
                    as={Fragment}
                    enter="ease-out duration-300"
                    enterFrom="opacity-0 scale-95"
                    enterTo="opacity-100 scale-100"
                    leave="ease-in duration-200"
                    leaveFrom="opacity-100 scale-100"
                    leaveTo="opacity-0 scale-95"
                  >
                    <Dialog.Panel className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">

                      {/* Modal Header */}
                      <div
                        className="rounded-xl p-4 mb-6 text-white"
                        style={{ background: 'linear-gradient(135deg, #FF9148, #E8722E)' }}
                      >
                        <Dialog.Title as="h3" className="text-lg font-bold">
                          Update Mentee Application
                        </Dialog.Title>
                        {selectedMentee && (
                          <p className="text-sm opacity-90 mt-1">
                            {selectedMentee.first_name} {selectedMentee.last_name}
                          </p>
                        )}
                      </div>

                      {selectedMentee && (
                        <form onSubmit={handleSubmit} className="space-y-4">

                          <div className="grid grid-cols-2 gap-4 text-sm">
                            <div>
                              <p className="text-xs text-gray-500 mb-1">Email</p>
                              <p className="text-gray-800 break-all">{selectedMentee.email}</p>
                            </div>
                            <div>
                              <p className="text-xs text-gray-500 mb-1">Phone</p>
                              <p className="text-gray-800">{selectedMentee.phone || 'N/A'}</p>
                            </div>
                          </div>

                          <ApplicationAnswers answers={selectedMentee as unknown as StoredAnswers} />

                          {selectedMentee.preferences && (
                            <div>
                              <p className="text-xs text-gray-500 mb-1">Preferences</p>
                              <p className="text-sm text-gray-800">{selectedMentee.preferences}</p>
                            </div>
                          )}

                          <div className="border-t border-gray-100 pt-4">
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              Status <span className="text-red-500">*</span>
                            </label>
                            <select
                              name="application_status"
                              value={formData.application_status}
                              onChange={handleInputChange}
                              onFocus={inputFocus}
                              onBlur={inputBlur}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg outline-none transition"
                            >
                              <option value="pending">Pending</option>
                              <option value="approved">Approved</option>
                              <option value="rejected">Rejected</option>
                              <option value="active">Active</option>
                              <option value="completed">Completed</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              Mentee type
                            </label>
                            <select
                              name="applicant_status"
                              value={formData.applicant_status}
                              onChange={handleInputChange}
                              onFocus={inputFocus}
                              onBlur={inputBlur}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg outline-none transition"
                            >
                              {!formData.applicant_status && <option value="">Not set</option>}
                              {MENTEE_TYPES.map(t => (
                                <option key={t.value} value={t.value}>{t.label}</option>
                              ))}
                            </select>
                            <p className="mt-1 text-xs text-gray-500">Graduands and emerging professionals get a mentor (weeks 5–12). Students do not.</p>
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              Cohort
                            </label>
                            <select
                              name="cohort_id"
                              value={formData.cohort_id}
                              onChange={handleInputChange}
                              onFocus={inputFocus}
                              onBlur={inputBlur}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg outline-none transition"
                            >
                              {!selectedMentee.cohort_id && <option value="">Not assigned</option>}
                              {cohorts
                                .filter(c => c.status !== 'ended' || c.id === selectedMentee.cohort_id)
                                .map(c => (
                                  <option key={c.id} value={c.id}>Cohort {c.number}</option>
                                ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              Assign Mentor
                            </label>
                            <select
                              name="mentor_id"
                              value={formData.mentor_id}
                              onChange={handleInputChange}
                              onFocus={inputFocus}
                              onBlur={inputBlur}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg outline-none transition"
                            >
                              <option value="">No mentor assigned</option>
                              {mentors.map(m => (
                                <option key={m.id} value={m.id}>
                                  {m.User.first_name} {m.User.last_name} ({m.User.email})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              Admin Notes
                            </label>
                            <textarea
                              name="notes"
                              value={formData.notes}
                              onChange={handleInputChange}
                              onFocus={inputFocus}
                              onBlur={inputBlur}
                              rows={3}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg outline-none transition resize-none"
                              placeholder="Internal notes, reasons for status change..."
                            />
                          </div>

                          <div className="flex gap-3 pt-2">
                            <button
                              type="button"
                              onClick={() => setIsModalOpen(false)}
                              className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition font-medium"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={submitLoading}
                              className="flex-1 px-4 py-2 text-white rounded-lg font-medium transition disabled:opacity-50"
                              style={{ background: 'linear-gradient(135deg, #FF9148, #E8722E)' }}
                            >
                              {submitLoading ? 'Saving...' : 'Update Mentee'}
                            </button>
                          </div>

                        </form>
                      )}
                    </Dialog.Panel>
                  </Transition.Child>
                </div>
              </div>
            </Dialog>
          </Transition>

          </div>
        </main>
      </div>
    </div>
  );
};

export default Mentees;