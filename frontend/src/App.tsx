// src/App.tsx
import { type JSX, Suspense, lazy, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ProtectedRoute, GuestRoute } from './routes/guards';
import { sharedRoutes } from './routes/sharedRoutes';
import { areaForPath, crossHostTarget, currentHostKind, hostEnv } from './portal/hosts';

// Pages & Components
import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import ScrollToTop from './components/ScrollToTop';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Home from './pages/Home';
import About from './pages/About';
import Blog from './pages/Blog';
import BlogPost from './pages/BlogPost';
import BlogManagement from './pages/BlogManagement';
import TeamManagement from './pages/TeamManagement';
import TestimonialManagement from './pages/TestimonialManagement';
import GraduationManagement from './pages/GraduationManagement';
import ApplyPage from './pages/ApplyPage';
import Contact from './pages/Contact';
import Graduation from './pages/Graduation';
import Matches from './pages/Matches';
import Mentees from './pages/Mentees';
import Cohorts from './pages/Cohorts';
import Challenges from './pages/Challenges';
import Supervisors from './pages/Supervisors';
import Documents from './pages/Documents';
import Applications from './pages/Applications';
import Round2Upload from './pages/Round2Upload';
import Mentors from './pages/Mentors';
import Progress from './pages/Progress';
import ContentManagement from './pages/ContentManagement';
import Team from './pages/Team';
import Testimonials from './pages/Testimonials';
import ContactSubmissions from './pages/ContactSubmissions';
import MentorApply from './pages/MentorApply';
import MentorApplications from './pages/MentorApplications';
import ChangeAdminPassword from './pages/ChangeAdminPassword';

// Portal (learn.*) is a separate chunk: www visitors never download it
const PortalApp = lazy(() => import('./portal/PortalApp'));

// --- HELPER COMPONENTS ---

/**
 * Admin Layout with Sidebar
 */
function AdminLayout({ children }: { children: JSX.Element }) {
  return (
    <div className="flex min-h-screen bg-gray-100">
      <Sidebar />
      <main className="flex-1 lg:ml-64 transition-all duration-300">
        <div className="mt-16 lg:mt-0">
          {children}
        </div>
      </main>
    </div>
  );
}

/**
 * PublicLayout: Adds top padding so the fixed Navbar doesn't overlap page content
 */
function PublicLayout({ children }: { children: JSX.Element }) {
  return <div className="pt-20">{children}</div>;
}

/**
 * Root Traffic Controller
 * Always redirect to /home (public landing page)
 */
function RootRedirect() {
  return <Navigate to="/home" replace />;
}

// --- MAIN APP ---

/**
 * AppRoutes: must live inside <Router> so useLocation() re-renders this
 * on every navigation (a plain window.location.pathname read in App()
 * would only reflect whatever URL was current the last time App itself
 * re-rendered, which is driven by AuthContext, not by route changes).
 */
function AppRoutes() {
  const { pathname, search, hash } = useLocation();
  const hostKind = currentHostKind();
  const crossHost = crossHostTarget(pathname + search + hash, hostKind, hostEnv);

  // A page that belongs to the other host (www <-> learn): full-page move there.
  // The server already redirects direct visits; this covers in-app navigation.
  useEffect(() => {
    if (crossHost) window.location.replace(crossHost);
  }, [crossHost]);
  if (crossHost) return null;

  if (hostKind === 'portal' || areaForPath(pathname) === 'portal') {
    return (
      <>
        <ScrollToTop />
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-gray-600">Loading...</div>}>
          <PortalApp />
        </Suspense>
      </>
    );
  }

  return <SiteRoutes pathname={pathname} />;
}

/** Public site + admin (www). */
function SiteRoutes({ pathname }: { pathname: string }) {

  // Don't show navbar in admin routes (they have their own layout), portal routes (dashboards, messages, settings), or on login pages
  const isAdminRoute = pathname.startsWith('/dashboard') ||
                       pathname.startsWith('/admin/change-password') ||
                       pathname.startsWith('/mentees') ||
                       pathname.startsWith('/cohorts') ||
                       pathname.startsWith('/challenges') ||
                       pathname.startsWith('/supervisors') ||
                       pathname.startsWith('/documents') ||
                       pathname.startsWith('/applications') ||
                       pathname.startsWith('/round-2') ||
                       pathname.startsWith('/mentors') ||
                       pathname.startsWith('/matches') ||
                       pathname.startsWith('/progress') ||
                       pathname.startsWith('/content') ||
                       pathname.startsWith('/submissions') ||
                       pathname.startsWith('/mentor-applications') ||
                       pathname.startsWith('/blog-management') ||
                       pathname.startsWith('/team-management') ||
                       pathname.startsWith('/testimonial-management') ||
                       pathname.startsWith('/graduation-management');
  const isLoginPage = pathname === '/login';
  const isActivationPage = pathname === '/verify-email';
  const showNavbar = !isAdminRoute && !isLoginPage && !isActivationPage && pathname !== '/messages';

  return (
    <>
      <ScrollToTop />
      {showNavbar && <Navbar />}
      <Routes>
        {/* Public routes */}
  <Route path="/home" element={<PublicLayout><Home /></PublicLayout>} />
  <Route path="/about" element={<PublicLayout><About /></PublicLayout>} />
  <Route path="/blog" element={<PublicLayout><Blog /></PublicLayout>} />
  <Route path="/blog/:slug" element={<PublicLayout><BlogPost /></PublicLayout>} />
  <Route path="/apply" element={<PublicLayout><ApplyPage /></PublicLayout>} />
  <Route path="/round-2/:token" element={<Round2Upload />} />
  <Route path="/mentor-apply" element={<PublicLayout><MentorApply /></PublicLayout>} />
  <Route path="/contact" element={<PublicLayout><Contact /></PublicLayout>} />
  <Route path="/graduation" element={<PublicLayout><Graduation /></PublicLayout>} />
  <Route path="/team" element={<PublicLayout><Team /></PublicLayout>} />
  <Route path="/testimonials" element={<PublicLayout><Testimonials /></PublicLayout>} />
        {sharedRoutes((el) => <PublicLayout>{el}</PublicLayout>)}

        {/* Guest routes */}
        <Route path="/login" element={<GuestRoute portal="admin"><Login /></GuestRoute>} />
        <Route path="/admin-login" element={<GuestRoute portal="admin"><Login /></GuestRoute>} />

        {/* Admin Routes - WITH Sidebar */}
        <Route path="/dashboard" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><Dashboard /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/applications" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><Applications /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/challenges" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><Challenges /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/documents" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><Documents /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/supervisors" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><Supervisors /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/cohorts" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><Cohorts /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/mentees" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><Mentees /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/mentors" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><Mentors /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/matches" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><Matches /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/change-password" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><ChangeAdminPassword /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/progress" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><Progress /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/content" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><ContentManagement /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/submissions" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><ContactSubmissions /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/mentor-applications" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><MentorApplications /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/blog-management" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><BlogManagement /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/team-management" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><TeamManagement /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/testimonial-management" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><TestimonialManagement /></AdminLayout>
          </ProtectedRoute>
        } />
        <Route path="/graduation-management" element={
          <ProtectedRoute requiredRole="admin">
            <AdminLayout><GraduationManagement /></AdminLayout>
          </ProtectedRoute>
        } />

        {/* Fallbacks */}
        <Route path="/" element={<RootRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

function App() {
  return (
    <Router>
      <AppRoutes />
    </Router>
  );
}

export default App;