import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  AlertCircle,
  Award,
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  Compass,
  Flag,
  GraduationCap,
  HelpCircle,
  Loader2,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Reply,
  Share2,
  ShieldCheck,
  Star,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { COMMUNITIES } from '../../data/mockData';
import { RoleBadge } from '../RoleBadge';
import {
  fetchSinglePost,
  fetchUserAnswers,
  fetchUserPostsPage,
  formatRelativeTime,
  getPostTypeLabel,
  togglePostReaction,
  toggleSavePost,
  voteOnPoll,
  type FeedComment,
  type FeedPost,
  type UserAnswerEntry,
} from '../../lib/feedService';
import {
  evaluateAchievements,
  getBioStyle,
  getProfileAccent,
  getRequiredThemeForBioStyle,
  getRequiredThemeForFrame,
  type ProfileActivityStats,
} from '../../lib/profileCosmetics';
import { primeProfileCache } from '../../lib/profileCache';
import {
  blockUser,
  checkIsFollowing,
  fetchExactFollowCounts,
  followUser,
  formatJoinDate,
  getDisplayTitle,
  pinPostToProfile,
  setFeaturedAchievement,
  unblockUser,
  unfollowUser,
  type PrivateAccountSettings,
  type StudentProfile,
} from '../../lib/profileService';
import { StudentAvatar } from '../StudentAvatar';
import { PostCard } from '../feed/PostCard';
import { PostComposerModal } from '../feed/PostComposerModal';
import { ReportModal, type ReportTarget } from '../feed/ReportModal';
import { SavedPostModal } from '../feed/SavedPostModal';
import { AchievementBadge } from '../badges/AchievementBadge';
import { BadgeCollection } from '../badges/BadgeCollection';
import { RarityIndicator } from '../badges/RarityPips';
import { useTheme } from '../../contexts/ThemeContext';
import { FollowListModal } from './FollowListModal';
import { ProfileBanner } from './ProfileBanner';
import { ProfileBannerAnimation } from './ProfileBannerAnimation';
import { ProfileShowcaseSection } from './ProfileShowcaseSection';

type ProfileTab =
  | 'overview'
  | 'posts'
  | 'questions'
  | 'answers'
  | 'communities'
  | 'achievements';

type StudentProfileViewProps = {
  profile: StudentProfile;
  viewerProfile: StudentProfile;
  /** Passed ONLY when viewing the owner's own profile */
  privateAccount?: PrivateAccountSettings | null;
  /** Live joined community IDs from dashboard for owner's immediate sync */
  ownerJoinedCommunityIds?: string[];
  onToggleJoinCommunity?: (communityId: string) => void;
  onBrowseCommunities?: () => void;
  initialBlockedByViewer?: boolean;
  onEditClick?: () => void;
  onProfileMutated?: () => Promise<void> | void;
  onBlockStateChanged?: (blockedUid: string, blocked: boolean) => void;
};

const PROFILE_TABS: { id: ProfileTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'posts', label: 'Posts' },
  { id: 'questions', label: 'Questions' },
  { id: 'answers', label: 'Answers' },
  { id: 'communities', label: 'Communities' },
  { id: 'achievements', label: 'Achievements' },
];

/**
 * Complete customizable Vynlo student profile experience.
 * Displays ONLY safe public student fields (never email, phone, school, or location).
 */
export function StudentProfileView({
  profile: initialProfile,
  viewerProfile,
  privateAccount = null,
  ownerJoinedCommunityIds,
  onToggleJoinCommunity,
  onBrowseCommunities,
  initialBlockedByViewer = false,
  onEditClick,
  onProfileMutated,
  onBlockStateChanged,
}: StudentProfileViewProps) {
  const [profile, setProfile] = useState<StudentProfile>(initialProfile);
  useEffect(() => {
    setProfile(initialProfile);
    primeProfileCache(initialProfile);
  }, [initialProfile]);

  const { resolveUserCosmetics, themeVisibility } = useTheme();
  const isOwner = profile.uid === viewerProfile.uid;
  const syncedCosmetics = resolveUserCosmetics(profile.uid, profile.username);
  const fallbackFrameReq = getRequiredThemeForFrame(profile.avatarFrame);
  const fallbackBioReq = getRequiredThemeForBioStyle(profile.bioStyle);
  const effectiveFrame =
    syncedCosmetics?.avatarFrame ??
    (!fallbackFrameReq || themeVisibility[fallbackFrameReq] === 'public'
      ? profile.avatarFrame
      : 'none');
  const effectiveBioStyleId =
    syncedCosmetics?.bioStyle ??
    (!fallbackBioReq || themeVisibility[fallbackBioReq] === 'public'
      ? profile.bioStyle
      : 'clean');
  const activeBannerAnimation = syncedCosmetics?.profileAnimation ?? 'none';

  const accent = getProfileAccent(profile.accentColor);
  const bioStyle = getBioStyle(effectiveBioStyleId);

  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [copiedShare, setCopiedShare] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Follow & block state (when viewing another student)
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [isBlocked, setIsBlocked] = useState(initialBlockedByViewer);
  const [blockLoading, setBlockLoading] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [confirmBlockOpen, setConfirmBlockOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const [followModalMode, setFollowModalMode] = useState<'followers' | 'following' | null>(null);

  // User posts (paginated)
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [postsCursor, setPostsCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [postsHasMore, setPostsHasMore] = useState(false);
  const [postsLoading, setPostsLoading] = useState(true);
  const [postsLoadingMore, setPostsLoadingMore] = useState(false);
  const [postsError, setPostsError] = useState<string | null>(null);
  const [reactedIds, setReactedIds] = useState<Record<string, boolean>>({});
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [pollVotesByPost, setPollVotesByPost] = useState<Record<string, string[]>>({});

  // Pinned post
  const [pinnedPost, setPinnedPost] = useState<FeedPost | null>(null);
  const [pinBusyId, setPinBusyId] = useState<string | null>(null);

  // Answers / comments across posts
  const [answers, setAnswers] = useState<UserAnswerEntry[]>([]);
  const [answersLoading, setAnswersLoading] = useState(false);
  const [answersLoaded, setAnswersLoaded] = useState(false);
  const [answersError, setAnswersError] = useState<string | null>(null);

  // Opening parent post from an answer row
  const [openedPost, setOpenedPost] = useState<FeedPost | null>(null);
  const [openingPostId, setOpeningPostId] = useState<string | null>(null);

  // Post editing & reporting
  const [editingPost, setEditingPost] = useState<FeedPost | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  // Achievement featuring busy state
  const [featuringId, setFeaturingId] = useState<string | null>(null);

  useEffect(() => {
    setIsBlocked(initialBlockedByViewer);
  }, [initialBlockedByViewer]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Close more menu on outside click
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [moreMenuOpen]);

  // Check follow status and reconcile exact follow counts (< 50)
  useEffect(() => {
    let cancelled = false;
    if (isOwner) {
      setIsFollowing(false);
    } else {
      void checkIsFollowing(viewerProfile.uid, profile.uid).then((res) => {
        if (!cancelled) setIsFollowing(res);
      });
    }

    void fetchExactFollowCounts(profile.uid).then((exact) => {
      if (cancelled) return;
      if (exact.followerCount === null && exact.followingCount === null) return;
      setProfile((prev) => {
        if (prev.uid !== profile.uid) return prev;
        const nextFollowers = exact.followerCount ?? prev.followerCount;
        const nextFollowing = exact.followingCount ?? prev.followingCount;
        if (
          nextFollowers === prev.followerCount &&
          nextFollowing === prev.followingCount
        ) {
          return prev;
        }
        return {
          ...prev,
          followerCount: nextFollowers,
          followingCount: nextFollowing,
        };
      });
    });

    return () => {
      cancelled = true;
    };
  }, [isOwner, viewerProfile.uid, profile.uid]);

  // Load initial page of posts for this profile
  const loadInitialPosts = useCallback(async () => {
    setPostsLoading(true);
    setPostsError(null);
    try {
      const page = await fetchUserPostsPage({
        authorUid: profile.uid,
        currentUid: viewerProfile.uid,
        pageSize: 10,
      });
      setPosts(page.posts);
      setPostsCursor(page.cursor);
      setPostsHasMore(page.hasMore);
      setReactedIds(page.reactedIds);
      setSavedIds(page.savedIds);
      setPollVotesByPost(page.pollVotesByPost);
    } catch {
      setPostsError('Could not load posts right now. Please try again.');
    } finally {
      setPostsLoading(false);
    }
  }, [profile.uid, viewerProfile.uid]);

  useEffect(() => {
    setActiveTab('overview');
    setAnswers([]);
    setAnswersLoaded(false);
    setAnswersError(null);
    void loadInitialPosts();
  }, [profile.uid, loadInitialPosts]);

  // Resolve pinned post (reuse already loaded post if present to avoid extra read)
  useEffect(() => {
    if (!profile.pinnedPostId) {
      setPinnedPost(null);
      return;
    }
    const existing = posts.find((p) => p.id === profile.pinnedPostId);
    if (existing) {
      setPinnedPost(existing);
      return;
    }
    let cancelled = false;
    void fetchSinglePost(profile.pinnedPostId, viewerProfile.uid)
      .then((res) => {
        if (cancelled) return;
        if (res.post && res.post.authorId === profile.uid) {
          setPinnedPost(res.post);
          setReactedIds((prev) => ({ ...prev, [res.post!.id]: res.reacted }));
          setSavedIds((prev) => ({ ...prev, [res.post!.id]: res.saved }));
          if (res.pollVotes.length > 0) {
            setPollVotesByPost((prev) => ({ ...prev, [res.post!.id]: res.pollVotes }));
          }
        } else {
          setPinnedPost(null);
        }
      })
      .catch(() => {
        if (!cancelled) setPinnedPost(null);
      });
    return () => {
      cancelled = true;
    };
  }, [profile.pinnedPostId, profile.uid, posts, viewerProfile.uid]);

  // Lazy-load user's answers when opening Answers, Achievements, or Overview activity
  const loadAnswers = useCallback(async () => {
    if (answersLoading) return;
    setAnswersLoading(true);
    setAnswersError(null);
    try {
      const list = await fetchUserAnswers(profile.uid, 20);
      setAnswers(list);
      setAnswersLoaded(true);
    } catch {
      setAnswersError('Could not load answers right now.');
    } finally {
      setAnswersLoading(false);
    }
  }, [profile.uid, answersLoading]);

  useEffect(() => {
    if (!answersLoaded && (activeTab === 'answers' || activeTab === 'achievements')) {
      void loadAnswers();
    }
  }, [activeTab, answersLoaded, loadAnswers]);

  const handleLoadMorePosts = async () => {
    if (!postsHasMore || postsLoadingMore || !postsCursor) return;
    setPostsLoadingMore(true);
    try {
      const page = await fetchUserPostsPage({
        authorUid: profile.uid,
        currentUid: viewerProfile.uid,
        pageSize: 10,
        cursor: postsCursor,
      });
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...page.posts.filter((p) => !seen.has(p.id))];
      });
      setPostsCursor(page.cursor);
      setPostsHasMore(page.hasMore);
      setReactedIds((prev) => ({ ...prev, ...page.reactedIds }));
      setSavedIds((prev) => ({ ...prev, ...page.savedIds }));
      setPollVotesByPost((prev) => ({ ...prev, ...page.pollVotesByPost }));
    } catch {
      setPostsError('Could not load more posts right now.');
    } finally {
      setPostsLoadingMore(false);
    }
  };

  // Joined communities (owner uses live dashboard state if provided, else Firestore profile)
  const effectiveCommunityIds = useMemo(() => {
    if (isOwner && ownerJoinedCommunityIds) return ownerJoinedCommunityIds;
    return profile.joinedCommunityIds;
  }, [isOwner, ownerJoinedCommunityIds, profile.joinedCommunityIds]);

  const joinedCommunityItems = useMemo(
    () => COMMUNITIES.filter((c) => effectiveCommunityIds.includes(c.id)),
    [effectiveCommunityIds],
  );

  // Questions derived from user's posts
  const userQuestions = useMemo(
    () => posts.filter((p) => p.type === 'question'),
    [posts],
  );

  // Evaluate earnable achievements from real Firestore activity
  const activityStats: ProfileActivityStats = useMemo(() => {
    const reactionsReceived = posts.reduce((sum, p) => sum + p.reactionCount, 0);
    const acceptedAnswerCount = answers.filter((a) => a.isAccepted).length;
    const resourcePostCount = posts.filter((p) => p.type === 'resource').length;

    const activeDayKeys = new Set<string>();
    let hasWinterTermActivity = false;

    const recordTimestamp = (ts: { toDate?: () => Date } | null | undefined) => {
      if (!ts || typeof ts.toDate !== 'function') return;
      const d = ts.toDate();
      if (Number.isNaN(d.getTime())) return;
      activeDayKeys.add(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
      const month = d.getMonth(); // 0=Jan, 1=Feb, 11=Dec
      if (month === 11 || month === 0 || month === 1) {
        hasWinterTermActivity = true;
      }
    };

    for (const p of posts) recordTimestamp(p.createdAt);
    for (const a of answers) recordTimestamp(a.comment.createdAt);

    const joinedDate =
      profile.createdAt && typeof profile.createdAt.toDate === 'function'
        ? profile.createdAt.toDate()
        : null;
    const joinedYear =
      joinedDate && !Number.isNaN(joinedDate.getTime()) ? joinedDate.getFullYear() : null;

    return {
      postCount: posts.length,
      questionCount: userQuestions.length,
      resourcePostCount,
      answerCount: answers.length,
      acceptedAnswerCount,
      reactionsReceived,
      followerCount: profile.followerCount,
      followingCount: profile.followingCount,
      joinedCommunitiesCount: joinedCommunityItems.length,
      hasBio: profile.bio.trim().length > 0,
      hasCustomMedia: Boolean(profile.avatarUrl || profile.bannerUrl),
      activeDaysCount: activeDayKeys.size,
      joinedYear,
      hasWinterTermActivity,
    };
  }, [
    posts,
    userQuestions.length,
    answers,
    profile.followerCount,
    profile.followingCount,
    joinedCommunityItems.length,
    profile.bio,
    profile.avatarUrl,
    profile.bannerUrl,
    profile.createdAt,
  ]);

  const achievements = useMemo(
    () => evaluateAchievements(activityStats),
    [activityStats],
  );

  const unlockedAchievements = useMemo(
    () => achievements.filter((a) => a.unlocked),
    [achievements],
  );

  const featuredAchievement = useMemo(() => {
    if (profile.featuredAchievementId) {
      const picked = achievements.find(
        (a) => a.id === profile.featuredAchievementId && a.unlocked,
      );
      if (picked) return picked;
    }
    return unlockedAchievements[unlockedAchievements.length - 1] ?? achievements[0];
  }, [profile.featuredAchievementId, achievements, unlockedAchievements]);

  // Display flags (grade level is private by default)
  const visibleGradeLevel = isOwner
    ? privateAccount?.showEducationOnProfile && privateAccount.educationLevel
      ? privateAccount.educationLevel
      : profile.publicGradeLevel
    : profile.publicGradeLevel;

  const shouldShowInterests = isOwner
    ? privateAccount
      ? privateAccount.showInterestsOnProfile
      : profile.showInterests
    : profile.showInterests;

  // Profile share action
  const handleShareProfile = async () => {
    const shareUrl = `${window.location.origin}/u/${encodeURIComponent(profile.username)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      setToast(`Copied profile link: /u/${profile.username}`);
      window.setTimeout(() => setCopiedShare(false), 2400);
    } catch {
      setToast(`Profile link: ${shareUrl}`);
    }
  };

  // Follow / unfollow toggle
  const handleToggleFollow = async () => {
    if (isOwner || followLoading || isBlocked) return;
    setActionError(null);
    setFollowLoading(true);
    try {
      if (isFollowing) {
        const res = await unfollowUser(viewerProfile.uid, profile.uid);
        setIsFollowing(false);
        setProfile((prev) => ({
          ...prev,
          followerCount:
            typeof res.followerCount === 'number'
              ? res.followerCount
              : Math.max(0, prev.followerCount - 1),
        }));
        void onProfileMutated?.();
      } else {
        const res = await followUser(viewerProfile, profile);
        setIsFollowing(true);
        setProfile((prev) => ({ ...prev, followerCount: res.followerCount }));
        void onProfileMutated?.();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('Missing or insufficient permissions')) {
        setActionError(
          'Could not update follow status. Ensure the updated firestore.rules are published.',
        );
      } else {
        setActionError('Could not update follow status right now. Please try again.');
      }
    } finally {
      setFollowLoading(false);
    }
  };

  // Block / unblock toggle
  const handleConfirmBlock = async () => {
    if (isOwner || blockLoading) return;
    setBlockLoading(true);
    setActionError(null);
    try {
      await blockUser(viewerProfile.uid, profile.uid, profile.username);
      setIsBlocked(true);
      if (isFollowing) {
        setIsFollowing(false);
        setProfile((prev) => ({
          ...prev,
          followerCount: Math.max(0, prev.followerCount - 1),
        }));
      }
      setConfirmBlockOpen(false);
      setMoreMenuOpen(false);
      onBlockStateChanged?.(profile.uid, true);
      setToast(`Blocked @${profile.username}. Their posts are hidden from your feed.`);
    } catch {
      setActionError('Could not block this account right now. Check your Firestore rules.');
    } finally {
      setBlockLoading(false);
    }
  };

  const handleUnblock = async () => {
    if (isOwner || blockLoading) return;
    setBlockLoading(true);
    setActionError(null);
    try {
      await unblockUser(viewerProfile.uid, profile.uid);
      setIsBlocked(false);
      onBlockStateChanged?.(profile.uid, false);
      setToast(`Unblocked @${profile.username}.`);
    } catch {
      setActionError('Could not unblock this account right now.');
    } finally {
      setBlockLoading(false);
    }
  };

  // Pin / unpin post
  const handleTogglePin = async (postId: string) => {
    if (!isOwner || pinBusyId) return;
    const isCurrentlyPinned = profile.pinnedPostId === postId;
    const nextPinnedId = isCurrentlyPinned ? '' : postId;
    setPinBusyId(postId);
    setActionError(null);
    try {
      await pinPostToProfile(profile.uid, nextPinnedId);
      setProfile((prev) => ({ ...prev, pinnedPostId: nextPinnedId }));
      setToast(isCurrentlyPinned ? 'Post unpinned from profile.' : 'Post pinned to your profile.');
      await onProfileMutated?.();
    } catch {
      setActionError('Could not update pinned post. Publish the latest firestore.rules first.');
    } finally {
      setPinBusyId(null);
    }
  };

  // Feature an earned achievement
  const handleFeatureAchievement = async (achievementId: string) => {
    if (!isOwner || featuringId) return;
    const next = profile.featuredAchievementId === achievementId ? '' : achievementId;
    setFeaturingId(achievementId);
    setActionError(null);
    try {
      await setFeaturedAchievement(profile.uid, next);
      setProfile((prev) => ({ ...prev, featuredAchievementId: next }));
      setToast(next ? 'Featured achievement updated.' : 'Featured achievement cleared.');
      await onProfileMutated?.();
    } catch {
      setActionError('Could not update featured achievement right now.');
    } finally {
      setFeaturingId(null);
    }
  };

  // Post interaction handlers
  const handleToggleReaction = async (postId: string) => {
    const res = await togglePostReaction(postId, viewerProfile.uid);
    setReactedIds((prev) => ({ ...prev, [postId]: res.reacted }));
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, reactionCount: res.reactionCount } : p)),
    );
    setPinnedPost((prev) =>
      prev && prev.id === postId ? { ...prev, reactionCount: res.reactionCount } : prev,
    );
    setOpenedPost((prev) =>
      prev && prev.id === postId ? { ...prev, reactionCount: res.reactionCount } : prev,
    );
  };

  const handleToggleSave = async (postId: string) => {
    const currentlySaved = Boolean(savedIds[postId]);
    const nextSaved = await toggleSavePost(viewerProfile.uid, postId, currentlySaved);
    setSavedIds((prev) => ({ ...prev, [postId]: nextSaved }));
  };

  const handleVotePoll = async (postId: string, optionIds: string[]) => {
    const res = await voteOnPoll(postId, viewerProfile.uid, optionIds);
    setPollVotesByPost((prev) => ({ ...prev, [postId]: res.votedOptionIds }));
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, poll: res.poll } : p)));
    setPinnedPost((prev) => (prev && prev.id === postId ? { ...prev, poll: res.poll } : prev));
    setOpenedPost((prev) => (prev && prev.id === postId ? { ...prev, poll: res.poll } : prev));
  };

  const handlePostUpdated = (postId: string, changes: Partial<FeedPost>) => {
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...changes } : p)));
    setPinnedPost((prev) => (prev && prev.id === postId ? { ...prev, ...changes } : prev));
    setOpenedPost((prev) => (prev && prev.id === postId ? { ...prev, ...changes } : prev));
  };

  const handlePostDeleted = (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    if (pinnedPost?.id === postId) setPinnedPost(null);
    if (openedPost?.id === postId) setOpenedPost(null);
    if (isOwner && profile.pinnedPostId === postId) {
      void pinPostToProfile(profile.uid, '').catch(() => undefined);
      setProfile((prev) => ({ ...prev, pinnedPostId: '' }));
    }
  };

  const handleOpenParentPost = async (postId: string) => {
    if (openingPostId) return;
    setOpeningPostId(postId);
    try {
      const res = await fetchSinglePost(postId, viewerProfile.uid);
      if (res.post) {
        setOpenedPost(res.post);
        setReactedIds((prev) => ({ ...prev, [res.post!.id]: res.reacted }));
        setSavedIds((prev) => ({ ...prev, [res.post!.id]: res.saved }));
        if (res.pollVotes.length > 0) {
          setPollVotesByPost((prev) => ({ ...prev, [res.post!.id]: res.pollVotes }));
        }
      } else {
        setToast('The original post is no longer available.');
      }
    } catch {
      setToast('Could not open that post right now.');
    } finally {
      setOpeningPostId(null);
    }
  };

  const displayTitle = getDisplayTitle(profile);
  const showHandleSubline = Boolean(profile.displayName.trim());

  return (
    <div className="space-y-5">
      {/* Subtle feedback toast */}
      {toast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{actionError}</span>
        </div>
      )}

      {/* PROFILE HEADER CARD */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#0D1321]">
        {/* Custom or default banner */}
        <div className="relative">
          <ProfileBanner
            bannerUrl={profile.bannerUrl}
            bannerTransform={profile.bannerTransform}
            accentColor={profile.accentColor}
            heightClass="h-36 sm:h-44 md:h-52"
            roundedClass=""
          />
          {activeBannerAnimation !== 'none' && (
            <ProfileBannerAnimation animation={activeBannerAnimation} />
          )}
        </div>

        <div className="px-5 pb-6 sm:px-7">
          {/* Overlapping avatar + Action buttons row */}
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="-mt-12 sm:-mt-14">
              <div className="inline-flex rounded-full bg-white p-1 shadow-sm dark:bg-[#0D1321]">
                <StudentAvatar
                  uid={profile.uid}
                  username={profile.username}
                  color={profile.avatarColor}
                  preset={profile.avatarPreset}
                  imageUrl={profile.avatarUrl}
                  imageTransform={profile.avatarTransform}
                  frame={effectiveFrame}
                  accentColor={profile.accentColor}
                  size="2xl"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:pb-1">
              {isOwner ? (
                onEditClick && (
                  <button
                    type="button"
                    onClick={onEditClick}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${accent.buttonClass}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit profile
                  </button>
                )
              ) : isBlocked ? (
                <button
                  type="button"
                  onClick={() => void handleUnblock()}
                  disabled={blockLoading}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {blockLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Unblock @{profile.username}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleToggleFollow()}
                  disabled={followLoading}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${
                    isFollowing
                      ? 'border border-slate-200 bg-white text-slate-800 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-rose-500/40 dark:hover:bg-rose-950/40 dark:hover:text-rose-300'
                      : accent.buttonClass
                  }`}
                >
                  {followLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : isFollowing ? (
                    <UserCheck className="h-3.5 w-3.5" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" />
                  )}
                  {isFollowing ? 'Following' : 'Follow'}
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleShareProfile()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {copiedShare ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Copied link
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    Share profile
                  </>
                )}
              </button>

              {!isOwner && (
                <div className="relative" ref={moreMenuRef}>
                  <button
                    type="button"
                    onClick={() => setMoreMenuOpen((v) => !v)}
                    aria-label="More profile options"
                    aria-expanded={moreMenuOpen}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>

                  {moreMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 z-20 mt-1.5 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setReportTarget({
                            targetType: 'user',
                            targetId: profile.uid,
                            postId: profile.uid,
                            authorUsername: profile.username,
                            excerpt: profile.bio || `Student profile @${profile.username}`,
                          });
                        }}
                        className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Flag className="h-3.5 w-3.5 text-slate-400" />
                        Report user
                      </button>
                      {isBlocked ? (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            void handleUnblock();
                          }}
                          className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Ban className="h-3.5 w-3.5 text-slate-400" />
                          Unblock user
                        </button>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            setConfirmBlockOpen(true);
                          }}
                          className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Block user
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Identity: Display name + @username + visibility indicator for owner */}
          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
                {displayTitle}
              </h1>
              <RoleBadge uid={profile.uid} size="md" />
              {showHandleSubline && (
                <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  @{profile.username}
                </span>
              )}
              {isOwner &&
                (privateAccount?.profileVisibility === 'private' ||
                  profile.profileVisibility === 'private') && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <Lock className="h-3 w-3" />
                    Private profile
                  </span>
                )}
            </div>

            {/* Bio with selected free bio style */}
            {profile.bio ? (
              <div className={`mt-2.5 max-w-[64ch] ${bioStyle.wrapperClass}`}>
                <p className={bioStyle.textClass}>{profile.bio}</p>
              </div>
            ) : isOwner ? (
              <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">
                No bio yet — add a short note about what you study or create in Edit profile.
              </p>
            ) : null}

            {/* Clean unboxed metadata row */}
            <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                {formatJoinDate(profile.createdAt)}
              </span>

              {visibleGradeLevel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <GraduationCap className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                    {visibleGradeLevel}
                  </span>
                </>
              )}

              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setFollowModalMode('followers')}
                className="inline-flex items-center gap-1 text-slate-600 transition-colors hover:text-slate-950 hover:underline dark:text-slate-300 dark:hover:text-white"
              >
                <strong className="font-semibold tabular-nums text-slate-950 dark:text-slate-50">
                  {profile.followerCount}
                </strong>
                <span>{profile.followerCount === 1 ? 'Follower' : 'Followers'}</span>
              </button>

              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setFollowModalMode('following')}
                className="inline-flex items-center gap-1 text-slate-600 transition-colors hover:text-slate-950 hover:underline dark:text-slate-300 dark:hover:text-white"
              >
                <strong className="font-semibold tabular-nums text-slate-950 dark:text-slate-50">
                  {profile.followingCount}
                </strong>
                <span>Following</span>
              </button>
            </div>

            {/* Clean unboxed interest tags */}
            {shouldShowInterests && profile.interests.length > 0 && (
              <p className="mt-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                <span className="text-slate-400 dark:text-slate-500">Interests: </span>
                {profile.interests.join(' · ')}
              </p>
            )}
          </div>
        </div>

        {/* Profile Navigation Tabs */}
        <nav
          aria-label="Profile sections"
          className="flex gap-1 overflow-x-auto border-t border-slate-100 px-3 dark:border-slate-800/80 sm:px-5"
        >
          {PROFILE_TABS.map((tab) => {
            const active = activeTab === tab.id;
            const count =
              tab.id === 'posts'
                ? posts.length
                : tab.id === 'questions'
                  ? userQuestions.length
                  : tab.id === 'communities'
                    ? joinedCommunityItems.length
                    : tab.id === 'achievements'
                      ? unlockedAchievements.length
                      : null;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 border-b-2 px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? accent.tabIndicatorClass
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                {count !== null && count > 0 && (
                  <span className="font-mono text-[11px] font-normal tabular-nums opacity-75">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </section>

      {/* Blocked notice if viewer has blocked this account */}
      {isBlocked && !isOwner ? (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0D1321]">
          <Ban className="mx-auto h-7 w-7 text-slate-400 dark:text-slate-500" />
          <h2 className="mt-3 font-display text-base font-bold text-slate-950 dark:text-slate-50">
            You blocked @{profile.username}
          </h2>
          <p className="mx-auto mt-1 max-w-[42ch] text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Their posts and interactions are hidden from your experience. You can unblock them at
            any time from here or in Privacy settings.
          </p>
        </div>
      ) : (
        <>
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              {/* Left 2 cols: Pinned Post + Recent Activity */}
              <div className="space-y-5 lg:col-span-2">
                {pinnedPost && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <p className={`inline-flex items-center gap-1.5 text-xs font-semibold ${accent.textClass}`}>
                        <Pin className="h-3.5 w-3.5" />
                        Pinned post
                      </p>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => void handleTogglePin(pinnedPost.id)}
                          disabled={pinBusyId === pinnedPost.id}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                        >
                          <PinOff className="h-3 w-3" />
                          Unpin
                        </button>
                      )}
                    </div>
                    <PostCard
                      post={pinnedPost}
                      currentProfile={viewerProfile}
                      reacted={Boolean(reactedIds[pinnedPost.id])}
                      saved={Boolean(savedIds[pinnedPost.id])}
                      votedOptionIds={pollVotesByPost[pinnedPost.id] ?? []}
                      onToggleReaction={handleToggleReaction}
                      onToggleSave={handleToggleSave}
                      onVotePoll={handleVotePoll}
                      onEditPost={setEditingPost}
                      onPostUpdated={handlePostUpdated}
                      onPostDeleted={handlePostDeleted}
                      onReportPost={(p) =>
                        setReportTarget({
                          targetType: 'post',
                          targetId: p.id,
                          postId: p.id,
                          authorUsername: p.authorUsername,
                          excerpt: p.title || p.content,
                        })
                      }
                      onReportComment={(c) =>
                        setReportTarget({
                          targetType: 'comment',
                          targetId: c.id,
                          postId: c.postId,
                          authorUsername: c.authorUsername,
                          excerpt: c.content,
                        })
                      }
                    />
                  </div>
                )}

                {/* Profile Showcase (images, badges, custom themes, achievements) */}
                <ProfileShowcaseSection
                  targetUid={profile.uid}
                  targetUsername={profile.username}
                  viewerUsername={viewerProfile.username}
                  isOwner={isOwner}
                  isFollowing={isFollowing}
                  achievements={achievements}
                  onReportImage={(img) =>
                    setReportTarget({
                      targetType: 'user',
                      targetId: `showcase_${profile.uid}_${img.id}`,
                      postId: '',
                      authorUsername: profile.username,
                      excerpt: `Showcase image${img.caption ? ` ("${img.caption}")` : ''}: ${img.url}`,
                    })
                  }
                />

                {/* Recent Activity */}
                <section className="rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321] sm:p-6">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-slate-950 dark:text-slate-50">
                      Recent activity
                    </h2>
                    {posts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('posts')}
                        className={`text-xs font-medium hover:underline ${accent.textClass}`}
                      >
                        View all posts
                      </button>
                    )}
                  </div>

                  {postsLoading ? (
                    <div className="mt-4 space-y-3">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="animate-pulse space-y-1.5 border-t border-slate-100 pt-3 first:border-t-0 first:pt-0 dark:border-slate-800/80">
                          <div className="h-3 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                          <div className="h-3.5 w-5/6 rounded bg-slate-200 dark:bg-slate-800" />
                        </div>
                      ))}
                    </div>
                  ) : posts.length === 0 ? (
                    <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {isOwner
                        ? 'You have not published any posts yet. Head to your feed to start a discussion, ask a question, or share a resource.'
                        : `@${profile.username} has not published any posts yet.`}
                    </p>
                  ) : (
                    <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
                      {posts.slice(0, 4).map((post) => (
                        <li key={post.id} className="py-3 first:pt-0 last:pb-0">
                          <button
                            type="button"
                            onClick={() => setOpenedPost(post)}
                            className="group block w-full text-left"
                          >
                            <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                {getPostTypeLabel(post.type)}
                              </span>
                              {post.topic && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{post.topic}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>{formatRelativeTime(post.createdAt)}</span>
                              {post.type === 'question' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={
                                      post.acceptedCommentId
                                        ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                    }
                                  >
                                    {post.acceptedCommentId ? 'Answered' : 'Unanswered'}
                                  </span>
                                </>
                              )}
                            </div>
                            <p className="mt-1 line-clamp-2 text-sm text-slate-800 group-hover:text-cobalt-700 dark:text-slate-200 dark:group-hover:text-cobalt-300">
                              {post.title || post.content}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              {/* Right col: Featured Achievement + Quick Snapshot + Interests */}
              <div className="space-y-5">
                {featuredAchievement && (
                  <section className="rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Featured achievement
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('achievements')}
                        className={`text-[11px] font-medium hover:underline ${accent.textClass}`}
                      >
                        All badges
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('achievements')}
                      className="group mt-3.5 flex w-full items-center gap-3.5 rounded-xl text-left transition-opacity hover:opacity-95"
                    >
                      <AchievementBadge
                        id={featuredAchievement.id}
                        category={featuredAchievement.category}
                        rarity={featuredAchievement.rarity}
                        state={featuredAchievement.state}
                        progress={featuredAchievement.progress}
                        px={58}
                        className="transition-transform duration-200 group-hover:scale-[1.04]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-sm font-bold text-slate-950 group-hover:underline dark:text-slate-50">
                          {featuredAchievement.title}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{featuredAchievement.category}</span>
                          <span aria-hidden="true">·</span>
                          <RarityIndicator
                            rarity={featuredAchievement.rarity}
                            muted={featuredAchievement.state === 'locked'}
                          />
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {featuredAchievement.description}
                        </p>
                      </div>
                    </button>
                  </section>
                )}

                <section className="rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
                  <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Snapshot
                  </h2>
                  <dl className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800/80">
                    <div className="flex items-center justify-between py-2 first:pt-0">
                      <dt className="text-slate-500 dark:text-slate-400">Posts shared</dt>
                      <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {posts.length}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <dt className="text-slate-500 dark:text-slate-400">Questions asked</dt>
                      <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {userQuestions.length}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <dt className="text-slate-500 dark:text-slate-400">Helpful reactions</dt>
                      <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {activityStats.reactionsReceived}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2 last:pb-0">
                      <dt className="text-slate-500 dark:text-slate-400">Communities</dt>
                      <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {joinedCommunityItems.length}
                      </dd>
                    </div>
                  </dl>
                </section>

                <section className="rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
                  <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Interests
                  </h2>
                  {shouldShowInterests && profile.interests.length > 0 ? (
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                      {profile.interests.join(' · ')}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                      {isOwner
                        ? 'Hidden on your profile (adjustable in Privacy settings).'
                        : 'Interests are private.'}
                    </p>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* TAB 2: POSTS */}
          {activeTab === 'posts' && (
            <div className="space-y-4">
              {postsLoading ? (
                <div className="space-y-4">
                  {[0, 1].map((i) => (
                    <div
                      key={i}
                      className="h-36 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]"
                    />
                  ))}
                </div>
              ) : postsError ? (
                <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>{postsError}</p>
                </div>
              ) : posts.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/90 bg-white p-10 text-center dark:border-slate-800 dark:bg-[#0D1321]">
                  <MessageSquare className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200">
                    No posts yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {isOwner
                      ? 'Posts you publish to the student feed will show up here.'
                      : `@${profile.username} hasn't shared any posts yet.`}
                  </p>
                </div>
              ) : (
                <>
                  {posts.map((post) => {
                    const isPinned = profile.pinnedPostId === post.id;
                    return (
                      <div key={post.id} className="space-y-1.5">
                        {isOwner && (
                          <div className="flex items-center justify-end px-1">
                            <button
                              type="button"
                              onClick={() => void handleTogglePin(post.id)}
                              disabled={pinBusyId === post.id}
                              className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                                isPinned
                                  ? accent.textClass
                                  : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200'
                              }`}
                            >
                              {isPinned ? (
                                <>
                                  <PinOff className="h-3 w-3" />
                                  Pinned · Unpin
                                </>
                              ) : (
                                <>
                                  <Pin className="h-3 w-3" />
                                  Pin to overview
                                </>
                              )}
                            </button>
                          </div>
                        )}
                        <PostCard
                          post={post}
                          currentProfile={viewerProfile}
                          reacted={Boolean(reactedIds[post.id])}
                          saved={Boolean(savedIds[post.id])}
                          votedOptionIds={pollVotesByPost[post.id] ?? []}
                          onToggleReaction={handleToggleReaction}
                          onToggleSave={handleToggleSave}
                          onVotePoll={handleVotePoll}
                          onEditPost={setEditingPost}
                          onPostUpdated={handlePostUpdated}
                          onPostDeleted={handlePostDeleted}
                          onReportPost={(p) =>
                            setReportTarget({
                              targetType: 'post',
                              targetId: p.id,
                              postId: p.id,
                              authorUsername: p.authorUsername,
                              excerpt: p.title || p.content,
                            })
                          }
                          onReportComment={(c) =>
                            setReportTarget({
                              targetType: 'comment',
                              targetId: c.id,
                              postId: c.postId,
                              authorUsername: c.authorUsername,
                              excerpt: c.content,
                            })
                          }
                        />
                      </div>
                    );
                  })}

                  {postsHasMore && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => void handleLoadMorePosts()}
                        disabled={postsLoadingMore}
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {postsLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {postsLoadingMore ? 'Loading more...' : 'Load more posts'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: QUESTIONS */}
          {activeTab === 'questions' && (
            <div className="space-y-4">
              {postsLoading ? (
                <div className="h-32 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]" />
              ) : userQuestions.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/90 bg-white p-10 text-center dark:border-slate-800 dark:bg-[#0D1321]">
                  <HelpCircle className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200">
                    No questions asked yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Questions posted by @{profile.username} will appear here with their answer
                    status.
                  </p>
                </div>
              ) : (
                userQuestions.map((q) => (
                  <PostCard
                    key={q.id}
                    post={q}
                    currentProfile={viewerProfile}
                    reacted={Boolean(reactedIds[q.id])}
                    saved={Boolean(savedIds[q.id])}
                    votedOptionIds={pollVotesByPost[q.id] ?? []}
                    onToggleReaction={handleToggleReaction}
                    onToggleSave={handleToggleSave}
                    onVotePoll={handleVotePoll}
                    onEditPost={setEditingPost}
                    onPostUpdated={handlePostUpdated}
                    onPostDeleted={handlePostDeleted}
                    onReportPost={(p) =>
                      setReportTarget({
                        targetType: 'post',
                        targetId: p.id,
                        postId: p.id,
                        authorUsername: p.authorUsername,
                        excerpt: p.title || p.content,
                      })
                    }
                    onReportComment={(c) =>
                      setReportTarget({
                        targetType: 'comment',
                        targetId: c.id,
                        postId: c.postId,
                        authorUsername: c.authorUsername,
                        excerpt: c.content,
                      })
                    }
                  />
                ))
              )}
            </div>
          )}

          {/* TAB 4: ANSWERS */}
          {activeTab === 'answers' && (
            <div className="space-y-3">
              {answersLoading ? (
                <div className="space-y-3">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-24 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]"
                    />
                  ))}
                </div>
              ) : answersError ? (
                <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>{answersError}</p>
                </div>
              ) : answers.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/90 bg-white p-10 text-center dark:border-slate-800 dark:bg-[#0D1321]">
                  <Reply className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200">
                    No answers or replies yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Replies @{profile.username} posts on discussions and questions will show up
                    here.
                  </p>
                </div>
              ) : (
                answers.map((entry) => (
                  <article
                    key={`${entry.comment.postId}_${entry.comment.id}`}
                    className={`rounded-2xl border p-5 transition-colors ${
                      entry.isAccepted
                        ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-500/30 dark:bg-emerald-950/20'
                        : 'border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#0D1321]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span>
                          Replied to{' '}
                          <strong className="font-medium text-slate-700 dark:text-slate-200">
                            @{entry.postAuthorUsername}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(entry.comment.createdAt)}</span>
                        {entry.isAccepted && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Accepted answer
                            </span>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleOpenParentPost(entry.comment.postId)}
                        disabled={openingPostId === entry.comment.postId}
                        className={`text-xs font-medium hover:underline ${accent.textClass}`}
                      >
                        {openingPostId === entry.comment.postId ? 'Opening...' : 'View post'}
                      </button>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                      On: &ldquo;{entry.postTitle}&rdquo;
                    </p>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                      {entry.comment.content}
                    </p>
                  </article>
                ))
              )}
            </div>
          )}

          {/* TAB 5: COMMUNITIES */}
          {activeTab === 'communities' && (
            <div className="space-y-4">
              {joinedCommunityItems.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/90 bg-white p-10 text-center dark:border-slate-800 dark:bg-[#0D1321]">
                  <Compass className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200">
                    No communities joined yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {isOwner
                      ? 'Join study and interest communities to showcase them on your profile.'
                      : `@${profile.username} hasn't joined any communities yet.`}
                  </p>
                  {isOwner && onBrowseCommunities && (
                    <button
                      type="button"
                      onClick={onBrowseCommunities}
                      className={`mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold ${accent.buttonClass}`}
                    >
                      Browse communities
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {joinedCommunityItems.map((community) => (
                    <div
                      key={community.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-slate-950 dark:text-slate-50">
                            {community.name}
                          </h3>
                          <Users className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0" />
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {community.description}
                        </p>
                      </div>
                      <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
                        <span>{community.memberCount}</span>
                        {isOwner && onToggleJoinCommunity && (
                          <button
                            type="button"
                            onClick={() => onToggleJoinCommunity(community.id)}
                            className="font-medium text-slate-600 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400"
                          >
                            Leave
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 6: ACHIEVEMENTS */}
          {activeTab === 'achievements' && (
            <BadgeCollection
              profileUid={profile.uid}
              achievements={achievements}
              featuredAchievementId={featuredAchievement?.id}
              isOwner={isOwner}
              featuringId={featuringId}
              accentBorderClass={accent.borderClass}
              accentTextClass={accent.textClass}
              onFeatureAchievement={(id) => void handleFeatureAchievement(id)}
            />
          )}
        </>
      )}

      {/* Owner privacy note */}
      {isOwner && (
        <div className="flex items-start gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
          <p>
            Student profiles never display email addresses, phone numbers, school names, or
            precise location details. Optional grade level stays private unless you turn it on in
            Privacy settings.
          </p>
        </div>
      )}

      {/* Block confirmation dialog */}
      {confirmBlockOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="block-dialog-title"
        >
          <div
            onClick={() => !blockLoading && setConfirmBlockOpen(false)}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0D1321]">
            <h2
              id="block-dialog-title"
              className="font-display text-base font-bold text-slate-950 dark:text-slate-50"
            >
              Block @{profile.username}?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Blocking hides their posts from your feed, prevents them from viewing your profile or
              following you, and removes your follow if you currently follow them.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmBlockOpen(false)}
                disabled={blockLoading}
                className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmBlock()}
                disabled={blockLoading}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {blockLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Block account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Followers / Following list modal */}
      <FollowListModal
        mode={followModalMode}
        profileUid={profile.uid}
        username={profile.username}
        onClose={() => setFollowModalMode(null)}
      />

      {/* Post detail modal (opened from Overview activity or Answers tab) */}
      <SavedPostModal
        post={openedPost}
        currentProfile={viewerProfile}
        reacted={openedPost ? Boolean(reactedIds[openedPost.id]) : false}
        saved={openedPost ? Boolean(savedIds[openedPost.id]) : false}
        votedOptionIds={openedPost ? pollVotesByPost[openedPost.id] ?? [] : []}
        onClose={() => setOpenedPost(null)}
        onToggleReaction={handleToggleReaction}
        onToggleSave={handleToggleSave}
        onVotePoll={handleVotePoll}
        onEditPost={(p) => {
          setOpenedPost(null);
          setEditingPost(p);
        }}
        onPostUpdated={handlePostUpdated}
        onPostDeleted={handlePostDeleted}
        onReportPost={(p) =>
          setReportTarget({
            targetType: 'post',
            targetId: p.id,
            postId: p.id,
            authorUsername: p.authorUsername,
            excerpt: p.title || p.content,
          })
        }
        onReportComment={(c) =>
          setReportTarget({
            targetType: 'comment',
            targetId: c.id,
            postId: c.postId,
            authorUsername: c.authorUsername,
            excerpt: c.content,
          })
        }
      />

      {/* Edit post modal (for owner editing their own post from profile) */}
      {isOwner && (
        <PostComposerModal
          open={Boolean(editingPost)}
          initialType={
            editingPost && editingPost.type !== 'study' ? editingPost.type : 'general'
          }
          profile={viewerProfile}
          editingPost={editingPost}
          drafts={[]}
          draftsLoading={false}
          onClose={() => setEditingPost(null)}
          onPostCreated={() => undefined}
          onPostUpdated={(postId, changes) => {
            handlePostUpdated(postId, changes);
            setEditingPost(null);
            setToast('Post updated.');
          }}
          onDraftsChanged={() => undefined}
          onRefreshDrafts={() => Promise.resolve()}
        />
      )}

      {/* Safety report modal (posts, comments, and user accounts) */}
      <ReportModal
        target={reportTarget}
        reporterUid={viewerProfile.uid}
        onClose={() => setReportTarget(null)}
        onSubmitted={() =>
          setToast('Report submitted. Next report available in 5:00.')
        }
      />
    </div>
  );
}
