import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Clock, Flag, Loader2, X } from 'lucide-react';
import {
  DuplicateReportError,
  REPORT_DETAILS_MAX,
  REPORT_REASONS,
  ReportCooldownError,
  fetchServerReportCooldown,
  formatCooldownDuration,
  getLocalReportCooldown,
  submitReport,
  type ReportReason,
} from '../../lib/feedService';

export type ReportTarget = {
  targetType: 'post' | 'comment' | 'user';
  targetId: string;
  postId: string;
  authorUsername: string;
  excerpt: string;
};

type ReportModalProps = {
  target: ReportTarget | null;
  reporterUid: string;
  onClose: () => void;
  onSubmitted?: () => void;
};

export function ReportModal({
  target,
  reporterUid,
  onClose,
  onSubmitted,
}: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason>('inappropriate');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownEndsAt, setCooldownEndsAt] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  useEffect(() => {
    if (!target) return;
    setReason('inappropriate');
    setDetails('');
    setError(null);

    const local = getLocalReportCooldown(reporterUid);
    setCooldownEndsAt(local.cooldownEndsAt);
    setRemainingSeconds(local.retryAfterSeconds);

    let cancelled = false;
    void fetchServerReportCooldown(reporterUid).then((state) => {
      if (cancelled) return;
      setCooldownEndsAt(state.cooldownEndsAt);
      setRemainingSeconds(state.retryAfterSeconds);
    });

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelled = true;
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [target, reporterUid, onClose]);

  useEffect(() => {
    if (!target || !cooldownEndsAt) {
      setRemainingSeconds(0);
      return;
    }
    const tick = () => {
      const secs = Math.max(0, Math.ceil((cooldownEndsAt - Date.now()) / 1000));
      setRemainingSeconds(secs);
      if (secs <= 0) {
        setCooldownEndsAt(null);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [target, cooldownEndsAt]);

  if (!target) return null;

  const isCoolingDown = remainingSeconds > 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || isCoolingDown) return;
    setError(null);
    setSubmitting(true);

    try {
      await submitReport(reporterUid, {
        targetType: target.targetType,
        targetId: target.targetId,
        postId: target.postId,
        reason,
        details,
        targetAuthorUsername: target.authorUsername,
        excerpt: target.excerpt,
      });
      onSubmitted?.();
      onClose();
    } catch (err) {
      if (err instanceof ReportCooldownError) {
        setCooldownEndsAt(err.cooldownEndsAt);
        setRemainingSeconds(err.retryAfterSeconds);
        setError(null);
      } else if (err instanceof DuplicateReportError) {
        setError(err.message);
      } else {
        setError('Could not submit your report right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_24px_48px_-16px_rgba(15,23,42,0.22)] dark:border-slate-800 dark:bg-[#0D1321] dark:shadow-[0_24px_48px_-16px_rgba(0,0,0,0.75)]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Flag className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="report-modal-title"
                className="font-display text-lg font-bold tracking-[-0.02em] text-slate-950 dark:text-slate-50"
              >
                Report {target.targetType}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                By @{target.authorUsername}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <p className="line-clamp-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            &ldquo;{target.excerpt}&rdquo;
          </p>

          {isCoolingDown && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p>
                You recently submitted a report. Please wait{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {formatCooldownDuration(remainingSeconds)}
                </span>{' '}
                before submitting another report.
              </p>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <p>{error}</p>
            </div>
          )}

          <fieldset disabled={isCoolingDown || submitting}>
            <legend className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Why are you reporting this {target.targetType}?
            </legend>
            <div className="mt-2 space-y-1.5">
              {REPORT_REASONS.map((item) => (
                <label
                  key={item.id}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
                    isCoolingDown ? 'cursor-not-allowed opacity-60' : ''
                  } ${
                    reason === item.id
                      ? 'border-cobalt-600 bg-cobalt-50/60 font-medium text-cobalt-900 dark:border-cobalt-500 dark:bg-cobalt-600/15 dark:text-cobalt-200'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    value={item.id}
                    checked={reason === item.id}
                    onChange={() => setReason(item.id)}
                    className="accent-cobalt-600"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="report-details"
                className="text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                Additional context{' '}
                <span className="font-normal text-slate-400 dark:text-slate-500">(optional)</span>
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                {details.length}/{REPORT_DETAILS_MAX}
              </span>
            </div>
            <textarea
              id="report-details"
              rows={2}
              maxLength={REPORT_DETAILS_MAX}
              disabled={isCoolingDown || submitting}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Share any helpful context..."
              className="mt-1.5 block w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            Reports are stored privately and reviewed by moderators. There is a 5-minute cooldown
            between reports.
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || isCoolingDown}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-55 dark:bg-cobalt-600 dark:hover:bg-cobalt-700"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isCoolingDown ? (
                <span className="font-mono tabular-nums">
                  Wait {formatCooldownDuration(remainingSeconds)}
                </span>
              ) : (
                'Submit report'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
