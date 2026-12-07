import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { UserEnforcementStatus } from '../lib/modPermissions';

const POLL_INTERVAL_MS = 12_000;

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRemaining(expiresAt?: string, nowMs = Date.now()): string {
  if (!expiresAt) return 'Indefinite';
  const diffSec = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - nowMs) / 1000));
  if (diffSec <= 0) return 'Ending now…';
  const days = Math.floor(diffSec / 86_400);
  const hrs = Math.floor((diffSec % 86_400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (days > 0) return `${days}d ${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function SanctionNoticeModal() {
  const { user, profile, logout } = useAuth();
  const location = useLocation();
  const [enforcement, setEnforcement] = useState<UserEnforcementStatus | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [ackBusy, setAckBusy] = useState(false);
  const [ackError, setAckError] = useState<string | null>(null);

  const isModRoute = location.pathname.startsWith('/mod');

  const fetchStatus = useCallback(async () => {
    if (!user) {
      setEnforcement(null);
      return;
    }
    try {
      const idToken = await user.getIdToken();
      if (!idToken) return;
      const res = await fetch('/api/mod/me/enforcement', {
        headers: { Authorization: `Bearer ${idToken}` },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as UserEnforcementStatus;
      setEnforcement(data);
    } catch {
      // Fail-silent on transient network blips
    }
  }, [user, profile?.username]);

  useEffect(() => {
    if (!user) {
      setEnforcement(null);
      return;
    }
    void fetchStatus();
    const id = window.setInterval(() => {
      void fetchStatus();
    }, POLL_INTERVAL_MS);
    const onFocus = () => {
      void fetchStatus();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [user, fetchStatus]);

  const activeBan = enforcement?.activeBan ?? null;
  const activeSuspension = enforcement?.activeSuspension ?? null;
  const nextWarning = enforcement?.unacknowledgedWarnings?.[0] ?? null;
  const shouldShow = !isModRoute && Boolean(user) && Boolean(activeBan || activeSuspension || nextWarning);

  // Live 1-second countdown while suspended; re-poll immediately once timer expires
  useEffect(() => {
    if (!activeSuspension?.expiresAt || isModRoute) return;
    const expiresMs = new Date(activeSuspension.expiresAt).getTime();
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= expiresMs) {
        void fetchStatus();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeSuspension?.expiresAt, isModRoute, fetchStatus]);

  // Reset warning acknowledgment checkbox when moving to the next warning
  useEffect(() => {
    setConfirmChecked(false);
    setAckError(null);
  }, [nextWarning?.id]);

  // Lock background scroll while any enforcement pop-up is visible
  useEffect(() => {
    if (!shouldShow) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [shouldShow]);

  if (!shouldShow || !enforcement) return null;

  const handleAcknowledgeWarning = async () => {
    if (!user || !nextWarning || ackBusy) return;
    setAckBusy(true);
    setAckError(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/mod/me/enforcement/ack', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          sanctionId: nextWarning.id,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setAckError(body?.error || 'Could not confirm warning. Please try again.');
        return;
      }
      const data = (await res.json()) as { enforcement?: UserEnforcementStatus };
      if (data.enforcement) {
        setEnforcement(data.enforcement);
      } else {
        await fetchStatus();
      }
    } catch {
      setAckError('Network error while confirming warning. Please try again.');
    } finally {
      setAckBusy(false);
    }
  };

  // 1. PERMANENT BAN (Highest priority, full blocking modal)
  if (activeBan) {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sanction-modal-title"
        className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      >
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl dark:border-rose-900/70 dark:bg-[#0D1321]">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              <Ban className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-rose-600 uppercase dark:text-rose-400">
                Permanent Ban
              </p>
              <h2
                id="sanction-modal-title"
                className="font-display text-lg font-bold text-slate-950 dark:text-white"
              >
                Your account has been banned
              </h2>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Access to Vynlo has been permanently revoked due to a serious or repeated violation of our community guidelines.
          </p>

          <div className="mt-4 rounded-xl border border-rose-200/80 bg-rose-50/70 p-4 dark:border-rose-900/60 dark:bg-rose-950/30">
            <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
              Reason recorded by moderation
            </p>
            <p className="mt-1 text-sm text-rose-950 dark:text-rose-100">{activeBan.reason}</p>
            <p className="mt-2.5 text-[11px] text-rose-700/80 dark:text-rose-300/80">
              Issued {formatDateTime(activeBan.issuedAt)}
              {enforcement.totalSuspensionsCount > 0
                ? ` · ${enforcement.totalSuspensionsCount} prior suspension${enforcement.totalSuspensionsCount === 1 ? '' : 's'}`
                : ''}
            </p>
          </div>

          <div className="mt-6 flex items-center justify-end">
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-700"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. ACTIVE TEMPORARY SUSPENSION (Blocking modal with live countdown)
  if (activeSuspension) {
    const remainingText = formatRemaining(activeSuspension.expiresAt, nowMs);
    const suspensionCount = Math.max(1, enforcement.totalSuspensionsCount);
    const isBanRisk = enforcement.banRiskFlag;

    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sanction-modal-title"
        className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      >
        <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 shadow-2xl dark:border-amber-900/70 dark:bg-[#0D1321]">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-amber-700 uppercase dark:text-amber-400">
                {activeSuspension.autoEscalated
                  ? 'Automatic Suspension (3 Warnings)'
                  : 'Temporary Suspension'}
              </p>
              <h2
                id="sanction-modal-title"
                className="font-display text-lg font-bold text-slate-950 dark:text-white"
              >
                Your account is suspended
              </h2>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Time remaining
            </span>
            <span className="font-mono text-base font-bold tabular-nums text-slate-950 dark:text-white">
              {remainingText}
            </span>
          </div>

          <div className="mt-4 rounded-xl border border-amber-200/80 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
            <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              Reason
            </p>
            <p className="mt-1 text-sm text-amber-950 dark:text-amber-100">
              {activeSuspension.reason}
            </p>
            <p className="mt-2.5 text-[11px] text-amber-800/80 dark:text-amber-300/80">
              Issued {formatDateTime(activeSuspension.issuedAt)}
              {activeSuspension.expiresAt
                ? ` · Lifts ${formatDateTime(activeSuspension.expiresAt)}`
                : ''}
            </p>
          </div>

          <div
            className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
              isBanRisk
                ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
                : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300'
            }`}
          >
            <span className="font-semibold">
              Suspension #{suspensionCount}
              {isBanRisk ? ' — Final warning' : ''}:
            </span>{' '}
            {isBanRisk
              ? 'You have reached 3 or more suspensions. Further violations may result in a permanent ban.'
              : `3 or more suspensions may result in a permanent ban (${Math.max(0, 3 - suspensionCount)} remaining before ban review).`}
          </div>

          <div className="mt-5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void fetchStatus()}
              className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Check status
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. UNACKNOWLEDGED WARNING POP-UP (3-strike progress + required acknowledgment)
  if (nextWarning) {
    const threshold = enforcement.warningsThresholdForSuspension || 3;
    const activeCount = enforcement.activeWarningsCount;
    const cycleCount = activeCount === 0 ? 1 : ((activeCount - 1) % threshold) + 1;
    const remainingUnseen = enforcement.unacknowledgedWarnings.length;

    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sanction-modal-title"
        className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#0D1321]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold tracking-wide text-amber-700 uppercase dark:text-amber-400">
                  Official Warning
                  {remainingUnseen > 1 ? ` · 1 of ${remainingUnseen} unread` : ''}
                </p>
                <h2
                  id="sanction-modal-title"
                  className="font-display text-lg font-bold text-slate-950 dark:text-white"
                >
                  You received a warning
                </h2>
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-amber-200/80 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
            <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              Reason from moderation
            </p>
            <p className="mt-1 text-sm text-amber-950 dark:text-amber-100">{nextWarning.reason}</p>
            <p className="mt-2 text-[11px] text-amber-800/80 dark:text-amber-300/80">
              Issued {formatDateTime(nextWarning.issuedAt)}
            </p>
          </div>

          {/* 3-Warning Strike Progress */}
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Active unlifted warnings
              </span>
              <span className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {activeCount} / {threshold}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {Array.from({ length: threshold }).map((_, i) => (
                <div
                  key={i}
                  className={`h-2 rounded-sm ${
                    i < cycleCount
                      ? cycleCount >= threshold
                        ? 'bg-rose-500'
                        : 'bg-amber-500'
                      : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                />
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Reaching <strong>3 unlifted warnings</strong> triggers an automatic temporary suspension.{' '}
              <strong>3+ suspensions</strong> may result in a permanent ban.
            </p>
          </div>

          <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={confirmChecked}
              onChange={(e) => setConfirmChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-cobalt-600 focus:ring-cobalt-500"
            />
            <span>
              I have read this warning and understand that further violations can lead to suspension or a permanent ban.
            </span>
          </label>

          {ackError && (
            <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{ackError}</p>
          )}

          <button
            type="button"
            disabled={!confirmChecked || ackBusy}
            onClick={() => void handleAcknowledgeWarning()}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cobalt-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {ackBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            <span>
              {ackBusy
                ? 'Confirming…'
                : remainingUnseen > 1
                  ? 'Acknowledge & view next'
                  : 'I understand — continue'}
            </span>
          </button>
        </div>
      </div>
    );
  }

  return null;
}
