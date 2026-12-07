import express, { type Request, type Response } from 'express';
import {
  CLIENT_EMITTABLE_NOTIFICATION_TYPES,
  isValidNotificationTab,
  isValidNotificationType,
  sanitizeInternalTargetUrl,
  type NotificationTargetType,
} from '../src/lib/notificationTypes.ts';
import { AVATAR_COLORS, AVATAR_PRESETS, type AvatarColorId, type AvatarPresetId } from '../src/lib/validation.ts';
import { verifyFirebaseIdToken, type VerifiedFirebaseIdentity } from './firebaseVerify.ts';
import { modStore } from './modStore.ts';
import { notificationStore } from './notificationStore.ts';
import { themeStore } from './themeStore.ts';

const VALID_UID_RE = /^[a-zA-Z0-9_-]{3,128}$/;
const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_TARGET_TYPES = new Set<NotificationTargetType>([
  'post',
  'comment',
  'profile',
  'community',
  'study_group',
  'achievement',
  'settings',
  'system',
]);
const VALID_COLORS = new Set<string>(AVATAR_COLORS.map((c) => c.id));
const VALID_PRESETS = new Set<string>(AVATAR_PRESETS.map((p) => p.id));
const CLIENT_EMIT_SET = new Set<string>(CLIENT_EMITTABLE_NOTIFICATION_TYPES);

function extractBearer(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function safeHttpsAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return trimmed;
  } catch {
    return undefined;
  }
  return undefined;
}

async function requireVerifiedUser(
  req: Request,
  res: Response,
): Promise<VerifiedFirebaseIdentity | null> {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return null;
  }
  try {
    const identity = await verifyFirebaseIdToken(token);
    if (!identity.emailVerified) {
      res.status(403).json({ error: 'Please verify your email first.' });
      return null;
    }
    return identity;
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }
}

export function createNotificationsRouter() {
  const router = express.Router();

  /**
   * GET /api/notifications
   * Lists caller's own notifications with tab filter and cursor pagination.
   */
  router.get('/', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const rawTab = typeof req.query.tab === 'string' ? req.query.tab : 'all';
    const tab = isValidNotificationTab(rawTab) ? rawTab : 'all';
    const rawLimit = Number(req.query.limit ?? 20);
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.floor(rawLimit))) : 20;
    const cursor = typeof req.query.cursor === 'string' && VALID_ID_RE.test(req.query.cursor)
      ? req.query.cursor
      : undefined;

    const page = notificationStore.listForRecipient(identity.uid, { tab, limit, cursor });
    res.json(page);
  });

  /**
   * GET /api/notifications/unread-count
   */
  router.get('/unread-count', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    res.json({ unreadCount: notificationStore.getUnreadCount(identity.uid) });
  });

  /**
   * GET /api/notifications/mention-search?q=...&limit=6
   * Public-fields-only student directory lookup for @mention autocomplete and search.
   * Never returns emails, phone numbers, IPs, or private account data.
   */
  router.get('/mention-search', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const rawQ = typeof req.query.q === 'string' ? req.query.q : '';
    const q = rawQ.trim().replace(/^@+/, '').toLowerCase().slice(0, 24);
    if (!q || !/^[a-z0-9._\s-]{1,24}$/i.test(q)) {
      res.json({ users: [] });
      return;
    }

    const rawLimit = Number(req.query.limit ?? 6);
    const maxResults = Number.isFinite(rawLimit)
      ? Math.min(12, Math.max(1, Math.floor(rawLimit)))
      : 6;

    type PublicMentionUser = {
      uid: string;
      username: string;
      displayName?: string;
      avatarColor?: AvatarColorId;
      avatarPreset?: AvatarPresetId;
      avatarUrl?: string;
    };

    const byHandle = new Map<string, PublicMentionUser>();

    for (const acc of modStore.listSignedInAccounts()) {
      const username = (acc.username ?? '').trim().replace(/^@+/, '');
      if (!username) continue;
      const uLower = username.toLowerCase();
      const dLower = (acc.displayName ?? '').trim().toLowerCase();
      if (!uLower.includes(q) && !dLower.includes(q)) continue;

      byHandle.set(uLower, {
        uid: acc.uid,
        username,
        displayName: acc.displayName?.trim() || undefined,
        avatarColor:
          acc.avatarColor && VALID_COLORS.has(acc.avatarColor)
            ? (acc.avatarColor as AvatarColorId)
            : 'cobalt',
        avatarPreset:
          acc.avatarPreset && VALID_PRESETS.has(acc.avatarPreset)
            ? (acc.avatarPreset as AvatarPresetId)
            : 'initials',
        avatarUrl: safeHttpsAvatarUrl(acc.photoUrl),
      });
    }

    const cosmetics = themeStore.getAllPublicCosmetics();
    for (const entry of Object.values(cosmetics)) {
      const uLower = (entry.usernameLower ?? '').trim().replace(/^@+/, '').toLowerCase();
      if (!uLower || !uLower.includes(q) || byHandle.has(uLower)) continue;
      byHandle.set(uLower, {
        uid: entry.uid,
        username: uLower,
      });
    }

    const sorted = Array.from(byHandle.values())
      .sort((a, b) => {
        const aPrefix = a.username.toLowerCase().startsWith(q) ? 0 : 1;
        const bPrefix = b.username.toLowerCase().startsWith(q) ? 0 : 1;
        if (aPrefix !== bPrefix) return aPrefix - bPrefix;
        return a.username.localeCompare(b.username);
      })
      .slice(0, maxResults);

    res.json({ users: sorted });
  });

  /**
   * GET /api/notifications/stream
   * Authenticated Server-Sent Events (SSE) stream using Authorization: Bearer header
   * (consumed via fetch ReadableStream on the client so tokens never touch URLs).
   */
  router.get('/stream', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (eventName: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    // Send initial unread count immediately
    sendEvent('unread_count', { unreadCount: notificationStore.getUnreadCount(identity.uid) });

    const unsubscribe = notificationStore.subscribe(identity.uid, (evt) => {
      if (evt.kind === 'notification') {
        sendEvent('notification', {
          notification: evt.notification,
          unreadCount: evt.unreadCount,
        });
      } else {
        sendEvent('unread_count', { unreadCount: evt.unreadCount });
      }
    });

    const keepAlive = setInterval(() => {
      if (!res.writableEnded) res.write(': ping\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
      if (!res.writableEnded) res.end();
    });
  });

  /**
   * GET /api/notifications/preferences
   */
  router.get('/preferences', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    res.json({ preferences: notificationStore.getPreferences(identity.uid) });
  });

  /**
   * PUT /api/notifications/preferences
   * Security alerts remain forced ON server-side.
   */
  router.put('/preferences', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const updated = notificationStore.updatePreferences(identity.uid, {
      likesAndReactions:
        typeof body.likesAndReactions === 'boolean' ? body.likesAndReactions : undefined,
      commentsAndReplies:
        typeof body.commentsAndReplies === 'boolean' ? body.commentsAndReplies : undefined,
      mentions: typeof body.mentions === 'boolean' ? body.mentions : undefined,
      questionAnswers:
        typeof body.questionAnswers === 'boolean' ? body.questionAnswers : undefined,
      communityActivity:
        typeof body.communityActivity === 'boolean' ? body.communityActivity : undefined,
      studyGroupActivity:
        typeof body.studyGroupActivity === 'boolean' ? body.studyGroupActivity : undefined,
      achievements: typeof body.achievements === 'boolean' ? body.achievements : undefined,
      productAnnouncements:
        typeof body.productAnnouncements === 'boolean' ? body.productAnnouncements : undefined,
      mutedCommunityIds: Array.isArray(body.mutedCommunityIds)
        ? (body.mutedCommunityIds as string[])
        : undefined,
    });

    res.json({ preferences: updated });
  });

  /**
   * POST /api/notifications/events
   * Authenticated event intake for client-initiated Firestore actions (likes, comments,
   * mentions, answers, accepted answers, follows, badge unlocks).
   * Anti-spoofing: actorId is ALWAYS forced to identity.uid from the verified Firebase token.
   */
  router.post('/events', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isValidNotificationType(body.type) || !CLIENT_EMIT_SET.has(body.type)) {
      res.status(400).json({ error: 'Unsupported notification event type.' });
      return;
    }

    const recipientId = cleanText(body.recipientId, 128);
    if (!VALID_UID_RE.test(recipientId)) {
      res.status(400).json({ error: 'Invalid recipient ID.' });
      return;
    }

    // Prevent self-notifications except genuine achievement badge unlocks
    if (recipientId === identity.uid && body.type !== 'badge_unlocked') {
      res.json({ created: false, skippedSelf: true });
      return;
    }
    if (body.type === 'badge_unlocked' && recipientId !== identity.uid) {
      res.status(403).json({ error: 'Cannot emit achievement unlock for another user.' });
      return;
    }

    const rawTargetType = cleanText(body.targetType, 32) as NotificationTargetType;
    if (!VALID_TARGET_TYPES.has(rawTargetType)) {
      res.status(400).json({ error: 'Invalid target type.' });
      return;
    }

    const targetId = cleanText(body.targetId, 128);
    if (!targetId) {
      res.status(400).json({ error: 'targetId is required.' });
      return;
    }

    const title = cleanText(body.title, 100);
    const message = cleanText(body.message, 260);
    if (!title || !message) {
      res.status(400).json({ error: 'title and message are required.' });
      return;
    }

    const previewText = cleanText(body.previewText, 160) || undefined;
    const communityId = cleanText(body.communityId, 64) || undefined;
    const groupKey = cleanText(body.groupKey, 120) || undefined;
    const idempotencyKey = cleanText(body.idempotencyKey, 160) || undefined;

    const actorUsername = cleanText(body.actorUsername, 40) || undefined;
    const actorDisplayName = cleanText(body.actorDisplayName, 60) || undefined;
    const rawColor = cleanText(body.actorAvatarColor, 20);
    const rawPreset = cleanText(body.actorAvatarPreset, 20);

    const result = notificationStore.create({
      recipientId,
      actorId: identity.uid, // strictly derived from verified token
      actorUsername,
      actorDisplayName,
      actorAvatarColor: VALID_COLORS.has(rawColor) ? (rawColor as AvatarColorId) : undefined,
      actorAvatarPreset: VALID_PRESETS.has(rawPreset) ? (rawPreset as AvatarPresetId) : undefined,
      actorAvatarUrl: safeHttpsAvatarUrl(body.actorAvatarUrl),
      type: body.type,
      title,
      message,
      previewText,
      targetType: rawTargetType,
      targetId,
      targetUrl: sanitizeInternalTargetUrl(body.targetUrl),
      communityId,
      groupKey,
      idempotencyKey,
    });

    res.status(result.created ? 201 : 200).json({
      created: result.created,
      deduplicated: Boolean(result.deduplicated),
      suppressedByPreference: Boolean(result.suppressedByPreference),
    });
  });

  /**
   * POST /api/notifications/read-all
   */
  router.post('/read-all', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const result = notificationStore.markAllRead(identity.uid);
    res.json(result);
  });

  /**
   * DELETE /api/notifications/clear-read
   */
  router.delete('/clear-read', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const result = notificationStore.clearRead(identity.uid);
    res.json(result);
  });

  /**
   * PATCH /api/notifications/:id/read
   */
  router.patch('/:id/read', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const id = cleanText(req.params.id, 128);
    if (!VALID_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }

    const result = notificationStore.markRead(identity.uid, id);
    if (!result.found) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json(result);
  });

  /**
   * PATCH /api/notifications/:id/dismiss
   */
  router.patch('/:id/dismiss', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const id = cleanText(req.params.id, 128);
    if (!VALID_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }

    const result = notificationStore.dismiss(identity.uid, id);
    if (!result.found) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json(result);
  });

  /**
   * DELETE /api/notifications/:id
   */
  router.delete('/:id', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const id = cleanText(req.params.id, 128);
    if (!VALID_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }

    const result = notificationStore.deleteOne(identity.uid, id);
    if (!result.deleted) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json(result);
  });

  return router;
}
