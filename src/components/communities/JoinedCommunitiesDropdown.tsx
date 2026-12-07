import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  Compass,
  Lock,
  Search,
  Users,
} from 'lucide-react';
import {
  COMMUNITIES_CHANGED_EVENT,
  listCommunitiesApi,
} from '../../lib/communityApi';
import type { CommunitySummary } from '../../lib/communityTypes';
import { CommunityAvatar } from './CommunityAvatar';

export function useMyCommunities(enabled = true) {
  const [communities, setCommunities] = useState<CommunitySummary[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const res = await listCommunitiesApi({ tab: 'mine', limit: 30, offset: 0 });
      setCommunities(res.myCommunities ?? []);
    } catch {
      // Non-fatal in navigation chrome
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const onChanged = () => {
      void refresh();
    };
    window.addEventListener(COMMUNITIES_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(COMMUNITIES_CHANGED_EVENT, onChanged);
  }, [enabled, refresh]);

  const totalUnread = communities.reduce((acc, c) => acc + (c.unreadPostCount ?? 0), 0);

  return { communities, loading, refresh, totalUnread };
}

/**
 * Compact header quick-switcher dropdown for jumping between joined communities.
 */
export function CommunitySwitcherDropdown({
  currentUsername,
  currentName,
}: {
  currentUsername?: string;
  currentName?: string;
}) {
  const { communities, loading, refresh } = useMyCommunities(true);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    void refresh();
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, refresh]);

  const normalizedFilter = filter.trim().toLowerCase();
  const visible = normalizedFilter
    ? communities.filter(
        (c) =>
          c.name.toLowerCase().includes(normalizedFilter) ||
          c.username.toLowerCase().includes(normalizedFilter),
      )
    : communities;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setFilter('');
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex h-9 max-w-[220px] items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
      >
        <Users className="h-3.5 w-3.5 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
        <span className="truncate">
          {currentName || (currentUsername ? `/c/${currentUsername}` : 'My communities')}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Joined communities"
          className="absolute left-0 z-40 mt-1.5 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_18px_40px_-14px_rgba(15,23,42,0.22)] dark:border-slate-800 dark:bg-[#0D1321] dark:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.8)]"
        >
          <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              Your communities ({communities.length})
            </p>
            {communities.length >= 4 && (
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Jump to community..."
                  className="block h-7 w-full rounded-md border border-slate-200 bg-slate-50 pr-2 pl-7 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto py-1">
            {loading && communities.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-400">Loading…</p>
            ) : visible.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {communities.length === 0
                  ? 'You haven’t joined any communities yet.'
                  : 'No joined communities match.'}
              </p>
            ) : (
              visible.map((c) => {
                const isCurrent =
                  currentUsername && c.username.toLowerCase() === currentUsername.toLowerCase();
                return (
                  <Link
                    key={c.id}
                    to={`/c/${encodeURIComponent(c.username)}`}
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className={`flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${
                      isCurrent
                        ? 'bg-cobalt-50/90 text-cobalt-800 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                        : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <CommunityAvatar
                      name={c.name}
                      category={c.category}
                      avatarUrl={c.avatarUrl}
                      avatarTransform={c.avatarTransform}
                      size="xs"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-xs font-semibold">{c.name}</span>
                        {c.privacy === 'private' && (
                          <Lock className="h-2.5 w-2.5 shrink-0 text-slate-400" />
                        )}
                      </div>
                      <p className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                        /c/{c.username}
                      </p>
                    </div>
                    {(c.unreadPostCount ?? 0) > 0 && (
                      <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md bg-cobalt-600 px-1 font-mono text-[10px] font-semibold tabular-nums text-white">
                        {c.unreadPostCount! > 99 ? '99+' : c.unreadPostCount}
                      </span>
                    )}
                  </Link>
                );
              })
            )}
          </div>

          <div className="border-t border-slate-100 p-1.5 dark:border-slate-800">
            <Link
              to="/communities"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-cobalt-700 hover:bg-cobalt-50 dark:text-cobalt-400 dark:hover:bg-cobalt-950/40"
            >
              <Compass className="h-3.5 w-3.5" />
              Browse all communities
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
