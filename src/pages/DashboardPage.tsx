import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coffee,
  Cpu,
  FlaskConical,
  Gamepad2,
  Loader2,
  Menu,
  MessageSquarePlus,
  Palette,
  RefreshCw,
  Search,
  Sigma,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { BetaFeedbackModal } from '../components/BetaFeedbackModal';
import { BetaTag } from '../components/BetaTag';
import { CommunitiesDirectoryView } from '../components/communities/CommunitiesDirectoryView';
import { CommunityPostCard } from '../components/communities/CommunityPostCard';
import {
  CommunityReportModal,
  type CommunityReportTarget,
} from '../components/communities/CommunityReportModal';
import { DashboardRightRail } from '../components/dashboard/DashboardRightRail';
import {
  DashboardSidebar,
  type DashboardSection,
} from '../components/dashboard/DashboardSidebar';
import { EditProfileView, ProfileView } from '../components/dashboard/ProfileViews';
import {
  SearchSuggestionsCard,
  useSearchSuggestions,
} from '../components/dashboard/SearchSuggestionsCard';
import { SettingsView } from '../components/dashboard/SettingsView';
import { UserAccountMenu } from '../components/dashboard/UserAccountMenu';
import { PostCard } from '../components/feed/PostCard';
import { PostComposer } from '../components/feed/PostComposer';
import { PostComposerModal } from '../components/feed/PostComposerModal';
import { ReportModal, type ReportTarget } from '../components/feed/ReportModal';
import { SavedPostModal } from '../components/feed/SavedPostModal';
import { NotificationBellButton } from '../components/notifications/NotificationBellButton';
import { PreviewModal } from '../components/PreviewModal';
import { StudentAvatar } from '../components/StudentAvatar';
import { StudyGroupsLobby } from '../components/study/StudyGroupsLobby';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../contexts/AuthContext';
import {
  deleteCommunityPostApi,
  listPublicCommunityFeedApi,
  toggleCommunityPostReactionApi,
  toggleCommunityPostSaveApi,
  togglePinCommunityPostApi,
  voteCommunityPollApi,
} from '../lib/communityApi';
import { COMMUNITY_CATEGORY_MAP, type CommunityPost } from '../lib/communityTypes';
import { toAuthorSnapshot, useAuthorProfile } from '../lib/profileCache';
import {
  COMMUNITIES,
  SAMPLE_EVENTS,
  type CommunityItem,
  type ModalContext,
} from '../data/mockData';
import {
  FEED_PAGE_SIZE,
  fetchDrafts,
  fetchFeedPage,
  fetchSavedPosts,
  fetchSinglePost,
  formatRelativeTime,
  getPostTypeLabel,
  togglePostReaction,
  toggleSavePost,
  voteOnPoll,
  type ComposerPostType,
  type FeedComment,
  type FeedFilter,
  type FeedPost,
  type PostDraft,
  type SavedPostEntry,
} from '../lib/feedService';
import { fetchBlockedUsers, syncJoinedCommunities } from '../lib/profileService';
import type { InterestOption } from '../lib/validation';

const COMMUNITY_ICON_MAP: Record<CommunityItem['iconKey'], typeof Sigma> = {
  math: Sigma,
  science: FlaskConical,
  tech: Cpu,
  gaming: Gamepad2,
  creativity: Palette,
  life: Coffee,
};

const SECTION_LABELS: Record<DashboardSection, string> = {
  home: 'Home',
  discover: 'Discover',
  communities: 'Communities',
  'study-groups': 'Study Groups',
  events: 'Events',
  saved: 'Saved',
  settings: 'Settings',
  profile: 'Profile',
  'edit-profile': 'Edit profile',
};

const SIDEBAR_COLLAPSE_KEY = 'vynlo-sidebar-collapsed';

function FeedSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading posts">
      {[0, 1, 2].map((idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-slate-200/90 bg-white p-5 animate-pulse dark:border-slate-800 dark:bg-[#0D1321]"
        >
          <div className="flex items-start gap-3">
            <div className="h-8 w-8 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
            <div className="flex-1 space-y-2.5">
              <div className="h-3 w-48 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3.5 w-full rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3.5 w-4/5 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="mt-4 flex gap-4 border-t border-slate-100 pt-3 dark:border-slate-800/80">
                <div className="h-6 w-20 rounded-md bg-slate-100 dark:bg-slate-800/70" />
                <div className="h-6 w-24 rounded-md bg-slate-100 dark:bg-slate-800/70" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function SavedPostAuthorAvatar({
  post,
  currentUid,
  currentProfile,
}: {
  post: FeedPost;
  currentUid: string;
  currentProfile: Parameters<typeof toAuthorSnapshot>[0];
}) {
  const isOwn = post.authorId === currentUid;
  const cached = useAuthorProfile(isOwn ? undefined : post.authorId, {
    username: post.authorUsername,
    avatarColor: post.authorAvatarColor,
    avatarPreset: post.authorAvatarPreset,
  });
  const author = isOwn ? toAuthorSnapshot(currentProfile) : cached;
  return (
    <Link
      to={`/u/${encodeURIComponent(author.username)}`}
      aria-label={`View @${author.username}'s profile`}
      className="mt-0.5 shrink-0 rounded-full hover:opacity-90"
    >
      <StudentAvatar
        username={author.username}
        color={author.avatarColor}
        preset={author.avatarPreset}
        imageUrl={author.avatarUrl}
        imageTransform={author.avatarTransform}
        frame={author.avatarFrame}
        accentColor={author.accentColor}
        size="sm"
      />
    </Link>
  );
}

function SavedPostAuthorName({
  post,
  currentUid,
  currentProfile,
}: {
  post: FeedPost;
  currentUid: string;
  currentProfile: Parameters<typeof toAuthorSnapshot>[0];
}) {
  const isOwn = post.authorId === currentUid;
  const cached = useAuthorProfile(isOwn ? undefined : post.authorId, {
    username: post.authorUsername,
    avatarColor: post.authorAvatarColor,
    avatarPreset: post.authorAvatarPreset,
  });
  const author = isOwn ? toAuthorSnapshot(currentProfile) : cached;
  return (
    <Link
      to={`/u/${encodeURIComponent(author.username)}`}
      className="font-semibold text-slate-900 hover:text-cobalt-700 hover:underline dark:text-slate-100 dark:hover:text-cobalt-300"
    >
      {author.displayName || `@${author.username}`}
    </Link>
  );
}

export function DashboardPage() {
  const {
    user,
    emailVerified,
    profile,
    privateAccount,
    logout,
    refreshProfile,
    sendPasswordReset,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const navState = (location.state ?? null) as {
    section?: DashboardSection;
    studyRecapDraft?: { title?: string; body?: string; subject?: string };
  } | null;

  const [activeSection, setActiveSection] = useState<DashboardSection>(
    navState?.section ?? 'home',
  );

  useEffect(() => {
    if (navState?.section) {
      setActiveSection(navState.section);
    }
  }, [navState?.section]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [modalContext, setModalContext] = useState<ModalContext | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<string>('');

  // Live Firestore feed state
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [feedLoading, setFeedLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [usedFallbackFilter, setUsedFallbackFilter] = useState(false);
  const [communityFeedPosts, setCommunityFeedPosts] = useState<CommunityPost[]>([]);
  const [communityReportTarget, setCommunityReportTarget] = useState<CommunityReportTarget | null>(
    null,
  );

  // Per-user reaction, saved & poll vote maps
  const [reactedIds, setReactedIds] = useState<Record<string, boolean>>({});
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [pollVotesByPost, setPollVotesByPost] = useState<Record<string, string[]>>({});

  // Upgraded Composer modal & private Drafts state
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerInitialType, setComposerInitialType] = useState<ComposerPostType>('general');
  const [composerInitialTab, setComposerInitialTab] = useState<'write' | 'preview' | 'drafts'>('write');
  const [editingPost, setEditingPost] = useState<FeedPost | null>(null);
  const [drafts, setDrafts] = useState<PostDraft[]>([]);
  const [draftsLoading, setDraftsLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Private Saved Posts tab state
  const [savedEntries, setSavedEntries] = useState<SavedPostEntry[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [openedSavedPostId, setOpenedSavedPostId] = useState<string | null>(null);
  const [deepLinkedPost, setDeepLinkedPost] = useState<FeedPost | null>(null);

  // Safety Report modal state
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  // Blocked user IDs (filtered out of feed views)
  const [blockedUids, setBlockedUids] = useState<Record<string, boolean>>({});

  // Joined communities (hydrated from Firestore profile when available)
  const [joinedCommunities, setJoinedCommunities] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (profile?.joinedCommunityIds && profile.joinedCommunityIds.length > 0) {
      for (const id of profile.joinedCommunityIds) {
        initial[id] = true;
      }
      return initial;
    }
    if (profile?.interests) {
      for (const c of COMMUNITIES) {
        if (profile.interests.includes(c.name as InterestOption)) {
          initial[c.id] = true;
        }
      }
    }
    return initial;
  });

  const uid = user?.uid ?? '';

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    void fetchBlockedUsers(uid)
      .then((entries) => {
        if (cancelled) return;
        const map: Record<string, boolean> = {};
        for (const e of entries) map[e.blockedUid] = true;
        setBlockedUids(map);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [uid]);

  // Deep-link ?post=<id> opening (e.g., from /notifications)
  useEffect(() => {
    if (!uid) return;
    const params = new URLSearchParams(location.search);
    const targetPostId = params.get('post')?.trim();
    if (!targetPostId) return;

    let cancelled = false;
    void fetchSinglePost(targetPostId, uid)
      .then((res) => {
        if (cancelled) return;
        if (res.post) {
          setDeepLinkedPost(res.post);
          setReactedIds((prev) => ({ ...prev, [res.post!.id]: res.reacted }));
          setSavedIds((prev) => ({ ...prev, [res.post!.id]: res.saved }));
          if (res.pollVotes.length > 0) {
            setPollVotesByPost((prev) => ({ ...prev, [res.post!.id]: res.pollVotes }));
          }
        } else {
          setToastMessage('That post is no longer available.');
        }
      })
      .catch(() => {
        if (!cancelled) setToastMessage('Could not open that post right now.');
      });

    return () => {
      cancelled = true;
    };
  }, [location.search, uid]);

  // Live 1-second timer tick for demonstration study group countdowns
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const loadFeed = useCallback(
    async (filterToLoad: FeedFilter) => {
      if (!uid) return;
      setFeedLoading(true);
      setFeedError(null);

      try {
        const commFilter: 'all' | 'general' | 'question' | 'poll' | 'resource' =
          filterToLoad === 'questions'
            ? 'question'
            : filterToLoad === 'discussions'
              ? 'general'
              : filterToLoad === 'polls'
                ? 'poll'
                : filterToLoad === 'resources'
                  ? 'resource'
                  : 'all';

        const [result, commResult] = await Promise.all([
          fetchFeedPage({
            filter: filterToLoad,
            currentUid: uid,
            pageSize: FEED_PAGE_SIZE,
            cursor: null,
          }),
          listPublicCommunityFeedApi({ filter: commFilter, limit: 35 }).catch(() => ({
            items: [] as CommunityPost[],
            total: 0,
            hasMore: false,
          })),
        ]);
        setPosts(result.posts);
        setCommunityFeedPosts(commResult.items);
        setCursor(result.cursor);
        setHasMore(result.hasMore);
        setUsedFallbackFilter(result.usedClientFilterFallback);
        setReactedIds((prev) => ({ ...prev, ...result.reactedIds }));
        setSavedIds((prev) => ({ ...prev, ...result.savedIds }));
        setPollVotesByPost((prev) => ({ ...prev, ...result.pollVotesByPost }));
      } catch (err) {
        const raw = err instanceof Error ? err.message : '';
        if (raw.includes('Missing or insufficient permissions')) {
          setFeedError(
            'Permission denied when reading posts. Make sure you have published the updated firestore.rules in your Firebase project and verified your email.',
          );
        } else {
          setFeedError('Could not load the social feed right now. Please try again.');
        }
      } finally {
        setFeedLoading(false);
      }
    },
    [uid],
  );

  const loadMorePosts = async () => {
    if (!uid || !cursor || !hasMore || loadingMore) return;
    setLoadingMore(true);
    setFeedError(null);

    try {
      const result = await fetchFeedPage({
        filter: feedFilter,
        currentUid: uid,
        pageSize: FEED_PAGE_SIZE,
        cursor,
      });
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const next = result.posts.filter((p) => !seen.has(p.id));
        return [...prev, ...next];
      });
      setCursor(result.cursor);
      setHasMore(result.hasMore);
      if (result.usedClientFilterFallback) setUsedFallbackFilter(true);
      setReactedIds((prev) => ({ ...prev, ...result.reactedIds }));
      setSavedIds((prev) => ({ ...prev, ...result.savedIds }));
      setPollVotesByPost((prev) => ({ ...prev, ...result.pollVotesByPost }));
    } catch {
      setFeedError('Could not load more posts. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  };

  const loadSaved = useCallback(async () => {
    if (!uid) return;
    setSavedLoading(true);
    setSavedError(null);

    try {
      const {
        entries,
        reactedIds: savedReactions,
        pollVotesByPost: savedPollVotes,
      } = await fetchSavedPosts(uid);
      setSavedEntries(entries);
      setReactedIds((prev) => ({ ...prev, ...savedReactions }));
      setPollVotesByPost((prev) => ({ ...prev, ...savedPollVotes }));
      const map: Record<string, boolean> = {};
      for (const entry of entries) {
        map[entry.postId] = true;
      }
      setSavedIds((prev) => ({ ...prev, ...map }));
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (raw.includes('Missing or insufficient permissions')) {
        setSavedError(
          'Permission denied when loading saved posts. Please publish the updated firestore.rules in your Firebase project.',
        );
      } else {
        setSavedError('Could not load your saved posts right now.');
      }
    } finally {
      setSavedLoading(false);
    }
  }, [uid]);

  const loadDrafts = useCallback(async () => {
    if (!uid) return;
    setDraftsLoading(true);
    try {
      const list = await fetchDrafts(uid);
      setDrafts(list);
    } catch {
      // Non-fatal: drafts rule may not be published yet
    } finally {
      setDraftsLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    void loadFeed(feedFilter);
  }, [uid, feedFilter, loadFeed]);

  useEffect(() => {
    if (!uid) return;
    void loadDrafts();
  }, [uid, loadDrafts]);

  useEffect(() => {
    if (!uid) return;
    if (activeSection === 'saved') {
      void loadSaved();
    }
  }, [uid, activeSection, loadSaved]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    if (!searchOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [searchOpen]);

  const searchSuggestions = useSearchSuggestions({
    query: searchQuery,
    open: searchOpen,
    posts,
    onSelectUser: (username) => {
      setSearchQuery('');
      navigate(`/u/${encodeURIComponent(username.toLowerCase())}`);
    },
    onSelectPost: (post) => {
      setDeepLinkedPost(post);
    },
    onSelectTopic: (topic) => {
      setSelectedTopic(topic);
      setSearchQuery('');
      if (activeSection === 'saved') setActiveSection('home');
    },
    onSelectCommunity: () => {
      setSearchQuery('');
      setActiveSection('communities');
    },
    onSearchAll: () => {
      setSearchOpen(false);
    },
    onClose: () => setSearchOpen(false),
  });

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = useCallback(
    (post: FeedPost, queryText: string) => {
      if (!queryText) return true;
      const clean = queryText.startsWith('#') ? queryText.slice(1) : queryText;
      return (
        post.title.toLowerCase().includes(clean) ||
        post.content.toLowerCase().includes(clean) ||
        post.authorUsername.toLowerCase().includes(clean) ||
        post.topic.toLowerCase().includes(clean) ||
        post.tags.some((t) => t.toLowerCase().includes(clean))
      );
    },
    [],
  );

  const blockedUidSet = useMemo(
    () => new Set(Object.keys(blockedUids).filter((k) => blockedUids[k])),
    [blockedUids],
  );

  const matchesCommunitySearch = useCallback((post: CommunityPost, queryText: string) => {
    if (!queryText) return true;
    const clean = queryText.startsWith('#') ? queryText.slice(1) : queryText;
    const slugQuery = clean.startsWith('c/') ? clean.slice(2) : clean;
    const catLabel = post.communityCategory
      ? COMMUNITY_CATEGORY_MAP[post.communityCategory]?.label.toLowerCase() ?? ''
      : '';
    return (
      post.title.toLowerCase().includes(clean) ||
      post.content.toLowerCase().includes(clean) ||
      post.authorUsername.toLowerCase().includes(clean) ||
      post.communityName.toLowerCase().includes(slugQuery) ||
      post.communityUsername.toLowerCase().includes(slugQuery) ||
      (post.channelName ?? '').toLowerCase().includes(clean) ||
      catLabel.includes(clean) ||
      post.tags.some((t) => t.toLowerCase().includes(clean))
    );
  }, []);

  const communityPostMatchesTopic = useCallback((post: CommunityPost, topic: string) => {
    if (!topic) return true;
    const cat = post.communityCategory ? COMMUNITY_CATEGORY_MAP[post.communityCategory] : undefined;
    if (cat && (cat.label === topic || cat.relatedInterests.includes(topic))) return true;
    return post.tags.some((t) => t.toLowerCase() === topic.toLowerCase());
  }, []);

  type MergedFeedItem =
    | { kind: 'global'; createdAtMs: number; post: FeedPost }
    | { kind: 'community'; createdAtMs: number; post: CommunityPost };

  const visibleHomeItems = useMemo<MergedFeedItem[]>(() => {
    const globals: MergedFeedItem[] = posts
      .filter((post) => {
        if (blockedUids[post.authorId]) return false;
        if (selectedTopic && post.topic !== selectedTopic) return false;
        return matchesSearch(post, normalizedQuery);
      })
      .map((post) => ({
        kind: 'global',
        createdAtMs: post.createdAt ? post.createdAt.toMillis() : Date.now(),
        post,
      }));

    const shared: MergedFeedItem[] = communityFeedPosts
      .filter((post) => {
        if (blockedUids[post.authorId]) return false;
        if (selectedTopic && !communityPostMatchesTopic(post, selectedTopic)) return false;
        return matchesCommunitySearch(post, normalizedQuery);
      })
      .map((post) => ({
        kind: 'community',
        createdAtMs: Date.parse(post.createdAt) || 0,
        post,
      }));

    return [...globals, ...shared].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [
    posts,
    communityFeedPosts,
    blockedUids,
    selectedTopic,
    normalizedQuery,
    matchesSearch,
    matchesCommunitySearch,
    communityPostMatchesTopic,
  ]);

  const discoverItems = useMemo<MergedFeedItem[]>(() => {
    const interests = profile?.interests ?? [];
    const globals: MergedFeedItem[] = posts
      .filter((p) => {
        if (blockedUids[p.authorId]) return false;
        if (p.topic === '' || !interests.includes(p.topic)) return false;
        if (selectedTopic && p.topic !== selectedTopic) return false;
        return matchesSearch(p, normalizedQuery);
      })
      .map((post) => ({
        kind: 'global',
        createdAtMs: post.createdAt ? post.createdAt.toMillis() : Date.now(),
        post,
      }));

    const shared: MergedFeedItem[] = communityFeedPosts
      .filter((p) => {
        if (blockedUids[p.authorId]) return false;
        const cat = p.communityCategory ? COMMUNITY_CATEGORY_MAP[p.communityCategory] : undefined;
        const matchesInterest =
          Boolean(cat && cat.relatedInterests.some((ri) => interests.includes(ri as any))) ||
          p.tags.some((t) => interests.some((i) => i.toLowerCase() === t.toLowerCase()));
        if (!matchesInterest) return false;
        if (selectedTopic && !communityPostMatchesTopic(p, selectedTopic)) return false;
        return matchesCommunitySearch(p, normalizedQuery);
      })
      .map((post) => ({
        kind: 'community',
        createdAtMs: Date.parse(post.createdAt) || 0,
        post,
      }));

    return [...globals, ...shared].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [
    posts,
    communityFeedPosts,
    blockedUids,
    profile?.interests,
    selectedTopic,
    normalizedQuery,
    matchesSearch,
    matchesCommunitySearch,
    communityPostMatchesTopic,
  ]);

  const visibleSavedEntries = useMemo(() => {
    if (!normalizedQuery) return savedEntries;
    return savedEntries.filter((entry) => {
      if (!entry.post) return false;
      return matchesSearch(entry.post, normalizedQuery);
    });
  }, [savedEntries, normalizedQuery, matchesSearch]);

  const openQuestionsCount = useMemo(
    () => posts.filter((p) => p.type === 'question' && !p.acceptedCommentId).length,
    [posts],
  );

  if (!user || !profile || !privateAccount) {
    return null;
  }

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const openComposer = (initialType: ComposerPostType, openDrafts = false) => {
    setEditingPost(null);
    setComposerInitialType(initialType);
    setComposerInitialTab(openDrafts ? 'drafts' : 'write');
    setComposerOpen(true);
  };

  const openEditComposer = (post: FeedPost) => {
    setEditingPost(post);
    setComposerInitialTab('write');
    setComposerOpen(true);
  };

  const handleComposeShortcut = () => {
    openComposer('general', false);
  };

  const handleSelectTopicFromRail = (topic: string) => {
    setSelectedTopic((prev) => (prev === topic ? '' : topic));
    if (activeSection !== 'home' && activeSection !== 'discover') {
      setActiveSection('home');
    }
  };

  const handleSelectTag = (tag: string) => {
    setSearchQuery(`#${tag}`);
    if (activeSection !== 'home' && activeSection !== 'discover') {
      setActiveSection('home');
    }
  };

  const handlePostCreated = (created: FeedPost) => {
    const matchesCurrentFilter =
      feedFilter === 'all' ||
      (feedFilter === 'questions' && created.type === 'question') ||
      (feedFilter === 'polls' && (created.type === 'poll' || created.poll !== null)) ||
      (feedFilter === 'resources' && created.type === 'resource') ||
      (feedFilter === 'discussions' && (created.type === 'general' || created.type === 'study'));

    if (matchesCurrentFilter) {
      setPosts((prev) => [created, ...prev]);
    } else {
      setFeedFilter('all');
    }
    setActiveSection('home');
    setToastMessage('Your post has been published.');
  };

  const handlePostUpdated = (postId: string, changes: Partial<FeedPost>) => {
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...changes } : p)));
    setSavedEntries((prev) =>
      prev.map((entry) =>
        entry.postId === postId && entry.post
          ? { ...entry, post: { ...entry.post, ...changes } }
          : entry,
      ),
    );
  };

  const handlePostDeleted = (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    setSavedEntries((prev) =>
      prev.map((entry) => (entry.postId === postId ? { ...entry, post: null } : entry)),
    );
  };

  const handleToggleReaction = async (postId: string) => {
    const wasReacted = Boolean(reactedIds[postId]);
    const optimisticDelta = wasReacted ? -1 : 1;

    setReactedIds((prev) => ({ ...prev, [postId]: !wasReacted }));
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, reactionCount: Math.max(0, p.reactionCount + optimisticDelta) }
          : p,
      ),
    );
    setSavedEntries((prev) =>
      prev.map((e) =>
        e.postId === postId && e.post
          ? {
              ...e,
              post: {
                ...e.post,
                reactionCount: Math.max(0, e.post.reactionCount + optimisticDelta),
              },
            }
          : e,
      ),
    );

    try {
      const result = await togglePostReaction(postId, user.uid);
      setReactedIds((prev) => ({ ...prev, [postId]: result.reacted }));
      handlePostUpdated(postId, { reactionCount: result.reactionCount });
    } catch (error) {
      setReactedIds((prev) => ({ ...prev, [postId]: wasReacted }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, reactionCount: Math.max(0, p.reactionCount - optimisticDelta) }
            : p,
        ),
      );
      setSavedEntries((prev) =>
        prev.map((e) =>
          e.postId === postId && e.post
            ? {
                ...e,
                post: {
                  ...e.post,
                  reactionCount: Math.max(0, e.post.reactionCount - optimisticDelta),
                },
              }
            : e,
        ),
      );
      throw error;
    }
  };

  const handleToggleSave = async (postId: string) => {
    const currentlySaved = Boolean(savedIds[postId]);
    setSavedIds((prev) => ({ ...prev, [postId]: !currentlySaved }));

    try {
      const nextSaved = await toggleSavePost(user.uid, postId, currentlySaved);
      setSavedIds((prev) => ({ ...prev, [postId]: nextSaved }));
      if (!nextSaved) {
        setSavedEntries((prev) => prev.filter((e) => e.postId !== postId));
        if (openedSavedPostId === postId) setOpenedSavedPostId(null);
      }
    } catch (error) {
      setSavedIds((prev) => ({ ...prev, [postId]: currentlySaved }));
      throw error;
    }
  };

  const handleVotePoll = async (postId: string, optionIds: string[]) => {
    const { poll, votedOptionIds } = await voteOnPoll(postId, user.uid, optionIds);
    setPollVotesByPost((prev) => ({ ...prev, [postId]: votedOptionIds }));
    handlePostUpdated(postId, { poll });
  };

  const replaceCommunityFeedPost = (updated: CommunityPost) => {
    setCommunityFeedPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleToggleCommunityReact = async (communityId: string, postId: string) => {
    const { post: updated } = await toggleCommunityPostReactionApi(communityId, postId);
    replaceCommunityFeedPost(updated);
  };

  const handleToggleCommunitySave = async (communityId: string, postId: string) => {
    const { post: updated } = await toggleCommunityPostSaveApi(communityId, postId);
    replaceCommunityFeedPost(updated);
  };

  const handleVoteCommunityPoll = async (
    communityId: string,
    postId: string,
    optionIds: string[],
  ) => {
    const { post: updated } = await voteCommunityPollApi(communityId, postId, optionIds);
    replaceCommunityFeedPost(updated);
  };

  const handleToggleCommunityPin = async (communityId: string, postId: string) => {
    const { post: updated } = await togglePinCommunityPostApi(communityId, postId);
    replaceCommunityFeedPost(updated);
    setToastMessage(updated.isPinned ? 'Post pinned in community.' : 'Post unpinned.');
  };

  const handleDeleteCommunityPost = async (communityId: string, postId: string) => {
    await deleteCommunityPostApi(communityId, postId);
    setCommunityFeedPosts((prev) => prev.filter((p) => p.id !== postId));
    setToastMessage('Community post deleted.');
  };

  const handleReportPost = (post: FeedPost) => {
    setReportTarget({
      targetType: 'post',
      targetId: post.id,
      postId: post.id,
      authorUsername: post.authorUsername,
      excerpt: post.content,
    });
  };

  const handleReportComment = (comment: FeedComment) => {
    setReportTarget({
      targetType: 'comment',
      targetId: comment.id,
      postId: comment.postId,
      authorUsername: comment.authorUsername,
      excerpt: comment.content,
    });
  };

  const toggleJoinCommunity = (id: string) => {
    setJoinedCommunities((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      if (uid) {
        const nextIds = Object.entries(next)
          .filter(([, joined]) => joined)
          .map(([cid]) => cid);
        void syncJoinedCommunities(uid, nextIds);
      }
      return next;
    });
  };

  const joinedCommunityIdsList = Object.entries(joinedCommunities)
    .filter(([, joined]) => joined)
    .map(([cid]) => cid);

  const savedCount = Object.values(savedIds).filter(Boolean).length;
  const openedSavedPost =
    savedEntries.find((e) => e.postId === openedSavedPostId)?.post ??
    (deepLinkedPost
      ? posts.find((p) => p.id === deepLinkedPost.id) ?? deepLinkedPost
      : null);

  const isFeedStyleView =
    activeSection === 'home' ||
    activeSection === 'discover' ||
    activeSection === 'saved';

  const isRefreshing = activeSection === 'saved' ? savedLoading : feedLoading;
  const handleTopRefresh = () => {
    if (activeSection === 'saved') {
      void loadSaved();
    } else {
      void loadFeed(feedFilter);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] dark:bg-[#090D16] dark:text-slate-100 lg:flex">
      {/* Navigation Sidebar (Desktop) + Drawer & Bottom Bar (Mobile) */}
      <DashboardSidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        onComposePost={handleComposeShortcut}
        savedCount={savedCount}
        profile={profile}
        onLogout={handleLogout}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={toggleSidebarCollapsed}
        mobileDrawerOpen={mobileDrawerOpen}
        onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
        onOpenFeedback={() => setFeedbackOpen(true)}
      />

      {/* Workspace wrapper */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Bar (56px) — user PFP in top-left */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/90 bg-white/95 px-3 backdrop-blur-sm dark:border-slate-800 dark:bg-[#0D1321]/95 lg:hidden">
          <div className="flex items-center gap-1.5">
            <UserAccountMenu
              profile={profile}
              compact
              placement="bottom"
              align="left"
              onViewProfile={() => setActiveSection('profile')}
              onEditProfile={() => setActiveSection('edit-profile')}
              onOpenSettings={() => setActiveSection('settings')}
              onLogout={handleLogout}
            />
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 font-display text-lg font-extrabold tracking-[-0.03em] text-slate-950 dark:text-slate-50"
            >
              <span>
                vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
              </span>
              <BetaTag size="xs" />
            </Link>
          </div>

          <div className="flex items-center gap-1.5">
            <NotificationBellButton />
            <ThemeToggle variant="icon" />
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Desktop Workspace Top Bar (56px, clean 3-zone contract) */}
        <header className="sticky top-0 z-20 hidden h-14 items-center justify-between gap-6 border-b border-slate-200/80 bg-[#F8FAFC]/90 px-8 backdrop-blur-md dark:border-slate-800/90 dark:bg-[#090D16]/90 lg:flex">
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
          >
            <button
              type="button"
              onClick={() => setActiveSection('home')}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              Workspace
            </button>
            <ChevronRight className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />
            <span className="text-slate-900 dark:text-slate-100 font-semibold">
              {SECTION_LABELS[activeSection]}
            </span>
          </nav>

          {/* Search input on feed views */}
          <div className="flex-1 max-w-md">
            {isFeedStyleView && (
              <div ref={searchBoxRef} className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onKeyDown={searchSuggestions.handleKeyDown}
                  placeholder={
                    activeSection === 'saved'
                      ? 'Filter saved posts...'
                      : 'Search posts, @usernames, or topics...'
                  }
                  aria-label="Search posts, usernames, or topics"
                  aria-expanded={searchOpen && Boolean(searchQuery.trim())}
                  aria-autocomplete="list"
                  className="block h-9 w-full rounded-lg border border-slate-200/90 bg-white pr-8 pl-8.5 text-xs text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-cobalt-600 focus:outline-none dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-700 dark:focus:border-cobalt-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchOpen(false);
                    }}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <SearchSuggestionsCard
                  open={searchOpen}
                  query={searchQuery}
                  users={searchSuggestions.users}
                  loadingUsers={searchSuggestions.loadingUsers}
                  matchingPosts={searchSuggestions.matchingPosts}
                  matchingTopics={searchSuggestions.matchingTopics}
                  matchingCommunities={searchSuggestions.matchingCommunities}
                  flatItems={searchSuggestions.flatItems}
                  activeIndex={searchSuggestions.activeIndex}
                  onHoverIndex={searchSuggestions.setActiveIndex}
                  onActivate={searchSuggestions.activateItem}
                />
              </div>
            )}
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-2 shrink-0">
            {isFeedStyleView && (
              <button
                type="button"
                onClick={handleTopRefresh}
                disabled={isRefreshing}
                aria-label="Refresh posts"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedbackOpen(true)}
              aria-label="Send beta feedback"
              title="Send beta feedback"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-cobalt-300 hover:bg-cobalt-50/60 hover:text-cobalt-700 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-cobalt-500/40 dark:hover:bg-cobalt-500/10 dark:hover:text-cobalt-300 whitespace-nowrap"
            >
              <MessageSquarePlus className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
              <span className="hidden xl:inline">Beta feedback</span>
            </button>
            <NotificationBellButton />
            <ThemeToggle variant="icon" />
          </div>
        </header>

        {/* Main Content + Right Rail */}
        <main className="mx-auto flex w-full max-w-[1160px] flex-1 items-start gap-7 px-4 pt-5 pb-24 sm:px-6 lg:px-8 lg:py-7">
          <div className="min-w-0 flex-1">
            {/* HOME — Live Firestore Social Feed */}
            {activeSection === 'home' && (
              <div className="space-y-5">
                {/* Heading row */}
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-cobalt-700 dark:text-cobalt-400">
                      Student feed
                    </p>
                    <h1 className="mt-0.5 font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
                      Welcome back, @{profile.username}
                    </h1>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadFeed(feedFilter)}
                    disabled={feedLoading}
                    aria-label="Refresh feed"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden shrink-0"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${feedLoading ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>

                {/* Flat single-elevation overview strip (hairline divided) */}
                <div className="grid grid-cols-2 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:divide-slate-800/80 dark:border-slate-800 dark:bg-[#0D1321] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <button
                    type="button"
                    onClick={() => {
                      setFeedFilter('all');
                      setSelectedTopic('');
                    }}
                    className="px-4 py-3 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Loaded posts
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-950 dark:text-slate-50">
                      {feedLoading ? '—' : posts.length}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedFilter('questions')}
                    className="border-l border-slate-100 px-4 py-3 text-left transition-colors hover:bg-slate-50/80 dark:border-slate-800/80 dark:hover:bg-slate-800/40 sm:border-l-0"
                  >
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Open questions
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-950 dark:text-slate-50">
                      {feedLoading ? '—' : openQuestionsCount}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSection('saved')}
                    className="px-4 py-3 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Saved posts
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-950 dark:text-slate-50">
                      {savedCount}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSection('discover')}
                    className="border-l border-slate-100 px-4 py-3 text-left transition-colors hover:bg-slate-50/80 dark:border-slate-800/80 dark:hover:bg-slate-800/40 sm:border-l-0"
                  >
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Your topics
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-950 dark:text-slate-50">
                      {profile.interests.length}
                    </p>
                  </button>
                </div>

                {/* Publish / Edit Confirmation Toast */}
                {toastMessage && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
                  >
                    <span className="inline-flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      {toastMessage}
                    </span>
                    <button
                      type="button"
                      onClick={() => setToastMessage(null)}
                      aria-label="Dismiss notification"
                      className="text-emerald-700 hover:text-emerald-950 dark:text-emerald-300 dark:hover:text-emerald-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Upgraded Post Composer Entry Bar */}
                <PostComposer
                  profile={profile}
                  draftCount={drafts.length}
                  onOpenComposer={openComposer}
                />

                {/* Feed Filter Tabs + active topic indicator */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div
                      role="tablist"
                      aria-label="Filter feed"
                      className="inline-flex max-w-full overflow-x-auto rounded-lg border border-slate-200/80 bg-slate-100/90 p-1 dark:border-slate-800 dark:bg-slate-900"
                    >
                      {(
                        [
                          { id: 'all', label: 'All Posts' },
                          { id: 'discussions', label: 'General Posts' },
                          { id: 'questions', label: 'Questions' },
                          { id: 'polls', label: 'Polls' },
                          { id: 'resources', label: 'Resources' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={feedFilter === tab.id}
                          onClick={() => setFeedFilter(tab.id)}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            feedFilter === tab.id
                              ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {selectedTopic && (
                      <button
                        type="button"
                        onClick={() => setSelectedTopic('')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-cobalt-200 bg-cobalt-50 px-2.5 py-1.5 text-xs font-medium text-cobalt-700 hover:bg-cobalt-100 dark:border-cobalt-500/30 dark:bg-cobalt-600/15 dark:text-cobalt-300"
                      >
                        <span>Topic: {selectedTopic}</span>
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  {!feedLoading && (
                    <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {discoverItems.length} {discoverItems.length === 1 ? 'post' : 'posts'}
                    </span>
                  )}
                </div>

                {usedFallbackFilter && feedFilter !== 'all' && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Showing filtered recent posts. Add the composite Firestore index on{' '}
                    <span className="font-mono text-[11px]">posts (type, createdAt)</span> for
                    server-side filter pagination.
                  </p>
                )}

                {feedError && (
                  <div
                    role="alert"
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                      <p className="text-xs leading-relaxed">{feedError}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadFeed(feedFilter)}
                      className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-950 dark:text-rose-200 dark:hover:bg-rose-900/60 self-start sm:self-auto shrink-0"
                    >
                      Try again
                    </button>
                  </div>
                )}

                {feedLoading ? (
                  <FeedSkeleton />
                ) : visibleHomeItems.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/90 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-[#0D1321]">
                    <h2 className="font-display text-base font-semibold text-slate-950 dark:text-slate-50">
                      {normalizedQuery || selectedTopic
                        ? 'No matching posts found'
                        : feedFilter === 'questions'
                          ? 'No questions posted yet'
                          : feedFilter === 'discussions'
                            ? 'No discussions posted yet'
                            : 'Be the first to start a conversation'}
                    </h2>
                    <p className="mx-auto mt-1.5 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                      {normalizedQuery || selectedTopic
                        ? 'Try clearing your search query or topic filter to see more posts.'
                        : feedFilter === 'all'
                          ? 'Share a question, study note, or general thought using the composer above.'
                          : 'Nothing matches this filter right now. Switch to All Posts or publish one above.'}
                    </p>
                    {(feedFilter !== 'all' || normalizedQuery || selectedTopic) && (
                      <button
                        type="button"
                        onClick={() => {
                          setFeedFilter('all');
                          setSearchQuery('');
                          setSelectedTopic('');
                        }}
                        className="mt-4 inline-flex min-h-[38px] items-center rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-medium text-white hover:bg-cobalt-700"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="space-y-4">
                      {visibleHomeItems.map((item) =>
                        item.kind === 'global' ? (
                          <PostCard
                            key={`g-${item.post.id}`}
                            post={item.post}
                            currentProfile={profile}
                            reacted={Boolean(reactedIds[item.post.id])}
                            saved={Boolean(savedIds[item.post.id])}
                            votedOptionIds={pollVotesByPost[item.post.id] ?? []}
                            onToggleReaction={handleToggleReaction}
                            onToggleSave={handleToggleSave}
                            onVotePoll={handleVotePoll}
                            onEditPost={openEditComposer}
                            onPostUpdated={handlePostUpdated}
                            onPostDeleted={handlePostDeleted}
                            onReportPost={handleReportPost}
                            onReportComment={handleReportComment}
                            onSelectTag={handleSelectTag}
                          />
                        ) : (
                          <CommunityPostCard
                            key={`c-${item.post.communityId}-${item.post.id}`}
                            post={item.post}
                            viewerProfile={profile}
                            viewerRole={item.post.viewerCommunityRole ?? null}
                            viewerIsApproved={item.post.viewerIsApprovedMember === true}
                            viewerPostingRestricted={item.post.viewerPostingRestricted}
                            blockedUids={blockedUidSet}
                            showCommunitySource
                            onToggleReact={(pid) =>
                              handleToggleCommunityReact(item.post.communityId, pid)
                            }
                            onToggleSave={(pid) =>
                              handleToggleCommunitySave(item.post.communityId, pid)
                            }
                            onVotePoll={(pid, opts) =>
                              handleVoteCommunityPoll(item.post.communityId, pid, opts)
                            }
                            onTogglePin={(pid) =>
                              handleToggleCommunityPin(item.post.communityId, pid)
                            }
                            onDeletePost={(pid) =>
                              handleDeleteCommunityPost(item.post.communityId, pid)
                            }
                            onPostChange={replaceCommunityFeedPost}
                            onReport={setCommunityReportTarget}
                          />
                        ),
                      )}
                    </div>

                    {hasMore && (
                      <div className="flex justify-center pt-2">
                        <button
                          type="button"
                          onClick={() => void loadMorePosts()}
                          disabled={loadingMore}
                          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2 text-xs font-medium text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800"
                        >
                          {loadingMore ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Loading more...
                            </>
                          ) : (
                            'Load more posts'
                          )}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* DISCOVER — Live posts matching student interests */}
            {activeSection === 'discover' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-cobalt-700 dark:text-cobalt-400">
                      Discover
                    </p>
                    <h1 className="mt-0.5 font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
                      Posts matching your interests
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      {profile.interests.join(' · ')}
                    </p>
                  </div>
                  {selectedTopic && (
                    <button
                      type="button"
                      onClick={() => setSelectedTopic('')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-cobalt-200 bg-cobalt-50 px-2.5 py-1.5 text-xs font-medium text-cobalt-700 hover:bg-cobalt-100 dark:border-cobalt-500/30 dark:bg-cobalt-600/15 dark:text-cobalt-300"
                    >
                      <span>Topic: {selectedTopic}</span>
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {feedLoading ? (
                  <FeedSkeleton />
                ) : discoverItems.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/90 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-[#0D1321]">
                    <h2 className="font-display text-base font-semibold text-slate-950 dark:text-slate-50">
                      No posts tagged with your topics yet
                    </h2>
                    <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                      Tag a post with one of your interests on the Home feed, or update your
                      interests in your profile.
                    </p>
                    <div className="mt-5 flex justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setActiveSection('home')}
                        className="rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-medium text-white hover:bg-cobalt-700"
                      >
                        Go to Home feed
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSection('edit-profile')}
                        className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Edit interests
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {discoverItems.map((item) =>
                      item.kind === 'global' ? (
                        <PostCard
                          key={`g-${item.post.id}`}
                          post={item.post}
                          currentProfile={profile}
                          reacted={Boolean(reactedIds[item.post.id])}
                          saved={Boolean(savedIds[item.post.id])}
                          votedOptionIds={pollVotesByPost[item.post.id] ?? []}
                          onToggleReaction={handleToggleReaction}
                          onToggleSave={handleToggleSave}
                          onVotePoll={handleVotePoll}
                          onEditPost={openEditComposer}
                          onPostUpdated={handlePostUpdated}
                          onPostDeleted={handlePostDeleted}
                          onReportPost={handleReportPost}
                          onReportComment={handleReportComment}
                          onSelectTag={handleSelectTag}
                        />
                      ) : (
                        <CommunityPostCard
                          key={`c-${item.post.communityId}-${item.post.id}`}
                          post={item.post}
                          viewerProfile={profile}
                          viewerRole={item.post.viewerCommunityRole ?? null}
                          viewerIsApproved={item.post.viewerIsApprovedMember === true}
                          viewerPostingRestricted={item.post.viewerPostingRestricted}
                          blockedUids={blockedUidSet}
                          showCommunitySource
                          onToggleReact={(pid) =>
                            handleToggleCommunityReact(item.post.communityId, pid)
                          }
                          onToggleSave={(pid) =>
                            handleToggleCommunitySave(item.post.communityId, pid)
                          }
                          onVotePoll={(pid, opts) =>
                            handleVoteCommunityPoll(item.post.communityId, pid, opts)
                          }
                          onTogglePin={(pid) =>
                            handleToggleCommunityPin(item.post.communityId, pid)
                          }
                          onDeletePost={(pid) =>
                            handleDeleteCommunityPost(item.post.communityId, pid)
                          }
                          onPostChange={replaceCommunityFeedPost}
                          onReport={setCommunityReportTarget}
                        />
                      ),
                    )}
                  </div>
                )}
              </div>
            )}

            {/* COMMUNITIES (Live V1) */}
            {activeSection === 'communities' && (
              <CommunitiesDirectoryView profile={profile} onToast={setToastMessage} />
            )}

            {/* STUDY GROUPS (Live v1 — 2h max) */}
            {activeSection === 'study-groups' && <StudyGroupsLobby profile={profile} />}

            {/* EVENTS (Demonstration preview — future stage) */}
            {activeSection === 'events' && (
              <div className="space-y-5">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
                  <div>
                    <p className="text-xs font-medium text-cobalt-700 dark:text-cobalt-400">
                      Community events
                    </p>
                    <h1 className="mt-0.5 font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
                      Upcoming sample events
                    </h1>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Illustrative sample events — not live scheduled dates
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {SAMPLE_EVENTS.map((evt) => (
                    <article
                      key={evt.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1321] dark:hover:border-slate-700"
                    >
                      <div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-medium text-cobalt-700 dark:text-cobalt-400">
                            {evt.category}
                          </span>{' '}
                          · Sample
                        </p>
                        <h2 className="mt-2 font-display text-base font-semibold text-slate-950 dark:text-slate-50">
                          {evt.title}
                        </h2>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {evt.summary}
                        </p>
                      </div>
                      <div className="mt-5 space-y-2 border-t border-slate-100 pt-3.5 text-xs text-slate-600 dark:border-slate-800/80 dark:text-slate-400">
                        <p className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                          {evt.dateLabel}
                        </p>
                        <p className="flex items-center gap-1.5 font-mono tabular-nums">
                          <Users className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                          {evt.participants}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setModalContext({
                              title: evt.title,
                              category: 'Illustrative sample event',
                              description: `${evt.summary} (${evt.dateLabel}, ${evt.timeLabel}).`,
                              primaryNote:
                                'Event RSVPs will open when live community events launch.',
                            })
                          }
                          className="inline-flex items-center gap-1 pt-1 font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
                        >
                          View details
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            )}

            {/* SAVED — Strictly private Firestore bookmarks */}
            {activeSection === 'saved' && (
              <div className="space-y-5">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-cobalt-700 dark:text-cobalt-400">
                      Saved · Private
                    </p>
                    <h1 className="mt-0.5 font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
                      Bookmarked posts
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      Only visible to your account. Open any saved post to read answers or reply.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadSaved()}
                    disabled={savedLoading}
                    aria-label="Refresh saved posts"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden shrink-0"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${savedLoading ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>

                {savedError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <p>{savedError}</p>
                  </div>
                )}

                {savedLoading ? (
                  <FeedSkeleton />
                ) : visibleSavedEntries.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/90 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-[#0D1321]">
                    <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
                      <Bookmark className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 font-display text-base font-semibold text-slate-950 dark:text-slate-50">
                      {normalizedQuery ? 'No saved posts match your search' : 'No saved posts yet'}
                    </h2>
                    <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                      {normalizedQuery ? (
                        'Try a different keyword or clear the search filter.'
                      ) : (
                        <>
                          Click{' '}
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            Save
                          </span>{' '}
                          on any post in the feed to bookmark it privately for later revision.
                        </>
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        normalizedQuery ? setSearchQuery('') : setActiveSection('home')
                      }
                      className="mt-5 inline-flex min-h-[40px] items-center rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-cobalt-700"
                    >
                      {normalizedQuery ? 'Clear search' : 'Browse feed'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {visibleSavedEntries.map((entry) => {
                      if (!entry.post) {
                        return (
                          <div
                            key={entry.postId}
                            className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-400"
                          >
                            <p>This saved post was removed by its author.</p>
                            <button
                              type="button"
                              onClick={() => void handleToggleSave(entry.postId)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Remove
                            </button>
                          </div>
                        );
                      }

                      const savedPost = entry.post;
                      return (
                        <article
                          key={entry.postId}
                          className="rounded-2xl border border-slate-200/90 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1321] dark:hover:border-slate-700"
                        >
                          <div className="flex items-start gap-3">
                            <SavedPostAuthorAvatar
                              post={savedPost}
                              currentUid={profile.uid}
                              currentProfile={profile}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400">
                                <SavedPostAuthorName
                                  post={savedPost}
                                  currentUid={profile.uid}
                                  currentProfile={profile}
                                />
                                <span aria-hidden="true">·</span>
                                <span>{getPostTypeLabel(savedPost.type)}</span>
                                {savedPost.topic && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{savedPost.topic}</span>
                                  </>
                                )}
                                <span aria-hidden="true">·</span>
                                <span>Saved {formatRelativeTime(entry.savedAt)}</span>
                              </div>

                              {savedPost.title && (
                                <h3 className="mt-1.5 font-display text-sm font-bold text-slate-950 dark:text-slate-50">
                                  {savedPost.title}
                                </h3>
                              )}
                              <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                                {savedPost.content}
                              </p>

                              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800/80">
                                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {savedPost.reactionCount} helpful · {savedPost.commentCount}{' '}
                                  {savedPost.type === 'question' ? 'answers' : 'comments'}
                                </span>

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleSave(savedPost.id)}
                                    className="rounded-lg px-2.5 py-1.5 font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                                  >
                                    Remove
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setOpenedSavedPostId(savedPost.id)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-cobalt-600 px-3 py-1.5 font-medium text-white hover:bg-cobalt-700"
                                  >
                                    Open post
                                    <ArrowRight className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* VIEW PROFILE */}
            {activeSection === 'profile' && (
              <ProfileView
                profile={profile}
                privateAccount={privateAccount}
                ownerJoinedCommunityIds={joinedCommunityIdsList}
                onToggleJoinCommunity={toggleJoinCommunity}
                onBrowseCommunities={() => setActiveSection('communities')}
                onEditClick={() => setActiveSection('edit-profile')}
                onProfileMutated={async () => {
                  await refreshProfile();
                }}
              />
            )}

            {/* EDIT PROFILE */}
            {activeSection === 'edit-profile' && (
              <EditProfileView
                uid={user.uid}
                profile={profile}
                privateAccount={privateAccount}
                onSaved={async () => {
                  await refreshProfile();
                }}
                onCancel={() => setActiveSection('profile')}
              />
            )}

            {/* SETTINGS */}
            {activeSection === 'settings' && (
              <SettingsView
                uid={user.uid}
                email={user.email ?? ''}
                emailVerified={emailVerified}
                privateAccount={privateAccount}
                onRefresh={async () => {
                  await refreshProfile();
                }}
                onSendPasswordReset={sendPasswordReset}
                onLogout={handleLogout}
              />
            )}
          </div>

          {/* Right Sidebar on feed-style desktop views */}
          {isFeedStyleView && (
            <DashboardRightRail
              userInterests={profile.interests}
              elapsedSeconds={elapsedSeconds}
              joinedCommunityIds={joinedCommunities}
              onToggleJoinCommunity={toggleJoinCommunity}
              onNavigateSection={setActiveSection}
              onSelectTopicFilter={handleSelectTopicFromRail}
              onOpenModal={setModalContext}
            />
          )}
        </main>
      </div>

      {/* Upgraded Post Composer & Drafts Modal */}
      <PostComposerModal
        open={composerOpen}
        profile={profile}
        initialType={composerInitialType}
        initialTab={composerInitialTab}
        editingPost={editingPost}
        drafts={drafts}
        draftsLoading={draftsLoading}
        onDraftsChanged={setDrafts}
        onRefreshDrafts={loadDrafts}
        onClose={() => {
          setComposerOpen(false);
          setEditingPost(null);
        }}
        onPostCreated={handlePostCreated}
        onPostUpdated={(postId, changes) => {
          handlePostUpdated(postId, changes);
          setToastMessage('Post changes saved.');
        }}
      />

      {/* Focused Saved Post Reader */}
      <SavedPostModal
        post={openedSavedPost}
        currentProfile={profile}
        reacted={openedSavedPost ? Boolean(reactedIds[openedSavedPost.id]) : false}
        saved={openedSavedPost ? Boolean(savedIds[openedSavedPost.id]) : false}
        votedOptionIds={openedSavedPost ? pollVotesByPost[openedSavedPost.id] ?? [] : []}
        onClose={() => {
          setOpenedSavedPostId(null);
          if (deepLinkedPost) {
            setDeepLinkedPost(null);
            const params = new URLSearchParams(location.search);
            if (params.has('post')) {
              params.delete('post');
              const nextSearch = params.toString();
              navigate(
                { pathname: location.pathname, search: nextSearch ? `?${nextSearch}` : '' },
                { replace: true },
              );
            }
          }
        }}
        onToggleReaction={handleToggleReaction}
        onToggleSave={handleToggleSave}
        onVotePoll={handleVotePoll}
        onEditPost={openEditComposer}
        onPostUpdated={handlePostUpdated}
        onPostDeleted={handlePostDeleted}
        onReportPost={handleReportPost}
        onReportComment={handleReportComment}
      />

      {/* Private Safety Report Dialog */}
      <ReportModal
        target={reportTarget}
        reporterUid={user.uid}
        onClose={() => setReportTarget(null)}
        onSubmitted={() =>
          setToastMessage('Report submitted. Next report available in 5:00.')
        }
      />

      {/* Community Post Safety Report Dialog (for cross-posted community cards) */}
      <CommunityReportModal
        target={communityReportTarget}
        profile={profile}
        onClose={() => setCommunityReportTarget(null)}
        onSubmitted={() =>
          setToastMessage('Community report submitted. Next report available in 5:00.')
        }
      />

      {/* Info Modal for upcoming demo tabs */}
      <PreviewModal context={modalContext} onClose={() => setModalContext(null)} />

      {/* Beta Tester Feedback Dialog */}
      <BetaFeedbackModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        pagePath={`${location.pathname}${location.search}`}
        onSubmitted={() => setToastMessage('Thanks! Your beta feedback has been received.')}
      />
    </div>
  );
}
