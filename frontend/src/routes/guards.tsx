import { type JSX, useContext } from 'react';
import { Navigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';

/**
 * Prevents loops by ensuring we don't redirect if we are already 
 * where we need to be.
 */
export function ProtectedRoute({ children, requiredRole }: { children: JSX.Element; requiredRole: string }) {
  const context = useContext(AuthContext);
  
  if (!context) {
    return <Navigate to="/login" replace />;
  }

  const { token, role, isLoading } = context;

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-gray-600">Loading...</div>
      </div>
    );
  }

  // Not logged in
  if (!token) {
    if (requiredRole === 'admin') {
      return <Navigate to="/login" replace />;
    } else if (requiredRole === 'mentor') {
      return <Navigate to="/mentor/login" replace />;
    } else if (requiredRole === 'supervisor') {
      return <Navigate to="/supervisor/login" replace />;
    } else {
      return <Navigate to="/mentee/login" replace />;
    }
  }

  // Logged in but wrong role
  if (role && role.toLowerCase() !== requiredRole.toLowerCase()) {
    if (role.toLowerCase() === 'admin') {
      return <Navigate to="/dashboard" replace />;
    } else if (role.toLowerCase() === 'mentor') {
      return <Navigate to="/mentor/portal" replace />;
    } else if (role.toLowerCase() === 'supervisor') {
      return <Navigate to="/supervisor/portal" replace />;
    } else {
      return <Navigate to="/mentee/dashboard" replace />;
    }
  }

  // All checks passed
  return children;
}

/**
 * GuestRoute: skips a login page only when the existing session belongs to
 * that same portal. Someone else's session on a shared device (e.g. an admin
 * still signed in) never redirects a mentee/mentor into another portal; the
 * login form is shown instead and a successful login replaces that session.
 */
export function GuestRoute({ children, portal }: { children: JSX.Element; portal: 'admin' | 'mentor' | 'mentee' | 'supervisor' }) {
  const context = useContext(AuthContext);
  if (!context || context.isLoading) return null;

  if (context.token && context.role?.toLowerCase() === portal) {
    const homeByRole: Record<string, string> = {
      admin: '/dashboard',
      mentor: '/mentor/portal',
      mentee: '/mentee/dashboard',
      supervisor: '/supervisor/portal',
    };
    return <Navigate to={homeByRole[portal]} replace />;
  }

  return children;
}

