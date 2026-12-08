import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { collection, getDocs } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  BarChart2,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  Globe,
  Hash,
  HelpCircle,
  LayoutList,
  Link2,
  Loader2,
  Lock,
  LogOut,
  MessageSquarePlus,
  Search,
  Settings,
  Share2,
  Shield,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { CommunityAvatar, CommunityBanner } from '../components/communities/CommunityAvatar';
import { CommunityOnboardingModal } from '../components/communities/CommunityOnboardingModal';
import { CommunityPostCard } from '../components/communities/CommunityPostCard';
import { CommunityPostComposerModal } from '../components/communities/CommunityPostComposerModal';
import {
  CommunityReportModal,
  type CommunityReportTarget,
} from '../components/communities/CommunityReportModal';
import { CommunitySwitcherDropdown } from '../components/communities/JoinedCommunitiesDropdown';
import { NotificationBellButton } from '../components/notifications/NotificationBellButton';
import { StudentAvatar } from '../components/StudentAvatar';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../contexts/AuthContext';
import {
  cancelJoinRequestApi,
  CommunityApiError,
  deleteCommunityPostApi,
  getCommunityByUsernameApi,
  joinOrRequestCommunityApi,
  leaveCommunityApi,
  listCommunityMembersApi,
  listCommunityPostsApi,
  toggleCommunityPostReactionApi,
  toggleCommunityPostSaveApi,
  togglePinCommunityPostApi,
  voteCommunityPollApi,
} from '../lib/communityApi';
import {
  canManageCommunitySettings,
  canModerateCommunity,
  getCommunityCategoryLabel,
  type CommunityDetail,
  type CommunityMemberProfile,
  type CommunityPost,
  type CommunityPostSort,
  type CommunityPostType,
  type CommunityStarterActionType,
} from '../lib/communityTypes';
import { RoleBadge } from '../components/RoleBadge';
import { db } from '../lib/firebase';

type CommunityTab = 'posts' | 'about' | 'members';
type PostFilter = 'all' | 'general' | 'question' | 'poll' | 'resource' | 'pinned';

const POSTS_PAGE_SIZE = 10;
const MEMBERS_PAGE_SIZE = 20;

export function CommunityPage() {
  const { communityUsername = '' } = useParams();
  const location = useLocation();
  const { profile } = useAuth();

  const stateInitialCommunity = (() => {
    const raw = (location.state as { initialCommunity?: CommunityDetail } | null)?.initialCommunity;
    if (
      raw &&
      typeof raw.username === 'string' &&
      raw.username.toLowerCase() === communityUsername.toLowerCase()
    ) {
      return raw;
    }
    return null;
  })();

  const [community, setCommunity] = useState<CommunityDetail | null>(stateInitialCommunity);
  const [loading, setLoading] = useState(!stateInitialCommunity);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<CommunityTab>('posts');
  const [toast, setToast] = useState<string | null>(null);

  // Membership actions
  const [membershipBusy, setMembershipBusy] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [requestNoteOpen, setRequestNoteOpen] = useState(false);
  const [requestNote, setRequestNote] = useState('');

  // Channels, search & sort state
  const [activeChannelId, setActiveChannelId] = useState<string>('all');
  const [postFilter, setPostFilter] = useState<PostFilter>('all');
  const [postSort, setPostSort] = useState<CommunityPostSort>('latest');
  const [postSearch, setPostSearch] = useState('');
  const [debouncedPostSearch, setDebouncedPostSearch] = useState('');
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [postsHasMore, setPostsHasMore] = useState(false);
  const [postsLoading, setPostsLoading] = useState(false);
  const [loadingMorePosts, setLoadingMorePosts] = useState(false);

  // Composer, Onboarding, Invite & Report
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<CommunityPostType>('general');
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingEditMode, setOnboardingEditMode] = useState(false);
  const [autoPromptedForId, setAutoPromptedForId] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [reportTarget, setReportTarget] = useState<CommunityReportTarget | null>(null);

  // Members state
  const [members, setMembers] = useState<CommunityMemberProfile[]>([]);
  const [membersTotal, setMembersTotal] = useState(0);
  const [membersHasMore, setMembersHasMore] = useState(false);
  const [membersLoading, setMembersLoading] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');

  // Existing user blocking integration
  const [blockedUids, setBlockedUids] = useState<Set<string>>(new Set());

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedPostSearch(postSearch.trim()), 220);
    return () => window.clearTimeout(t);
  }, [postSearch]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!profile?.uid) return;
    let cancelled = false;
    getDocs(collection(db, 'users', profile.uid, 'blockedUsers'))
      .then((snap) => {
        if (cancelled) return;
        setBlockedUids(new Set(snap.docs.map((d) => d.id)));
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, [profile?.uid]);

  const loadCommunity = useCallback(async () => {
    if (!communityUsername) return;
    if (!stateInitialCommunity) {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const { community: detail } = await getCommunityByUsernameApi(communityUsername);
      setCommunity(detail);
    } catch (err) {
      if (stateInitialCommunity) {
        setCommunity(stateInitialCommunity);
      } else {
        setLoadError(
          err instanceof CommunityApiError ? err.message : 'Could not load this community.',
        );
        setCommunity(null);
      }
    } finally {
      setLoading(false);
    }
  }, [communityUsername, stateInitialCommunity]);

  useEffect(() => {
    setActiveChannelId('all');
    setPostFilter('all');
    setPostSort('latest');
    setPostSearch('');
    setTab('posts');
    void loadCommunity();
  }, [loadCommunity]);

  // Auto-open Discord-style onboarding once for newly approved members (e.g. private request approved or joined via directory)
  useEffect(() => {
    if (!community) return;
    if (
      community.viewerStatus === 'approved' &&
      community.onboarding?.enabled &&
      !community.viewerOnboardingCompleted &&
      autoPromptedForId !== community.id
    ) {
      setAutoPromptedForId(community.id);
      setOnboardingEditMode(false);
      setOnboardingOpen(true);
    }
  }, [community, autoPromptedForId]);

  const loadPosts = useCallback(
    async (
      commId: string,
      opts: {
        filter: PostFilter;
        channelId: string;
        sort: CommunityPostSort;
        search: string;
        offset?: number;
        append?: boolean;
      },
    ) => {
      const append = Boolean(opts.append);
      if (append) setLoadingMorePosts(true);
      else setPostsLoading(true);
      try {
        const res = await listCommunityPostsApi(commId, {
          filter: opts.filter,
          channelId: opts.channelId !== 'all' ? opts.channelId : undefined,
          sort: opts.sort,
          search: opts.search || undefined,
          limit: POSTS_PAGE_SIZE,
          offset: opts.offset ?? 0,
        });
        setPosts((prev) => (append ? [...prev, ...res.items] : res.items));
        setPostsHasMore(res.hasMore);
      } catch {
        if (!append) setPosts([]);
      } finally {
        setPostsLoading(false);
        setLoadingMorePosts(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!community || !community.canViewContent) {
      setPosts([]);
      return;
    }
    void loadPosts(community.id, {
      filter: postFilter,
      channelId: activeChannelId,
      sort: postSort,
      search: debouncedPostSearch,
      offset: 0,
      append: false,
    });
  }, [
    community?.id,
    community?.canViewContent,
    postFilter,
    activeChannelId,
    postSort,
    debouncedPostSearch,
    loadPosts,
  ]);

  const loadMembers = useCallback(
    async (commId: string, q: string, offset = 0, append = false) => {
      setMembersLoading(true);
      try {
        const res = await listCommunityMembersApi(commId, {
          search: q.trim() || undefined,
          limit: MEMBERS_PAGE_SIZE,
          offset,
        });
        setMembers((prev) => (append ? [...prev, ...res.items] : res.items));
        setMembersTotal(res.total);
        setMembersHasMore(res.hasMore);
      } catch {
        if (!append) setMembers([]);
      } finally {
        setMembersLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (tab !== 'members' || !community || !community.canViewContent) return;
    const t = window.setTimeout(() => {
      void loadMembers(community.id, memberSearch, 0, false);
    }, 180);
    return () => window.clearTimeout(t);
  }, [tab, community?.id, community?.canViewContent, memberSearch, loadMembers]);

  if (!profile) return null;

  const handleJoinOrRequest = async (note?: string) => {
    if (!community || membershipBusy) return;
    setMembershipBusy(true);
    try {
      const { action, community: updated } = await joinOrRequestCommunityApi(
        community.id,
        profile,
        note,
      );
      setCommunity(updated);
      setRequestNoteOpen(false);
      setRequestNote('');
      if (action === 'joined') {
        if (updated.onboarding?.enabled && !updated.viewerOnboardingCompleted) {
          setAutoPromptedForId(updated.id);
          setOnboardingEditMode(false);
          setOnboardingOpen(true);
        } else {
          setToast(`Welcome to ${updated.name}!`);
        }
      } else {
        setToast(`Join request sent to ${updated.name}.`);
      }
    } catch (err) {
      setToast(err instanceof CommunityApiError ? err.message : 'Action failed.');
    } finally {
      setMembershipBusy(false);
    }
  };

  const handleCopyInvite = () => {
    if (!community) return;
    const url = `${window.location.origin}/c/${encodeURIComponent(community.username)}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).then(() => {
        setCopiedInvite(true);
        setToast('Invite link copied to clipboard.');
        window.setTimeout(() => setCopiedInvite(false), 2000);
      });
    }
  };

  const handleStarterAction = (actionType: CommunityStarterActionType) => {
    if (!community) return;
    if (actionType === 'compose_post') {
      setTab('posts');
      const generalCh = community.channels.find((c) => !c.staffOnly && c.slug === 'general');
      if (generalCh) setActiveChannelId(generalCh.id);
      setComposerType('general');
      setComposerOpen(true);
    } else if (actionType === 'view_pinned') {
      setTab('posts');
      setActiveChannelId('all');
      setPostFilter('pinned');
    } else if (actionType === 'view_resources') {
      setTab('posts');
      const resCh = community.channels.find((c) => c.slug === 'resources');
      if (resCh) {
        setActiveChannelId(resCh.id);
        setPostFilter('all');
      } else {
        setPostFilter('resource');
      }
    } else if (actionType === 'view_about') {
      setTab('about');
    }
  };

  const handleCancelRequest = async () => {
    if (!community || membershipBusy) return;
    setMembershipBusy(true);
    try {
      const { community: updated } = await cancelJoinRequestApi(community.id);
      setCommunity(updated);
      setToast('Join request cancelled.');
    } catch (err) {
      setToast(err instanceof CommunityApiError ? err.message : 'Could not cancel request.');
    } finally {
      setMembershipBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!community || membershipBusy) return;
    setMembershipBusy(true);
    try {
      const { community: updated } = await leaveCommunityApi(community.id);
      setCommunity(updated);
      setConfirmLeave(false);
      setToast(`You left ${updated.name}.`);
    } catch (err) {
      setToast(err instanceof CommunityApiError ? err.message : 'Could not leave community.');
    } finally {
      setMembershipBusy(false);
    }
  };

  const isStaff = community ? canModerateCommunity(community.viewerRole) : false;
  const canEditSettings = community ? canManageCommunitySettings(community.viewerRole) : false;
  const visiblePosts = posts.filter((p) => !blockedUids.has(p.authorId));
  const staffBadgeCount =
    (community?.pendingRequestCount ?? 0) + (community?.openReportCount ?? 0);
  const activeChannel =
    activeChannelId !== 'all'
      ? community?.channels.find((c) => c.id === activeChannelId) ?? null
      : null;
  const canPostInActiveChannel = !activeChannel || !activeChannel.staffOnly || isStaff;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-[#0D1321]/95">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to="/communities"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Communities</span>
            </Link>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              /
            </span>
            <CommunitySwitcherDropdown
              currentUsername={community?.username ?? communityUsername}
              currentName={community?.name}
            />
          </div>
          <div className="flex items-center gap-1.5">
            {community && (
              <button
                type="button"
                onClick={handleCopyInvite}
                title="Copy community invite link"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-950 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {copiedInvite ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">{copiedInvite ? 'Copied' : 'Invite'}</span>
              </button>
            )}
            <NotificationBellButton />
            <ThemeToggle variant="icon" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {toast && (
          <div
            role="status"
            className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              {toast}
            </span>
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-[#0D1321]">
            <div className="h-40 animate-pulse bg-slate-200/70 dark:bg-slate-800" />
            <div className="space-y-3 p-6">
              <div className="h-6 w-1/3 animate-pulse rounded bg-slate-200/70 dark:bg-slate-800" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
          </div>
        ) : loadError || !community ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#0D1321]">
            <AlertCircle className="mx-auto h-8 w-8 text-slate-400" />
            <h1 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-slate-50">
              {loadError || 'Community not found'}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Check the URL or browse active communities instead.
            </p>
            <Link
              to="/communities"
              className="mt-5 inline-flex min-h-[40px] items-center rounded-lg bg-cobalt-600 px-4 text-xs font-medium text-white hover:bg-cobalt-700"
            >
              Browse communities
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Community Header Card */}
            <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#0D1321]">
              <CommunityBanner
                name={community.name}
                category={community.category}
                bannerUrl={community.bannerUrl}
                bannerTransform={community.bannerTransform}
                heightClass="h-36 sm:h-48"
              />

              <div className="px-5 pb-5 sm:px-6">
                <div className="-mt-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between relative">
                  <div className="flex items-end gap-4">
                    <CommunityAvatar
                      name={community.name}
                      category={community.category}
                      avatarUrl={community.avatarUrl}
                      avatarTransform={community.avatarTransform}
                      size="xl"
                      className="ring-4 ring-white dark:ring-[#0D1321]"
                    />
                    <div className="min-w-0 pb-1">
                      <h1 className="truncate font-display text-xl font-bold tracking-[-0.02em] text-slate-950 sm:text-2xl dark:text-slate-50">
                        {community.name}
                      </h1>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        /c/{community.username}
                      </p>
                    </div>
                  </div>

                  {/* Primary Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    {isStaff && (
                      <Link
                        to={`/c/${encodeURIComponent(community.username)}/manage`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        <span>Manage</span>
                        {staffBadgeCount > 0 && (
                          <span className="ml-0.5 rounded bg-cobalt-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                            {staffBadgeCount}
                          </span>
                        )}
                      </Link>
                    )}

                    {community.viewerStatus === 'approved' ? (
                      community.viewerRole !== 'owner' &&
                      (confirmLeave ? (
                        <span className="inline-flex h-9 items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
                          <span>Leave?</span>
                          <button
                            type="button"
                            disabled={membershipBusy}
                            onClick={() => void handleLeave()}
                            className="font-semibold underline"
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmLeave(false)}
                            className="text-slate-500"
                          >
                            No
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmLeave(true)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-rose-950/30"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Leave
                        </button>
                      ))
                    ) : community.viewerStatus === 'banned' ? (
                      <span className="inline-flex h-9 items-center rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300">
                        Banned
                      </span>
                    ) : community.viewerStatus === 'pending' ? (
                      <button
                        type="button"
                        disabled={membershipBusy}
                        onClick={() => void handleCancelRequest()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300"
                      >
                        {membershipBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        Cancel request
                      </button>
                    ) : community.privacy === 'private' ? (
                      <button
                        type="button"
                        disabled={membershipBusy}
                        onClick={() => setRequestNoteOpen((o) => !o)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Request to join
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={membershipBusy}
                        onClick={() => void handleJoinOrRequest()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
                      >
                        {membershipBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Join community
                      </button>
                    )}

                    {community.viewerRole !== 'owner' && (
                      <button
                        type="button"
                        onClick={() =>
                          setReportTarget({
                            communityId: community.id,
                            targetType: 'community',
                            targetId: community.id,
                            targetAuthorUid: community.ownerId,
                            targetAuthorUsername: community.ownerUsername,
                            excerpt: `/c/${community.username} — ${community.name}`,
                          })
                        }
                        title="Report community"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-slate-700 dark:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <Flag className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline optional request note for private community */}
                {requestNoteOpen && community.privacy === 'private' && (
                  <div className="mt-4 flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900/60">
                    <input
                      type="text"
                      maxLength={240}
                      value={requestNote}
                      onChange={(e) => setRequestNote(e.target.value)}
                      placeholder="Optional note to community admins (e.g. why you'd like to join)..."
                      className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setRequestNoteOpen(false)}
                        className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={membershipBusy}
                        onClick={() => void handleJoinOrRequest(requestNote)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-cobalt-600 px-3.5 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
                      >
                        {membershipBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Send request
                      </button>
                    </div>
                  </div>
                )}

                <p className="mt-4 max-w-3xl text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {community.description}
                </p>

                {/* Unboxed metadata row */}
                <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>{getCommunityCategoryLabel(community.category)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {community.memberCount} {community.memberCount === 1 ? 'member' : 'members'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    {community.privacy === 'private' ? (
                      <>
                        <Lock className="h-3.5 w-3.5" /> Private
                      </>
                    ) : (
                      <>
                        <Globe className="h-3.5 w-3.5" /> Public
                      </>
                    )}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Created{' '}
                    {new Date(community.createdAt).toLocaleDateString(undefined, {
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                  {(community.viewerRole && community.viewerRole !== 'member') ||
                  community.viewerCustomRole ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <RoleBadge
                          communityRole={community.viewerRole}
                          customRole={community.viewerCustomRole}
                          inCommunity
                          size="xs"
                        />
                      </span>
                    </>
                  ) : null}
                </div>

                {/* Navigation Tabs */}
                <div
                  role="tablist"
                  aria-label="Community sections"
                  className="mt-5 flex items-center gap-6 border-t border-slate-100 pt-1 dark:border-slate-800"
                >
                  {(
                    [
                      { id: 'posts', label: 'Posts' },
                      { id: 'about', label: 'About' },
                      { id: 'members', label: `Members (${community.memberCount})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={tab === t.id}
                      onClick={() => setTab(t.id)}
                      className={`relative py-3 text-xs font-semibold transition-colors ${
                        tab === t.id
                          ? 'text-cobalt-700 dark:text-cobalt-400'
                          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      {t.label}
                      {tab === t.id && (
                        <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-cobalt-600 dark:bg-cobalt-400" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Optional Community Announcement Banner / Read-only notice */}
            {community.canViewContent &&
              (community.settings?.announcementBanner || community.settings?.readOnlyMode) && (
                <div className="space-y-2">
                  {community.settings.announcementBanner && (
                    <div className="rounded-xl border border-cobalt-200/80 bg-cobalt-50/70 px-4 py-2.5 text-xs font-medium text-cobalt-900 dark:border-cobalt-500/30 dark:bg-cobalt-950/40 dark:text-cobalt-200">
                      {community.settings.announcementBanner}
                    </div>
                  )}
                  {community.settings.readOnlyMode && (
                    <div className="flex items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                      <Lock className="h-3.5 w-3.5 shrink-0" />
                      Read-only mode is enabled — only staff and authorized roles can post or comment.
                    </div>
                  )}
                </div>
              )}

            {/* Tab Content */}
            {tab === 'posts' && (
              !community.canViewContent ? (
                <div className="rounded-2xl border border-slate-200/90 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#0D1321]">
                  <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    <Lock className="h-5 w-5" />
                  </span>
                  <h2 className="mt-4 font-display text-base font-bold text-slate-950 dark:text-slate-50">
                    This community is private
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                    Only approved members can view posts, comments, and member lists. Submit a join
                    request above to ask the admins for access.
                  </p>
                </div>
              ) : (
                <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_280px]">
                  {/* Left Channel Rail */}
                  <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
                    <div className="rounded-2xl border border-slate-200/90 bg-white p-3 dark:border-slate-800 dark:bg-[#0D1321]">
                      <div className="mb-2 flex items-center justify-between px-2">
                        <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                          Channels
                        </span>
                        {canEditSettings && (
                          <Link
                            to={`/c/${encodeURIComponent(community.username)}/manage?tab=channels`}
                            className="text-[11px] font-medium text-cobalt-600 hover:underline dark:text-cobalt-400"
                          >
                            Edit
                          </Link>
                        )}
                      </div>
                      <nav
                        aria-label="Community channels"
                        className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0"
                      >
                        <button
                          type="button"
                          onClick={() => setActiveChannelId('all')}
                          className={`flex shrink-0 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors lg:w-full ${
                            activeChannelId === 'all'
                              ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                              : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <LayoutList className="h-3.5 w-3.5 shrink-0 opacity-75" />
                            <span>All activity</span>
                          </span>
                          <span className="font-mono text-[10px] tabular-nums opacity-70">
                            {community.postCount}
                          </span>
                        </button>
                        {community.channels.map((ch) => {
                          const isActive = activeChannelId === ch.id;
                          return (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => setActiveChannelId(ch.id)}
                              title={ch.description || `#${ch.name}`}
                              className={`flex shrink-0 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors lg:w-full ${
                                isActive
                                  ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-1.5">
                                {ch.staffOnly ? (
                                  <Lock className="h-3 w-3 shrink-0 opacity-70" />
                                ) : (
                                  <Hash className="h-3.5 w-3.5 shrink-0 opacity-65" />
                                )}
                                <span className="truncate">{ch.name}</span>
                              </span>
                              {(ch.postCount ?? 0) > 0 && (
                                <span className="font-mono text-[10px] tabular-nums opacity-70">
                                  {ch.postCount}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </nav>
                    </div>

                    {community.viewerStatus === 'approved' &&
                      community.onboarding?.enabled &&
                      community.onboarding.prompts.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setOnboardingEditMode(community.viewerOnboardingCompleted);
                            setOnboardingOpen(true);
                          }}
                          className="hidden w-full items-center justify-between rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:border-cobalt-300 hover:text-cobalt-700 lg:flex dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-cobalt-500/50 dark:hover:text-cobalt-300"
                        >
                          <span className="flex items-center gap-2">
                            <SlidersHorizontal className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
                            <span>
                              {community.viewerOnboardingCompleted
                                ? 'Edit my tags'
                                : 'Finish onboarding'}
                            </span>
                          </span>
                          {!community.viewerOnboardingCompleted && (
                            <span className="h-2 w-2 rounded-full bg-cobalt-600" />
                          )}
                        </button>
                      )}
                  </aside>

                  {/* Center Feed */}
                  <div className="min-w-0 space-y-4">
                    {/* Active channel topic banner */}
                    {activeChannel && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-4 py-3 dark:border-slate-800 dark:bg-[#0D1321]">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-950 dark:text-slate-50">
                            {activeChannel.staffOnly ? (
                              <Lock className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
                            ) : (
                              <Hash className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
                            )}
                            <span className="font-mono">{activeChannel.name}</span>
                            {activeChannel.staffOnly && (
                              <span className="text-[11px] font-normal text-slate-400">
                                · Staff announcements
                              </span>
                            )}
                          </div>
                          {activeChannel.description && (
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {activeChannel.description}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveChannelId('all')}
                          className="text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                        >
                          Show all
                        </button>
                      </div>
                    )}

                    {/* Composer Trigger for approved members */}
                    {community.viewerStatus === 'approved' && (
                      community.viewerPostingRestricted ? (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                          Your posting privileges are currently restricted by community moderators.
                        </div>
                      ) : !canPostInActiveChannel ? (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                          Only community staff can post in{' '}
                          <span className="font-mono font-semibold">#{activeChannel?.name}</span>.
                          Switch to another channel to start a thread.
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1321]">
                          <div className="flex items-center gap-3">
                            <StudentAvatar
                              username={profile.username}
                              color={profile.avatarColor}
                              preset={profile.avatarPreset}
                              imageUrl={profile.avatarUrl}
                              size="sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setComposerType('general');
                                setComposerOpen(true);
                              }}
                              className="flex min-h-[40px] flex-1 items-center rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-left text-xs text-slate-500 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400"
                            >
                              {activeChannel
                                ? `Share something in #${activeChannel.name}…`
                                : `Share something in ${community.name}…`}
                            </button>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                            {(
                              [
                                { id: 'general', label: 'General post', icon: MessageSquarePlus },
                                { id: 'question', label: 'Question', icon: HelpCircle },
                                { id: 'poll', label: 'Poll', icon: BarChart2 },
                                { id: 'resource', label: 'Resource', icon: Link2 },
                              ] as const
                            ).map((btn) => {
                              const Icon = btn.icon;
                              return (
                                <button
                                  key={btn.id}
                                  type="button"
                                  onClick={() => {
                                    setComposerType(btn.id);
                                    setComposerOpen(true);
                                  }}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                                >
                                  <Icon className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
                                  {btn.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )
                    )}

                    {/* Filter + Search + Sort toolbar */}
                    <div className="space-y-2.5">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="relative flex-1">
                          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            type="search"
                            value={postSearch}
                            onChange={(e) => setPostSearch(e.target.value)}
                            placeholder={
                              activeChannel
                                ? `Search in #${activeChannel.name}...`
                                : `Search ${community.name} posts...`
                            }
                            aria-label="Search community posts"
                            className="block h-9 w-full rounded-lg border border-slate-200/90 bg-white pr-8 pl-8.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-100"
                          />
                          {postSearch && (
                            <button
                              type="button"
                              onClick={() => setPostSearch('')}
                              aria-label="Clear post search"
                              className="absolute top-1/2 right-2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:text-slate-700"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <select
                          aria-label="Sort posts"
                          value={postSort}
                          onChange={(e) => setPostSort(e.target.value as CommunityPostSort)}
                          className="h-9 shrink-0 rounded-lg border border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 focus:border-cobalt-600 focus:outline-none dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-200"
                        >
                          <option value="latest">Latest</option>
                          <option value="top">Most reacted</option>
                          <option value="discussed">Most discussed</option>
                          <option value="unanswered">Unanswered Q&amp;A</option>
                        </select>
                      </div>

                      <div
                        role="tablist"
                        aria-label="Filter community posts"
                        className="inline-flex max-w-full overflow-x-auto rounded-lg border border-slate-200/80 bg-slate-100/90 p-1 dark:border-slate-800 dark:bg-slate-900"
                      >
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'general', label: 'General' },
                            { id: 'question', label: 'Questions' },
                            { id: 'poll', label: 'Polls' },
                            { id: 'resource', label: 'Resources' },
                            { id: 'pinned', label: 'Pinned' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            role="tab"
                            aria-selected={postFilter === f.id}
                            onClick={() => setPostFilter(f.id)}
                            className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                              postFilter === f.id
                                ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {postsLoading ? (
                      <div className="space-y-4">
                        {[1, 2, 3].map((n) => (
                          <div
                            key={n}
                            className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1321]"
                          />
                        ))}
                      </div>
                    ) : visiblePosts.length === 0 ? (
                      <div className="rounded-2xl border border-slate-200/90 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-[#0D1321]">
                        <h3 className="font-display text-base font-semibold text-slate-950 dark:text-slate-50">
                          {debouncedPostSearch || postFilter !== 'all' || postSort === 'unanswered'
                            ? 'No matching posts'
                            : activeChannel
                              ? `No posts in #${activeChannel.name} yet`
                              : 'No posts yet'}
                        </h3>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                          {debouncedPostSearch || postFilter !== 'all' || postSort === 'unanswered'
                            ? 'Try clearing your search or switching filters.'
                            : community.viewerStatus === 'approved' && canPostInActiveChannel
                              ? 'Start the first thread, question, or poll here.'
                              : 'Nothing has been posted here yet.'}
                        </p>
                      </div>
                    ) : (
                      <>
                        {visiblePosts.map((post) => (
                          <CommunityPostCard
                            key={post.id}
                            post={post}
                            viewerProfile={profile}
                            viewerRole={community.viewerRole}
                            viewerIsApproved={community.viewerStatus === 'approved'}
                            viewerPostingRestricted={community.viewerPostingRestricted}
                            blockedUids={blockedUids}
                            onToggleReact={async (postId) => {
                              const { post: updated } = await toggleCommunityPostReactionApi(
                                community.id,
                                postId,
                              );
                              setPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
                            }}
                            onToggleSave={async (postId) => {
                              const { post: updated } = await toggleCommunityPostSaveApi(
                                community.id,
                                postId,
                              );
                              setPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
                            }}
                            onVotePoll={async (postId, optionIds) => {
                              const { post: updated } = await voteCommunityPollApi(
                                community.id,
                                postId,
                                optionIds,
                              );
                              setPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
                            }}
                            onTogglePin={async (postId) => {
                              const { post: updated } = await togglePinCommunityPostApi(
                                community.id,
                                postId,
                              );
                              setPosts((prev) =>
                                prev
                                  .map((p) => (p.id === postId ? updated : p))
                                  .sort((a, b) =>
                                    a.isPinned !== b.isPinned
                                      ? a.isPinned
                                        ? -1
                                        : 1
                                      : Date.parse(b.createdAt) - Date.parse(a.createdAt),
                                  ),
                              );
                              setToast(updated.isPinned ? 'Post pinned.' : 'Post unpinned.');
                            }}
                            onDeletePost={async (postId) => {
                              await deleteCommunityPostApi(community.id, postId);
                              setPosts((prev) => prev.filter((p) => p.id !== postId));
                              setToast('Post removed.');
                            }}
                            onPostChange={(updated) =>
                              setPosts((prev) =>
                                prev.map((p) => (p.id === updated.id ? updated : p)),
                              )
                            }
                            onReport={setReportTarget}
                          />
                        ))}

                        {postsHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={loadingMorePosts}
                              onClick={() =>
                                void loadPosts(community.id, {
                                  filter: postFilter,
                                  channelId: activeChannelId,
                                  sort: postSort,
                                  search: debouncedPostSearch,
                                  offset: posts.length,
                                  append: true,
                                })
                              }
                              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200"
                            >
                              {loadingMorePosts && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                              Load more posts
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Right context rail: Pulse, Member card, Contributors, Resources, Rules */}
                  <aside className="space-y-4 lg:col-span-2 xl:col-span-1 xl:sticky xl:top-20 xl:self-start">
                    {/* Community Pulse (real counts only) */}
                    {community.insights && (
                      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1321]">
                        <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                          Community pulse
                        </h2>
                        <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                          <div>
                            <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                              7d posts
                            </dt>
                            <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-slate-50">
                              {community.insights.postsThisWeek}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                              Solved
                            </dt>
                            <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-slate-50">
                              {community.insights.questionsCount > 0
                                ? `${community.insights.solvedQuestionsCount}/${community.insights.questionsCount}`
                                : '0'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                              Members
                            </dt>
                            <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-slate-50">
                              {community.memberCount}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    )}

                    {/* Viewer Member Card */}
                    {community.viewerStatus === 'approved' && (
                      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1321]">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                            Your membership
                          </h2>
                          <RoleBadge
                            communityRole={community.viewerRole}
                            customRole={community.viewerCustomRole}
                            inCommunity
                            size="sm"
                          />
                        </div>
                        {community.viewerSelectedTags.length > 0 ? (
                          <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">
                            Tags:{' '}
                            <span className="font-medium">
                              {community.viewerSelectedTags.join(' · ')}
                            </span>
                          </p>
                        ) : (
                          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                            No member tags selected yet.
                          </p>
                        )}
                        {community.onboarding?.enabled && (
                          <button
                            type="button"
                            onClick={() => {
                              setOnboardingEditMode(community.viewerOnboardingCompleted);
                              setOnboardingOpen(true);
                            }}
                            className="mt-3 text-xs font-medium text-cobalt-700 hover:underline dark:text-cobalt-400"
                          >
                            {community.viewerOnboardingCompleted
                              ? 'Update onboarding answers'
                              : 'Complete welcome onboarding'}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Top Contributors (real post + comment ranking) */}
                    {community.insights && community.insights.topContributors.length > 0 && (
                      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1321]">
                        <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                          Top contributors
                        </h2>
                        <ul className="mt-3 space-y-2.5">
                          {community.insights.topContributors.map((c) => (
                            <li key={c.uid} className="flex items-center justify-between gap-2">
                              <Link
                                to={`/u/${encodeURIComponent(c.username.toLowerCase())}`}
                                className="flex min-w-0 items-center gap-2 hover:opacity-90"
                              >
                                <StudentAvatar
                                  uid={c.uid}
                                  username={c.username}
                                  color={c.avatarColor}
                                  preset={c.avatarPreset}
                                  imageUrl={c.avatarUrl}
                                  size="xs"
                                />
                                <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  {c.displayName || `@${c.username}`}
                                </span>
                              </Link>
                              <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                                {c.postCount}p · {c.commentCount}c
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Recent Shared Resources */}
                    {community.insights && community.insights.recentResources.length > 0 && (
                      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1321]">
                        <h2 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                          <BookOpen className="h-3.5 w-3.5" />
                          Shared resources
                        </h2>
                        <ul className="mt-3 space-y-2">
                          {community.insights.recentResources.map((r) => (
                            <li key={r.postId}>
                              <a
                                href={r.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="group flex items-start justify-between gap-2 text-xs text-slate-700 hover:text-cobalt-700 dark:text-slate-300 dark:hover:text-cobalt-300"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-medium">{r.title}</p>
                                  <p className="truncate text-[11px] text-slate-400">{r.domain}</p>
                                </div>
                                <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 opacity-50 group-hover:opacity-100" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Rules Summary */}
                    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1321]">
                      <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                        Community rules
                      </h2>
                      {community.rules.length === 0 ? (
                        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                          Follow Vynlo&apos;s general student guidelines.
                        </p>
                      ) : (
                        <ol className="mt-3 space-y-2.5 text-xs">
                          {community.rules.map((r, i) => (
                            <li key={r.id} className="space-y-0.5">
                              <p className="font-semibold text-slate-900 dark:text-slate-100">
                                {i + 1}. {r.title}
                              </p>
                              {r.description && (
                                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                                  {r.description}
                                </p>
                              )}
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </aside>
                </div>
              )
            )}

            {tab === 'about' && (
              <div className="grid gap-6 lg:grid-cols-3">
                <div className="space-y-6 lg:col-span-2">
                  <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                    <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
                      About {community.name}
                    </h2>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {community.description}
                    </p>
                    <dl className="mt-5 grid gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2 dark:border-slate-800">
                      <div>
                        <dt className="text-slate-400">Category</dt>
                        <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                          {getCommunityCategoryLabel(community.category)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Privacy</dt>
                        <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                          {community.privacy === 'private'
                            ? 'Private — approval required to view posts & members'
                            : 'Public — open to view and join'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Created</dt>
                        <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                          {new Date(community.createdAt).toLocaleDateString(undefined, {
                            dateStyle: 'long',
                          })}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Members</dt>
                        <dd className="mt-0.5 font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                          {community.memberCount}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                    <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
                      Rules
                    </h2>
                    {community.rules.length === 0 ? (
                      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                        No custom rules have been added yet.
                      </p>
                    ) : (
                      <ol className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                        {community.rules.map((rule, idx) => (
                          <li key={rule.id} className="py-3 first:pt-0 last:pb-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {idx + 1}. {rule.title}
                            </p>
                            {rule.description && (
                              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                {rule.description}
                              </p>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200/90 bg-white p-6 h-fit dark:border-slate-800 dark:bg-[#0D1321]">
                  <h2 className="flex items-center gap-1.5 font-display text-base font-bold text-slate-950 dark:text-slate-50">
                    <Shield className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
                    Leadership
                  </h2>
                  <ul className="mt-4 space-y-3">
                    {community.staff.map((m) => (
                      <li key={m.uid} className="flex items-center justify-between gap-2.5">
                        <Link
                          to={`/u/${encodeURIComponent(m.username.toLowerCase())}`}
                          className="flex min-w-0 items-center gap-2.5 hover:opacity-90"
                        >
                          <StudentAvatar
                            uid={m.uid}
                            username={m.username}
                            color={m.avatarColor}
                            preset={m.avatarPreset}
                            imageUrl={m.avatarUrl}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {m.displayName || `@${m.username}`}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">@{m.username}</p>
                          </div>
                        </Link>
                        <RoleBadge
                          uid={m.uid}
                          communityRole={m.role}
                          inCommunity
                          size="sm"
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {tab === 'members' && (
              !community.canViewContent ? (
                <div className="rounded-2xl border border-slate-200/90 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#0D1321]">
                  <Lock className="mx-auto h-7 w-7 text-slate-400" />
                  <h2 className="mt-3 font-display text-base font-bold text-slate-950 dark:text-slate-50">
                    Members list is private
                  </h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Only approved members can view the member directory for this private community.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-slate-400" />
                      <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
                        Approved members ({membersTotal})
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 sm:w-64">
                        <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="search"
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                          placeholder="Search members..."
                          className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-8.5 text-xs text-slate-900 focus:border-cobalt-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      {isStaff && (
                        <Link
                          to={`/c/${encodeURIComponent(community.username)}/manage`}
                          className="inline-flex h-9 shrink-0 items-center rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Manage roles
                        </Link>
                      )}
                    </div>
                  </div>

                  {membersLoading && members.length === 0 ? (
                    <div className="mt-6 flex items-center gap-2 text-xs text-slate-400">
                      <Loader2 className="h-4 w-4 animate-spin" /> Loading members…
                    </div>
                  ) : members.length === 0 ? (
                    <p className="mt-6 text-xs text-slate-500">No members matched your search.</p>
                  ) : (
                    <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                      {members.map((m) => (
                        <li
                          key={m.uid}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <Link
                            to={`/u/${encodeURIComponent(m.username.toLowerCase())}`}
                            className="flex min-w-0 items-center gap-3 hover:opacity-90"
                          >
                            <StudentAvatar
                              uid={m.uid}
                              username={m.username}
                              color={m.avatarColor}
                              preset={m.avatarPreset}
                              imageUrl={m.avatarUrl}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="flex items-center gap-1 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                <span className="truncate">
                                  {m.displayName || `@${m.username}`}
                                </span>
                                <RoleBadge
                                  uid={m.uid}
                                  communityRole={m.role}
                                  customRole={m.customRole}
                                  inCommunity
                                  size="xs"
                                />
                              </p>
                              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                @{m.username}
                                {m.selectedTags && m.selectedTags.length > 0
                                  ? ` · ${m.selectedTags.join(' · ')}`
                                  : ''}
                              </p>
                            </div>
                          </Link>

                          {m.uid !== profile.uid && (
                            <button
                              type="button"
                              onClick={() =>
                                setReportTarget({
                                  communityId: community.id,
                                  targetType: 'member',
                                  targetId: m.uid,
                                  targetAuthorUid: m.uid,
                                  targetAuthorUsername: m.username,
                                  excerpt: `Member @${m.username} in /c/${community.username}`,
                                })
                              }
                              className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              Report
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {membersHasMore && (
                    <div className="mt-4 flex justify-center">
                      <button
                        type="button"
                        disabled={membersLoading}
                        onClick={() =>
                          void loadMembers(community.id, memberSearch, members.length, true)
                        }
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        Load more members
                      </button>
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        )}
      </main>

      {community && (
        <CommunityPostComposerModal
          open={composerOpen}
          communityId={community.id}
          communityName={community.name}
          initialType={composerType}
          channels={community.channels}
          initialChannelId={activeChannelId !== 'all' ? activeChannelId : undefined}
          viewerIsStaff={isStaff}
          profile={profile}
          onClose={() => setComposerOpen(false)}
          onCreated={(created) => {
            const matchesChannel =
              activeChannelId === 'all' || created.channelId === activeChannelId;
            if (matchesChannel) {
              setPosts((prev) => {
                const pinned = prev.filter((p) => p.isPinned);
                const regular = prev.filter((p) => !p.isPinned);
                return [...pinned, created, ...regular];
              });
            }
            setCommunity((prev) =>
              prev
                ? {
                    ...prev,
                    postCount: prev.postCount + 1,
                    channels: prev.channels.map((ch) =>
                      ch.id === created.channelId
                        ? { ...ch, postCount: (ch.postCount ?? 0) + 1 }
                        : ch,
                    ),
                  }
                : prev,
            );
            setToast(`Post published in #${created.channelName || 'general'}.`);
          }}
        />
      )}

      {community && (
        <CommunityOnboardingModal
          open={onboardingOpen}
          community={community}
          isEditingAnswers={onboardingEditMode}
          onClose={() => setOnboardingOpen(false)}
          onCompleted={(updated) => {
            setCommunity(updated);
            setToast(
              onboardingEditMode
                ? 'Member preferences updated.'
                : `Welcome to ${updated.name}!`,
            );
          }}
          onStarterAction={handleStarterAction}
        />
      )}

      <CommunityReportModal
        target={reportTarget}
        profile={profile}
        onClose={() => setReportTarget(null)}
        onSubmitted={() => setToast('Report submitted. Next report available in 5:00.')}
      />
    </div>
  );
}
