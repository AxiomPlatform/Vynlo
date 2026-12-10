import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  formatFirestoreError,
  generateClientId,
  isPermissionDeniedError,
  sanitizeFirestoreId,
  stripUndefined,
} from './firestoreHelpers';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  getCategoryForNotificationType,
  sanitizeInternalTargetUrl,
  type NotificationPreferences,
  type NotificationRecord,
  type NotificationTab,
  type NotificationTargetType,
  type NotificationType,
} from './notificationTypes';
import type { AvatarColorId, AvatarPresetId } from './validation';

export type NotificationsPageResponse = {
  items: NotificationRecord[];
  nextCursor: string | null;
  hasMore: boolean;
  unreadCount: number;
  tabCounts: Record<NotificationTab, number>;
};

export type EmitNotificationPayload = {
  recipientId: string;
  actorUsername?: string;
  actorDisplayName?: string;
  actorAvatarColor?: AvatarColorId;
  actorAvatarPreset?: AvatarPresetId;
  actorAvatarUrl?: string;
  type: NotificationType;
  title: string;
  message: string;
  previewText?: string;
  targetType: NotificationTargetType;
  targetId: string;
  targetUrl: string;
  communityId?: string;
  groupKey?: string;
  idempotencyKey?: string;
};

function requireUid(): string {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in.');
  return user.uid;
}

function hydrateNotification(id: string, raw: Record<string, unknown>): NotificationRecord {
  const type = (typeof raw.type === 'string' ? raw.type : 'system_announcement') as NotificationType;
  const createdAt =
    typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString();
  return {
    id,
    recipientId: typeof raw.recipientId === 'string' ? raw.recipientId : '',
    actorId: typeof raw.actorId === 'string' ? raw.actorId : '',
    actorUsername: typeof raw.actorUsername === 'string' ? raw.actorUsername : undefined,
    actorDisplayName: typeof raw.actorDisplayName === 'string' ? raw.actorDisplayName : undefined,
    actorAvatarColor: raw.actorAvatarColor as AvatarColorId | undefined,
    actorAvatarPreset: raw.actorAvatarPreset as AvatarPresetId | undefined,
    actorAvatarUrl: typeof raw.actorAvatarUrl === 'string' ? raw.actorAvatarUrl : undefined,
    type,
    category:
      typeof raw.category === 'string'
        ? (raw.category as NotificationRecord['category'])
        : getCategoryForNotificationType(type),
    title: typeof raw.title === 'string' ? raw.title : 'Notification',
    message: typeof raw.message === 'string' ? raw.message : '',
    previewText: typeof raw.previewText === 'string' ? raw.previewText : undefined,
    targetType: (typeof raw.targetType === 'string'
      ? raw.targetType
      : 'system') as NotificationTargetType,
    targetId: typeof raw.targetId === 'string' ? raw.targetId : '',
    targetUrl: sanitizeInternalTargetUrl(raw.targetUrl),
    communityId: typeof raw.communityId === 'string' ? raw.communityId : undefined,
    isRead: Boolean(raw.isRead),
    isDismissed: Boolean(raw.isDismissed || raw.dismissed),
    createdAt,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt,
    groupKey: typeof raw.groupKey === 'string' ? raw.groupKey : undefined,
    groupedActors: Array.isArray(raw.groupedActors)
      ? (raw.groupedActors as NotificationRecord['groupedActors'])
      : undefined,
    groupCount: typeof raw.groupCount === 'number' && raw.groupCount >= 1 ? raw.groupCount : 1,
  };
}

async function loadActiveNotifications(uid: string): Promise<NotificationRecord[]> {
  const snap = await getDocs(
    query(
      collection(db, 'users', uid, 'notifications'),
      orderBy('createdAt', 'desc'),
      limit(100),
    ),
  );
  const all: NotificationRecord[] = [];
  snap.forEach((docSnap) => {
    const rec = hydrateNotification(docSnap.id, docSnap.data() as Record<string, unknown>);
    if (!rec.isDismissed) all.push(rec);
  });
  return all;
}

function computeTabCounts(items: NotificationRecord[]): {
  unreadCount: number;
  tabCounts: Record<NotificationTab, number>;
} {
  let unreadCount = 0;
  let mentions = 0;
  let activity = 0;
  let communities = 0;
  let system = 0;
  for (const n of items) {
    if (!n.isRead) {
      unreadCount += 1;
      if (n.category === 'mentions') mentions += 1;
      else if (n.category === 'communities') communities += 1;
      else if (n.category === 'system') system += 1;
      else activity += 1;
    }
  }
  return {
    unreadCount,
    tabCounts: {
      all: items.length,
      unread: unreadCount,
      mentions,
      activity,
      communities,
      system,
    },
  };
}

function emptyPage(): NotificationsPageResponse {
  return {
    items: [],
    nextCursor: null,
    hasMore: false,
    unreadCount: 0,
    tabCounts: {
      all: 0,
      unread: 0,
      mentions: 0,
      activity: 0,
      communities: 0,
      system: 0,
    },
  };
}

export async function fetchNotificationsPage(opts: {
  tab?: NotificationTab;
  limit?: number;
  cursor?: string;
}): Promise<NotificationsPageResponse> {
  const uid = requireUid();
  try {
    const all = await loadActiveNotifications(uid);
    const { unreadCount, tabCounts } = computeTabCounts(all);

    const tab = opts.tab ?? 'all';
    const filtered = all.filter((n) => {
      if (tab === 'all') return true;
      if (tab === 'unread') return !n.isRead;
      return n.category === tab;
    });

    const pageSize = Math.min(Math.max(opts.limit ?? 25, 1), 50);
    let startIdx = 0;
    if (opts.cursor) {
      const idx = filtered.findIndex((n) => n.id === opts.cursor);
      if (idx !== -1) startIdx = idx + 1;
    }

    const items = filtered.slice(startIdx, startIdx + pageSize);
    const hasMore = startIdx + pageSize < filtered.length;
    const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].id : null;

    return { items, nextCursor, hasMore, unreadCount, tabCounts };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return emptyPage();
    }
    throw new Error(formatFirestoreError(err, 'Could not load notifications.'));
  }
}

export async function fetchUnreadNotificationCount(): Promise<number> {
  const user = auth.currentUser;
  if (!user) return 0;
  try {
    const all = await loadActiveNotifications(user.uid);
    return all.reduce((acc, n) => acc + (n.isRead ? 0 : 1), 0);
  } catch {
    return 0;
  }
}

export async function markNotificationRead(id: string): Promise<{ unreadCount: number }> {
  const uid = requireUid();
  try {
    const now = new Date().toISOString();
    await updateDoc(doc(db, 'users', uid, 'notifications', id), {
      isRead: true,
      readAt: now,
      updatedAt: now,
    });
    const unreadCount = await fetchUnreadNotificationCount();
    return { unreadCount };
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not mark notification as read.'));
  }
}

export async function markAllNotificationsRead(): Promise<{ updated: number; unreadCount: number }> {
  const uid = requireUid();
  try {
    const all = await loadActiveNotifications(uid);
    const unread = all.filter((n) => !n.isRead);
    if (unread.length === 0) return { updated: 0, unreadCount: 0 };

    const now = new Date().toISOString();
    const batch = writeBatch(db);
    for (const n of unread) {
      batch.update(doc(db, 'users', uid, 'notifications', n.id), {
        isRead: true,
        readAt: now,
        updatedAt: now,
      });
    }
    await batch.commit();
    return { updated: unread.length, unreadCount: 0 };
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not mark all notifications as read.'));
  }
}

export async function dismissNotificationApi(id: string): Promise<{ unreadCount: number }> {
  const uid = requireUid();
  try {
    const now = new Date().toISOString();
    await updateDoc(doc(db, 'users', uid, 'notifications', id), {
      isDismissed: true,
      dismissed: true,
      isRead: true,
      readAt: now,
      updatedAt: now,
    });
    const unreadCount = await fetchUnreadNotificationCount();
    return { unreadCount };
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not dismiss notification.'));
  }
}

export async function deleteNotificationApi(id: string): Promise<{ unreadCount: number }> {
  const uid = requireUid();
  try {
    await deleteDoc(doc(db, 'users', uid, 'notifications', id));
    const unreadCount = await fetchUnreadNotificationCount();
    return { unreadCount };
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not delete notification.'));
  }
}

export async function clearReadNotificationsApi(): Promise<{
  deleted: number;
  unreadCount: number;
}> {
  const uid = requireUid();
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'notifications'), limit(100)),
    );
    const toDelete: string[] = [];
    let unreadCount = 0;
    snap.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const isRead = Boolean(data.isRead);
      const isDismissed = Boolean(data.isDismissed || data.dismissed);
      if (isRead || isDismissed) {
        toDelete.push(docSnap.id);
      } else {
        unreadCount += 1;
      }
    });
    if (toDelete.length > 0) {
      const batch = writeBatch(db);
      for (const id of toDelete) {
        batch.delete(doc(db, 'users', uid, 'notifications', id));
      }
      await batch.commit();
    }
    return { deleted: toDelete.length, unreadCount };
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not clear read notifications.'));
  }
}

function hydratePrefs(raw?: Record<string, unknown> | null): NotificationPreferences {
  const now = new Date(0).toISOString();
  if (!raw) {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES, mutedCommunityIds: [], updatedAt: now };
  }
  return {
    likesAndReactions:
      typeof raw.likesAndReactions === 'boolean'
        ? raw.likesAndReactions
        : DEFAULT_NOTIFICATION_PREFERENCES.likesAndReactions,
    commentsAndReplies:
      typeof raw.commentsAndReplies === 'boolean'
        ? raw.commentsAndReplies
        : DEFAULT_NOTIFICATION_PREFERENCES.commentsAndReplies,
    mentions:
      typeof raw.mentions === 'boolean' ? raw.mentions : DEFAULT_NOTIFICATION_PREFERENCES.mentions,
    questionAnswers:
      typeof raw.questionAnswers === 'boolean'
        ? raw.questionAnswers
        : DEFAULT_NOTIFICATION_PREFERENCES.questionAnswers,
    communityActivity:
      typeof raw.communityActivity === 'boolean'
        ? raw.communityActivity
        : DEFAULT_NOTIFICATION_PREFERENCES.communityActivity,
    studyGroupActivity:
      typeof raw.studyGroupActivity === 'boolean'
        ? raw.studyGroupActivity
        : DEFAULT_NOTIFICATION_PREFERENCES.studyGroupActivity,
    achievements:
      typeof raw.achievements === 'boolean'
        ? raw.achievements
        : DEFAULT_NOTIFICATION_PREFERENCES.achievements,
    productAnnouncements:
      typeof raw.productAnnouncements === 'boolean'
        ? raw.productAnnouncements
        : DEFAULT_NOTIFICATION_PREFERENCES.productAnnouncements,
    securityAlerts: true,
    mutedCommunityIds: Array.isArray(raw.mutedCommunityIds)
      ? raw.mutedCommunityIds.filter((x): x is string => typeof x === 'string').slice(0, 100)
      : [],
    emailDigestEnabled: false,
    pushNotificationsEnabled: false,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  };
}

export async function fetchNotificationPreferences(): Promise<NotificationPreferences> {
  const uid = requireUid();
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'notificationPrefs'));
    return hydratePrefs(snap.exists() ? (snap.data() as Record<string, unknown>) : null);
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return hydratePrefs(null);
    }
    throw new Error(formatFirestoreError(err, 'Could not load notification preferences.'));
  }
}

export async function updateNotificationPreferences(
  patch: Partial<{
    likesAndReactions: boolean;
    commentsAndReplies: boolean;
    mentions: boolean;
    questionAnswers: boolean;
    communityActivity: boolean;
    studyGroupActivity: boolean;
    achievements: boolean;
    productAnnouncements: boolean;
    mutedCommunityIds: string[];
  }>,
): Promise<NotificationPreferences> {
  const uid = requireUid();
  try {
    const ref = doc(db, 'users', uid, 'private', 'notificationPrefs');
    const existing = await getDoc(ref).catch(() => null);
    const current = hydratePrefs(
      existing && existing.exists() ? (existing.data() as Record<string, unknown>) : null,
    );
    const next: NotificationPreferences = {
      ...current,
      likesAndReactions:
        patch.likesAndReactions !== undefined ? patch.likesAndReactions : current.likesAndReactions,
      commentsAndReplies:
        patch.commentsAndReplies !== undefined
          ? patch.commentsAndReplies
          : current.commentsAndReplies,
      mentions: patch.mentions !== undefined ? patch.mentions : current.mentions,
      questionAnswers:
        patch.questionAnswers !== undefined ? patch.questionAnswers : current.questionAnswers,
      communityActivity:
        patch.communityActivity !== undefined ? patch.communityActivity : current.communityActivity,
      studyGroupActivity:
        patch.studyGroupActivity !== undefined
          ? patch.studyGroupActivity
          : current.studyGroupActivity,
      achievements: patch.achievements !== undefined ? patch.achievements : current.achievements,
      productAnnouncements:
        patch.productAnnouncements !== undefined
          ? patch.productAnnouncements
          : current.productAnnouncements,
      mutedCommunityIds:
        patch.mutedCommunityIds !== undefined
          ? Array.from(new Set(patch.mutedCommunityIds)).slice(0, 100)
          : current.mutedCommunityIds,
      securityAlerts: true,
      emailDigestEnabled: false,
      pushNotificationsEnabled: false,
      updatedAt: new Date().toISOString(),
    };
    await setDoc(ref, { uid, ...next }, { merge: true });
    return next;
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not save notification preferences.'));
  }
}

/**
 * Best-effort notification emitter writing directly to `/users/{recipientId}/notifications/{id}`.
 * Never throws so primary user actions (like, comment, follow, community join) never fail.
 */
export async function emitNotificationEvent(payload: EmitNotificationPayload): Promise<void> {
  try {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    if (!payload.recipientId) return;
    if (payload.recipientId === user.uid && payload.type !== 'badge_unlocked') return;

    const id = payload.idempotencyKey
      ? sanitizeFirestoreId(payload.idempotencyKey, 'notif')
      : generateClientId('notif');
    const now = new Date().toISOString();

    const record: NotificationRecord = stripUndefined({
      id,
      recipientId: payload.recipientId,
      actorId: user.uid,
      actorUsername: payload.actorUsername?.trim() || undefined,
      actorDisplayName: payload.actorDisplayName?.trim() || undefined,
      actorAvatarColor: payload.actorAvatarColor,
      actorAvatarPreset: payload.actorAvatarPreset,
      actorAvatarUrl: payload.actorAvatarUrl,
      type: payload.type,
      category: getCategoryForNotificationType(payload.type),
      title: payload.title.trim().slice(0, 160) || 'Notification',
      message: payload.message.trim().slice(0, 400) || 'New activity on Vynlo.',
      previewText: payload.previewText?.trim().slice(0, 200) || undefined,
      targetType: payload.targetType,
      targetId: payload.targetId,
      targetUrl: sanitizeInternalTargetUrl(payload.targetUrl),
      communityId: payload.communityId || undefined,
      isRead: false,
      isDismissed: false,
      createdAt: now,
      updatedAt: now,
      groupKey: payload.groupKey || undefined,
      groupCount: 1,
    });

    await setDoc(doc(db, 'users', payload.recipientId, 'notifications', id), record);
  } catch {
    // Silent best-effort delivery (also ignores duplicate idempotencyKey create attempts)
  }
}

/**
 * Extracts unique lowercase @mentions from text (up to 5 per post/comment).
 */
export function extractMentionedUsernames(text: string): string[] {
  const matches = text.match(/(^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]{3,24})\b/g);
  if (!matches) return [];
  const unique = new Set<string>();
  for (const m of matches) {
    const handle = m.slice(m.indexOf('@') + 1).toLowerCase();
    if (handle.length >= 3) unique.add(handle);
    if (unique.size >= 5) break;
  }
  return Array.from(unique);
}

/**
 * Subscribes to real-time notifications via Firestore `onSnapshot` so live updates
 * work reliably on both Vercel and local/Cloud Run environments without SSE timeouts.
 */
export function subscribeNotificationStream(handlers: {
  onUnreadCount: (count: number) => void;
  onNotification: (notification: NotificationRecord, unreadCount: number) => void;
}): () => void {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return () => {};
  }

  let initialLoaded = false;
  const seenIds = new Set<string>();

  const q = query(
    collection(db, 'users', user.uid, 'notifications'),
    orderBy('createdAt', 'desc'),
    limit(50),
  );

  const unsubscribe = onSnapshot(
    q,
    (snap) => {
      let unreadCount = 0;
      const newlyAdded: NotificationRecord[] = [];

      snap.forEach((docSnap) => {
        const rec = hydrateNotification(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (rec.isDismissed) return;
        if (!rec.isRead) unreadCount += 1;
        if (!initialLoaded) {
          seenIds.add(rec.id);
        } else if (!seenIds.has(rec.id)) {
          seenIds.add(rec.id);
          newlyAdded.push(rec);
        }
      });

      if (!initialLoaded) {
        initialLoaded = true;
        handlers.onUnreadCount(unreadCount);
        return;
      }

      if (newlyAdded.length > 0) {
        for (const n of newlyAdded) {
          handlers.onNotification(n, unreadCount);
        }
      } else {
        handlers.onUnreadCount(unreadCount);
      }
    },
    () => {
      // Fail quietly if rules haven't been published yet or user signed out
    },
  );

  return unsubscribe;
}
