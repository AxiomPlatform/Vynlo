import type { ImageTransform } from './imageTransform.ts';
import type { AvatarColorId, AvatarPresetId } from './validation.ts';

export type CommunityCategoryId =
  | 'mathematics'
  | 'science'
  | 'technology'
  | 'programming'
  | 'languages'
  | 'business'
  | 'arts-creativity'
  | 'gaming'
  | 'general-discussion'
  | 'other';

export type CommunityCategoryConfig = {
  id: CommunityCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  /** Maps to user profile ALLOWED_INTERESTS for real interest-based recommendations */
  relatedInterests: string[];
};

export const COMMUNITY_CATEGORIES: readonly CommunityCategoryConfig[] = [
  {
    id: 'mathematics',
    label: 'Mathematics',
    shortLabel: 'Math',
    description: 'Calculus, algebra, statistics, proofs, and problem solving.',
    relatedInterests: ['Mathematics'],
  },
  {
    id: 'science',
    label: 'Science',
    shortLabel: 'Science',
    description: 'Physics, chemistry, biology, lab notes, and experiments.',
    relatedInterests: ['Science'],
  },
  {
    id: 'technology',
    label: 'Technology',
    shortLabel: 'Tech',
    description: 'Hardware, engineering, AI tools, and tech news.',
    relatedInterests: ['Technology'],
  },
  {
    id: 'programming',
    label: 'Programming',
    shortLabel: 'Coding',
    description: 'Software projects, web dev, algorithms, and debugging.',
    relatedInterests: ['Technology', 'Mathematics'],
  },
  {
    id: 'languages',
    label: 'Languages',
    shortLabel: 'Languages',
    description: 'Language learning, writing, literature, and speaking practice.',
    relatedInterests: ['Creativity', 'Student Life'],
  },
  {
    id: 'business',
    label: 'Business',
    shortLabel: 'Business',
    description: 'Economics, entrepreneurship, finance, and career prep.',
    relatedInterests: ['Business'],
  },
  {
    id: 'arts-creativity',
    label: 'Arts and Creativity',
    shortLabel: 'Arts',
    description: 'Design, illustration, music, photography, and creative writing.',
    relatedInterests: ['Creativity'],
  },
  {
    id: 'gaming',
    label: 'Gaming',
    shortLabel: 'Gaming',
    description: 'Casual play, esports, game design, and co-op groups.',
    relatedInterests: ['Gaming'],
  },
  {
    id: 'general-discussion',
    label: 'General Discussion',
    shortLabel: 'General',
    description: 'Everyday student life, casual chats, hobbies, and hangouts.',
    relatedInterests: ['Student Life', 'Sports', 'Other'],
  },
  {
    id: 'other',
    label: 'Other',
    shortLabel: 'Other',
    description: 'Clubs, niche interests, and topics outside standard categories.',
    relatedInterests: ['Other', 'Sports'],
  },
] as const;

export const COMMUNITY_CATEGORY_MAP: Record<CommunityCategoryId, CommunityCategoryConfig> =
  COMMUNITY_CATEGORIES.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<CommunityCategoryId, CommunityCategoryConfig>,
  );

export function isValidCommunityCategory(raw: unknown): raw is CommunityCategoryId {
  return typeof raw === 'string' && raw in COMMUNITY_CATEGORY_MAP;
}

export function getCommunityCategoryLabel(id: CommunityCategoryId): string {
  return COMMUNITY_CATEGORY_MAP[id]?.label ?? 'Other';
}

export const RESERVED_COMMUNITY_USERNAMES = new Set<string>([
  'about',
  'admin',
  'administrator',
  'api',
  'app',
  'auth',
  'c',
  'communities',
  'community',
  'create',
  'dashboard',
  'discover',
  'edit',
  'events',
  'explore',
  'feed',
  'forgot-password',
  'help',
  'home',
  'login',
  'logout',
  'manage',
  'me',
  'mod',
  'moderation',
  'moderator',
  'new',
  'notifications',
  'official',
  'onboarding',
  'privacy',
  'profile',
  'profiles',
  'report',
  'reports',
  'saved',
  'search',
  'settings',
  'signup',
  'staff',
  'study',
  'study-groups',
  'support',
  'system',
  'terms',
  'u',
  'user',
  'users',
  'verify-email',
  'vynlo',
]);

export const COMMUNITY_LIMITS = {
  nameMin: 3,
  nameMax: 60,
  usernameMin: 3,
  usernameMax: 32,
  descriptionMin: 10,
  descriptionMax: 600,
  maxRules: 15,
  ruleTitleMax: 80,
  ruleDescriptionMax: 280,
  postTitleMax: 160,
  postContentMax: 3000,
  postFormattedMax: 4500,
  whatITriedMax: 1000,
  commentMax: 1000,
  pollQuestionMax: 200,
  pollOptionMax: 100,
  pollMinOptions: 2,
  pollMaxOptions: 6,
  urlMax: 2048,
  maxChannels: 12,
  channelNameMax: 32,
  channelDescMax: 160,
  maxOnboardingPrompts: 4,
  maxPromptOptions: 6,
  maxStarterActions: 4,
  welcomeTitleMax: 90,
  welcomeMessageMax: 420,
  promptQuestionMax: 120,
  optionLabelMax: 48,
  optionDescMax: 100,
  tagLabelMax: 24,
} as const;

export type CommunityPrivacy = 'public' | 'private';
export type CommunityRole = 'owner' | 'admin' | 'moderator' | 'member';
export type MembershipStatus = 'none' | 'pending' | 'approved' | 'removed' | 'banned';
export type CommunityPostType = 'general' | 'question' | 'poll' | 'resource';

export type CommunityCustomRoleColor =
  | 'cobalt'
  | 'violet'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'cyan'
  | 'orange'
  | 'slate';

export type CommunityCustomRoleIcon =
  | 'award'
  | 'star'
  | 'sparkles'
  | 'shield'
  | 'crown'
  | 'zap'
  | 'flame'
  | 'gem'
  | 'book'
  | 'code'
  | 'heart'
  | 'megaphone'
  | 'wrench'
  | 'compass';

export const COMMUNITY_ROLE_COLORS: readonly { id: CommunityCustomRoleColor; label: string; swatch: string }[] = [
  { id: 'cobalt', label: 'Cobalt', swatch: 'bg-cobalt-500' },
  { id: 'violet', label: 'Violet', swatch: 'bg-violet-500' },
  { id: 'emerald', label: 'Emerald', swatch: 'bg-emerald-500' },
  { id: 'amber', label: 'Amber', swatch: 'bg-amber-500' },
  { id: 'rose', label: 'Rose', swatch: 'bg-rose-500' },
  { id: 'cyan', label: 'Cyan', swatch: 'bg-cyan-500' },
  { id: 'orange', label: 'Orange', swatch: 'bg-orange-500' },
  { id: 'slate', label: 'Slate', swatch: 'bg-slate-500' },
] as const;

export const COMMUNITY_ROLE_ICONS: readonly { id: CommunityCustomRoleIcon; label: string }[] = [
  { id: 'award', label: 'Award' },
  { id: 'star', label: 'Star' },
  { id: 'sparkles', label: 'Sparkles' },
  { id: 'shield', label: 'Shield' },
  { id: 'crown', label: 'Crown' },
  { id: 'zap', label: 'Bolt' },
  { id: 'flame', label: 'Flame' },
  { id: 'gem', label: 'Gem' },
  { id: 'book', label: 'Book' },
  { id: 'code', label: 'Code' },
  { id: 'heart', label: 'Heart' },
  { id: 'megaphone', label: 'Megaphone' },
  { id: 'wrench', label: 'Wrench' },
  { id: 'compass', label: 'Compass' },
] as const;

export type CommunityRolePermissions = {
  canPostInStaffChannels: boolean;
  canPinPosts: boolean;
  canDeleteAnyPost: boolean;
  canCreatePolls: boolean;
  canPostLinksAndImages: boolean;
  canManageJoinRequests: boolean;
  canWarnOrRestrictMembers: boolean;
  canManageChannels: boolean;
  canManageRoles: boolean;
  canBypassSlowMode: boolean;
  canAcceptAnyAnswer: boolean;
};

export type CommunityRolePermissionKey = keyof CommunityRolePermissions;

export const COMMUNITY_PERMISSION_META: readonly {
  key: CommunityRolePermissionKey;
  label: string;
  description: string;
  group: 'Content' | 'Moderation' | 'Management';
}[] = [
  {
    key: 'canPostInStaffChannels',
    label: 'Post in staff-only channels',
    description: 'Publish announcements and posts even in staff-only channels or read-only mode.',
    group: 'Content',
  },
  {
    key: 'canCreatePolls',
    label: 'Create polls',
    description: 'Create polls even when polls are disabled for regular members.',
    group: 'Content',
  },
  {
    key: 'canPostLinksAndImages',
    label: 'Attach links & images',
    description: 'Include external image URLs and resource links even when restricted.',
    group: 'Content',
  },
  {
    key: 'canBypassSlowMode',
    label: 'Bypass slow mode',
    description: 'Post without waiting for the community slow-mode cooldown.',
    group: 'Content',
  },
  {
    key: 'canAcceptAnyAnswer',
    label: 'Mark accepted answers',
    description: 'Accept helpful answers on any question post in the community.',
    group: 'Content',
  },
  {
    key: 'canPinPosts',
    label: 'Pin & unpin posts',
    description: 'Highlight important threads at the top of the community feed.',
    group: 'Moderation',
  },
  {
    key: 'canDeleteAnyPost',
    label: 'Remove posts & comments',
    description: 'Delete off-topic or rule-breaking posts and comments by other members.',
    group: 'Moderation',
  },
  {
    key: 'canWarnOrRestrictMembers',
    label: 'Warn & restrict members',
    description: 'Issue warnings or temporarily restrict regular members from posting.',
    group: 'Moderation',
  },
  {
    key: 'canManageJoinRequests',
    label: 'Review join requests',
    description: 'Approve or reject pending membership requests in private communities.',
    group: 'Management',
  },
  {
    key: 'canManageChannels',
    label: 'Manage channels',
    description: 'Create, edit, reorder, or remove community channels.',
    group: 'Management',
  },
  {
    key: 'canManageRoles',
    label: 'Manage custom roles',
    description: 'Create, update, and assign custom community roles.',
    group: 'Management',
  },
] as const;

export type CommunityCustomRole = {
  id: string;
  name: string;
  description: string;
  color: CommunityCustomRoleColor;
  icon: CommunityCustomRoleIcon;
  permissions: CommunityRolePermissions;
  order: number;
};

export type CommunityCustomRoleSummary = {
  id: string;
  name: string;
  color: CommunityCustomRoleColor;
  icon: CommunityCustomRoleIcon;
  description?: string;
};

export type CommunitySettings = {
  allowGeneralPosts: boolean;
  allowQuestions: boolean;
  allowPolls: boolean;
  allowResources: boolean;
  allowImages: boolean;
  allowExternalLinks: boolean;
  allowComments: boolean;
  readOnlyMode: boolean;
  slowModeSeconds: number;
  defaultPostSort: CommunityPostSort;
  autoAssignCustomRoleId: string | null;
  showMemberListToGuests: boolean;
  showInsightsWidget: boolean;
  announcementBanner: string;
  blockedKeywords: string[];
  minPostLength: number;
};

export const COMMUNITY_SLOW_MODE_OPTIONS: readonly { label: string; seconds: number }[] = [
  { label: 'Off', seconds: 0 },
  { label: '15 seconds', seconds: 15 },
  { label: '30 seconds', seconds: 30 },
  { label: '1 minute', seconds: 60 },
  { label: '3 minutes', seconds: 180 },
  { label: '5 minutes', seconds: 300 },
  { label: '10 minutes', seconds: 600 },
] as const;

export type CommunityRule = {
  id: string;
  title: string;
  description: string;
  order: number;
};

export type CommunityChannel = {
  id: string;
  slug: string;
  name: string;
  description: string;
  staffOnly: boolean;
  order: number;
  postCount?: number;
};

export type CommunityOnboardingOption = {
  id: string;
  label: string;
  description?: string;
  assignsTag?: string;
};

export type CommunityOnboardingPrompt = {
  id: string;
  question: string;
  required: boolean;
  multiple: boolean;
  options: CommunityOnboardingOption[];
};

export type CommunityStarterActionType =
  | 'compose_post'
  | 'view_pinned'
  | 'view_resources'
  | 'view_about'
  | 'none';

export type CommunityStarterAction = {
  id: string;
  title: string;
  description: string;
  actionType: CommunityStarterActionType;
};

export type CommunityOnboardingConfig = {
  enabled: boolean;
  welcomeTitle: string;
  welcomeMessage: string;
  requireRulesAgreement: boolean;
  prompts: CommunityOnboardingPrompt[];
  starterActions: CommunityStarterAction[];
  updatedAt?: string;
};

export type CommunityContributorSummary = {
  uid: string;
  username: string;
  displayName?: string;
  avatarColor: AvatarColorId;
  avatarPreset: AvatarPresetId;
  avatarUrl?: string;
  role: CommunityRole;
  postCount: number;
  commentCount: number;
  score: number;
};

export type CommunityInsights = {
  postsThisWeek: number;
  questionsCount: number;
  solvedQuestionsCount: number;
  onboardingCompletedCount: number;
  topContributors: CommunityContributorSummary[];
  recentResources: Array<{
    postId: string;
    title: string;
    url: string;
    domain: string;
    authorUsername: string;
    createdAt: string;
  }>;
};

export type CommunityPostSort = 'latest' | 'top' | 'discussed' | 'unanswered';

export type CommunityMemberProfile = {
  uid: string;
  username: string;
  displayName?: string;
  avatarColor: AvatarColorId;
  avatarPreset: AvatarPresetId;
  avatarUrl?: string;
  role: CommunityRole;
  customRoleId?: string | null;
  customRole?: CommunityCustomRoleSummary | null;
  status: 'approved' | 'removed' | 'banned';
  joinedAt: string;
  selectedTags?: string[];
  onboardingCompleted?: boolean;
  postingRestricted?: boolean;
  restrictedReason?: string;
  warningCount?: number;
  bannedReason?: string;
  bannedAt?: string;
};

export type CommunityJoinRequest = {
  userId: string;
  username: string;
  displayName?: string;
  avatarColor: AvatarColorId;
  avatarPreset: AvatarPresetId;
  avatarUrl?: string;
  message?: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
};

export type CommunitySummary = {
  id: string;
  name: string;
  username: string;
  description: string;
  category: CommunityCategoryId;
  avatarUrl?: string;
  avatarTransform?: ImageTransform | null;
  bannerUrl?: string;
  bannerTransform?: ImageTransform | null;
  privacy: CommunityPrivacy;
  /** When true on a public community, all community posts also appear on Vynlo's public main feed with community attribution */
  sharePostsToMainFeed: boolean;
  ownerId: string;
  ownerUsername: string;
  ownerDisplayName?: string;
  memberCount: number;
  postCount: number;
  createdAt: string;
  updatedAt: string;
  status: 'active' | 'deleted';
  /** Viewer-specific state (never exposes other users' status) */
  viewerStatus: MembershipStatus;
  viewerRole: CommunityRole | null;
  viewerPostingRestricted?: boolean;
  unreadPostCount?: number;
};

export type CommunityDetail = CommunitySummary & {
  rules: CommunityRule[];
  channels: CommunityChannel[];
  customRoles: CommunityCustomRole[];
  settings: CommunitySettings;
  viewerCustomRole?: CommunityCustomRole | null;
  onboarding: CommunityOnboardingConfig;
  viewerOnboardingCompleted: boolean;
  viewerOnboardingAnswers: Record<string, string[]>;
  viewerSelectedTags: string[];
  insights?: CommunityInsights;
  staff: Array<{
    uid: string;
    username: string;
    displayName?: string;
    avatarColor: AvatarColorId;
    avatarPreset: AvatarPresetId;
    avatarUrl?: string;
    role: 'owner' | 'admin' | 'moderator';
  }>;
  pendingRequestCount?: number;
  openReportCount?: number;
  canViewContent: boolean;
};

export type CommunityPollOption = {
  id: string;
  text: string;
  votes: number;
};

export type CommunityPoll = {
  question: string;
  options: CommunityPollOption[];
  allowMultiple: boolean;
  totalVoters: number;
  closesAt: string | null;
};

export type CommunityExternalLink = {
  url: string;
  domain: string;
  title: string;
  description: string;
};

export type CommunityPost = {
  id: string;
  communityId: string;
  communityUsername: string;
  communityName: string;
  communityCategory?: CommunityCategoryId;
  communityAvatarUrl?: string;
  communityAvatarTransform?: ImageTransform | null;
  viewerCommunityRole?: CommunityRole | null;
  viewerIsApprovedMember?: boolean;
  viewerPostingRestricted?: boolean;
  authorId: string;
  authorUsername: string;
  authorDisplayName?: string;
  authorAvatarColor: AvatarColorId;
  authorAvatarPreset: AvatarPresetId;
  authorAvatarUrl?: string;
  authorRole: CommunityRole;
  authorCustomRole?: CommunityCustomRoleSummary | null;
  authorTags?: string[];
  channelId: string;
  channelName?: string;
  type: CommunityPostType;
  title: string;
  content: string;
  formattedContent: string;
  whatITried?: string;
  imageUrl?: string;
  imageAlt?: string;
  externalLink?: CommunityExternalLink | null;
  poll?: CommunityPoll | null;
  tags: string[];
  isPinned: boolean;
  pinnedAt?: string | null;
  pinnedBy?: string | null;
  reactionCount: number;
  commentCount: number;
  acceptedCommentId?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Viewer-specific interaction state */
  viewerReacted: boolean;
  viewerSaved: boolean;
  viewerVotedOptionIds: string[];
};

export type CommunityComment = {
  id: string;
  postId: string;
  communityId: string;
  parentCommentId?: string | null;
  authorId: string;
  authorUsername: string;
  authorDisplayName?: string;
  authorAvatarColor: AvatarColorId;
  authorAvatarPreset: AvatarPresetId;
  authorAvatarUrl?: string;
  authorRole: CommunityRole;
  authorCustomRole?: CommunityCustomRoleSummary | null;
  content: string;
  createdAt: string;
  updatedAt: string;
};

export type CommunityReportTargetType =
  | 'community'
  | 'post'
  | 'comment'
  | 'member'
  | 'link';

export type CommunityReportRecord = {
  id: string;
  communityId: string;
  targetType: CommunityReportTargetType;
  targetId: string;
  postId?: string;
  targetAuthorUid?: string;
  targetAuthorUsername?: string;
  excerpt: string;
  reason: string;
  details: string;
  reporterUid: string;
  reporterUsername: string;
  status: 'open' | 'resolved' | 'dismissed' | 'escalated';
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  resolutionNote?: string;
};

export type CommunityWarningRecord = {
  id: string;
  communityId: string;
  targetUid: string;
  targetUsername: string;
  issuedByUid: string;
  issuedByUsername: string;
  reason: string;
  createdAt: string;
};

export function normalizeCommunityUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^\/?c\//, '')
    .replace(/^@+/, '')
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function validateCommunityUsername(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const cleaned = raw.trim().toLowerCase().replace(/^\/?c\//, '').replace(/^@+/, '');
  if (!cleaned) {
    return { valid: false, normalized: '', error: 'Community username is required.' };
  }
  if (/\s/.test(cleaned)) {
    return { valid: false, normalized: cleaned, error: 'Username cannot contain spaces.' };
  }
  if (!/^[a-z0-9-]+$/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Use only lowercase letters, numbers, and hyphens.',
    };
  }
  if (cleaned.startsWith('-') || cleaned.endsWith('-')) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Username cannot start or end with a hyphen.',
    };
  }
  if (cleaned.includes('--')) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Username cannot contain consecutive hyphens.',
    };
  }
  if (cleaned.length < COMMUNITY_LIMITS.usernameMin) {
    return {
      valid: false,
      normalized: cleaned,
      error: `Username must be at least ${COMMUNITY_LIMITS.usernameMin} characters.`,
    };
  }
  if (cleaned.length > COMMUNITY_LIMITS.usernameMax) {
    return {
      valid: false,
      normalized: cleaned,
      error: `Username must be ${COMMUNITY_LIMITS.usernameMax} characters or fewer.`,
    };
  }
  if (RESERVED_COMMUNITY_USERNAMES.has(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'That community username is reserved.',
    };
  }
  return { valid: true, normalized: cleaned };
}

const PRIVATE_HOST_RE =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[?::1\]?$|172\.(1[6-9]|2\d|3[0-1])\.)/i;

export function validateCommunityHttpsUrl(
  raw: string,
  opts?: { required?: boolean; label?: string },
): { valid: boolean; url?: string; error?: string } {
  const label = opts?.label ?? 'URL';
  const trimmed = raw.trim();
  if (!trimmed) {
    if (opts?.required) {
      return { valid: false, error: `${label} is required.` };
    }
    return { valid: true, url: undefined };
  }
  if (trimmed.length > COMMUNITY_LIMITS.urlMax) {
    return {
      valid: false,
      error: `${label} must be ${COMMUNITY_LIMITS.urlMax} characters or fewer.`,
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: `Enter a valid HTTPS ${label.toLowerCase()}.` };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: `${label} must start with https://` };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: `${label} cannot include embedded credentials.` };
  }
  if (!parsed.hostname || !parsed.hostname.includes('.') || PRIVATE_HOST_RE.test(parsed.hostname)) {
    return { valid: false, error: `${label} must use a public external domain.` };
  }
  return { valid: true, url: parsed.toString() };
}

export const ROLE_RANK: Record<CommunityRole, number> = {
  owner: 4,
  admin: 3,
  moderator: 2,
  member: 1,
};

export function getRoleLabel(role: CommunityRole): string {
  if (role === 'owner') return 'Owner';
  if (role === 'admin') return 'Admin';
  if (role === 'moderator') return 'Moderator';
  return 'Member';
}

export function canManageCommunitySettings(role: CommunityRole | null): boolean {
  return role === 'owner' || role === 'admin';
}

export function canReviewJoinRequests(role: CommunityRole | null): boolean {
  return role === 'owner' || role === 'admin';
}

export function canModerateCommunity(role: CommunityRole | null): boolean {
  return role === 'owner' || role === 'admin' || role === 'moderator';
}

export function canActOnMember(
  actorRole: CommunityRole | null,
  targetRole: CommunityRole,
): boolean {
  if (!actorRole) return false;
  return ROLE_RANK[actorRole] > ROLE_RANK[targetRole];
}

export function canAssignRole(
  actorRole: CommunityRole | null,
  targetCurrentRole: CommunityRole,
  nextRole: CommunityRole,
): boolean {
  if (!actorRole || nextRole === 'owner') return false;
  if (targetCurrentRole === 'owner') return false;
  if (actorRole === 'owner') {
    return nextRole === 'admin' || nextRole === 'moderator' || nextRole === 'member';
  }
  if (actorRole === 'admin') {
    // Admins can manage moderators and members only (never other admins or owner)
    if (targetCurrentRole === 'admin') return false;
    return nextRole === 'moderator' || nextRole === 'member';
  }
  return false;
}

export function createDefaultCommunityChannels(): CommunityChannel[] {
  return [
    {
      id: 'ch_announcements',
      slug: 'announcements',
      name: 'announcements',
      description: 'Official updates and pinned notices from community staff.',
      staffOnly: true,
      order: 0,
    },
    {
      id: 'ch_general',
      slug: 'general',
      name: 'general',
      description: 'Everyday discussions, introductions, and casual threads.',
      staffOnly: false,
      order: 1,
    },
    {
      id: 'ch_help',
      slug: 'help-desk',
      name: 'help-desk',
      description: 'Ask questions, share what you tried, and get peer answers.',
      staffOnly: false,
      order: 2,
    },
    {
      id: 'ch_resources',
      slug: 'resources',
      name: 'resources',
      description: 'Curated study guides, notes, videos, and helpful links.',
      staffOnly: false,
      order: 3,
    },
  ];
}

export function createDefaultCommunityOnboarding(communityName: string): CommunityOnboardingConfig {
  return {
    enabled: true,
    welcomeTitle: `Welcome to ${communityName}`,
    welcomeMessage:
      'Pick a couple of quick preferences so we can personalize your member tags and help you jump right into the conversation.',
    requireRulesAgreement: true,
    prompts: [
      {
        id: 'prompt_goal',
        question: 'What brings you here?',
        required: false,
        multiple: true,
        options: [
          {
            id: 'opt_learn',
            label: 'Learn & ask questions',
            description: 'Get stuck-point help and explore new concepts.',
            assignsTag: 'Learner',
          },
          {
            id: 'opt_help',
            label: 'Help fellow students',
            description: 'Answer questions and share study tips.',
            assignsTag: 'Helper',
          },
          {
            id: 'opt_discuss',
            label: 'Casual discussions',
            description: 'Hang out, vote in polls, and share ideas.',
            assignsTag: 'Regular',
          },
          {
            id: 'opt_resources',
            label: 'Find & share resources',
            description: 'Collect notes, links, and project showcases.',
            assignsTag: 'Curator',
          },
        ],
      },
    ],
    starterActions: [
      {
        id: 'act_intro',
        title: 'Say hello in #general',
        description: 'Write a quick post introducing yourself to the community.',
        actionType: 'compose_post',
      },
      {
        id: 'act_resources',
        title: 'Browse shared resources',
        description: 'Check out helpful links and study guides shared by members.',
        actionType: 'view_resources',
      },
      {
        id: 'act_about',
        title: 'Meet the community leadership',
        description: 'See who runs this space and review the full guidelines.',
        actionType: 'view_about',
      },
    ],
  };
}

export function createEmptyRolePermissions(): CommunityRolePermissions {
  return {
    canPostInStaffChannels: false,
    canPinPosts: false,
    canDeleteAnyPost: false,
    canCreatePolls: true,
    canPostLinksAndImages: true,
    canManageJoinRequests: false,
    canWarnOrRestrictMembers: false,
    canManageChannels: false,
    canManageRoles: false,
    canBypassSlowMode: false,
    canAcceptAnyAnswer: false,
  };
}

export function createDefaultCommunitySettings(): CommunitySettings {
  return {
    allowGeneralPosts: true,
    allowQuestions: true,
    allowPolls: true,
    allowResources: true,
    allowImages: true,
    allowExternalLinks: true,
    allowComments: true,
    readOnlyMode: false,
    slowModeSeconds: 0,
    defaultPostSort: 'latest',
    autoAssignCustomRoleId: null,
    showMemberListToGuests: true,
    showInsightsWidget: true,
    announcementBanner: '',
    blockedKeywords: [],
    minPostLength: 0,
  };
}

export function hasCommunityPermission(
  role: CommunityRole | null | undefined,
  customRole: Pick<CommunityCustomRole, 'permissions'> | null | undefined,
  perm: CommunityRolePermissionKey,
): boolean {
  if (role === 'owner' || role === 'admin') return true;
  if (role === 'moderator') {
    if (perm === 'canManageRoles' || perm === 'canManageChannels') {
      return Boolean(customRole?.permissions?.[perm]);
    }
    return true;
  }
  return Boolean(customRole?.permissions?.[perm]);
}


