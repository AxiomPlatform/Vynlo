import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  RedirectIfAuthenticated,
  RequireDashboardAccess,
  RequireOnboardingAccess,
  RequireVerifyAccess,
} from './components/RouteGuards';
import { SanctionNoticeModal } from './components/SanctionNoticeModal';
import { TopProgressBar } from './components/VynloLoader';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { CommunitiesPage } from './pages/CommunitiesPage';
import { CommunityManagePage } from './pages/CommunityManagePage';
import { CommunityPage } from './pages/CommunityPage';
import { DashboardPage } from './pages/DashboardPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { HomePage } from './pages/HomePage';
import { LegalDocumentPage } from './pages/LegalDocumentPage';
import { LoginPage } from './pages/LoginPage';
import { ModeratorPage } from './pages/ModeratorPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { PublicProfilePage } from './pages/PublicProfilePage';
import { SignUpPage } from './pages/SignUpPage';
import { StudyRoomPage } from './pages/StudyRoomPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';

function ThemeSync() {
  const location = useLocation();
  const { user } = useAuth();
  const { setIsHomepage, syncAuthIdentity } = useTheme();

  useEffect(() => {
    setIsHomepage(location.pathname === '/');
  }, [location.pathname, setIsHomepage]);

  useEffect(() => {
    syncAuthIdentity(
      user?.uid ?? null,
      user?.email ?? null,
      Boolean(user?.emailVerified),
    );
  }, [user?.uid, user?.email, user?.emailVerified, syncAuthIdentity]);

  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <NotificationProvider>
            <BrowserRouter>
            <ThemeSync />
            <TopProgressBar />
            <SanctionNoticeModal />
            <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/privacy" element={<LegalDocumentPage docId="privacy" />} />
            <Route path="/terms" element={<LegalDocumentPage docId="terms" />} />
            <Route
              path="/login"
              element={
                <RedirectIfAuthenticated>
                  <LoginPage />
                </RedirectIfAuthenticated>
              }
            />
            <Route
              path="/signup"
              element={
                <RedirectIfAuthenticated>
                  <SignUpPage />
                </RedirectIfAuthenticated>
              }
            />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route
              path="/verify-email"
              element={
                <RequireVerifyAccess>
                  <VerifyEmailPage />
                </RequireVerifyAccess>
              }
            />
            <Route
              path="/onboarding"
              element={
                <RequireOnboardingAccess>
                  <OnboardingPage />
                </RequireOnboardingAccess>
              }
            />
            <Route
              path="/app/*"
              element={
                <RequireDashboardAccess>
                  <DashboardPage />
                </RequireDashboardAccess>
              }
            />
            <Route
              path="/u/:username"
              element={
                <RequireDashboardAccess>
                  <PublicProfilePage />
                </RequireDashboardAccess>
              }
            />
            <Route
              path="/mod"
              element={
                <RequireDashboardAccess>
                  <ModeratorPage />
                </RequireDashboardAccess>
              }
            />
            <Route
              path="/study/:roomId"
              element={
                <RequireDashboardAccess>
                  <StudyRoomPage />
                </RequireDashboardAccess>
              }
            />
            <Route
              path="/notifications"
              element={
                <RequireDashboardAccess>
                  <NotificationsPage />
                </RequireDashboardAccess>
              }
            />
            <Route
              path="/communities"
              element={
                <RequireDashboardAccess>
                  <CommunitiesPage />
                </RequireDashboardAccess>
              }
            />
            <Route
              path="/c/:communityUsername"
              element={
                <RequireDashboardAccess>
                  <CommunityPage />
                </RequireDashboardAccess>
              }
            />
            <Route
              path="/c/:communityUsername/manage"
              element={
                <RequireDashboardAccess>
                  <CommunityManagePage />
                </RequireDashboardAccess>
              }
            />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </BrowserRouter>
          </NotificationProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
