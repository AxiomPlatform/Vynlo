import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  Globe,
  Loader2,
  Lock,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  cancelJoinRequestApi,
  CommunityApiError,
  joinOrRequestCommunityApi,
  listCommunitiesApi,
} from '../../lib/communityApi';
import {
  COMMUNITY_CATEGORIES,
  getCommunityCategoryLabel,
  type CommunitySummary,
} from '../../lib/communityTypes';
import type { StudentProfile } from '../../lib/profileService';
import { CommunityAvatar, CommunityBanner } from './CommunityAvatar';
import { CreateCommunityModal } from './CreateCommunityModal';

type DiscoverTab = 'recommended' | 'popular' | 'recent' | 'unjoined';

const PAGE_SIZE = 12;

export function CommunitiesDirectoryView({
  profile,
  onToast,
}: {
  profile: StudentProfile;
  onToast?: (msg: string) => void;
}) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<DiscoverTab>('recommended');
  const [category, setCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [items, setItems] = useState<CommunitySummary[]>([]);
  const [myCommunities, setMyCommunities] = useState<CommunitySummary[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 200);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadPage = useCallback(
    async (offset = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await listCommunitiesApi({
          search: debouncedSearch || undefined,
          category: category !== 'all' ? category : undefined,
          tab,
          interests: profile.interests,
          limit: PAGE_SIZE,
          offset,
        });
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setMyCommunities(res.myCommunities);
        setTotal(res.total);
        setHasMore(res.hasMore);
      } catch (err) {
        setError(
          err instanceof CommunityApiError
            ? err.message
            : 'Could not load communities right now.',
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [debouncedSearch, category, tab, profile.interests],
  );

  useEffect(() => {
    void loadPage(0, false);
  }, [loadPage]);

  const handleJoinAction = async (comm: CommunitySummary) => {
    if (busyId) return;
    setBusyId(comm.id);
    try {
      if (comm.viewerStatus === 'pending') {
        const { community } = await cancelJoinRequestApi(comm.id);
        setItems((prev) => prev.map((c) => (c.id === comm.id ? community : c)));
        onToast?.(`Cancelled join request for ${comm.name}.`);
      } else {
        const { action, community } = await joinOrRequestCommunityApi(comm.id, profile);
        setItems((prev) => prev.map((c) => (c.id === comm.id ? community : c)));
        if (action === 'joined') {
          setMyCommunities((prev) =>
            prev.some((m) => m.id === comm.id) ? prev : [community, ...prev],
          );
          if (community.onboarding?.enabled && !community.viewerOnboardingCompleted) {
            navigate(`/c/${encodeURIComponent(comm.username)}`);
          } else {
            onToast?.(`Joined ${comm.name}.`);
          }
        } else {
          onToast?.(`Join request sent to ${comm.name}.`);
        }
      }
    } catch (err) {
      onToast?.(
        err instanceof CommunityApiError ? err.message : 'Action failed. Please try again.',
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Top heading + Create CTA */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-slate-950 dark:text-slate-50">
            Communities
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Join student spaces for subjects, hobbies, projects, and everyday discussions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cobalt-600 px-4 text-xs font-medium text-white shadow-xs transition-colors hover:bg-cobalt-700"
        >
          <Plus className="h-4 w-4" />
          Create community
        </button>
      </div>

      {/* My Communities */}
      {myCommunities.length > 0 && (
        <section aria-labelledby="my-communities-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2
              id="my-communities-heading"
              className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400"
            >
              My communities ({myCommunities.length})
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {myCommunities.map((comm) => (
              <Link
                key={comm.id}
                to={`/c/${encodeURIComponent(comm.username)}`}
                className="group flex items-center gap-3 rounded-xl border border-slate-200/90 bg-white p-3.5 transition-colors hover:border-cobalt-300 dark:border-slate-800 dark:bg-[#0D1321] dark:hover:border-cobalt-500/50"
              >
                <CommunityAvatar
                  name={comm.name}
                  category={comm.category}
                  avatarUrl={comm.avatarUrl}
                  avatarTransform={comm.avatarTransform}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-cobalt-700 dark:text-slate-100 dark:group-hover:text-cobalt-300">
                      {comm.name}
                    </p>
                    {comm.privacy === 'private' && (
                      <Lock className="h-3 w-3 shrink-0 text-slate-400" aria-label="Private" />
                    )}
                  </div>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    /c/{comm.username} · {comm.memberCount}{' '}
                    {comm.memberCount === 1 ? 'member' : 'members'}
                  </p>
                </div>
                {(comm.unreadPostCount ?? 0) > 0 ? (
                  <span
                    title={`${comm.unreadPostCount} new posts`}
                    className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md bg-cobalt-600 px-1.5 font-mono text-[11px] font-semibold tabular-nums text-white"
                  >
                    {comm.unreadPostCount! > 99 ? '99+' : comm.unreadPostCount}
                  </span>
                ) : (
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-cobalt-600 dark:text-slate-600" />
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Search + Discover Tabs + Category Filters */}
      <section aria-label="Discover communities" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Sort communities"
            className="inline-flex max-w-full overflow-x-auto rounded-lg border border-slate-200/80 bg-slate-100/90 p-1 dark:border-slate-800 dark:bg-slate-900"
          >
            {(
              [
                { id: 'recommended', label: 'Recommended' },
                { id: 'popular', label: 'Popular' },
                { id: 'recent', label: 'Recent' },
                { id: 'unjoined', label: 'Not joined' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  tab === t.id
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, /c/handle, or topic..."
              aria-label="Search communities"
              className="block h-9 w-full rounded-lg border border-slate-200/90 bg-white pr-8 pl-8.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-100"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Category filter bar */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/80 pb-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
              category === 'all'
                ? 'bg-slate-900 text-white dark:bg-cobalt-600'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            }`}
          >
            All categories
          </button>
          {COMMUNITY_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                category === cat.id
                  ? 'bg-slate-900 text-white dark:bg-cobalt-600'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="flex-1">
              <p>{error}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadPage(0, false)}
              className="font-semibold underline"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading skeletons */}
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-[#0D1321]"
              >
                <div className="h-24 animate-pulse bg-slate-200/70 dark:bg-slate-800" />
                <div className="space-y-3 p-4">
                  <div className="h-4 w-2/3 animate-pulse rounded bg-slate-200/70 dark:bg-slate-800" />
                  <div className="h-3 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                  <div className="h-3 w-4/5 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-slate-200/90 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#0D1321]">
            <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <Users className="h-5 w-5" />
            </span>
            <h3 className="mt-4 font-display text-base font-semibold text-slate-950 dark:text-slate-50">
              {debouncedSearch || category !== 'all'
                ? 'No communities match your filters'
                : 'No communities yet'}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {debouncedSearch || category !== 'all'
                ? 'Try clearing your search or switching categories, or start a new community for this topic.'
                : 'Be the first to create a student community on Vynlo for a subject, club, or casual interest.'}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              {(debouncedSearch || category !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategory('all');
                  }}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Clear filters
                </button>
              )}
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-medium text-white hover:bg-cobalt-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Create community
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Showing {items.length} of {total} {total === 1 ? 'community' : 'communities'}
              {tab === 'recommended' && profile.interests.length > 0
                ? ` · matched with your interests`
                : ''}
            </p>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((comm) => {
                const isBusy = busyId === comm.id;
                return (
                  <article
                    key={comm.id}
                    className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1321] dark:hover:border-slate-700"
                  >
                    <Link
                      to={`/c/${encodeURIComponent(comm.username)}`}
                      className="block focus:outline-none"
                    >
                      <CommunityBanner
                        name={comm.name}
                        category={comm.category}
                        bannerUrl={comm.bannerUrl}
                        bannerTransform={comm.bannerTransform}
                        heightClass="h-24"
                      />
                    </Link>

                    <div className="flex flex-1 flex-col px-4 pb-4">
                      <div className="-mt-6 flex items-end justify-between gap-2 relative">
                        <Link to={`/c/${encodeURIComponent(comm.username)}`}>
                          <CommunityAvatar
                            name={comm.name}
                            category={comm.category}
                            avatarUrl={comm.avatarUrl}
                            avatarTransform={comm.avatarTransform}
                            size="md"
                            className="ring-4 ring-white dark:ring-[#0D1321]"
                          />
                        </Link>

                        {comm.viewerStatus === 'approved' ? (
                          <Link
                            to={`/c/${encodeURIComponent(comm.username)}`}
                            className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            Open
                          </Link>
                        ) : comm.viewerStatus === 'banned' ? (
                          <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            Banned
                          </span>
                        ) : comm.viewerStatus === 'pending' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleJoinAction(comm)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Clock className="h-3 w-3" />
                            )}
                            Requested
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleJoinAction(comm)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-cobalt-600 px-3 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
                          >
                            {isBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                            {comm.privacy === 'private' ? 'Request to join' : 'Join'}
                          </button>
                        )}
                      </div>

                      <div className="mt-3 min-w-0 flex-1">
                        <Link
                          to={`/c/${encodeURIComponent(comm.username)}`}
                          className="block truncate font-display text-base font-bold text-slate-950 hover:text-cobalt-700 dark:text-slate-50 dark:hover:text-cobalt-300"
                        >
                          {comm.name}
                        </Link>
                        <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          /c/{comm.username}
                        </p>
                        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {comm.description}
                        </p>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <span>{getCommunityCategoryLabel(comm.category)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {comm.memberCount} {comm.memberCount === 1 ? 'member' : 'members'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          {comm.privacy === 'private' ? (
                            <>
                              <Lock className="h-3 w-3" /> Private
                            </>
                          ) : (
                            <>
                              <Globe className="h-3 w-3" /> Public
                            </>
                          )}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {hasMore && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadPage(items.length, true)}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Load more communities
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <CreateCommunityModal
        open={createOpen}
        profile={profile}
        onClose={() => setCreateOpen(false)}
        onCreated={(created) => {
          onToast?.(`Created ${created.name}.`);
          navigate(`/c/${encodeURIComponent(created.username)}`, {
            state: { initialCommunity: created },
          });
        }}
      />
    </div>
  );
}
