import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bug,
  CheckCircle2,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchMyBetaFeedback,
  submitBetaFeedback,
  type BetaFeedbackCategory,
  type BetaFeedbackItem,
  type BetaFeedbackStatus,
} from '../lib/feedbackService';
import { BetaTag } from './BetaTag';

type BetaFeedbackModalProps = {
  open: boolean;
  onClose: () => void;
  pagePath?: string;
  onSubmitted?: (item: BetaFeedbackItem) => void;
};

const CATEGORIES: {
  id: BetaFeedbackCategory;
  label: string;
  hint: string;
  icon: typeof Bug;
}[] = [
  { id: 'bug', label: 'Bug report', hint: 'Something broke or acted oddly', icon: Bug },
  { id: 'feature', label: 'Feature idea', hint: 'Request a tool or workflow', icon: Lightbulb },
  { id: 'ux', label: 'UI / UX', hint: 'Layout, clarity, or polish', icon: Sparkles },
  { id: 'other', label: 'General', hint: 'Anything else on your mind', icon: MessageSquarePlus },
];

const STATUS_BADGE: Record<BetaFeedbackStatus, { label: string; cls: string }> = {
  new: {
    label: 'New',
    cls: 'border-cobalt-200 bg-cobalt-50 text-cobalt-700 dark:border-cobalt-500/30 dark:bg-cobalt-500/15 dark:text-cobalt-300',
  },
  reviewed: {
    label: 'Reviewed',
    cls: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
  planned: {
    label: 'Planned',
    cls: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300',
  },
  resolved: {
    label: 'Resolved',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  dismissed: {
    label: 'Closed',
    cls: 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400',
  },
};

function formatShortDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function BetaFeedbackModal({
  open,
  onClose,
  pagePath,
  onSubmitted,
}: BetaFeedbackModalProps) {
  const { user, profile } = useAuth();
  const [view, setView] = useState<'form' | 'history'>('form');
  const [category, setCategory] = useState<BetaFeedbackCategory>('bug');
  const [rating, setRating] = useState<number>(0);
  const [summary, setSummary] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedItem, setSubmittedItem] = useState<BetaFeedbackItem | null>(null);

  const [historyItems, setHistoryItems] = useState<BetaFeedbackItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const resolvedPath =
    pagePath ||
    (typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}`.slice(0, 160)
      : '/');

  useEffect(() => {
    if (!open) return;
    setError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  useEffect(() => {
    if (!open || view !== 'history' || !user) return;
    let active = true;
    setHistoryLoading(true);
    void fetchMyBetaFeedback()
      .then((items) => {
        if (active) setHistoryItems(items);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, view, user]);

  if (!open) return null;

  const resetForm = () => {
    setSubmittedItem(null);
    setError(null);
    setSummary('');
    setDetails('');
    setRating(0);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setError(null);
    if (summary.trim().length < 3) {
      setError('Please enter a short summary (at least 3 characters).');
      return;
    }
    if (details.trim().length < 10) {
      setError('Please add a few details (at least 10 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const created = await submitBetaFeedback({
        category,
        rating: rating >= 1 && rating <= 5 ? rating : undefined,
        summary,
        details,
        pagePath: resolvedPath,
        authorUsername: profile?.username,
        authorDisplayName: profile?.displayName,
      });
      setSubmittedItem(created);
      setHistoryItems((prev) => [created, ...prev.filter((i) => i.id !== created.id)]);
      onSubmitted?.(created);
    } catch (err) {
      setError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Could not submit beta feedback. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="beta-feedback-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0D1321]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="beta-feedback-title"
                className="font-display text-base font-bold tracking-tight text-slate-950 dark:text-slate-50"
              >
                Beta Feedback
              </h2>
              <BetaTag size="xs" />
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Help shape Vynlo during beta testing — report bugs, glitches, or ideas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close feedback modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Optional signed-in tab switcher */}
        {user && (
          <div className="flex border-b border-slate-200/80 bg-slate-50/70 px-5 dark:border-slate-800 dark:bg-slate-900/40">
            <button
              type="button"
              onClick={() => setView('form')}
              className={`border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
                view === 'form'
                  ? 'border-cobalt-600 text-cobalt-700 dark:border-cobalt-400 dark:text-cobalt-300'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Send feedback
            </button>
            <button
              type="button"
              onClick={() => setView('history')}
              className={`border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
                view === 'history'
                  ? 'border-cobalt-600 text-cobalt-700 dark:border-cobalt-400 dark:text-cobalt-300'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              My submissions
            </button>
          </div>
        )}

        {/* Body */}
        {view === 'history' && user ? (
          <div className="max-h-[65vh] overflow-y-auto p-5">
            {historyLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading your submitted feedback...
              </div>
            ) : historyItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No beta feedback sent yet
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Spot something broken or have an idea? Switch back to Send feedback.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setView('form');
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cobalt-700"
                >
                  Write feedback
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {historyItems.map((item) => {
                  const statusMeta = STATUS_BADGE[item.status] ?? STATUS_BADGE.new;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-900/40"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {item.summary}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {item.category.toUpperCase()} · {item.pagePath} ·{' '}
                            {formatShortDate(item.createdAt)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.cls}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {item.details}
                      </p>
                      {item.modNote && (
                        <div className="mt-2.5 rounded-lg border border-cobalt-200/70 bg-cobalt-50/60 px-3 py-2 text-xs text-cobalt-900 dark:border-cobalt-500/25 dark:bg-cobalt-950/30 dark:text-cobalt-200">
                          <span className="font-semibold">Team note:</span> {item.modNote}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : submittedItem ? (
          <div className="p-6 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h3 className="mt-3 font-display text-base font-bold text-slate-950 dark:text-slate-50">
              Thanks for testing Vynlo!
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Your feedback (<span className="font-mono text-slate-800 dark:text-slate-200">{submittedItem.summary}</span>) has been logged for the team to review.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Send another
              </button>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  onClose();
                }}
                className="rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cobalt-700"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/35 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Category selector */}
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                What kind of feedback is this?
              </span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {CATEGORIES.map((cat) => {
                  const Icon = cat.icon;
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors ${
                        active
                          ? 'border-cobalt-600 bg-cobalt-50/70 dark:border-cobalt-500 dark:bg-cobalt-600/15'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700'
                      }`}
                    >
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          active
                            ? 'text-cobalt-600 dark:text-cobalt-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {cat.label}
                        </span>
                        <span className="block text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                          {cat.hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional quick rating */}
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Experience so far <span className="font-normal text-slate-400">(optional)</span>
                </span>
                {rating > 0 && (
                  <button
                    type="button"
                    onClick={() => setRating(0)}
                    className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((score) => {
                  const selected = rating >= score;
                  return (
                    <button
                      key={score}
                      type="button"
                      onClick={() => setRating(score)}
                      aria-label={`Rate ${score} out of 5`}
                      className={`inline-flex h-8 w-9 items-center justify-center rounded-lg border text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                          : 'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                      }`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${selected ? 'fill-amber-400 text-amber-500' : ''}`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Summary */}
            <div>
              <label
                htmlFor="beta-feedback-summary"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Summary
              </label>
              <input
                id="beta-feedback-summary"
                type="text"
                required
                maxLength={140}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="e.g., Community search filter resets after opening a post"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cobalt-500"
              />
            </div>

            {/* Details */}
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="beta-feedback-details"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Details
                </label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {details.length}/1500
                </span>
              </div>
              <textarea
                id="beta-feedback-details"
                required
                rows={4}
                maxLength={1500}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="What happened, what did you expect, or what would make this better?"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cobalt-500"
              />
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800/80">
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                Page: <span className="font-mono text-slate-600 dark:text-slate-300">{resolvedPath}</span>
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {submitting ? 'Sending...' : 'Submit feedback'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
