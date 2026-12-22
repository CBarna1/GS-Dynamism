/**
 * The mentee/mentor portal (learn.guidingstarszm.com). Lazy-loaded by App so
 * public visitors on www never download it.
 */
import { Routes, Route, Navigate } from 'react-router-dom';
import { ProtectedRoute, GuestRoute } from '../routes/guards';
import { sharedRoutes } from '../routes/sharedRoutes';
import VerifyEmail from '../pages/VerifyEmail';
import MenteeLogin from './pages/MenteeLogin';
import MenteeDashboard from './pages/MenteeDashboard';
import MentorLogin from './pages/MentorLogin';
import MentorPortal from './pages/MentorPortal';
import MessagesPage from './pages/MessagesPage';
import EditMentorProfile from './pages/EditMentorProfile';
import ChangeMentorPassword from './pages/ChangeMentorPassword';
import SetPasswordPage from './pages/SetPasswordPage';
import PortalHome from './pages/PortalHome';
import MenteeChallenges from './pages/MenteeChallenges';
import MentorChallenges from './pages/MentorChallenges';
import SupervisorLogin from './pages/SupervisorLogin';
import SupervisorPortal from './pages/SupervisorPortal';
import DocumentsPage from './pages/DocumentsPage';

export default function PortalApp() {
  return (
    <Routes>
      <Route path="/" element={<PortalHome />} />

      {/* Logins and account activation */}
      <Route path="/mentee/login" element={<GuestRoute portal="mentee"><MenteeLogin /></GuestRoute>} />
      <Route path="/mentor/login" element={<GuestRoute portal="mentor"><MentorLogin /></GuestRoute>} />
      <Route path="/supervisor/login" element={<GuestRoute portal="supervisor"><SupervisorLogin /></GuestRoute>} />
      <Route path="/mentee/set-password/:token" element={<SetPasswordPage />} />
      <Route path="/activate/:token" element={<VerifyEmail />} />

      {/* Mentee */}
      <Route path="/mentee/dashboard" element={<ProtectedRoute requiredRole="mentee"><MenteeDashboard /></ProtectedRoute>} />
      <Route path="/mentee/messages" element={<ProtectedRoute requiredRole="mentee"><MessagesPage /></ProtectedRoute>} />
      <Route path="/mentee/challenges" element={<ProtectedRoute requiredRole="mentee"><MenteeChallenges /></ProtectedRoute>} />
      <Route path="/mentee/documents" element={<ProtectedRoute requiredRole="mentee"><DocumentsPage role="mentee" /></ProtectedRoute>} />

      {/* Mentor */}
      <Route path="/mentor/portal" element={<ProtectedRoute requiredRole="mentor"><MentorPortal /></ProtectedRoute>} />
      <Route path="/mentor/messages" element={<ProtectedRoute requiredRole="mentor"><MessagesPage /></ProtectedRoute>} />
      <Route path="/mentor/challenges" element={<ProtectedRoute requiredRole="mentor"><MentorChallenges /></ProtectedRoute>} />
      <Route path="/mentor/documents" element={<ProtectedRoute requiredRole="mentor"><DocumentsPage role="mentor" /></ProtectedRoute>} />

      {/* Supervisor */}
      <Route path="/supervisor/portal" element={<ProtectedRoute requiredRole="supervisor"><SupervisorPortal /></ProtectedRoute>} />
      <Route path="/supervisor/documents" element={<ProtectedRoute requiredRole="supervisor"><DocumentsPage role="supervisor" /></ProtectedRoute>} />
      <Route path="/mentor/edit-profile" element={<ProtectedRoute requiredRole="mentor"><EditMentorProfile /></ProtectedRoute>} />
      <Route path="/mentor/change-password" element={<ProtectedRoute requiredRole="mentor"><ChangeMentorPassword /></ProtectedRoute>} />

      {/* Pages shared with www */}
      {sharedRoutes((el) => el)}

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
