import type { AvatarColorId, AvatarPresetId } from './validation.ts';

export type NotificationCategory =
  | 'mentions'
  | 'activity'
  | 'communities'
  | 'system';

export type NotificationTab =
  | 'all'
  | 'unread'
  | 'mentions'
  | 'activity'
  | 'communities'
  | 'system';

export type NotificationType =
  // Social
  | 'post_like'
  | 'post_comment'
  | 'comment_reply'
  | 'mention'
  | 'new_follower'
  // Learning
  | 'question_answer'
  | 'answer_reply'
  | 'accepted_answer'
  // Communities
  | 'community_join_approved'
  | 'community_join_rejected'
  | 'community_invite'
  | 'community_role_change'
  | 'community_announcement'
  | 'community_mod_action'
  // Study Groups
  | 'study_group_invite'
  | 'study_group_join'
  | 'study_group_update'
  | 'study_group_expiring'
  // Achievements
  | 'badge_unlocked'
  | 'streak_milestone'
  // Account & System
  | 'account_security'
  | 'account_verification'
  | 'system_announcement'
  | 'moderation_sanction';

export type NotificationTargetType =
  | 'post'
  | 'comment'
  | 'profile'
  | 'community'
  | 'study_group'
  | 'achievement'
  | 'settings'
  | 'system';

export type NotificationActorSummary = {
  uid: string;
  username: string;
  displayName?: string;
  avatarColor?: AvatarColorId;
  avatarPreset?: AvatarPresetId;
  avatarUrl?: string;
};

export type NotificationRecord = {
  id: string;
  recipientId: string;
  actorId: string;
  actorUsername?: string;
  actorDisplayName?: string;
  actorAvatarColor?: AvatarColorId;
  actorAvatarPreset?: AvatarPresetId;
  actorAvatarUrl?: string;
  type: NotificationType;
  category: NotificationCategory;
  title: string;
  message: string;
  previewText?: string;
  targetType: NotificationTargetType;
  targetId: string;
  /** Internal SPA route path (validated to start with '/') */
  targetUrl: string;
  communityId?: string;
  isRead: boolean;
  isDismissed: boolean;
  createdAt: string;
  updatedAt: string;
  groupKey?: string;
  groupedActors?: NotificationActorSummary[];
  groupCount: number;
};

export type NotificationPreferences = {
  likesAndReactions: boolean;
  commentsAndReplies: boolean;
  mentions: boolean;
  questionAnswers: boolean;
  communityActivity: boolean;
  studyGroupActivity: boolean;
  achievements: boolean;
  productAnnouncements: boolean;
  /** Always true; cannot be disabled through normal preferences */
  securityAlerts: true;
  /** List of community IDs muted by this user */
  mutedCommunityIds: string[];
  /** Prepared for future integration — not active in V1 */
  emailDigestEnabled: false;
  /** Prepared for future integration — not active in V1 */
  pushNotificationsEnabled: false;
  updatedAt: string;
};

export const DEFAULT_NOTIFICATION_PREFERENCES: Omit<NotificationPreferences, 'updatedAt'> = {
  likesAndReactions: true,
  commentsAndReplies: true,
  mentions: true,
  questionAnswers: true,
  communityActivity: true,
  studyGroupActivity: true,
  achievements: true,
  productAnnouncements: true,
  securityAlerts: true,
  mutedCommunityIds: [],
  emailDigestEnabled: false,
  pushNotificationsEnabled: false,
};

export const ALL_NOTIFICATION_TYPES: NotificationType[] = [
  'post_like',
  'post_comment',
  'comment_reply',
  'mention',
  'new_follower',
  'question_answer',
  'answer_reply',
  'accepted_answer',
  'community_join_approved',
  'community_join_rejected',
  'community_invite',
  'community_role_change',
  'community_announcement',
  'community_mod_action',
  'study_group_invite',
  'study_group_join',
  'study_group_update',
  'study_group_expiring',
  'badge_unlocked',
  'streak_milestone',
  'account_security',
  'account_verification',
  'system_announcement',
  'moderation_sanction',
];

/** Types eligible to be triggered from authenticated client Firestore mutations */
export const CLIENT_EMITTABLE_NOTIFICATION_TYPES: NotificationType[] = [
  'post_like',
  'post_comment',
  'comment_reply',
  'mention',
  'new_follower',
  'question_answer',
  'answer_reply',
  'accepted_answer',
  'badge_unlocked',
];

export const GROUPABLE_NOTIFICATION_TYPES = new Set<NotificationType>([
  'post_like',
  'post_comment',
  'question_answer',
  'new_follower',
  'study_group_join',
]);

export function getCategoryForNotificationType(type: NotificationType): NotificationCategory {
  switch (type) {
    case 'mention':
      return 'mentions';
    case 'community_join_approved':
    case 'community_join_rejected':
    case 'community_invite':
    case 'community_role_change':
    case 'community_announcement':
    case 'community_mod_action':
      return 'communities';
    case 'account_security':
    case 'account_verification':
    case 'system_announcement':
    case 'moderation_sanction':
      return 'system';
    default:
      return 'activity';
  }
}

export function isSecurityOrMandatoryNotification(type: NotificationType): boolean {
  return (
    type === 'account_security' ||
    type === 'account_verification' ||
    type === 'moderation_sanction' ||
    type === 'community_mod_action'
  );
}

export function isNotificationEnabledByPrefs(
  type: NotificationType,
  prefs: NotificationPreferences,
  communityId?: string,
): boolean {
  if (isSecurityOrMandatoryNotification(type)) return true;

  if (communityId && prefs.mutedCommunityIds.includes(communityId)) {
    return false;
  }

  switch (type) {
    case 'post_like':
      return prefs.likesAndReactions;
    case 'post_comment':
    case 'comment_reply':
    case 'answer_reply':
    case 'new_follower':
      return prefs.commentsAndReplies;
    case 'mention':
      return prefs.mentions;
    case 'question_answer':
    case 'accepted_answer':
      return prefs.questionAnswers;
    case 'community_join_approved':
    case 'community_join_rejected':
    case 'community_invite':
    case 'community_role_change':
    case 'community_announcement':
      return prefs.communityActivity;
    case 'study_group_invite':
    case 'study_group_join':
    case 'study_group_update':
    case 'study_group_expiring':
      return prefs.studyGroupActivity;
    case 'badge_unlocked':
    case 'streak_milestone':
      return prefs.achievements;
    case 'system_announcement':
      return prefs.productAnnouncements;
    default:
      return true;
  }
}

export function isValidNotificationType(raw: unknown): raw is NotificationType {
  return typeof raw === 'string' && (ALL_NOTIFICATION_TYPES as string[]).includes(raw);
}

export function isValidNotificationTab(raw: unknown): raw is NotificationTab {
  return (
    raw === 'all' ||
    raw === 'unread' ||
    raw === 'mentions' ||
    raw === 'activity' ||
    raw === 'communities' ||
    raw === 'system'
  );
}

export function formatActorLabel(actor: NotificationActorSummary): string {
  const dn = actor.displayName?.trim();
  if (dn) return dn;
  return `@${actor.username}`;
}

export function formatGroupedActorsText(n: NotificationRecord): string {
  const actors = n.groupedActors && n.groupedActors.length > 0 ? n.groupedActors : [];
  if (actors.length === 0) {
    if (n.actorDisplayName?.trim()) return n.actorDisplayName.trim();
    if (n.actorUsername?.trim()) return `@${n.actorUsername.trim()}`;
    return 'Vynlo';
  }
  const latest = formatActorLabel(actors[0]);
  if (actors.length === 1) return latest;
  if (actors.length === 2) return `${latest} and ${formatActorLabel(actors[1])}`;
  return `${latest} and ${actors.length - 1} others`;
}

export function formatGroupedMessage(
  type: NotificationType,
  actorsText: string,
  count: number,
  fallbackMessage: string,
): string {
  if (count <= 1) return fallbackMessage;
  switch (type) {
    case 'post_like':
      return `${actorsText} reacted to your post.`;
    case 'post_comment':
      return `${actorsText} commented on your post.`;
    case 'question_answer':
      return `${actorsText} answered your question.`;
    case 'new_follower':
      return `${actorsText} started following you.`;
    case 'study_group_join':
      return `${actorsText} joined your study group.`;
    default:
      return fallbackMessage;
  }
}

export function formatNotificationTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function sanitizeInternalTargetUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '/app';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/app';
  if (/[\u0000-\u001F]/.test(trimmed)) return '/app';
  return trimmed.slice(0, 300);
}
