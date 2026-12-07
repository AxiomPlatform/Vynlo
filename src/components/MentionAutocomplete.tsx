import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AtSign, Loader2 } from 'lucide-react';
import {
  getActiveMention,
  insertMentionIntoText,
  searchMentionableUsers,
  type ActiveMentionMatch,
  type MentionCandidate,
} from '../lib/mentionSearch';
import { StudentAvatar } from './StudentAvatar';

export function useMentionAutocomplete(opts: {
  text: string;
  caret: number | null;
  localCandidates?: MentionCandidate[];
  excludeUid?: string;
  onInsert: (nextText: string, nextCaret: number) => void;
}) {
  const { text, caret, localCandidates, excludeUid, onInsert } = opts;
  const match: ActiveMentionMatch | null = getActiveMention(text, caret);
  const queryKey = match?.query.toLowerCase() ?? '';

  const [candidates, setCandidates] = useState<MentionCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<string | null>(null);

  const isOpen = Boolean(match && dismissedAt !== `${match.startIndex}:${queryKey}`);

  useEffect(() => {
    if (!match || !queryKey) {
      setCandidates([]);
      setLoading(false);
      setActiveIndex(0);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void searchMentionableUsers(queryKey, {
        localCandidates,
        excludeUid,
        maxResults: 6,
      })
        .then((res) => {
          if (cancelled) return;
          setCandidates(res);
          setActiveIndex(0);
        })
        .catch(() => {
          if (!cancelled) setCandidates([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 110);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [queryKey, excludeUid, localCandidates]);

  const selectCandidate = (candidate: MentionCandidate) => {
    if (!match) return;
    const { nextText, nextCaret } = insertMentionIntoText(text, match, candidate.username);
    setCandidates([]);
    setDismissedAt(null);
    onInsert(nextText, nextCaret);
  };

  const dismiss = () => {
    if (match) {
      setDismissedAt(`${match.startIndex}:${queryKey}`);
    }
  };

  /**
   * Call inside input/textarea `onKeyDown`. Returns `true` if the key was consumed
   * by the mention popover (ArrowUp, ArrowDown, Enter, Tab, Escape).
   */
  const handleKeyDown = (e: ReactKeyboardEvent<HTMLElement>): boolean => {
    if (!isOpen) return false;
    if (e.key === 'Escape') {
      e.preventDefault();
      dismiss();
      return true;
    }
    if (candidates.length === 0) return false;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((idx) => (idx + 1) % candidates.length);
      return true;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((idx) => (idx - 1 + candidates.length) % candidates.length);
      return true;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      const picked = candidates[activeIndex] ?? candidates[0];
      if (picked) {
        e.preventDefault();
        selectCandidate(picked);
        return true;
      }
    }
    return false;
  };

  return {
    isOpen,
    query: match?.query ?? '',
    candidates,
    loading,
    activeIndex,
    setActiveIndex,
    selectCandidate,
    dismiss,
    handleKeyDown,
  };
}

export function MentionSuggestionsPopover({
  open,
  query,
  candidates,
  loading,
  activeIndex,
  onHoverIndex,
  onSelect,
  placement = 'above',
  localLabel = 'Here',
}: {
  open: boolean;
  query: string;
  candidates: MentionCandidate[];
  loading: boolean;
  activeIndex: number;
  onHoverIndex: (idx: number) => void;
  onSelect: (candidate: MentionCandidate) => void;
  placement?: 'above' | 'below';
  localLabel?: string;
}) {
  if (!open) return null;

  return (
    <div
      role="listbox"
      aria-label="Mention a student"
      className={`absolute left-0 right-0 z-40 overflow-hidden rounded-xl border border-slate-200/95 bg-white shadow-[0_14px_34px_-12px_rgba(15,23,42,0.22)] dark:border-slate-700/90 dark:bg-[#0D1321] dark:shadow-[0_14px_34px_-12px_rgba(0,0,0,0.75)] ${
        placement === 'above' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-1.5 text-[11px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
        <span className="inline-flex items-center gap-1 font-medium">
          <AtSign className="h-3 w-3 text-cobalt-600 dark:text-cobalt-400" />
          <span>People matching &ldquo;{query}&rdquo;</span>
        </span>
        {loading && <Loader2 className="h-3 w-3 animate-spin text-cobalt-600 dark:text-cobalt-400" />}
      </div>

      {candidates.length === 0 && !loading ? (
        <p className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
          No matching @usernames found.
        </p>
      ) : (
        <ul className="max-h-52 overflow-y-auto py-1">
          {candidates.map((user, idx) => {
            const active = idx === activeIndex;
            return (
              <li key={`${user.uid}:${user.username}`} role="option" aria-selected={active}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    // Prevent input blur before selection commits
                    e.preventDefault();
                    onSelect(user);
                  }}
                  onMouseEnter={() => onHoverIndex(idx)}
                  className={`flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left text-xs transition-colors ${
                    active
                      ? 'bg-cobalt-50 text-cobalt-900 dark:bg-cobalt-600/20 dark:text-white'
                      : 'text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <StudentAvatar
                      uid={user.uid}
                      username={user.username}
                      color={user.avatarColor ?? 'cobalt'}
                      preset={user.avatarPreset ?? 'initials'}
                      imageUrl={user.avatarUrl}
                      size="xs"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                        {user.displayName || `@${user.username}`}
                      </p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        @{user.username}
                      </p>
                    </div>
                  </div>
                  {user.isLocal && (
                    <span className="shrink-0 font-mono text-[10px] font-medium text-cobalt-600 dark:text-cobalt-400">
                      {localLabel}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
