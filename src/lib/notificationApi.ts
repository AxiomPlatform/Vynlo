import { auth } from './firebase';
import type {
  NotificationPreferences,
  NotificationRecord,
  NotificationTab,
  NotificationTargetType,
  NotificationType,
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

async function getRequiredAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in.');
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

export async function fetchNotificationsPage(opts: {
  tab?: NotificationTab;
  limit?: number;
  cursor?: string;
}): Promise<NotificationsPageResponse> {
  const headers = await getRequiredAuthHeader();
  const params = new URLSearchParams();
  if (opts.tab) params.set('tab', opts.tab);
  if (opts.limit) params.set('limit', String(opts.limit));
  if (opts.cursor) params.set('cursor', opts.cursor);
  const res = await fetch(`/api/notifications?${params.toString()}`, { headers });
  const data = (await res.json().catch(() => ({}))) as NotificationsPageResponse & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not load notifications.');
  }
  return data;
}

export async function fetchUnreadNotificationCount(): Promise<number> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/notifications/unread-count', { headers });
  if (!res.ok) return 0;
  const data = (await res.json().catch(() => ({ unreadCount: 0 }))) as { unreadCount?: number };
  return typeof data.unreadCount === 'number' ? data.unreadCount : 0;
}

export async function markNotificationRead(id: string): Promise<{ unreadCount: number }> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as { unreadCount?: number; error?: string };
  if (!res.ok) throw new Error(data.error || 'Could not mark notification as read.');
  return { unreadCount: data.unreadCount ?? 0 };
}

export async function markAllNotificationsRead(): Promise<{ updated: number; unreadCount: number }> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/notifications/read-all', {
    method: 'POST',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    updated?: number;
    unreadCount?: number;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || 'Could not mark all notifications as read.');
  return { updated: data.updated ?? 0, unreadCount: data.unreadCount ?? 0 };
}

export async function dismissNotificationApi(id: string): Promise<{ unreadCount: number }> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch(`/api/notifications/${encodeURIComponent(id)}/dismiss`, {
    method: 'PATCH',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as { unreadCount?: number; error?: string };
  if (!res.ok) throw new Error(data.error || 'Could not dismiss notification.');
  return { unreadCount: data.unreadCount ?? 0 };
}

export async function deleteNotificationApi(id: string): Promise<{ unreadCount: number }> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch(`/api/notifications/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as { unreadCount?: number; error?: string };
  if (!res.ok) throw new Error(data.error || 'Could not delete notification.');
  return { unreadCount: data.unreadCount ?? 0 };
}

export async function clearReadNotificationsApi(): Promise<{
  deleted: number;
  unreadCount: number;
}> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/notifications/clear-read', {
    method: 'DELETE',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    deleted?: number;
    unreadCount?: number;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || 'Could not clear read notifications.');
  return { deleted: data.deleted ?? 0, unreadCount: data.unreadCount ?? 0 };
}

export async function fetchNotificationPreferences(): Promise<NotificationPreferences> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/notifications/preferences', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    preferences?: NotificationPreferences;
    error?: string;
  };
  if (!res.ok || !data.preferences) {
    throw new Error(data.error || 'Could not load notification preferences.');
  }
  return data.preferences;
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
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/notifications/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(patch),
  });
  const data = (await res.json().catch(() => ({}))) as {
    preferences?: NotificationPreferences;
    error?: string;
  };
  if (!res.ok || !data.preferences) {
    throw new Error(data.error || 'Could not save notification preferences.');
  }
  return data.preferences;
}

/**
 * Best-effort notification emitter used after a real Firestore mutation succeeds.
 * Never throws so primary user actions (like, comment, follow) never fail if notification delivery is delayed.
 */
export async function emitNotificationEvent(payload: EmitNotificationPayload): Promise<void> {
  try {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    if (payload.recipientId === user.uid && payload.type !== 'badge_unlocked') return;
    const token = await user.getIdToken();
    await fetch('/api/notifications/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Silent best-effort delivery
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
 * Subscribes to the authenticated SSE stream using `Authorization: Bearer` header
 * (keeping the Firebase ID token out of URLs/logs).
 */
export function subscribeNotificationStream(handlers: {
  onUnreadCount: (count: number) => void;
  onNotification: (notification: NotificationRecord, unreadCount: number) => void;
}): () => void {
  let closed = false;
  let controller: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffMs = 1500;

  const connect = async () => {
    if (closed) return;
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;

    controller = new AbortController();
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/notifications/stream', {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`Stream status ${res.status}`);
      }

      backoffMs = 1500;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let splitIdx = buffer.indexOf('\n\n');
        while (splitIdx !== -1) {
          const chunk = buffer.slice(0, splitIdx);
          buffer = buffer.slice(splitIdx + 2);
          splitIdx = buffer.indexOf('\n\n');

          if (!chunk.trim() || chunk.startsWith(':')) continue;
          let eventName = 'message';
          let dataLine = '';
          for (const line of chunk.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;
          try {
            const parsed = JSON.parse(dataLine) as {
              unreadCount?: number;
              notification?: NotificationRecord;
            };
            if (eventName === 'notification' && parsed.notification) {
              handlers.onNotification(parsed.notification, parsed.unreadCount ?? 0);
            } else if (eventName === 'unread_count' && typeof parsed.unreadCount === 'number') {
              handlers.onUnreadCount(parsed.unreadCount);
            }
          } catch {
            // Ignore malformed SSE event payload
          }
        }
      }
    } catch {
      // Fall through to reconnect if not closed
    }

    if (!closed) {
      retryTimer = setTimeout(() => {
        backoffMs = Math.min(backoffMs * 2, 20_000);
        void connect();
      }, backoffMs);
    }
  };

  void connect();

  return () => {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    controller?.abort();
  };
}
