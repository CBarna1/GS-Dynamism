import type { JSX } from 'react';
import { Route } from 'react-router-dom';
import VerifyEmail from '../pages/VerifyEmail';
import ForgotPassword from '../pages/ForgotPassword';
import ResetPassword from '../pages/ResetPassword';
import ResendVerification from '../pages/ResendVerification';

/**
 * Pages served on both www and learn (see portal/paths.json "shared").
 * `wrap` lets each host apply its own layout around them.
 */
export function sharedRoutes(wrap: (el: JSX.Element) => JSX.Element): JSX.Element {
  return (
    <>
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/resend-verification" element={wrap(<ResendVerification />)} />
      <Route path="/forgot-password" element={wrap(<ForgotPassword />)} />
      <Route path="/reset-password/:token" element={wrap(<ResetPassword />)} />
    </>
  );
}
