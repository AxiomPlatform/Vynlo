import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { VynloLoader } from './VynloLoader';

export function FullPageLoader({ label = 'Checking your session...' }: { label?: string }) {
  return <VynloLoader label={label} />;
}

/**
 * Protects routes that require an authenticated, verified, and onboarded student.
 */
export function RequireDashboardAccess({ children }: { children: ReactNode }) {
  const { user, emailVerified, authReady, profileLoading, isOnboardingComplete } = useAuth();
  const location = useLocation();

  if (!authReady || (user && profileLoading && !isOnboardingComplete)) {
    return <FullPageLoader label="Loading your Vynlo workspace..." />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!emailVerified) {
    return <Navigate to="/verify-email" replace />;
  }

  if (!isOnboardingComplete) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

/**
 * Protects /onboarding: requires signed-in + verified email; redirects completed users to /app.
 */
export function RequireOnboardingAccess({ children }: { children: ReactNode }) {
  const { user, emailVerified, authReady, profileLoading, isOnboardingComplete } = useAuth();

  if (!authReady || (user && profileLoading)) {
    return <FullPageLoader label="Preparing onboarding..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!emailVerified) {
    return <Navigate to="/verify-email" replace />;
  }

  if (isOnboardingComplete) {
    return <Navigate to="/app" replace />;
  }

  return <>{children}</>;
}

/**
 * Protects /verify-email: requires signed-in user; verified users move onward automatically.
 */
export function RequireVerifyAccess({ children }: { children: ReactNode }) {
  const { user, emailVerified, authReady, profileLoading, isOnboardingComplete } = useAuth();

  if (!authReady || (user && profileLoading)) {
    return <FullPageLoader label="Checking verification status..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (emailVerified) {
    return <Navigate to={isOnboardingComplete ? '/app' : '/onboarding'} replace />;
  }

  return <>{children}</>;
}

/**
 * Redirects signed-in users away from /login and /signup to their appropriate stage.
 */
export function RedirectIfAuthenticated({ children }: { children: ReactNode }) {
  const { user, emailVerified, authReady, profileLoading, isOnboardingComplete } = useAuth();

  if (!authReady || (user && profileLoading)) {
    return <FullPageLoader />;
  }

  if (user) {
    if (!emailVerified) return <Navigate to="/verify-email" replace />;
    if (!isOnboardingComplete) return <Navigate to="/onboarding" replace />;
    return <Navigate to="/app" replace />;
  }

  return <>{children}</>;
}
