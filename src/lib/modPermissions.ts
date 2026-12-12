export type ModeratorRole =
  | 'owner'
  | 'senior_moderator'
  | 'moderator'
  | 'junior_moderator';

export const MODERATOR_ROLES: readonly ModeratorRole[] = [
  'owner',
  'senior_moderator',
  'moderator',
  'junior_moderator',
] as const;

export type ModeratorPermission =
  | 'reports:view'
  | 'reports:note'
  | 'reports:escalate'
  | 'reports:resolve'
  | 'content:remove'
  | 'content:restore'
  | 'accounts:warn'
  | 'accounts:suspend'
  | 'accounts:ban_permanent'
  | 'moderators:view'
  | 'moderators:manage_junior_mod'
  | 'moderators:manage_all'
  | 'moderators:emergency_revoke'
  | 'audit:view'
  | 'audit:view_emails'
  | 'config:manage';

export type RoleDefinition = {
  id: ModeratorRole;
  label: string;
  shortLabel: string;
  level: number;
  description: string;
  badgeClass: string;
  permissions: readonly ModeratorPermission[];
};

export const ROLE_DEFINITIONS: Record<ModeratorRole, RoleDefinition> = {
  owner: {
    id: 'owner',
    label: 'Owner',
    shortLabel: 'Owner',
    level: 4,
    description:
      'Full administrative authority, emergency moderator revocation, security settings, and full audit visibility.',
    badgeClass:
      'border-cobalt-300 bg-cobalt-50 text-cobalt-800 dark:border-cobalt-500/40 dark:bg-cobalt-600/20 dark:text-cobalt-200',
    permissions: [
      'reports:view',
      'reports:note',
      'reports:escalate',
      'reports:resolve',
      'content:remove',
      'content:restore',
      'accounts:warn',
      'accounts:suspend',
      'accounts:ban_permanent',
      'moderators:view',
      'moderators:manage_junior_mod',
      'moderators:manage_all',
      'moderators:emergency_revoke',
      'audit:view',
      'audit:view_emails',
      'config:manage',
    ],
  },
  senior_moderator: {
    id: 'senior_moderator',
    label: 'Senior Moderator',
    shortLabel: 'Senior Mod',
    level: 3,
    description:
      'Advanced moderation including permanent bans, audit review, and managing Moderator / Junior Moderator roles.',
    badgeClass:
      'border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-500/40 dark:bg-violet-600/20 dark:text-violet-200',
    permissions: [
      'reports:view',
      'reports:note',
      'reports:escalate',
      'reports:resolve',
      'content:remove',
      'content:restore',
      'accounts:warn',
      'accounts:suspend',
      'accounts:ban_permanent',
      'moderators:view',
      'moderators:manage_junior_mod',
      'audit:view',
    ],
  },
  moderator: {
    id: 'moderator',
    label: 'Moderator',
    shortLabel: 'Mod',
    level: 2,
    description:
      'Standard moderation: resolve or escalate reports, remove violating content, warn, and temporarily suspend accounts.',
    badgeClass:
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-600/20 dark:text-emerald-200',
    permissions: [
      'reports:view',
      'reports:note',
      'reports:escalate',
      'reports:resolve',
      'content:remove',
      'accounts:warn',
      'accounts:suspend',
      'moderators:view',
      'audit:view',
    ],
  },
  junior_moderator: {
    id: 'junior_moderator',
    label: 'Junior Moderator',
    shortLabel: 'Junior Mod',
    level: 1,
    description:
      'Limited triage: review incoming reports, add internal moderator notes, and escalate cases to higher tiers.',
    badgeClass:
      'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
    permissions: ['reports:view', 'reports:note', 'reports:escalate'],
  },
};

export function isValidModeratorRole(raw: unknown): raw is ModeratorRole {
  return (
    typeof raw === 'string' &&
    (MODERATOR_ROLES as readonly string[]).includes(raw)
  );
}

export function hasModPermission(
  role: ModeratorRole | null | undefined,
  permission: ModeratorPermission,
): boolean {
  if (!role || !ROLE_DEFINITIONS[role]) return false;
  return ROLE_DEFINITIONS[role].permissions.includes(permission);
}

/**
 * Explicit hierarchy check (enforced authoritatively on the server):
 * - No moderator may modify their own role.
 * - Owner can assign/revoke senior_moderator, moderator, junior_moderator (never demote self).
 * - Senior Moderator can ONLY assign/revoke moderator and junior_moderator (cannot touch owner or senior_moderator).
 * - Moderator & Junior Moderator cannot manage any roles.
 */
export function canActorManageTargetRole(params: {
  actorRole: ModeratorRole;
  actorUid: string;
  targetUid: string;
  currentTargetRole: ModeratorRole | null;
  nextTargetRole: ModeratorRole | null;
}): { allowed: boolean; reason?: string } {
  const { actorRole, actorUid, targetUid, currentTargetRole, nextTargetRole } = params;

  if (actorUid && targetUid && actorUid === targetUid) {
    return { allowed: false, reason: 'Moderators cannot assign or change their own permissions.' };
  }

  if (currentTargetRole === 'owner' || nextTargetRole === 'owner') {
    return { allowed: false, reason: 'Owner permissions cannot be modified or reassigned.' };
  }

  if (actorRole === 'owner') {
    return { allowed: true };
  }

  if (actorRole === 'senior_moderator') {
    if (currentTargetRole && ROLE_DEFINITIONS[currentTargetRole].level >= ROLE_DEFINITIONS.senior_moderator.level) {
      return {
        allowed: false,
        reason: 'Senior Moderators cannot modify Owner or peer Senior Moderator accounts.',
      };
    }
    if (nextTargetRole && ROLE_DEFINITIONS[nextTargetRole].level >= ROLE_DEFINITIONS.senior_moderator.level) {
      return {
        allowed: false,
        reason: 'Senior Moderators can only assign Moderator or Junior Moderator roles.',
      };
    }
    return { allowed: true };
  }

  return { allowed: false, reason: 'Your role does not allow managing moderator permissions.' };
}

export type SensitiveActionId =
  | 'ban_permanent'
  | 'role_assign'
  | 'role_change'
  | 'role_revoke'
  | 'emergency_revoke_all'
  | 'config_update';

export const SENSITIVE_ACTION_LABELS: Record<SensitiveActionId, string> = {
  ban_permanent: 'Permanently ban account',
  role_assign: 'Assign moderator role',
  role_change: 'Change moderator role',
  role_revoke: 'Revoke moderator access',
  emergency_revoke_all: 'Emergency revoke all moderator sessions',
  config_update: 'Update security configuration',
};

export const HIGH_RISK_ACTIONS: readonly SensitiveActionId[] = [
  'ban_permanent',
  'role_revoke',
  'emergency_revoke_all',
] as const;

export const DEFAULT_INACTIVITY_SECONDS = 900; // 15 minutes (configurable down to 60s strict)
export const MIN_INACTIVITY_SECONDS = 60;
export const MAX_INACTIVITY_SECONDS = 7200; // 2 hours
export const DEFAULT_MAX_SESSION_MINUTES = 120; // 2 hours
export const MIN_SESSION_MINUTES = 5;
export const MAX_SESSION_MINUTES = 480; // 8 hours

export type AuditActionResult = 'success' | 'denied' | 'failed';

export type AuditEntry = {
  id: string;
  timestamp: string;
  actorUid: string;
  actorLabel: string;
  actorEmail?: string;
  actorRole: ModeratorRole | 'unauthorized';
  permissionLevel: number;
  permissionUsed: string;
  action: string;
  targetType:
    | 'report'
    | 'feedback'
    | 'post'
    | 'comment'
    | 'user'
    | 'community'
    | 'moderator'
    | 'session'
    | 'passkey'
    | 'config';
  targetId: string;
  result: AuditActionResult;
  summary: string;
  reason?: string;
  prevHash: string;
  entryHash: string;
};

export type ModeratorRecordView = {
  uid: string;
  email: string;
  emailMasked: string;
  displayLabel: string;
  role: ModeratorRole;
  status: 'active' | 'revoked';
  isBootstrapOwner: boolean;
  passkeyCount: number;
  activeSessionCount: number;
  assignedByUid: string;
  assignedAt: string;
  updatedAt: string;
  revokedAt?: string;
  revokedByUid?: string;
  customClaimsSynced: boolean;
};

export type ModReportStatus =
  | 'open'
  | 'escalated'
  | 'resolved_action_taken'
  | 'dismissed';

export type ModReportNote = {
  id: string;
  authorUid: string;
  authorLabel: string;
  authorRole: ModeratorRole;
  text: string;
  createdAt: string;
};

export type ModReportItem = {
  id: string;
  source: 'firestore' | 'student_intake' | 'local';
  targetType: 'post' | 'comment' | 'user';
  targetId: string;
  postId: string;
  targetAuthorUsername: string;
  targetAuthorUid?: string;
  reporterUidMasked: string;
  reason: string;
  details: string;
  excerpt: string;
  status: ModReportStatus;
  escalatedTo?: 'moderator' | 'senior_moderator' | 'owner';
  resolutionSummary?: string;
  createdAt: string;
  updatedAt: string;
  notes: ModReportNote[];
  contentRemoved?: boolean;
};

export type AccountSanctionItem = {
  id: string;
  targetUid: string;
  targetUsername: string;
  type: 'warning' | 'suspension' | 'permanent_ban';
  reason: string;
  durationHours?: number;
  expiresAt?: string;
  issuedByUid: string;
  issuedByRole: ModeratorRole;
  issuedAt: string;
  active: boolean;
  liftedAt?: string;
  liftedByUid?: string;
  acknowledgedAt?: string;
  autoEscalated?: boolean;
  escalationNote?: string;
};

export const WARNINGS_FOR_AUTO_SUSPENSION = 3;
export const SUSPENSIONS_FOR_BAN_REVIEW = 3;

export type UserEnforcementStatus = {
  status: 'clear' | 'warned' | 'suspended' | 'banned';
  activeWarningsCount: number;
  totalSuspensionsCount: number;
  activeSuspensionsCount: number;
  banRiskFlag: boolean;
  unacknowledgedWarnings: AccountSanctionItem[];
  activeWarnings: AccountSanctionItem[];
  activeSuspension: AccountSanctionItem | null;
  activeBan: AccountSanctionItem | null;
  warningsThresholdForSuspension: number;
  suspensionsThresholdForBanWarning: number;
};

export type ModSecurityConfig = {
  inactivityTimeoutSeconds: number;
  maxSessionDurationMinutes: number;
  requireStepUpForSensitiveActions: boolean;
  watchwords: string[];
  slowModeSeconds: number;
  modBannerMessage: string;
  firebaseAdminConfigured: boolean;
  firebaseProjectId: string;
  ownerEmailConfigured: string;
};

export type ModPasskeySummary = {
  id: string;
  label: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt?: string;
};

export type ModUserNote = {
  id: string;
  authorUid: string;
  authorLabel: string;
  authorRole: ModeratorRole;
  text: string;
  createdAt: string;
};

export type ModUserAnnotation = {
  uid: string;
  username?: string;
  watchlisted: boolean;
  watchlistReason?: string;
  watchlistedBy?: string;
  watchlistedAt?: string;
  notes: ModUserNote[];
  updatedAt: string;
};

export type ModUserDirectoryItem = {
  uid: string;
  username: string;
  displayName: string;
  email?: string;
  emailMasked?: string;
  emailVerified?: boolean;
  disabled?: boolean;
  avatarUrl?: string;
  avatarColor?: string;
  avatarPreset?: string;
  bio?: string;
  gradeLevel?: string;
  followerCount?: number;
  followingCount?: number;
  createdAt?: string;
  lastSignInAt?: string;
  modRole?: ModeratorRole | null;
  activeSanctionCount: number;
  totalSanctionCount: number;
  latestSanctionType?: 'warning' | 'suspension' | 'permanent_ban' | null;
  watchlisted: boolean;
  watchlistReason?: string;
  notes: ModUserNote[];
  source: 'admin_sdk' | 'firestore_profile' | 'mod_store';
};

export type ModActiveSessionView = {
  id: string; // first 12 chars of tokenHash
  uid: string;
  displayLabel: string;
  emailMasked: string;
  role: ModeratorRole;
  createdAt: string;
  lastActivityAt: string;
  expiresAt: string;
  isCurrent: boolean;
};

export type AccountProviderDetail = {
  providerId: string;
  email?: string;
  displayName?: string;
  photoUrl?: string;
};

export type ModSignedInAccount = {
  uid: string;
  email?: string;
  emailMasked: string;
  emailVerified: boolean;
  displayName: string;
  username: string;
  photoUrl?: string;
  avatarColor?: string;
  avatarPreset?: string;
  phoneNumber?: string;
  disabled: boolean;
  signInProvider: string;
  linkedProviders: string[];
  providerDetails: AccountProviderDetail[];
  authTime?: string;
  createdAt?: string;
  lastSignInAt?: string;
  firstSeenAt?: string;
  lastSeenAt?: string;
  lastRefreshAt?: string;
  tokensValidAfterAt?: string;
  signInCount: number;
  onboardingCompleted?: boolean;
  gradeLevel?: string;
  bio?: string;
  followerCount?: number;
  followingCount?: number;
  timezone?: string;
  locale?: string;
  userAgentSummary?: string;
  ipMasked?: string;
  customClaims?: Record<string, unknown>;
  modRole: ModeratorRole | null;
  activeSanctionCount: number;
  totalSanctionCount: number;
  latestSanctionType?: 'warning' | 'suspension' | 'permanent_ban' | null;
  watchlisted: boolean;
  watchlistReason?: string;
  source: 'firebase_admin' | 'live_session' | 'both' | 'firestore_profile' | 'mod_store';
};

export type ModAccountsSummary = {
  total: number;
  verified: number;
  unverified: number;
  activeLast24h: number;
  disabled: number;
  sanctioned: number;
  staff: number;
  byProvider: Record<string, number>;
};

export type BetaFeedbackCategory = 'bug' | 'feature' | 'ux' | 'other';

export type BetaFeedbackStatus = 'new' | 'reviewed' | 'planned' | 'resolved' | 'dismissed';

export type BetaFeedbackItem = {
  id: string;
  authorId: string;
  authorUsername?: string;
  authorDisplayName?: string;
  isGuest: boolean;
  category: BetaFeedbackCategory;
  rating?: number;
  summary: string;
  details: string;
  pagePath: string;
  appRelease: 'beta';
  status: BetaFeedbackStatus;
  modNote?: string;
  reviewedByUid?: string;
  reviewedByLabel?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
};


