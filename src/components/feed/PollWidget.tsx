import { useState } from 'react';
import { AlertCircle, BarChart2, Check, Clock, Loader2 } from 'lucide-react';
import {
  AlreadyVotedError,
  formatPollTimeLeft,
  type PostPoll,
} from '../../lib/feedService';

type PollWidgetProps = {
  poll: PostPoll;
  isAuthor: boolean;
  votedOptionIds: string[];
  previewMode?: boolean;
  onVote?: (optionIds: string[]) => Promise<void>;
};

export function PollWidget({
  poll,
  isAuthor,
  votedOptionIds,
  previewMode = false,
  onVote,
}: PollWidgetProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [showCreatorResults, setShowCreatorResults] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasVoted = votedOptionIds.length > 0;
  const { closed, label: timeLabel } = formatPollTimeLeft(poll.closesAt);
  const showResults = !previewMode && (hasVoted || closed || (isAuthor && showCreatorResults));

  const totalOptionVotes = poll.options.reduce((sum, opt) => sum + opt.votes, 0);
  const denominator = poll.allowMultiple ? Math.max(1, poll.totalVoters) : Math.max(1, totalOptionVotes);

  const toggleOption = (optionId: string) => {
    if (previewMode || hasVoted || closed || submitting) return;
    setError(null);
    if (poll.allowMultiple) {
      setSelected((prev) =>
        prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId],
      );
    } else {
      setSelected([optionId]);
    }
  };

  const handleSubmitVote = async () => {
    if (previewMode || !onVote || submitting || selected.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      await onVote(selected);
      setSelected([]);
    } catch (err) {
      if (err instanceof AlreadyVotedError) {
        setError('You have already voted on this poll.');
      } else if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        setError('Could not record vote. Ensure the updated Firestore rules are published.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not record your vote. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const maxVotes = Math.max(0, ...poll.options.map((o) => o.votes));

  return (
    <div className="mt-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-cobalt-700 dark:text-cobalt-400">
            <BarChart2 className="h-3.5 w-3.5" />
            <span>{poll.allowMultiple ? 'Multiple-choice poll' : 'Single-choice poll'}</span>
          </p>
          <h4 className="mt-1 font-display text-[15px] font-semibold leading-snug text-slate-950 dark:text-slate-50">
            {poll.question}
          </h4>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
          <Clock className="h-3 w-3" />
          {timeLabel}
        </span>
      </div>

      <div
        className="mt-3 space-y-2"
        role={showResults ? 'list' : poll.allowMultiple ? 'group' : 'radiogroup'}
        aria-label={poll.question}
      >
        {poll.options.map((option) => {
          const isVoted = votedOptionIds.includes(option.id);
          const isSelected = selected.includes(option.id);
          const pct =
            poll.totalVoters === 0 ? 0 : Math.min(100, Math.round((option.votes / denominator) * 100));
          const isLeading = showResults && option.votes > 0 && option.votes === maxVotes;

          if (showResults) {
            return (
              <div
                key={option.id}
                role="listitem"
                className={`relative overflow-hidden rounded-lg border px-3.5 py-2.5 text-xs ${
                  isVoted
                    ? 'border-cobalt-300 bg-white dark:border-cobalt-500/50 dark:bg-[#0D1321]'
                    : 'border-slate-200/80 bg-white dark:border-slate-800 dark:bg-[#0D1321]'
                }`}
              >
                <div
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 transition-all duration-500 ${
                    isVoted || isLeading
                      ? 'bg-cobalt-600/12 dark:bg-cobalt-500/20'
                      : 'bg-slate-200/50 dark:bg-slate-800/70'
                  }`}
                  style={{ width: `${pct}%` }}
                />
                <div className="relative flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 min-w-0">
                    {isVoted && (
                      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cobalt-600 text-white">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                    <span
                      className={`truncate ${
                        isVoted || isLeading
                          ? 'font-semibold text-slate-950 dark:text-slate-50'
                          : 'font-medium text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {option.text}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                    {pct}%{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      ({option.votes})
                    </span>
                  </span>
                </div>
              </div>
            );
          }

          return (
            <button
              key={option.id}
              type="button"
              disabled={previewMode || submitting}
              role={poll.allowMultiple ? 'checkbox' : 'radio'}
              aria-checked={isSelected}
              onClick={() => toggleOption(option.id)}
              className={`flex w-full items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                isSelected
                  ? 'border-cobalt-600 bg-cobalt-50/70 text-slate-950 dark:border-cobalt-500 dark:bg-cobalt-600/15 dark:text-slate-50'
                  : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800/70'
              } disabled:cursor-default`}
            >
              <span
                aria-hidden="true"
                className={`inline-flex h-4 w-4 shrink-0 items-center justify-center border transition-colors ${
                  poll.allowMultiple ? 'rounded' : 'rounded-full'
                } ${
                  isSelected
                    ? 'border-cobalt-600 bg-cobalt-600 text-white dark:border-cobalt-500 dark:bg-cobalt-500'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              >
                {isSelected && <Check className="h-2.5 w-2.5" />}
              </span>
              <span className="min-w-0 flex-1 break-words">{option.text}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <span className="font-mono tabular-nums">
            {poll.totalVoters} {poll.totalVoters === 1 ? 'vote' : 'votes'}
          </span>
          {hasVoted && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-cobalt-700 dark:text-cobalt-400">
                Vote recorded (final)
              </span>
            </>
          )}
          {previewMode && (
            <>
              <span aria-hidden="true">·</span>
              <span>Preview only</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!previewMode && isAuthor && !hasVoted && !closed && (
            <button
              type="button"
              onClick={() => setShowCreatorResults((prev) => !prev)}
              className="font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              {showCreatorResults ? 'Back to voting' : 'View results'}
            </button>
          )}

          {!previewMode && !showResults && (
            <button
              type="button"
              disabled={selected.length === 0 || submitting}
              onClick={() => void handleSubmitVote()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {submitting && <Loader2 className="h-3 w-3 animate-spin" />}
              {submitting ? 'Voting...' : 'Vote'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
