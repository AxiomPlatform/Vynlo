import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, LogOut, Mail, RefreshCw } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { useAuth } from '../contexts/AuthContext';
import { mapAuthError } from '../lib/validation';

export function VerifyEmailPage() {
  const { user, resendVerificationEmail, refreshAuthAndProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  const handleCheckVerified = async () => {
    if (checking) return;
    setError(null);
    setStatusMessage(null);
    setChecking(true);

    try {
      const result = await refreshAuthAndProfile();
      if (result.emailVerified) {
        navigate(result.onboardingCompleted ? '/app' : '/onboarding', { replace: true });
      } else {
        setStatusMessage(
          'Your email is not marked as verified yet. Open the link from your inbox, then check again.',
        );
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (resending || cooldown > 0) return;
    setError(null);
    setStatusMessage(null);
    setResending(true);

    try {
      await resendVerificationEmail();
      setCooldown(45);
      setStatusMessage('A fresh verification email has been sent. Please check your inbox.');
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setResending(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <AuthLayout
      title="Verify your email"
      subtitle="One quick step to keep Vynlo safe for students before setting up your profile."
      footer={
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <LogOut className="h-4 w-4" />
          Sign out and use a different email
        </button>
      }
    >
      <div className="flex items-start gap-3.5 rounded-xl border border-cobalt-100 bg-cobalt-50/70 p-4 dark:border-cobalt-500/30 dark:bg-cobalt-600/15">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-cobalt-100 bg-white text-cobalt-600 dark:border-cobalt-500/30 dark:bg-slate-900 dark:text-cobalt-400">
          <Mail className="h-5 w-5" />
        </span>
        <div className="min-w-0 text-sm">
          <p className="font-medium text-slate-900 dark:text-slate-100">Verification link sent</p>
          <p className="mt-0.5 break-all text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            We sent a link to{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              {user?.email ?? 'your email'}
            </span>
            . Click it to confirm your address, then return here.
          </p>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs leading-relaxed text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <p>{statusMessage}</p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs leading-relaxed text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <p>{error}</p>
        </div>
      )}

      <div className="mt-6 space-y-2.5">
        <button
          type="button"
          onClick={handleCheckVerified}
          disabled={checking}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-cobalt-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {checking ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Checking status...
            </>
          ) : (
            <>
              <RefreshCw className="h-4 w-4" />
              I&apos;ve verified my email
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleResend}
          disabled={resending || cooldown > 0}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {resending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Sending...
            </>
          ) : cooldown > 0 ? (
            <span className="font-mono tabular-nums">Resend available in {cooldown}s</span>
          ) : (
            'Resend verification email'
          )}
        </button>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Tip: Check your spam or promotions folder if the message does not arrive in a minute.
      </p>
    </AuthLayout>
  );
}
