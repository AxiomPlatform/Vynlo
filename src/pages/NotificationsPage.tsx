import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  AtSign,
  Award,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Heart,
  Loader2,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Settings,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { NotificationPreferencesSection } from '../components/notifications/NotificationPreferencesSection';
import { BetaTag } from '../components/BetaTag';
import { StudentAvatar } from '../components/StudentAvatar';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import {
  clearReadNotificationsApi,
  deleteNotificationApi,
  dismissNotificationApi,
  fetchNotificationsPage,
  markAllNotificationsRead,
  markNotificationRead,
} from '../lib/notificationApi';
import {
  formatNotificationTime,
  sanitizeInternalTargetUrl,
  type NotificationRecord,
  type NotificationTab,
  type NotificationType,
} from '../lib/notificationTypes';

const TABS: { id: NotificationTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'mentions', label: 'Mentions' },
  { id: 'activity', label: 'Activity' },
  { id: 'communities', label: 'Communities' },
  { id: 'system', label: 'System' },
];

const EMPTY_COPY: Record<NotificationTab, { title: string; body: string }> = {
  all: {
    title: 'You are all caught up',
    body: 'Real notifications appear here when classmates react to your posts, answer your questions, mention you, follow you, or join your study groups.',
  },
  unread: {
    title: 'No unread notifications',
    body: 'Everything in your inbox has been read.',
  },
  mentions: {
    title: 'No mentions yet',
    body: 'When someone tags your @username in a post or comment, it will show up here.',
  },
  activity: {
    title: 'No activity updates yet',
    body: 'Reactions, comments, answers, followers, study group joins, and badge unlocks appear here.',
  },
  communities: {
    title: 'No community notifications yet',
    body: 'Communities are currently in preview. Join approvals, role changes, and announcements will appear here once full communities go live.',
  },
  system: {
    title: 'No system notifications',
    body: 'Account security alerts, verification notices, moderation updates, and theme grants appear here.',
  },
};

function renderTypeBadgeIcon(type: NotificationType) {
  switch (type) {
    case 'post_like':
      return {
        icon: Heart,
        cls: 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400',
      };
    case 'post_comment':
    case 'comment_reply':
    case 'question_answer':
    case 'answer_reply':
      return {
        icon: MessageSquare,
        cls: 'bg-cobalt-50 text-cobalt-600 dark:bg-cobalt-950/50 dark:text-cobalt-400',
      };
    case 'accepted_answer':
      return {
        icon: CheckCircle2,
        cls: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400',
      };
    case 'mention':
      return {
        icon: AtSign,
        cls: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400',
      };
    case 'new_follower':
      return {
        icon: UserPlus,
        cls: 'bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400',
      };
    case 'study_group_invite':
    case 'study_group_join':
    case 'study_group_update':
    case 'study_group_expiring':
      return {
        icon: Clock,
        cls: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400',
      };
    case 'community_join_approved':
    case 'community_join_rejected':
    case 'community_invite':
    case 'community_role_change':
    case 'community_announcement':
    case 'community_mod_action':
      return {
        icon: Users,
        cls: 'bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-400',
      };
    case 'badge_unlocked':
    case 'streak_milestone':
      return {
        icon: Award,
        cls: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400',
      };
    case 'account_security':
    case 'moderation_sanction':
      return {
        icon: ShieldAlert,
        cls: 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400',
      };
    case 'account_verification':
    case 'system_announcement':
    default:
      return {
        icon: Megaphone,
        cls: 'bg-cobalt-50 text-cobalt-600 dark:bg-cobalt-950/50 dark:text-cobalt-400',
      };
  }
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { unreadCount, setUnreadCount, lastEventSeq } = useNotifications();

  const [activeTab, setActiveTab] = useState<NotificationTab>('all');
  const [showPreferences, setShowPreferences] = useState(false);

  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [tabCounts, setTabCounts] = useState<Record<NotificationTab, number>>({
    all: 0,
    unread: 0,
    mentions: 0,
    activity: 0,
    communities: 0,
    system: 0,
  });
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [clearingRead, setClearingRead] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const autoMarkingRef = useRef(false);

  const loadPage = useCallback(
    async (tab: NotificationTab, opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchNotificationsPage({ tab, limit: 20 });
        if (!showPreferences && res.unreadCount > 0 && !autoMarkingRef.current) {
          autoMarkingRef.current = true;
          setItems(res.items.map((n) => ({ ...n, isRead: true })));
          setNextCursor(res.nextCursor);
          setHasMore(res.hasMore);
          setTabCounts({ ...res.tabCounts, unread: 0 });
          setUnreadCount(0);
          void markAllNotificationsRead()
            .then(({ unreadCount: nextUnread }) => {
              setUnreadCount(nextUnread);
              setTabCounts((prev) => ({ ...prev, unread: Math.max(0, nextUnread) }));
            })
            .catch(() => undefined)
            .finally(() => {
              autoMarkingRef.current = false;
            });
          return;
        }
        setItems(res.items);
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
        setTabCounts(res.tabCounts);
        setUnreadCount(res.unreadCount);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load notifications.');
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [setUnreadCount, showPreferences],
  );

  useEffect(() => {
    void loadPage(activeTab);
  }, [activeTab, loadPage]);

  // Refresh quietly when a new SSE notification arrives
  useEffect(() => {
    if (lastEventSeq === 0) return;
    void loadPage(activeTab, { silent: true });
  }, [lastEventSeq, activeTab, loadPage]);

  // Close confirmation modal on Escape
  useEffect(() => {
    if (!confirmClearOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmClearOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmClearOpen]);

  const handleLoadMore = async () => {
    if (!hasMore || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const res = await fetchNotificationsPage({
        tab: activeTab,
        limit: 20,
        cursor: nextCursor,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...res.items.filter((n) => !seen.has(n.id))];
      });
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
      setTabCounts(res.tabCounts);
      setUnreadCount(res.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load more notifications.');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleMarkRead = async (item: NotificationRecord) => {
    if (item.isRead || busyId) return;
    setBusyId(item.id);
    try {
      const { unreadCount: nextUnread } = await markNotificationRead(item.id);
      setUnreadCount(nextUnread);
      setItems((prev) =>
        activeTab === 'unread'
          ? prev.filter((n) => n.id !== item.id)
          : prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
      );
      setTabCounts((prev) => ({
        ...prev,
        unread: Math.max(0, nextUnread),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark notification as read.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenNotification = async (item: NotificationRecord) => {
    const safeUrl = sanitizeInternalTargetUrl(item.targetUrl);
    if (!item.isRead) {
      // Optimistically update before navigating
      void markNotificationRead(item.id)
        .then(({ unreadCount: nextUnread }) => setUnreadCount(nextUnread))
        .catch(() => undefined);
    }
    navigate(safeUrl);
  };

  const handleDismiss = async (item: NotificationRecord) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const { unreadCount: nextUnread } = await dismissNotificationApi(item.id);
      setUnreadCount(nextUnread);
      setItems((prev) => prev.filter((n) => n.id !== item.id));
      setTabCounts((prev) => ({
        ...prev,
        all: Math.max(0, prev.all - 1),
        unread: Math.max(0, nextUnread),
        [item.category]: Math.max(0, prev[item.category] - 1),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not dismiss notification.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: NotificationRecord) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const { unreadCount: nextUnread } = await deleteNotificationApi(item.id);
      setUnreadCount(nextUnread);
      setItems((prev) => prev.filter((n) => n.id !== item.id));
      setTabCounts((prev) => ({
        ...prev,
        all: Math.max(0, prev.all - 1),
        unread: Math.max(0, nextUnread),
        [item.category]: Math.max(0, prev[item.category] - 1),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete notification.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    setError(null);
    try {
      const { unreadCount: nextUnread } = await markAllNotificationsRead();
      setUnreadCount(nextUnread);
      setTabCounts((prev) => ({ ...prev, unread: 0 }));
      setItems((prev) =>
        activeTab === 'unread' ? [] : prev.map((n) => ({ ...n, isRead: true })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleConfirmClearRead = async () => {
    if (clearingRead) return;
    setClearingRead(true);
    setError(null);
    try {
      await clearReadNotificationsApi();
      setConfirmClearOpen(false);
      await loadPage(activeTab, { silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear read notifications.');
    } finally {
      setClearingRead(false);
    }
  };

  const hasReadNotifications = tabCounts.all > tabCounts.unread;
  const empty = EMPTY_COPY[activeTab];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      {/* Compact top navigation bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0D1321]/90">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/app"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Feed</span>
            </Link>
            <span className="h-4 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />
            <Link
              to="/app"
              className="inline-flex items-center gap-1.5 font-display text-lg font-extrabold tracking-[-0.03em] text-slate-950 dark:text-slate-50"
            >
              <span>
                vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
              </span>
              <BetaTag size="xs" />
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPreferences((prev) => !prev)}
              aria-pressed={showPreferences}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                showPreferences
                  ? 'border-cobalt-300 bg-cobalt-50 text-cobalt-700 dark:border-cobalt-500/40 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                  : 'border-slate-200/90 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {showPreferences ? 'Back to inbox' : 'Preferences'}
              </span>
            </button>
            <ThemeToggle variant="icon" />
            {profile && (
              <Link
                to={`/u/${encodeURIComponent(profile.username)}`}
                className="inline-flex items-center gap-2 rounded-lg px-1.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <StudentAvatar
                  uid={profile.uid}
                  username={profile.username}
                  color={profile.avatarColor}
                  preset={profile.avatarPreset}
                  imageUrl={profile.avatarUrl}
                  imageTransform={profile.avatarTransform}
                  frame={profile.avatarFrame}
                  accentColor={profile.accentColor}
                  size="xs"
                />
                <span className="hidden sm:inline">@{profile.username}</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Page Heading */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-cobalt-700 dark:text-cobalt-400">
              {showPreferences ? 'Notification settings' : 'Inbox'}
            </p>
            <div className="mt-0.5 flex items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
                {showPreferences ? 'Notification preferences' : 'Notifications'}
              </h1>
              {!showPreferences && unreadCount > 0 && (
                <span className="font-mono text-xs font-semibold text-cobalt-700 tabular-nums dark:text-cobalt-400">
                  {unreadCount} unread
                </span>
              )}
            </div>
          </div>

          {!showPreferences && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadPage(activeTab)}
                disabled={loading}
                aria-label="Refresh notifications"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                disabled={markingAll || unreadCount === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800"
              >
                {markingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCheck className="h-3.5 w-3.5" />
                )}
                <span>Mark all read</span>
              </button>
              {hasReadNotifications && (
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(true)}
                  disabled={clearingRead}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-3 text-xs font-medium text-rose-600 transition-colors hover:border-rose-200 hover:bg-rose-50 disabled:opacity-50 dark:border-slate-800 dark:bg-[#0D1321] dark:text-rose-400 dark:hover:border-rose-500/30 dark:hover:bg-rose-950/30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear read</span>
                </button>
              )}
            </div>
          )}
        </div>

        {showPreferences ? (
          <div className="mt-6">
            <NotificationPreferencesSection />
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {/* Tabs */}
            <div
              role="tablist"
              aria-label="Notification categories"
              className="flex items-center gap-1 overflow-x-auto border-b border-slate-200/90 pb-px dark:border-slate-800"
            >
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                const count = tabCounts[tab.id];
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative inline-flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'text-cobalt-700 dark:text-cobalt-400'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {count > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active
                            ? 'text-cobalt-600 dark:text-cobalt-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute right-1.5 bottom-0 left-1.5 h-0.5 rounded-full bg-cobalt-600 dark:bg-cobalt-400"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadPage(activeTab)}
                  className="shrink-0 font-semibold underline hover:no-underline"
                >
                  Retry
                </button>
              </div>
            )}

            {/* List container */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#0D1321]">
              {loading ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="flex items-start gap-3.5 px-5 py-4">
                      <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-slate-200 dark:bg-slate-800" />
                      <div className="min-w-0 flex-1 space-y-2 pt-0.5">
                        <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : items.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800/80 dark:text-slate-500">
                    {activeTab === 'unread' ? (
                      <BellOff className="h-5 w-5" />
                    ) : (
                      <Bell className="h-5 w-5" />
                    )}
                  </div>
                  <h2 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    {empty.title}
                  </h2>
                  <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {empty.body}
                  </p>
                  <Link
                    to="/app"
                    className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700"
                  >
                    Return to feed
                  </Link>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {items.map((item) => {
                    const isBusy = busyId === item.id;
                    const badgeMeta = renderTypeBadgeIcon(item.type);
                    const TypeIcon = badgeMeta.icon;
                    const hasActorAvatar = Boolean(
                      item.actorId && item.actorId !== 'system' && item.actorUsername,
                    );

                    return (
                      <li
                        key={item.id}
                        className={`group flex items-start gap-3.5 px-4 py-4 transition-colors sm:px-5 ${
                          !item.isRead
                            ? 'bg-cobalt-50/45 hover:bg-cobalt-50/75 dark:bg-cobalt-600/[0.07] dark:hover:bg-cobalt-600/[0.11]'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                        }`}
                      >
                        {/* Avatar or category icon */}
                        <div className="relative mt-0.5 shrink-0">
                          {hasActorAvatar && item.actorUsername ? (
                            <StudentAvatar
                              uid={item.actorId}
                              username={item.actorUsername}
                              color={item.actorAvatarColor ?? 'cobalt'}
                              preset={item.actorAvatarPreset ?? 'initials'}
                              imageUrl={item.actorAvatarUrl}
                              size="md"
                            />
                          ) : (
                            <div
                              className={`flex h-10 w-10 items-center justify-center rounded-xl ${badgeMeta.cls}`}
                            >
                              <TypeIcon className="h-4.5 w-4.5" />
                            </div>
                          )}
                          {hasActorAvatar && (
                            <span
                              aria-hidden="true"
                              className={`absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-white dark:ring-[#0D1321] ${badgeMeta.cls}`}
                            >
                              <TypeIcon className="h-2.5 w-2.5" />
                            </span>
                          )}
                        </div>

                        {/* Clickable body */}
                        <button
                          type="button"
                          onClick={() => void handleOpenNotification(item)}
                          className="min-w-0 flex-1 text-left focus:outline-none"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p
                              className={`text-[13.5px] leading-snug ${
                                !item.isRead
                                  ? 'font-semibold text-slate-950 dark:text-white'
                                  : 'font-normal text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {item.message}
                            </p>
                            {!item.isRead && (
                              <span
                                aria-label="Unread"
                                className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-cobalt-600 dark:bg-cobalt-400"
                              />
                            )}
                          </div>

                          {item.previewText && (
                            <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                              &ldquo;{item.previewText}&rdquo;
                            </p>
                          )}

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                            <time dateTime={item.updatedAt || item.createdAt}>
                              {formatNotificationTime(item.updatedAt || item.createdAt)}
                            </time>
                            {item.groupCount > 1 && (
                              <span className="font-mono tabular-nums">
                                {item.groupCount} grouped
                              </span>
                            )}
                            <span className="capitalize">{item.category}</span>
                          </div>
                        </button>

                        {/* Row actions */}
                        <div className="flex shrink-0 items-center gap-1 pt-0.5">
                          {!item.isRead && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleMarkRead(item)}
                              title="Mark as read"
                              aria-label="Mark as read"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white hover:text-cobalt-600 disabled:opacity-40 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-cobalt-400"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDismiss(item)}
                            title="Dismiss notification"
                            aria-label="Dismiss notification"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white hover:text-slate-700 disabled:opacity-40 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(item)}
                            title="Delete notification"
                            aria-label="Delete notification"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white hover:text-rose-600 disabled:opacity-40 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Pagination / Load more */}
            {hasMore && !loading && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => void handleLoadMore()}
                  disabled={loadingMore}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200/90 bg-white px-4 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800"
                >
                  {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{loadingMore ? 'Loading...' : 'Load more notifications'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Confirmation modal for clearing read notifications */}
      {confirmClearOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-read-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => !clearingRead && setConfirmClearOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0D1321]"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="clear-read-title"
              className="font-display text-base font-semibold text-slate-950 dark:text-slate-50"
            >
              Clear read notifications?
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              This permanently removes all notifications you have already read. Unread notifications
              will stay in your inbox.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={clearingRead}
                onClick={() => setConfirmClearOpen(false)}
                className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingRead}
                onClick={() => void handleConfirmClearRead()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {clearingRead && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Clear read</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
