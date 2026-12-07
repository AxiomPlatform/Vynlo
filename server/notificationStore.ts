import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir.ts';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  formatGroupedActorsText,
  formatGroupedMessage,
  getCategoryForNotificationType,
  GROUPABLE_NOTIFICATION_TYPES,
  isNotificationEnabledByPrefs,
  sanitizeInternalTargetUrl,
  type NotificationActorSummary,
  type NotificationPreferences,
  type NotificationRecord,
  type NotificationTab,
  type NotificationTargetType,
  type NotificationType,
} from '../src/lib/notificationTypes.ts';

type PersistedNotificationState = {
  version: 1;
  notificationsByRecipient: Record<string, NotificationRecord[]>;
  preferencesByUid: Record<string, NotificationPreferences>;
  idempotencyKeys: Record<string, number>;
};

export type CreateNotificationInput = {
  recipientId: string;
  actorId: string;
  actorUsername?: string;
  actorDisplayName?: string;
  actorAvatarColor?: NotificationActorSummary['avatarColor'];
  actorAvatarPreset?: NotificationActorSummary['avatarPreset'];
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

export type NotificationStreamEvent =
  | { kind: 'unread_count'; unreadCount: number }
  | { kind: 'notification'; notification: NotificationRecord; unreadCount: number };

const DATA_DIR = resolveDataDir('.vynlo-data');
const STATE_FILE = path.join(DATA_DIR, 'notifications-state.json');
const MAX_NOTIFICATIONS_PER_USER = 300;
const GROUP_WINDOW_MS = 24 * 60 * 60 * 1000;
const IDEMPOTENCY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_IDEMPOTENCY_KEYS = 5000;

function createDefaultState(): PersistedNotificationState {
  return {
    version: 1,
    notificationsByRecipient: {},
    preferencesByUid: {},
    idempotencyKeys: {},
  };
}

class NotificationStore {
  private state: PersistedNotificationState;
  private emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(500);
    this.state = this.load();
  }

  private load(): PersistedNotificationState {
    try {
      if (!fs.existsSync(STATE_FILE)) return createDefaultState();
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedNotificationState>;
      return {
        version: 1,
        notificationsByRecipient:
          parsed.notificationsByRecipient && typeof parsed.notificationsByRecipient === 'object'
            ? parsed.notificationsByRecipient
            : {},
        preferencesByUid:
          parsed.preferencesByUid && typeof parsed.preferencesByUid === 'object'
            ? parsed.preferencesByUid
            : {},
        idempotencyKeys:
          parsed.idempotencyKeys && typeof parsed.idempotencyKeys === 'object'
            ? parsed.idempotencyKeys
            : {},
      };
    } catch {
      return createDefaultState();
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${STATE_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state), 'utf8');
      fs.renameSync(tmp, STATE_FILE);
    } catch (err) {
      console.error('[vynlo/notifications] Failed to persist state:', err);
    }
  }

  private pruneIdempotencyKeys(now: number): void {
    const entries = Object.entries(this.state.idempotencyKeys);
    if (entries.length <= MAX_IDEMPOTENCY_KEYS) return;
    const fresh = entries
      .filter(([, ts]) => now - ts < IDEMPOTENCY_TTL_MS)
      .sort((a, b) => b[1] - a[1])
      .slice(0, Math.floor(MAX_IDEMPOTENCY_KEYS * 0.8));
    this.state.idempotencyKeys = Object.fromEntries(fresh);
  }

  subscribe(uid: string, listener: (evt: NotificationStreamEvent) => void): () => void {
    const channel = `user:${uid}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }

  private emitUnread(uid: string): void {
    this.emitter.emit(`user:${uid}`, {
      kind: 'unread_count',
      unreadCount: this.getUnreadCount(uid),
    } satisfies NotificationStreamEvent);
  }

  getPreferences(uid: string): NotificationPreferences {
    const existing = this.state.preferencesByUid[uid];
    if (!existing) {
      return {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        mutedCommunityIds: [],
        updatedAt: new Date(0).toISOString(),
      };
    }
    return {
      likesAndReactions: Boolean(existing.likesAndReactions),
      commentsAndReplies: Boolean(existing.commentsAndReplies),
      mentions: Boolean(existing.mentions),
      questionAnswers: Boolean(existing.questionAnswers),
      communityActivity: Boolean(existing.communityActivity),
      studyGroupActivity: Boolean(existing.studyGroupActivity),
      achievements: Boolean(existing.achievements),
      productAnnouncements: Boolean(existing.productAnnouncements),
      securityAlerts: true,
      mutedCommunityIds: Array.isArray(existing.mutedCommunityIds)
        ? existing.mutedCommunityIds.filter((c) => typeof c === 'string')
        : [],
      emailDigestEnabled: false,
      pushNotificationsEnabled: false,
      updatedAt: existing.updatedAt || new Date().toISOString(),
    };
  }

  updatePreferences(
    uid: string,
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
  ): NotificationPreferences {
    const prev = this.getPreferences(uid);
    const nextMuted =
      patch.mutedCommunityIds !== undefined
        ? Array.from(
            new Set(
              patch.mutedCommunityIds
                .filter((id): id is string => typeof id === 'string')
                .map((id) => id.trim())
                .filter((id) => /^[a-zA-Z0-9_-]{1,64}$/.test(id)),
            ),
          ).slice(0, 50)
        : prev.mutedCommunityIds;

    const updated: NotificationPreferences = {
      likesAndReactions:
        typeof patch.likesAndReactions === 'boolean'
          ? patch.likesAndReactions
          : prev.likesAndReactions,
      commentsAndReplies:
        typeof patch.commentsAndReplies === 'boolean'
          ? patch.commentsAndReplies
          : prev.commentsAndReplies,
      mentions: typeof patch.mentions === 'boolean' ? patch.mentions : prev.mentions,
      questionAnswers:
        typeof patch.questionAnswers === 'boolean' ? patch.questionAnswers : prev.questionAnswers,
      communityActivity:
        typeof patch.communityActivity === 'boolean'
          ? patch.communityActivity
          : prev.communityActivity,
      studyGroupActivity:
        typeof patch.studyGroupActivity === 'boolean'
          ? patch.studyGroupActivity
          : prev.studyGroupActivity,
      achievements:
        typeof patch.achievements === 'boolean' ? patch.achievements : prev.achievements,
      productAnnouncements:
        typeof patch.productAnnouncements === 'boolean'
          ? patch.productAnnouncements
          : prev.productAnnouncements,
      securityAlerts: true,
      mutedCommunityIds: nextMuted,
      emailDigestEnabled: false,
      pushNotificationsEnabled: false,
      updatedAt: new Date().toISOString(),
    };

    this.state.preferencesByUid[uid] = updated;
    this.save();
    return updated;
  }

  getUnreadCount(uid: string): number {
    const list = this.state.notificationsByRecipient[uid];
    if (!list || list.length === 0) return 0;
    let count = 0;
    for (const item of list) {
      if (!item.isDismissed && !item.isRead) count += 1;
    }
    return count;
  }

  listForRecipient(
    uid: string,
    opts: { tab?: NotificationTab; limit?: number; cursor?: string },
  ): {
    items: NotificationRecord[];
    nextCursor: string | null;
    hasMore: boolean;
    unreadCount: number;
    tabCounts: Record<NotificationTab, number>;
  } {
    const tab = opts.tab ?? 'all';
    const pageSize = Math.min(50, Math.max(1, Math.floor(opts.limit ?? 20)));
    const allActive = (this.state.notificationsByRecipient[uid] ?? []).filter(
      (n) => !n.isDismissed,
    );

    const tabCounts: Record<NotificationTab, number> = {
      all: allActive.length,
      unread: 0,
      mentions: 0,
      activity: 0,
      communities: 0,
      system: 0,
    };

    for (const item of allActive) {
      if (!item.isRead) tabCounts.unread += 1;
      tabCounts[item.category] += 1;
    }

    const filtered = allActive.filter((item) => {
      if (tab === 'all') return true;
      if (tab === 'unread') return !item.isRead;
      return item.category === tab;
    });

    let startIdx = 0;
    if (opts.cursor) {
      const idx = filtered.findIndex((n) => n.id === opts.cursor);
      if (idx >= 0) startIdx = idx + 1;
    }

    const slice = filtered.slice(startIdx, startIdx + pageSize);
    const hasMore = startIdx + pageSize < filtered.length;
    const nextCursor = hasMore && slice.length > 0 ? slice[slice.length - 1].id : null;

    return {
      items: slice,
      nextCursor,
      hasMore,
      unreadCount: tabCounts.unread,
      tabCounts,
    };
  }

  create(input: CreateNotificationInput): { created: boolean; notification?: NotificationRecord; deduplicated?: boolean; suppressedByPreference?: boolean } {
    const recipientId = input.recipientId.trim();
    if (!recipientId) return { created: false };

    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    // 1. Respect recipient's notification preferences (security/moderation alerts always bypass)
    const prefs = this.getPreferences(recipientId);
    if (!isNotificationEnabledByPrefs(input.type, prefs, input.communityId)) {
      return { created: false, suppressedByPreference: true };
    }

    // 2. Idempotency check (prevents duplicate notifications from retries/replays)
    if (input.idempotencyKey) {
      const scopedKey = `${recipientId}:${input.idempotencyKey}`;
      const seenAt = this.state.idempotencyKeys[scopedKey];
      if (seenAt && now - seenAt < IDEMPOTENCY_TTL_MS) {
        return { created: false, deduplicated: true };
      }
      this.state.idempotencyKeys[scopedKey] = now;
      this.pruneIdempotencyKeys(now);
    }

    const list = this.state.notificationsByRecipient[recipientId] ?? [];
    const actorSummary: NotificationActorSummary | null = input.actorUsername
      ? {
          uid: input.actorId,
          username: input.actorUsername,
          displayName: input.actorDisplayName,
          avatarColor: input.actorAvatarColor,
          avatarPreset: input.actorAvatarPreset,
          avatarUrl: input.actorAvatarUrl,
        }
      : null;

    // 3. Smart grouping for repeated reactions/comments/answers/follows/joins within 24h
    if (input.groupKey && GROUPABLE_NOTIFICATION_TYPES.has(input.type)) {
      const existingIdx = list.findIndex(
        (n) =>
          !n.isDismissed &&
          n.groupKey === input.groupKey &&
          n.type === input.type &&
          now - Date.parse(n.updatedAt || n.createdAt) <= GROUP_WINDOW_MS,
      );

      if (existingIdx >= 0) {
        const existing = list[existingIdx];
        const prevActors = existing.groupedActors ? [...existing.groupedActors] : [];
        const alreadyInGroup = prevActors.some((a) => a.uid === input.actorId);

        if (actorSummary) {
          const withoutCurrent = prevActors.filter((a) => a.uid !== actorSummary.uid);
          withoutCurrent.unshift(actorSummary);
          existing.groupedActors = withoutCurrent.slice(0, 12);
        }

        const nextCount = existing.groupedActors
          ? Math.max(existing.groupCount, existing.groupedActors.length)
          : alreadyInGroup
            ? existing.groupCount
            : existing.groupCount + 1;

        existing.groupCount = nextCount;
        existing.actorId = input.actorId;
        existing.actorUsername = input.actorUsername ?? existing.actorUsername;
        existing.actorDisplayName = input.actorDisplayName ?? existing.actorDisplayName;
        existing.actorAvatarColor = input.actorAvatarColor ?? existing.actorAvatarColor;
        existing.actorAvatarPreset = input.actorAvatarPreset ?? existing.actorAvatarPreset;
        existing.actorAvatarUrl = input.actorAvatarUrl ?? existing.actorAvatarUrl;
        if (input.previewText) existing.previewText = input.previewText;
        existing.updatedAt = nowIso;
        if (!alreadyInGroup) {
          existing.isRead = false;
        }
        const actorsText = formatGroupedActorsText(existing);
        existing.message = formatGroupedMessage(
          existing.type,
          actorsText,
          existing.groupCount,
          input.message,
        );

        // Move updated grouped notification to top
        list.splice(existingIdx, 1);
        list.unshift(existing);
        this.state.notificationsByRecipient[recipientId] = list;
        this.save();

        this.emitter.emit(`user:${recipientId}`, {
          kind: 'notification',
          notification: existing,
          unreadCount: this.getUnreadCount(recipientId),
        } satisfies NotificationStreamEvent);

        return { created: true, notification: existing };
      }
    }

    const record: NotificationRecord = {
      id: `ntf_${crypto.randomBytes(10).toString('hex')}`,
      recipientId,
      actorId: input.actorId,
      actorUsername: input.actorUsername,
      actorDisplayName: input.actorDisplayName,
      actorAvatarColor: input.actorAvatarColor,
      actorAvatarPreset: input.actorAvatarPreset,
      actorAvatarUrl: input.actorAvatarUrl,
      type: input.type,
      category: getCategoryForNotificationType(input.type),
      title: input.title,
      message: input.message,
      previewText: input.previewText,
      targetType: input.targetType,
      targetId: input.targetId,
      targetUrl: sanitizeInternalTargetUrl(input.targetUrl),
      communityId: input.communityId,
      isRead: false,
      isDismissed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      groupKey: input.groupKey,
      groupedActors: actorSummary ? [actorSummary] : undefined,
      groupCount: 1,
    };

    list.unshift(record);
    if (list.length > MAX_NOTIFICATIONS_PER_USER) {
      list.length = MAX_NOTIFICATIONS_PER_USER;
    }
    this.state.notificationsByRecipient[recipientId] = list;
    this.save();

    this.emitter.emit(`user:${recipientId}`, {
      kind: 'notification',
      notification: record,
      unreadCount: this.getUnreadCount(recipientId),
    } satisfies NotificationStreamEvent);

    return { created: true, notification: record };
  }

  markRead(uid: string, notificationId: string): { found: boolean; unreadCount: number } {
    const list = this.state.notificationsByRecipient[uid] ?? [];
    const target = list.find((n) => n.id === notificationId);
    if (!target) return { found: false, unreadCount: this.getUnreadCount(uid) };
    if (!target.isRead) {
      target.isRead = true;
      this.save();
      this.emitUnread(uid);
    }
    return { found: true, unreadCount: this.getUnreadCount(uid) };
  }

  markAllRead(uid: string): { updated: number; unreadCount: number } {
    const list = this.state.notificationsByRecipient[uid] ?? [];
    let updated = 0;
    for (const item of list) {
      if (!item.isDismissed && !item.isRead) {
        item.isRead = true;
        updated += 1;
      }
    }
    if (updated > 0) {
      this.save();
      this.emitUnread(uid);
    }
    return { updated, unreadCount: 0 };
  }

  dismiss(uid: string, notificationId: string): { found: boolean; unreadCount: number } {
    const list = this.state.notificationsByRecipient[uid] ?? [];
    const target = list.find((n) => n.id === notificationId);
    if (!target) return { found: false, unreadCount: this.getUnreadCount(uid) };
    if (!target.isDismissed) {
      target.isDismissed = true;
      target.isRead = true;
      this.save();
      this.emitUnread(uid);
    }
    return { found: true, unreadCount: this.getUnreadCount(uid) };
  }

  deleteOne(uid: string, notificationId: string): { deleted: boolean; unreadCount: number } {
    const list = this.state.notificationsByRecipient[uid] ?? [];
    const next = list.filter((n) => n.id !== notificationId);
    if (next.length === list.length) {
      return { deleted: false, unreadCount: this.getUnreadCount(uid) };
    }
    this.state.notificationsByRecipient[uid] = next;
    this.save();
    this.emitUnread(uid);
    return { deleted: true, unreadCount: this.getUnreadCount(uid) };
  }

  clearRead(uid: string): { deleted: number; unreadCount: number } {
    const list = this.state.notificationsByRecipient[uid] ?? [];
    const next = list.filter((n) => !n.isRead && !n.isDismissed);
    const deleted = list.length - next.length;
    if (deleted > 0) {
      this.state.notificationsByRecipient[uid] = next;
      this.save();
      this.emitUnread(uid);
    }
    return { deleted, unreadCount: this.getUnreadCount(uid) };
  }
}

export const notificationStore = new NotificationStore();
