import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Users, X } from 'lucide-react';
import { useAuthorProfile } from '../../lib/profileCache';
import {
  fetchFollowers,
  fetchFollowing,
  type FollowEdge,
} from '../../lib/profileService';
import { StudentAvatar } from '../StudentAvatar';

function FollowEdgeRow({ edge, onClose }: { edge: FollowEdge; onClose: () => void }) {
  const author = useAuthorProfile(edge.uid, {
    username: edge.username,
    displayName: edge.displayName,
    avatarColor: edge.avatarColor,
    avatarPreset: edge.avatarPreset,
    avatarUrl: edge.avatarUrl,
  });

  return (
    <li>
      <Link
        to={`/u/${encodeURIComponent(author.username)}`}
        onClick={onClose}
        className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
      >
        <StudentAvatar
          username={author.username}
          color={author.avatarColor}
          preset={author.avatarPreset}
          imageUrl={author.avatarUrl}
          imageTransform={author.avatarTransform}
          frame={author.avatarFrame}
          accentColor={author.accentColor}
          size="md"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
            {author.displayName || `@${author.username}`}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            @{author.username}
          </p>
        </div>
        <span className="text-xs font-medium text-cobalt-700 dark:text-cobalt-400">
          View
        </span>
      </Link>
    </li>
  );
}

type FollowListModalProps = {
  mode: 'followers' | 'following' | null;
  profileUid: string;
  username: string;
  onClose: () => void;
};

export function FollowListModal({
  mode,
  profileUid,
  username,
  onClose,
}: FollowListModalProps) {
  const [items, setItems] = useState<FollowEdge[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mode) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);

    const load = async () => {
      try {
        const list =
          mode === 'followers'
            ? await fetchFollowers(profileUid)
            : await fetchFollowing(profileUid);
        if (!cancelled) setItems(list);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('Missing or insufficient permissions')) {
          setError('Unable to view this list right now. Make sure Firestore rules are up to date.');
        } else {
          setError('Could not load this list right now. Please try again.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [mode, profileUid, onClose]);

  if (!mode) return null;

  const title = mode === 'followers' ? 'Followers' : 'Following';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="follow-list-title"
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
      />

      <div className="relative z-10 flex max-h-[80dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_48px_-16px_rgba(15,23,42,0.24)] dark:border-slate-800 dark:bg-[#0D1321] dark:shadow-[0_24px_48px_-16px_rgba(0,0,0,0.8)]">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div>
            <h2
              id="follow-list-title"
              className="font-display text-base font-bold text-slate-950 dark:text-slate-50"
            >
              {title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">@{username}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title.toLowerCase()} list`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3 animate-pulse px-1 py-1.5">
                  <div className="h-10 w-10 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <p>{error}</p>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Users className="h-7 w-7 text-slate-300 dark:text-slate-600" />
              <p className="mt-2.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                {mode === 'followers' ? 'No followers yet' : 'Not following anyone yet'}
              </p>
              <p className="mt-1 max-w-[28ch] text-xs text-slate-500 dark:text-slate-400">
                {mode === 'followers'
                  ? 'When fellow students follow this profile, they will appear here.'
                  : 'Follow classmates from posts and profiles to stay connected.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {items.map((edge) => (
                <FollowEdgeRow key={edge.uid} edge={edge} onClose={onClose} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
