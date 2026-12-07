import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir.ts';
import {
  COMMUNITY_CATEGORY_MAP,
  COMMUNITY_LIMITS,
  COMMUNITY_ROLE_COLORS,
  COMMUNITY_ROLE_ICONS,
  ROLE_RANK,
  canActOnMember,
  canAssignRole,
  canManageCommunitySettings,
  canModerateCommunity,
  canReviewJoinRequests,
  createDefaultCommunityChannels,
  createDefaultCommunityOnboarding,
  createDefaultCommunitySettings,
  createEmptyRolePermissions,
  hasCommunityPermission,
  isValidCommunityCategory,
  validateCommunityHttpsUrl,
  validateCommunityUsername,
  type CommunityCategoryId,
  type CommunityChannel,
  type CommunityComment,
  type CommunityContributorSummary,
  type CommunityCustomRole,
  type CommunityCustomRoleColor,
  type CommunityCustomRoleIcon,
  type CommunityCustomRoleSummary,
  type CommunityDetail,
  type CommunityExternalLink,
  type CommunityInsights,
  type CommunityJoinRequest,
  type CommunityMemberProfile,
  type CommunityOnboardingConfig,
  type CommunityOnboardingOption,
  type CommunityOnboardingPrompt,
  type CommunityPoll,
  type CommunityPost,
  type CommunityPostSort,
  type CommunityPostType,
  type CommunityPrivacy,
  type CommunityReportRecord,
  type CommunityReportTargetType,
  type CommunityRole,
  type CommunityRolePermissions,
  type CommunityRule,
  type CommunitySettings,
  type CommunityStarterAction,
  type CommunityStarterActionType,
  type CommunitySummary,
  type CommunityWarningRecord,
  type MembershipStatus,
} from '../src/lib/communityTypes.ts';
import {
  isDefaultImageTransform,
  sanitizeImageTransform,
  type ImageTransform,
} from '../src/lib/imageTransform.ts';
import { AVATAR_COLORS, AVATAR_PRESETS, type AvatarColorId, type AvatarPresetId } from '../src/lib/validation.ts';

export type ActorIdentitySnapshot = {
  uid: string;
  username: string;
  displayName?: string;
  avatarColor?: string;
  avatarPreset?: string;
  avatarUrl?: string;
};

type StoredCommunity = {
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
  sharePostsToMainFeed?: boolean;
  ownerId: string;
  ownerUsername: string;
  ownerDisplayName?: string;
  rules: CommunityRule[];
  channels?: CommunityChannel[];
  customRoles?: CommunityCustomRole[];
  settings?: CommunitySettings;
  onboarding?: CommunityOnboardingConfig;
  createdAt: string;
  updatedAt: string;
  status: 'active' | 'deleted';
};

type StoredMember = CommunityMemberProfile & {
  lastVisitedAt?: string;
  onboardingCompleted?: boolean;
  onboardingCompletedAt?: string;
  onboardingAnswers?: Record<string, string[]>;
  selectedTags?: string[];
  rulesAcceptedAt?: string;
};

type StoredPost = Omit<
  CommunityPost,
  | 'communityUsername'
  | 'communityName'
  | 'authorRole'
  | 'authorCustomRole'
  | 'authorTags'
  | 'channelId'
  | 'channelName'
  | 'viewerReacted'
  | 'viewerSaved'
  | 'viewerVotedOptionIds'
> & {
  channelId?: string;
  reactions: Record<string, true>;
  savedBy: Record<string, true>;
  pollVotes: Record<string, string[]>;
  deleted?: boolean;
  removedReason?: string;
};

type StoredComment = Omit<CommunityComment, 'authorRole' | 'authorCustomRole'> & {
  deleted?: boolean;
};

type PersistedCommunitiesState = {
  version: 1;
  communities: Record<string, StoredCommunity>;
  usernameIndex: Record<string, string>; // usernameLower -> communityId
  members: Record<string, Record<string, StoredMember>>; // communityId -> uid -> member
  joinRequests: Record<string, Record<string, CommunityJoinRequest>>; // communityId -> uid -> req
  posts: Record<string, Record<string, StoredPost>>; // communityId -> postId -> post
  comments: Record<string, Record<string, StoredComment[]>>; // communityId -> postId -> comments
  reports: Record<string, CommunityReportRecord[]>; // communityId -> reports
  warnings: Record<string, CommunityWarningRecord[]>; // communityId -> warnings
};

const DATA_DIR = resolveDataDir('.vynlo-data');
const STATE_FILE = path.join(DATA_DIR, 'communities-state.json');

const VALID_COLORS = new Set<string>(AVATAR_COLORS.map((c) => c.id));
const VALID_PRESETS = new Set<string>(AVATAR_PRESETS.map((p) => p.id));

function normalizeColor(raw?: string): AvatarColorId {
  return raw && VALID_COLORS.has(raw) ? (raw as AvatarColorId) : 'cobalt';
}

function normalizePreset(raw?: string): AvatarPresetId {
  return raw && VALID_PRESETS.has(raw) ? (raw as AvatarPresetId) : 'initials';
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function cleanMultiline(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

function createEmptyState(): PersistedCommunitiesState {
  return {
    version: 1,
    communities: {},
    usernameIndex: {},
    members: {},
    joinRequests: {},
    posts: {},
    comments: {},
    reports: {},
    warnings: {},
  };
}

export class CommunityStoreError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = 'CommunityStoreError';
  }
}

class CommunityStore {
  private state: PersistedCommunitiesState;

  constructor() {
    this.state = this.load();
  }

  private load(): PersistedCommunitiesState {
    try {
      if (!fs.existsSync(STATE_FILE)) return createEmptyState();
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedCommunitiesState>;
      return {
        version: 1,
        communities: parsed.communities ?? {},
        usernameIndex: parsed.usernameIndex ?? {},
        members: parsed.members ?? {},
        joinRequests: parsed.joinRequests ?? {},
        posts: parsed.posts ?? {},
        comments: parsed.comments ?? {},
        reports: parsed.reports ?? {},
        warnings: parsed.warnings ?? {},
      };
    } catch {
      return createEmptyState();
    }
  }

  private persist(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = `${STATE_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, STATE_FILE);
    } catch (err) {
      console.error('[communityStore] Failed to persist state:', err);
    }
  }

  private getActiveCommunityOrThrow(communityId: string): StoredCommunity {
    const comm = this.state.communities[communityId];
    if (!comm || comm.status !== 'active') {
      throw new CommunityStoreError(404, 'NOT_FOUND', 'Community not found.');
    }
    return comm;
  }

  private countApprovedMembers(communityId: string): number {
    const map = this.state.members[communityId] ?? {};
    let count = 0;
    for (const m of Object.values(map)) {
      if (m.status === 'approved') count += 1;
    }
    return count;
  }

  private countActivePosts(communityId: string): number {
    const map = this.state.posts[communityId] ?? {};
    let count = 0;
    for (const p of Object.values(map)) {
      if (!p.deleted) count += 1;
    }
    return count;
  }

  private getViewerMembership(
    communityId: string,
    viewerUid: string,
  ): {
    status: MembershipStatus;
    role: CommunityRole | null;
    member?: StoredMember;
  } {
    const member = this.state.members[communityId]?.[viewerUid];
    if (member) {
      if (member.status === 'approved') {
        return { status: 'approved', role: member.role, member };
      }
      if (member.status === 'banned') {
        return { status: 'banned', role: null, member };
      }
    }
    const req = this.state.joinRequests[communityId]?.[viewerUid];
    if (req && req.status === 'pending') {
      return { status: 'pending', role: null };
    }
    if (member && member.status === 'removed') {
      return { status: 'removed', role: null, member };
    }
    return { status: 'none', role: null };
  }

  private countUnreadPosts(communityId: string, viewerUid: string): number {
    const member = this.state.members[communityId]?.[viewerUid];
    if (!member || member.status !== 'approved') return 0;
    const cutoff = member.lastVisitedAt ? Date.parse(member.lastVisitedAt) : Date.parse(member.joinedAt);
    if (!Number.isFinite(cutoff)) return 0;
    const map = this.state.posts[communityId] ?? {};
    let unread = 0;
    for (const p of Object.values(map)) {
      if (p.deleted || p.authorId === viewerUid) continue;
      if (Date.parse(p.createdAt) > cutoff) unread += 1;
    }
    return unread;
  }

  private toSummary(comm: StoredCommunity, viewerUid: string): CommunitySummary {
    const vm = this.getViewerMembership(comm.id, viewerUid);
    return {
      id: comm.id,
      name: comm.name,
      username: comm.username,
      description: comm.description,
      category: comm.category,
      avatarUrl: comm.avatarUrl,
      avatarTransform: comm.avatarUrl ? comm.avatarTransform ?? null : null,
      bannerUrl: comm.bannerUrl,
      bannerTransform: comm.bannerUrl ? comm.bannerTransform ?? null : null,
      privacy: comm.privacy,
      sharePostsToMainFeed: comm.privacy === 'public' && comm.sharePostsToMainFeed === true,
      ownerId: comm.ownerId,
      ownerUsername: comm.ownerUsername,
      ownerDisplayName: comm.ownerDisplayName,
      memberCount: this.countApprovedMembers(comm.id),
      postCount: comm.privacy === 'private' && vm.status !== 'approved' ? 0 : this.countActivePosts(comm.id),
      createdAt: comm.createdAt,
      updatedAt: comm.updatedAt,
      status: comm.status,
      viewerStatus: vm.status,
      viewerRole: vm.role,
      viewerPostingRestricted: vm.member?.postingRestricted === true,
      unreadPostCount: vm.status === 'approved' ? this.countUnreadPosts(comm.id, viewerUid) : 0,
    };
  }

  private requireApprovedRole(communityId: string, uid: string): StoredMember {
    const member = this.state.members[communityId]?.[uid];
    if (!member || member.status !== 'approved') {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'You must be an approved member of this community.');
    }
    return member;
  }

  private getEffectiveCustomRoles(comm: StoredCommunity): CommunityCustomRole[] {
    if (!Array.isArray(comm.customRoles)) return [];
    return [...comm.customRoles].sort((a, b) => a.order - b.order);
  }

  private resolveMemberCustomRole(
    comm: StoredCommunity,
    member: StoredMember | undefined,
  ): CommunityCustomRole | null {
    if (!member || member.status !== 'approved' || !member.customRoleId) return null;
    return this.getEffectiveCustomRoles(comm).find((r) => r.id === member.customRoleId) ?? null;
  }

  private toCustomRoleSummary(role: CommunityCustomRole | null): CommunityCustomRoleSummary | null {
    if (!role) return null;
    return {
      id: role.id,
      name: role.name,
      color: role.color,
      icon: role.icon,
      description: role.description || undefined,
    };
  }

  private getEffectiveSettings(comm: StoredCommunity): CommunitySettings {
    const defaults = createDefaultCommunitySettings();
    const s = comm.settings;
    if (!s || typeof s !== 'object') return defaults;
    const validSorts: CommunityPostSort[] = ['latest', 'top', 'discussed', 'unanswered'];
    const customRoleIds = new Set(this.getEffectiveCustomRoles(comm).map((r) => r.id));
    return {
      allowGeneralPosts: s.allowGeneralPosts !== false,
      allowQuestions: s.allowQuestions !== false,
      allowPolls: s.allowPolls !== false,
      allowResources: s.allowResources !== false,
      allowImages: s.allowImages !== false,
      allowExternalLinks: s.allowExternalLinks !== false,
      allowComments: s.allowComments !== false,
      readOnlyMode: s.readOnlyMode === true,
      slowModeSeconds:
        typeof s.slowModeSeconds === 'number' && Number.isFinite(s.slowModeSeconds)
          ? Math.min(3600, Math.max(0, Math.floor(s.slowModeSeconds)))
          : 0,
      defaultPostSort: validSorts.includes(s.defaultPostSort) ? s.defaultPostSort : 'latest',
      autoAssignCustomRoleId:
        typeof s.autoAssignCustomRoleId === 'string' && customRoleIds.has(s.autoAssignCustomRoleId)
          ? s.autoAssignCustomRoleId
          : null,
      showMemberListToGuests: s.showMemberListToGuests !== false,
      showInsightsWidget: s.showInsightsWidget !== false,
      announcementBanner:
        typeof s.announcementBanner === 'string' ? cleanText(s.announcementBanner, 200) : '',
      blockedKeywords: Array.isArray(s.blockedKeywords)
        ? s.blockedKeywords
            .filter((k): k is string => typeof k === 'string' && k.trim().length >= 2)
            .map((k) => k.trim().toLowerCase().slice(0, 40))
            .slice(0, 30)
        : [],
      minPostLength:
        typeof s.minPostLength === 'number' && Number.isFinite(s.minPostLength)
          ? Math.min(200, Math.max(0, Math.floor(s.minPostLength)))
          : 0,
    };
  }

  private findBlockedKeyword(settings: CommunitySettings, ...texts: Array<string | undefined>): string | null {
    if (!settings.blockedKeywords.length) return null;
    const combined = texts
      .filter((t): t is string => typeof t === 'string' && t.length > 0)
      .join(' ')
      .toLowerCase();
    for (const kw of settings.blockedKeywords) {
      if (kw && combined.includes(kw)) return kw;
    }
    return null;
  }

  private sanitizeCustomRoles(rawRoles: unknown): CommunityCustomRole[] {
    if (!Array.isArray(rawRoles)) {
      throw new CommunityStoreError(400, 'INVALID_ROLES', 'Roles must be an array.');
    }
    const validColors = new Set<string>(COMMUNITY_ROLE_COLORS.map((c) => c.id));
    const validIcons = new Set<string>(COMMUNITY_ROLE_ICONS.map((i) => i.id));
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const cleaned: CommunityCustomRole[] = [];

    for (const item of rawRoles.slice(0, 12)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const name = cleanText(obj.name, 32);
      if (name.length < 2) {
        throw new CommunityStoreError(
          400,
          'INVALID_ROLE',
          `Role ${cleaned.length + 1} needs a name between 2 and 32 characters.`,
        );
      }
      const lower = name.toLowerCase();
      if (seenNames.has(lower)) {
        throw new CommunityStoreError(
          400,
          'DUPLICATE_ROLE',
          `Duplicate role name "${name}". Choose a unique name.`,
        );
      }
      seenNames.add(lower);

      const rawId =
        typeof obj.id === 'string' && /^role_[a-zA-Z0-9_-]{3,40}$/.test(obj.id)
          ? obj.id
          : `role_${crypto.randomBytes(5).toString('hex')}`;
      const id = seenIds.has(rawId) ? `role_${crypto.randomBytes(5).toString('hex')}` : rawId;
      seenIds.add(id);

      const color: CommunityCustomRoleColor =
        typeof obj.color === 'string' && validColors.has(obj.color)
          ? (obj.color as CommunityCustomRoleColor)
          : 'violet';
      const icon: CommunityCustomRoleIcon =
        typeof obj.icon === 'string' && validIcons.has(obj.icon)
          ? (obj.icon as CommunityCustomRoleIcon)
          : 'award';
      const description = cleanText(obj.description, 120);

      const basePerms = createEmptyRolePermissions();
      const rawPerms = (obj.permissions && typeof obj.permissions === 'object'
        ? obj.permissions
        : {}) as Record<string, unknown>;
      const permissions: CommunityRolePermissions = {
        canPostInStaffChannels: rawPerms.canPostInStaffChannels === true,
        canPinPosts: rawPerms.canPinPosts === true,
        canDeleteAnyPost: rawPerms.canDeleteAnyPost === true,
        canCreatePolls:
          typeof rawPerms.canCreatePolls === 'boolean'
            ? rawPerms.canCreatePolls
            : basePerms.canCreatePolls,
        canPostLinksAndImages:
          typeof rawPerms.canPostLinksAndImages === 'boolean'
            ? rawPerms.canPostLinksAndImages
            : basePerms.canPostLinksAndImages,
        canManageJoinRequests: rawPerms.canManageJoinRequests === true,
        canWarnOrRestrictMembers: rawPerms.canWarnOrRestrictMembers === true,
        canManageChannels: rawPerms.canManageChannels === true,
        canManageRoles: rawPerms.canManageRoles === true,
        canBypassSlowMode: rawPerms.canBypassSlowMode === true,
        canAcceptAnyAnswer: rawPerms.canAcceptAnyAnswer === true,
      };

      cleaned.push({
        id,
        name,
        description,
        color,
        icon,
        permissions,
        order: cleaned.length,
      });
    }
    return cleaned;
  }

  private requireCanViewContent(comm: StoredCommunity, viewerUid: string): void {
    if (comm.privacy === 'public') return;
    const vm = this.getViewerMembership(comm.id, viewerUid);
    if (vm.status !== 'approved') {
      throw new CommunityStoreError(
        403,
        'PRIVATE_COMMUNITY',
        'This is a private community. Join request approval is required to view its content.',
      );
    }
  }

  private sanitizeRules(rawRules: unknown): CommunityRule[] {
    if (!Array.isArray(rawRules)) return [];
    const cleaned: CommunityRule[] = [];
    for (const item of rawRules.slice(0, COMMUNITY_LIMITS.maxRules)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const title = cleanText(obj.title, COMMUNITY_LIMITS.ruleTitleMax);
      const description = cleanMultiline(obj.description, COMMUNITY_LIMITS.ruleDescriptionMax);
      if (!title && !description) continue;
      if (!title) {
        throw new CommunityStoreError(
          400,
          'INVALID_RULE',
          `Rule ${cleaned.length + 1} needs a title before saving.`,
        );
      }
      const existingId =
        typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{3,64}$/.test(obj.id)
          ? obj.id
          : `rule_${crypto.randomBytes(5).toString('hex')}`;
      cleaned.push({
        id: existingId,
        title,
        description,
        order: cleaned.length,
      });
    }
    return cleaned;
  }

  private normalizeImageTransform(raw: unknown, hasUrl: boolean): ImageTransform | null {
    if (!hasUrl || raw === null || raw === undefined) return null;
    const sanitized = sanitizeImageTransform(raw);
    return isDefaultImageTransform(sanitized) ? null : sanitized;
  }

  private getEffectiveChannels(comm: StoredCommunity): CommunityChannel[] {
    if (Array.isArray(comm.channels) && comm.channels.length > 0) {
      return [...comm.channels].sort((a, b) => a.order - b.order);
    }
    return createDefaultCommunityChannels();
  }

  private getEffectiveOnboarding(comm: StoredCommunity): CommunityOnboardingConfig {
    if (comm.onboarding && typeof comm.onboarding === 'object') {
      return comm.onboarding;
    }
    return createDefaultCommunityOnboarding(comm.name);
  }

  private getDefaultMemberChannelId(channels: CommunityChannel[]): string {
    const open = channels.find((c) => !c.staffOnly && c.slug === 'general')
      ?? channels.find((c) => !c.staffOnly)
      ?? channels[0];
    return open?.id ?? 'ch_general';
  }

  private resolvePostChannelId(comm: StoredCommunity, post: StoredPost, channels: CommunityChannel[]): string {
    if (post.channelId && channels.some((c) => c.id === post.channelId)) {
      return post.channelId;
    }
    if (post.type === 'question') {
      const help = channels.find((c) => c.slug === 'help-desk' && !c.staffOnly);
      if (help) return help.id;
    }
    if (post.type === 'resource') {
      const res = channels.find((c) => c.slug === 'resources' && !c.staffOnly);
      if (res) return res.id;
    }
    return this.getDefaultMemberChannelId(channels);
  }

  private sanitizeChannels(raw: unknown): CommunityChannel[] {
    if (!Array.isArray(raw)) {
      throw new CommunityStoreError(400, 'INVALID_CHANNELS', 'Channels must be a list.');
    }
    const usedSlugs = new Set<string>();
    const cleaned: CommunityChannel[] = [];
    for (const item of raw.slice(0, COMMUNITY_LIMITS.maxChannels)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const rawName = cleanText(obj.name, COMMUNITY_LIMITS.channelNameMax);
      const slug = rawName
        .toLowerCase()
        .replace(/^#+/, '')
        .replace(/[^a-z0-9-\s]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, COMMUNITY_LIMITS.channelNameMax);
      if (!slug || usedSlugs.has(slug)) continue;
      usedSlugs.add(slug);
      const id =
        typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{3,48}$/.test(obj.id)
          ? obj.id
          : `ch_${crypto.randomBytes(5).toString('hex')}`;
      cleaned.push({
        id,
        slug,
        name: slug,
        description: cleanText(obj.description, COMMUNITY_LIMITS.channelDescMax),
        staffOnly: Boolean(obj.staffOnly),
        order: cleaned.length,
      });
    }
    if (cleaned.length === 0) {
      throw new CommunityStoreError(400, 'EMPTY_CHANNELS', 'Keep at least one channel in your community.');
    }
    if (!cleaned.some((c) => !c.staffOnly)) {
      throw new CommunityStoreError(
        400,
        'NO_MEMBER_CHANNEL',
        'At least one channel must allow regular members to post.',
      );
    }
    return cleaned;
  }

  private sanitizeOnboardingConfig(
    raw: unknown,
    communityName: string,
  ): CommunityOnboardingConfig {
    if (!raw || typeof raw !== 'object') {
      throw new CommunityStoreError(400, 'INVALID_ONBOARDING', 'Invalid onboarding configuration.');
    }
    const obj = raw as Record<string, unknown>;
    const enabled = Boolean(obj.enabled);
    const welcomeTitle =
      cleanText(obj.welcomeTitle, COMMUNITY_LIMITS.welcomeTitleMax) ||
      `Welcome to ${communityName}`;
    const welcomeMessage = cleanMultiline(
      obj.welcomeMessage,
      COMMUNITY_LIMITS.welcomeMessageMax,
    );
    const requireRulesAgreement = Boolean(obj.requireRulesAgreement);

    const prompts: CommunityOnboardingPrompt[] = [];
    if (Array.isArray(obj.prompts)) {
      const slice = obj.prompts.slice(0, COMMUNITY_LIMITS.maxOnboardingPrompts);
      for (let i = 0; i < slice.length; i += 1) {
        const p = slice[i];
        if (!p || typeof p !== 'object') continue;
        const pObj = p as Record<string, unknown>;
        const question = cleanText(pObj.question, COMMUNITY_LIMITS.promptQuestionMax);
        const options: CommunityOnboardingOption[] = [];
        if (Array.isArray(pObj.options)) {
          for (const o of pObj.options.slice(0, COMMUNITY_LIMITS.maxPromptOptions)) {
            if (!o || typeof o !== 'object') continue;
            const oObj = o as Record<string, unknown>;
            const label = cleanText(oObj.label, COMMUNITY_LIMITS.optionLabelMax);
            if (!label) continue;
            const description =
              cleanText(oObj.description, COMMUNITY_LIMITS.optionDescMax) || undefined;
            const assignsTag =
              cleanText(oObj.assignsTag, COMMUNITY_LIMITS.tagLabelMax) || undefined;
            const optId =
              typeof oObj.id === 'string' && /^[a-zA-Z0-9_-]{2,48}$/.test(oObj.id)
                ? oObj.id
                : `opt_${crypto.randomBytes(4).toString('hex')}`;
            options.push({ id: optId, label, description, assignsTag });
          }
        }
        // Skip completely untouched blank rows only
        if (!question && options.length === 0) continue;
        if (!question) {
          throw new CommunityStoreError(
            400,
            'INVALID_ONBOARDING_PROMPT',
            `Question ${i + 1} is missing its question text.`,
          );
        }
        if (options.length < 2) {
          throw new CommunityStoreError(
            400,
            'INVALID_ONBOARDING_PROMPT',
            `Question "${question}" needs at least 2 filled answer options.`,
          );
        }
        const promptId =
          typeof pObj.id === 'string' && /^[a-zA-Z0-9_-]{2,48}$/.test(pObj.id)
            ? pObj.id
            : `prompt_${crypto.randomBytes(4).toString('hex')}`;
        prompts.push({
          id: promptId,
          question,
          required: Boolean(pObj.required),
          multiple: Boolean(pObj.multiple),
          options,
        });
      }
    }

    const validActionTypes = new Set<CommunityStarterActionType>([
      'compose_post',
      'view_pinned',
      'view_resources',
      'view_about',
      'none',
    ]);
    const starterActions: CommunityStarterAction[] = [];
    if (Array.isArray(obj.starterActions)) {
      for (const a of obj.starterActions.slice(0, COMMUNITY_LIMITS.maxStarterActions)) {
        if (!a || typeof a !== 'object') continue;
        const aObj = a as Record<string, unknown>;
        const title = cleanText(aObj.title, 72);
        if (!title) continue;
        const description = cleanText(aObj.description, 150);
        const actionType: CommunityStarterActionType =
          typeof aObj.actionType === 'string' &&
          validActionTypes.has(aObj.actionType as CommunityStarterActionType)
            ? (aObj.actionType as CommunityStarterActionType)
            : 'none';
        const actId =
          typeof aObj.id === 'string' && /^[a-zA-Z0-9_-]{2,48}$/.test(aObj.id)
            ? aObj.id
            : `act_${crypto.randomBytes(4).toString('hex')}`;
        starterActions.push({ id: actId, title, description, actionType });
      }
    }

    return {
      enabled,
      welcomeTitle,
      welcomeMessage,
      requireRulesAgreement,
      prompts,
      starterActions,
      updatedAt: new Date().toISOString(),
    };
  }

  private computeInsights(comm: StoredCommunity): CommunityInsights {
    const activePosts = Object.values(this.state.posts[comm.id] ?? {}).filter((p) => !p.deleted);
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let postsThisWeek = 0;
    let questionsCount = 0;
    let solvedQuestionsCount = 0;

    const counts = new Map<string, { posts: number; comments: number }>();
    const bump = (uid: string, kind: 'posts' | 'comments') => {
      const cur = counts.get(uid) ?? { posts: 0, comments: 0 };
      cur[kind] += 1;
      counts.set(uid, cur);
    };

    const resources: CommunityInsights['recentResources'] = [];

    for (const p of activePosts) {
      if (Date.parse(p.createdAt) >= weekAgo) postsThisWeek += 1;
      if (p.type === 'question') {
        questionsCount += 1;
        if (p.acceptedCommentId) solvedQuestionsCount += 1;
      }
      bump(p.authorId, 'posts');

      if (p.externalLink?.url) {
        resources.push({
          postId: p.id,
          title: p.externalLink.title || p.title || p.externalLink.domain,
          url: p.externalLink.url,
          domain: p.externalLink.domain,
          authorUsername: p.authorUsername,
          createdAt: p.createdAt,
        });
      }

      const postComments = this.state.comments[comm.id]?.[p.id] ?? [];
      for (const c of postComments) {
        if (!c.deleted) bump(c.authorId, 'comments');
      }
    }

    resources.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const membersMap = this.state.members[comm.id] ?? {};
    let onboardingCompletedCount = 0;
    const topContributors: CommunityContributorSummary[] = [];

    for (const m of Object.values(membersMap)) {
      if (m.status !== 'approved') continue;
      if (m.onboardingCompleted) onboardingCompletedCount += 1;
      const stat = counts.get(m.uid);
      if (!stat) continue;
      const score = stat.posts * 3 + stat.comments;
      if (score <= 0) continue;
      topContributors.push({
        uid: m.uid,
        username: m.username,
        displayName: m.displayName,
        avatarColor: m.avatarColor,
        avatarPreset: m.avatarPreset,
        avatarUrl: m.avatarUrl,
        role: m.role,
        postCount: stat.posts,
        commentCount: stat.comments,
        score,
      });
    }

    topContributors.sort((a, b) => b.score - a.score || b.postCount - a.postCount);

    return {
      postsThisWeek,
      questionsCount,
      solvedQuestionsCount,
      onboardingCompletedCount,
      topContributors: topContributors.slice(0, 5),
      recentResources: resources.slice(0, 5),
    };
  }

  // ---------------------------------------------------------------------------
  // Username availability & Creation
  // ---------------------------------------------------------------------------

  checkUsernameAvailability(
    rawUsername: string,
    excludeCommunityId?: string,
  ): { available: boolean; normalized: string; error?: string } {
    const checked = validateCommunityUsername(rawUsername);
    if (!checked.valid) {
      return { available: false, normalized: checked.normalized, error: checked.error };
    }
    const existingId = this.state.usernameIndex[checked.normalized];
    if (existingId && existingId !== excludeCommunityId) {
      const existing = this.state.communities[existingId];
      if (existing && existing.status === 'active') {
        return {
          available: false,
          normalized: checked.normalized,
          error: 'That community username is already taken.',
        };
      }
    }
    return { available: true, normalized: checked.normalized };
  }

  createCommunity(
    owner: ActorIdentitySnapshot,
    payload: {
      name: unknown;
      username: unknown;
      description: unknown;
      category: unknown;
      avatarUrl: unknown;
      avatarTransform?: unknown;
      bannerUrl?: unknown;
      bannerTransform?: unknown;
      privacy: unknown;
      sharePostsToMainFeed?: unknown;
      rules?: unknown;
    },
  ): CommunityDetail {
    const name = cleanText(payload.name, COMMUNITY_LIMITS.nameMax);
    if (name.length < COMMUNITY_LIMITS.nameMin) {
      throw new CommunityStoreError(
        400,
        'INVALID_NAME',
        `Community name must be at least ${COMMUNITY_LIMITS.nameMin} characters.`,
      );
    }

    const usernameCheck = this.checkUsernameAvailability(
      typeof payload.username === 'string' ? payload.username : '',
    );
    if (!usernameCheck.available) {
      throw new CommunityStoreError(
        409,
        'USERNAME_UNAVAILABLE',
        usernameCheck.error || 'Community username is unavailable.',
      );
    }

    const description = cleanMultiline(payload.description, COMMUNITY_LIMITS.descriptionMax);
    if (description.length < COMMUNITY_LIMITS.descriptionMin) {
      throw new CommunityStoreError(
        400,
        'INVALID_DESCRIPTION',
        `Description must be at least ${COMMUNITY_LIMITS.descriptionMin} characters.`,
      );
    }

    if (!isValidCommunityCategory(payload.category)) {
      throw new CommunityStoreError(400, 'INVALID_CATEGORY', 'Select a valid community category.');
    }

    const avatarCheck = validateCommunityHttpsUrl(
      typeof payload.avatarUrl === 'string' ? payload.avatarUrl : '',
      { required: false, label: 'Avatar image URL' },
    );
    if (!avatarCheck.valid) {
      throw new CommunityStoreError(400, 'INVALID_AVATAR_URL', avatarCheck.error!);
    }

    const bannerCheck = validateCommunityHttpsUrl(
      typeof payload.bannerUrl === 'string' ? payload.bannerUrl : '',
      { required: false, label: 'Banner image URL' },
    );
    if (!bannerCheck.valid) {
      throw new CommunityStoreError(400, 'INVALID_BANNER_URL', bannerCheck.error!);
    }

    const privacy: CommunityPrivacy = payload.privacy === 'private' ? 'private' : 'public';
    const rules = this.sanitizeRules(payload.rules);

    const id = `comm_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();

    const comm: StoredCommunity = {
      id,
      name,
      username: usernameCheck.normalized,
      description,
      category: payload.category,
      avatarUrl: avatarCheck.url,
      avatarTransform: this.normalizeImageTransform(payload.avatarTransform, Boolean(avatarCheck.url)),
      bannerUrl: bannerCheck.url,
      bannerTransform: this.normalizeImageTransform(payload.bannerTransform, Boolean(bannerCheck.url)),
      privacy,
      sharePostsToMainFeed: privacy === 'public' && payload.sharePostsToMainFeed === true,
      ownerId: owner.uid,
      ownerUsername: owner.username,
      ownerDisplayName: owner.displayName,
      rules,
      channels: createDefaultCommunityChannels(),
      onboarding: createDefaultCommunityOnboarding(name),
      createdAt: now,
      updatedAt: now,
      status: 'active',
    };

    this.state.communities[id] = comm;
    this.state.usernameIndex[comm.username] = id;
    this.state.members[id] = {
      [owner.uid]: {
        uid: owner.uid,
        username: owner.username,
        displayName: owner.displayName,
        avatarColor: normalizeColor(owner.avatarColor),
        avatarPreset: normalizePreset(owner.avatarPreset),
        avatarUrl: owner.avatarUrl,
        role: 'owner',
        status: 'approved',
        joinedAt: now,
        lastVisitedAt: now,
        onboardingCompleted: true,
        onboardingCompletedAt: now,
        warningCount: 0,
      },
    };
    this.state.joinRequests[id] = {};
    this.state.posts[id] = {};
    this.state.comments[id] = {};
    this.state.reports[id] = [];
    this.state.warnings[id] = [];
    this.persist();

    return this.getCommunityDetail(id, owner.uid);
  }

  // ---------------------------------------------------------------------------
  // Discovery & Details
  // ---------------------------------------------------------------------------

  listCommunities(
    viewerUid: string,
    opts?: {
      search?: string;
      category?: string;
      tab?: 'recommended' | 'popular' | 'recent' | 'unjoined' | 'mine' | 'all';
      interests?: string[];
      limit?: number;
      offset?: number;
    },
  ): {
    items: CommunitySummary[];
    total: number;
    hasMore: boolean;
    myCommunities: CommunitySummary[];
  } {
    const q = (opts?.search ?? '').trim().toLowerCase();
    const category =
      opts?.category && opts.category !== 'all' && isValidCommunityCategory(opts.category)
        ? opts.category
        : null;
    const tab = opts?.tab ?? 'recommended';
    const userInterests = new Set((opts?.interests ?? []).map((s) => s.toLowerCase()));
    const limit = Math.min(40, Math.max(1, Math.floor(opts?.limit ?? 12)));
    const offset = Math.max(0, Math.floor(opts?.offset ?? 0));

    const allActive = Object.values(this.state.communities).filter((c) => c.status === 'active');
    const summaries = allActive.map((c) => this.toSummary(c, viewerUid));

    const myCommunities = summaries
      .filter((s) => s.viewerStatus === 'approved')
      .sort((a, b) => (b.unreadPostCount ?? 0) - (a.unreadPostCount ?? 0) || a.name.localeCompare(b.name));

    let filtered = summaries;
    if (tab === 'mine') {
      filtered = myCommunities;
    } else if (tab === 'unjoined') {
      filtered = filtered.filter((s) => s.viewerStatus !== 'approved');
    }

    if (category) {
      filtered = filtered.filter((s) => s.category === category);
    }

    if (q) {
      filtered = filtered.filter((s) => {
        const catLabel = COMMUNITY_CATEGORY_MAP[s.category]?.label.toLowerCase() ?? '';
        return (
          s.name.toLowerCase().includes(q) ||
          s.username.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          catLabel.includes(q)
        );
      });
    }

    const interestScore = (s: CommunitySummary): number => {
      const cfg = COMMUNITY_CATEGORY_MAP[s.category];
      if (!cfg) return 0;
      let score = 0;
      for (const rel of cfg.relatedInterests) {
        if (userInterests.has(rel.toLowerCase())) score += 1;
      }
      return score;
    };

    const sorted = [...filtered].sort((a, b) => {
      if (tab === 'popular') {
        return b.memberCount - a.memberCount || Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      if (tab === 'recent') {
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      if (tab === 'recommended') {
        // Prefer matching interests (real profile interests), then unjoined, then member count
        const scoreDiff = interestScore(b) - interestScore(a);
        if (scoreDiff !== 0) return scoreDiff;
        const joinedDiff = (a.viewerStatus === 'approved' ? 1 : 0) - (b.viewerStatus === 'approved' ? 1 : 0);
        if (joinedDiff !== 0) return joinedDiff;
        return b.memberCount - a.memberCount || Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      return b.memberCount - a.memberCount || a.name.localeCompare(b.name);
    });

    const page = sorted.slice(offset, offset + limit);
    return {
      items: page,
      total: sorted.length,
      hasMore: offset + page.length < sorted.length,
      myCommunities,
    };
  }

  getCommunityDetailByUsername(rawUsername: string, viewerUid: string): CommunityDetail {
    const cleaned = rawUsername.trim().toLowerCase().replace(/^\/?c\//, '').replace(/^@+/, '');
    const id = this.state.usernameIndex[cleaned];
    if (!id) {
      throw new CommunityStoreError(404, 'NOT_FOUND', 'Community not found.');
    }
    return this.getCommunityDetail(id, viewerUid);
  }

  getCommunityDetail(communityId: string, viewerUid: string): CommunityDetail {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const summary = this.toSummary(comm, viewerUid);
    const canViewContent = comm.privacy === 'public' || summary.viewerStatus === 'approved';

    const membersMap = this.state.members[comm.id] ?? {};
    const staff = Object.values(membersMap)
      .filter(
        (m) =>
          m.status === 'approved' &&
          (m.role === 'owner' || m.role === 'admin' || m.role === 'moderator'),
      )
      .sort((a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role] || a.username.localeCompare(b.username))
      .map((m) => ({
        uid: m.uid,
        username: m.username,
        displayName: m.displayName,
        avatarColor: m.avatarColor,
        avatarPreset: m.avatarPreset,
        avatarUrl: m.avatarUrl,
        role: m.role as 'owner' | 'admin' | 'moderator',
      }));

    // For private communities, non-members only see owner in staff (never internal mod list)
    const visibleStaff = canViewContent
      ? staff
      : staff.filter((s) => s.role === 'owner');

    const pendingRequestCount = canReviewJoinRequests(summary.viewerRole)
      ? Object.values(this.state.joinRequests[comm.id] ?? {}).filter((r) => r.status === 'pending').length
      : undefined;

    const openReportCount = canModerateCommunity(summary.viewerRole)
      ? (this.state.reports[comm.id] ?? []).filter((r) => r.status === 'open').length
      : undefined;

    const rawChannels = this.getEffectiveChannels(comm);
    const channelPostCounts = new Map<string, number>();
    if (canViewContent) {
      for (const p of Object.values(this.state.posts[comm.id] ?? {})) {
        if (p.deleted) continue;
        const cid = this.resolvePostChannelId(comm, p, rawChannels);
        channelPostCounts.set(cid, (channelPostCounts.get(cid) ?? 0) + 1);
      }
    }
    const channels = canViewContent
      ? rawChannels.map((c) => ({ ...c, postCount: channelPostCounts.get(c.id) ?? 0 }))
      : [];

    const onboarding = this.getEffectiveOnboarding(comm);
    const viewerMember = membersMap[viewerUid];
    const isApprovedViewer = viewerMember?.status === 'approved';

    const customRoles = this.getEffectiveCustomRoles(comm);
    const settings = this.getEffectiveSettings(comm);
    const viewerCustomRole = isApprovedViewer
      ? this.resolveMemberCustomRole(comm, viewerMember)
      : null;

    return {
      ...summary,
      rules: [...comm.rules].sort((a, b) => a.order - b.order),
      channels,
      customRoles: canViewContent ? customRoles : [],
      settings,
      viewerCustomRole,
      onboarding: canViewContent
        ? onboarding
        : {
            enabled: false,
            welcomeTitle: onboarding.welcomeTitle,
            welcomeMessage: '',
            requireRulesAgreement: onboarding.requireRulesAgreement,
            prompts: [],
            starterActions: [],
          },
      viewerOnboardingCompleted: isApprovedViewer
        ? viewerMember.onboardingCompleted === true
        : false,
      viewerOnboardingAnswers: isApprovedViewer
        ? viewerMember.onboardingAnswers ?? {}
        : {},
      viewerSelectedTags: isApprovedViewer ? viewerMember.selectedTags ?? [] : [],
      insights: canViewContent && settings.showInsightsWidget ? this.computeInsights(comm) : undefined,
      staff: visibleStaff,
      pendingRequestCount:
        canReviewJoinRequests(summary.viewerRole) || viewerCustomRole?.permissions.canManageJoinRequests
          ? Object.values(this.state.joinRequests[comm.id] ?? {}).filter((r) => r.status === 'pending').length
          : pendingRequestCount,
      openReportCount,
      canViewContent,
    };
  }

  // ---------------------------------------------------------------------------
  // Settings, Rules, Ownership & Deletion
  // ---------------------------------------------------------------------------

  updateCommunity(
    communityId: string,
    actorUid: string,
    patch: {
      name?: unknown;
      username?: unknown;
      description?: unknown;
      category?: unknown;
      avatarUrl?: unknown;
      avatarTransform?: unknown;
      bannerUrl?: unknown;
      bannerTransform?: unknown;
      privacy?: unknown;
      sharePostsToMainFeed?: unknown;
    },
  ): CommunityDetail {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canManageCommunitySettings(actor.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only owners and admins can edit community settings.');
    }

    if (patch.name !== undefined) {
      const name = cleanText(patch.name, COMMUNITY_LIMITS.nameMax);
      if (name.length < COMMUNITY_LIMITS.nameMin) {
        throw new CommunityStoreError(
          400,
          'INVALID_NAME',
          `Community name must be at least ${COMMUNITY_LIMITS.nameMin} characters.`,
        );
      }
      comm.name = name;
    }

    if (patch.username !== undefined && typeof patch.username === 'string') {
      const candidate = patch.username.trim().toLowerCase();
      if (candidate !== comm.username) {
        const check = this.checkUsernameAvailability(candidate, comm.id);
        if (!check.available) {
          throw new CommunityStoreError(
            409,
            'USERNAME_UNAVAILABLE',
            check.error || 'Username is unavailable.',
          );
        }
        delete this.state.usernameIndex[comm.username];
        comm.username = check.normalized;
        this.state.usernameIndex[comm.username] = comm.id;
      }
    }

    if (patch.description !== undefined) {
      const desc = cleanMultiline(patch.description, COMMUNITY_LIMITS.descriptionMax);
      if (desc.length < COMMUNITY_LIMITS.descriptionMin) {
        throw new CommunityStoreError(
          400,
          'INVALID_DESCRIPTION',
          `Description must be at least ${COMMUNITY_LIMITS.descriptionMin} characters.`,
        );
      }
      comm.description = desc;
    }

    if (patch.category !== undefined) {
      if (!isValidCommunityCategory(patch.category)) {
        throw new CommunityStoreError(400, 'INVALID_CATEGORY', 'Select a valid category.');
      }
      comm.category = patch.category;
    }

    if (patch.avatarUrl !== undefined) {
      const check = validateCommunityHttpsUrl(
        typeof patch.avatarUrl === 'string' ? patch.avatarUrl : '',
        { required: false, label: 'Avatar image URL' },
      );
      if (!check.valid) {
        throw new CommunityStoreError(400, 'INVALID_AVATAR_URL', check.error!);
      }
      const changed = check.url !== comm.avatarUrl;
      comm.avatarUrl = check.url;
      if (!check.url || (changed && patch.avatarTransform === undefined)) {
        comm.avatarTransform = null;
      }
    }

    if (patch.avatarTransform !== undefined) {
      comm.avatarTransform = this.normalizeImageTransform(
        patch.avatarTransform,
        Boolean(comm.avatarUrl),
      );
    }

    if (patch.bannerUrl !== undefined) {
      const check = validateCommunityHttpsUrl(
        typeof patch.bannerUrl === 'string' ? patch.bannerUrl : '',
        { required: false, label: 'Banner image URL' },
      );
      if (!check.valid) {
        throw new CommunityStoreError(400, 'INVALID_BANNER_URL', check.error!);
      }
      const changed = check.url !== comm.bannerUrl;
      comm.bannerUrl = check.url;
      if (!check.url || (changed && patch.bannerTransform === undefined)) {
        comm.bannerTransform = null;
      }
    }

    if (patch.bannerTransform !== undefined) {
      comm.bannerTransform = this.normalizeImageTransform(
        patch.bannerTransform,
        Boolean(comm.bannerUrl),
      );
    }

    if (patch.privacy !== undefined) {
      if (patch.privacy !== 'public' && patch.privacy !== 'private') {
        throw new CommunityStoreError(400, 'INVALID_PRIVACY', 'Privacy must be public or private.');
      }
      if (patch.privacy !== comm.privacy && actor.role !== 'owner' && actor.role !== 'admin') {
        throw new CommunityStoreError(403, 'FORBIDDEN', 'Only owners and admins can change privacy.');
      }
      comm.privacy = patch.privacy;
      if (patch.privacy === 'private') {
        comm.sharePostsToMainFeed = false;
      }
    }

    if (patch.sharePostsToMainFeed !== undefined) {
      const enabled = patch.sharePostsToMainFeed === true;
      if (enabled && comm.privacy !== 'public') {
        throw new CommunityStoreError(
          400,
          'PRIVATE_COMMUNITY',
          'Only public communities can share posts to the main feed.',
        );
      }
      comm.sharePostsToMainFeed = enabled;
    }

    comm.updatedAt = new Date().toISOString();
    this.persist();
    return this.getCommunityDetail(communityId, actorUid);
  }

  /**
   * Moderators, admins, and owners can toggle whether all community posts are also
   * cross-posted to the public main feed (only allowed for public communities).
   */
  updateFeedSharing(
    communityId: string,
    actorUid: string,
    sharePostsToMainFeed: boolean,
  ): CommunityDetail {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canModerateCommunity(actor.role)) {
      throw new CommunityStoreError(
        403,
        'FORBIDDEN',
        'Only community moderators, admins, and owners can change public feed sharing.',
      );
    }
    const enabled = Boolean(sharePostsToMainFeed);
    if (enabled && comm.privacy !== 'public') {
      throw new CommunityStoreError(
        400,
        'PRIVATE_COMMUNITY',
        'Private communities cannot share posts to the public main feed. Switch to Public first.',
      );
    }
    comm.sharePostsToMainFeed = enabled;
    comm.updatedAt = new Date().toISOString();
    this.persist();
    return this.getCommunityDetail(communityId, actorUid);
  }

  updateRules(communityId: string, actorUid: string, rawRules: unknown): CommunityRule[] {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canManageCommunitySettings(actor.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only owners and admins can manage community rules.');
    }
    comm.rules = this.sanitizeRules(rawRules);
    comm.updatedAt = new Date().toISOString();
    this.persist();
    return comm.rules;
  }

  updateCustomRoles(
    communityId: string,
    actorUid: string,
    rawRoles: unknown,
  ): CommunityCustomRole[] {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    const actorCustom = this.resolveMemberCustomRole(comm, actor);
    if (!hasCommunityPermission(actor.role, actorCustom, 'canManageRoles')) {
      throw new CommunityStoreError(
        403,
        'FORBIDDEN',
        'You do not have permission to manage custom community roles.',
      );
    }
    const next = this.sanitizeCustomRoles(rawRoles);
    const validIds = new Set(next.map((r) => r.id));
    comm.customRoles = next;

    // Clear deleted customRoleIds from members and auto-assign setting
    const membersMap = this.state.members[communityId] ?? {};
    for (const m of Object.values(membersMap)) {
      if (m.customRoleId && !validIds.has(m.customRoleId)) {
        m.customRoleId = null;
      }
    }
    if (comm.settings?.autoAssignCustomRoleId && !validIds.has(comm.settings.autoAssignCustomRoleId)) {
      comm.settings.autoAssignCustomRoleId = null;
    }

    comm.updatedAt = new Date().toISOString();
    this.persist();
    return next;
  }

  assignMemberCustomRole(
    communityId: string,
    actorUid: string,
    targetUid: string,
    customRoleId: string | null,
  ): { member: CommunityMemberProfile; community: StoredCommunity; roleName: string | null } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    const actorCustom = this.resolveMemberCustomRole(comm, actor);
    if (!hasCommunityPermission(actor.role, actorCustom, 'canManageRoles')) {
      throw new CommunityStoreError(
        403,
        'FORBIDDEN',
        'You do not have permission to assign custom roles.',
      );
    }
    const target = this.state.members[communityId]?.[targetUid];
    if (!target || target.status !== 'approved') {
      throw new CommunityStoreError(404, 'MEMBER_NOT_FOUND', 'Approved member not found.');
    }
    if (target.role === 'owner' && actor.role !== 'owner') {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only the owner can change their own custom role.');
    }

    let resolved: CommunityCustomRole | null = null;
    if (customRoleId) {
      resolved = this.getEffectiveCustomRoles(comm).find((r) => r.id === customRoleId) ?? null;
      if (!resolved) {
        throw new CommunityStoreError(404, 'ROLE_NOT_FOUND', 'Custom role does not exist.');
      }
    }
    target.customRoleId = resolved ? resolved.id : null;
    comm.updatedAt = new Date().toISOString();
    this.persist();
    return {
      member: {
        ...target,
        customRole: this.toCustomRoleSummary(resolved),
      },
      community: comm,
      roleName: resolved?.name ?? null,
    };
  }

  updateCommunitySettings(
    communityId: string,
    actorUid: string,
    rawPatch: unknown,
  ): CommunityDetail {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canManageCommunitySettings(actor.role)) {
      throw new CommunityStoreError(
        403,
        'FORBIDDEN',
        'Only community owners and admins can update advanced community settings.',
      );
    }
    const patch = (rawPatch && typeof rawPatch === 'object' ? rawPatch : {}) as Record<string, unknown>;
    const prev = this.getEffectiveSettings(comm);
    const validSorts: CommunityPostSort[] = ['latest', 'top', 'discussed', 'unanswered'];
    const validRoleIds = new Set(this.getEffectiveCustomRoles(comm).map((r) => r.id));

    const next: CommunitySettings = {
      allowGeneralPosts:
        typeof patch.allowGeneralPosts === 'boolean' ? patch.allowGeneralPosts : prev.allowGeneralPosts,
      allowQuestions:
        typeof patch.allowQuestions === 'boolean' ? patch.allowQuestions : prev.allowQuestions,
      allowPolls: typeof patch.allowPolls === 'boolean' ? patch.allowPolls : prev.allowPolls,
      allowResources:
        typeof patch.allowResources === 'boolean' ? patch.allowResources : prev.allowResources,
      allowImages: typeof patch.allowImages === 'boolean' ? patch.allowImages : prev.allowImages,
      allowExternalLinks:
        typeof patch.allowExternalLinks === 'boolean' ? patch.allowExternalLinks : prev.allowExternalLinks,
      allowComments:
        typeof patch.allowComments === 'boolean' ? patch.allowComments : prev.allowComments,
      readOnlyMode: typeof patch.readOnlyMode === 'boolean' ? patch.readOnlyMode : prev.readOnlyMode,
      slowModeSeconds:
        typeof patch.slowModeSeconds === 'number' && Number.isFinite(patch.slowModeSeconds)
          ? Math.min(3600, Math.max(0, Math.floor(patch.slowModeSeconds)))
          : prev.slowModeSeconds,
      defaultPostSort:
        typeof patch.defaultPostSort === 'string' &&
        validSorts.includes(patch.defaultPostSort as CommunityPostSort)
          ? (patch.defaultPostSort as CommunityPostSort)
          : prev.defaultPostSort,
      autoAssignCustomRoleId:
        patch.autoAssignCustomRoleId === null || patch.autoAssignCustomRoleId === ''
          ? null
          : typeof patch.autoAssignCustomRoleId === 'string' &&
              validRoleIds.has(patch.autoAssignCustomRoleId)
            ? patch.autoAssignCustomRoleId
            : prev.autoAssignCustomRoleId,
      showMemberListToGuests:
        typeof patch.showMemberListToGuests === 'boolean'
          ? patch.showMemberListToGuests
          : prev.showMemberListToGuests,
      showInsightsWidget:
        typeof patch.showInsightsWidget === 'boolean'
          ? patch.showInsightsWidget
          : prev.showInsightsWidget,
      announcementBanner:
        typeof patch.announcementBanner === 'string'
          ? cleanText(patch.announcementBanner, 200)
          : prev.announcementBanner,
      blockedKeywords: Array.isArray(patch.blockedKeywords)
        ? Array.from(
            new Set(
              patch.blockedKeywords
                .filter((k): k is string => typeof k === 'string' && k.trim().length >= 2)
                .map((k) => k.trim().toLowerCase().slice(0, 40)),
            ),
          ).slice(0, 30)
        : prev.blockedKeywords,
      minPostLength:
        typeof patch.minPostLength === 'number' && Number.isFinite(patch.minPostLength)
          ? Math.min(200, Math.max(0, Math.floor(patch.minPostLength)))
          : prev.minPostLength,
    };

    if (!next.allowGeneralPosts && !next.allowQuestions && !next.allowPolls && !next.allowResources) {
      throw new CommunityStoreError(
        400,
        'INVALID_SETTINGS',
        'At least one post type must remain enabled.',
      );
    }

    comm.settings = next;
    comm.updatedAt = new Date().toISOString();
    this.persist();
    return this.getCommunityDetail(communityId, actorUid);
  }

  updateChannels(
    communityId: string,
    actorUid: string,
    rawChannels: unknown,
  ): CommunityChannel[] {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    const actorCustom = this.resolveMemberCustomRole(comm, actor);
    if (!hasCommunityPermission(actor.role, actorCustom, 'canManageChannels')) {
      throw new CommunityStoreError(
        403,
        'FORBIDDEN',
        'Only owners, admins, or roles with channel permission can manage community channels.',
      );
    }
    const next = this.sanitizeChannels(rawChannels);
    const validIds = new Set(next.map((c) => c.id));
    const fallbackId = this.getDefaultMemberChannelId(next);
    const postsMap = this.state.posts[communityId] ?? {};
    for (const p of Object.values(postsMap)) {
      if (p.channelId && !validIds.has(p.channelId)) {
        p.channelId = fallbackId;
      }
    }
    comm.channels = next;
    comm.updatedAt = new Date().toISOString();
    this.persist();
    return next;
  }

  updateOnboardingConfig(
    communityId: string,
    actorUid: string,
    rawConfig: unknown,
  ): CommunityOnboardingConfig {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canManageCommunitySettings(actor.role)) {
      throw new CommunityStoreError(
        403,
        'FORBIDDEN',
        'Only owners and admins can edit community onboarding.',
      );
    }
    const next = this.sanitizeOnboardingConfig(rawConfig, comm.name);
    comm.onboarding = next;
    comm.updatedAt = new Date().toISOString();
    this.persist();
    return next;
  }

  completeMemberOnboarding(
    communityId: string,
    actorUid: string,
    payload: {
      answers?: unknown;
      rulesAccepted?: unknown;
      skipped?: unknown;
    },
  ): CommunityDetail {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const member = this.requireApprovedRole(communityId, actorUid);
    const config = this.getEffectiveOnboarding(comm);
    const skipped = payload.skipped === true;

    if (
      !skipped &&
      config.enabled &&
      config.requireRulesAgreement &&
      comm.rules.length > 0 &&
      payload.rulesAccepted !== true &&
      !member.rulesAcceptedAt
    ) {
      throw new CommunityStoreError(
        400,
        'RULES_NOT_ACCEPTED',
        'Please agree to the community rules to finish onboarding.',
      );
    }

    const rawAnswers =
      payload.answers && typeof payload.answers === 'object'
        ? (payload.answers as Record<string, unknown>)
        : {};

    const cleanAnswers: Record<string, string[]> = {};
    const assignedTags: string[] = [];
    const seenTags = new Set<string>();

    for (const prompt of config.prompts) {
      const validOptMap = new Map(prompt.options.map((o) => [o.id, o]));
      const incoming = rawAnswers[prompt.id];
      const chosenIds = Array.isArray(incoming)
        ? Array.from(
            new Set(
              incoming.filter(
                (id): id is string => typeof id === 'string' && validOptMap.has(id),
              ),
            ),
          )
        : [];
      const finalIds = prompt.multiple ? chosenIds : chosenIds.slice(0, 1);

      if (!skipped && config.enabled && prompt.required && finalIds.length === 0) {
        throw new CommunityStoreError(
          400,
          'REQUIRED_PROMPT',
          `Please answer: "${prompt.question}"`,
        );
      }

      if (finalIds.length > 0) {
        cleanAnswers[prompt.id] = finalIds;
        for (const optId of finalIds) {
          const tag = validOptMap.get(optId)?.assignsTag;
          if (tag && !seenTags.has(tag.toLowerCase())) {
            seenTags.add(tag.toLowerCase());
            assignedTags.push(tag);
          }
        }
      }
    }

    const now = new Date().toISOString();
    member.onboardingCompleted = true;
    member.onboardingCompletedAt = now;
    if (!skipped) {
      member.onboardingAnswers = cleanAnswers;
      member.selectedTags = assignedTags.slice(0, 6);
      if (payload.rulesAccepted === true) {
        member.rulesAcceptedAt = now;
      }
    }
    this.persist();
    return this.getCommunityDetail(communityId, actorUid);
  }

  transferOwnership(communityId: string, ownerUid: string, targetUid: string): CommunityDetail {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const owner = this.requireApprovedRole(communityId, ownerUid);
    if (owner.role !== 'owner' || comm.ownerId !== ownerUid) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only the community owner can transfer ownership.');
    }
    if (targetUid === ownerUid) {
      throw new CommunityStoreError(400, 'INVALID_TARGET', 'You are already the owner.');
    }
    const target = this.state.members[communityId]?.[targetUid];
    if (!target || target.status !== 'approved') {
      throw new CommunityStoreError(404, 'MEMBER_NOT_FOUND', 'Target must be an approved community member.');
    }

    owner.role = 'admin';
    target.role = 'owner';
    comm.ownerId = target.uid;
    comm.ownerUsername = target.username;
    comm.ownerDisplayName = target.displayName;
    comm.updatedAt = new Date().toISOString();
    this.persist();

    return this.getCommunityDetail(communityId, ownerUid);
  }

  deleteCommunity(communityId: string, ownerUid: string, confirmUsername: string): void {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const owner = this.requireApprovedRole(communityId, ownerUid);
    if (owner.role !== 'owner' || comm.ownerId !== ownerUid) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only the community owner can delete this community.');
    }
    if (confirmUsername.trim().toLowerCase() !== comm.username) {
      throw new CommunityStoreError(
        400,
        'CONFIRMATION_MISMATCH',
        `Type "${comm.username}" exactly to confirm deletion.`,
      );
    }

    // Safely clean up community-scoped records only; never touches user accounts or global posts
    delete this.state.usernameIndex[comm.username];
    delete this.state.communities[communityId];
    delete this.state.members[communityId];
    delete this.state.joinRequests[communityId];
    delete this.state.posts[communityId];
    delete this.state.comments[communityId];
    delete this.state.reports[communityId];
    delete this.state.warnings[communityId];
    this.persist();
  }

  // ---------------------------------------------------------------------------
  // Membership & Join Requests
  // ---------------------------------------------------------------------------

  joinOrRequest(
    communityId: string,
    actor: ActorIdentitySnapshot,
    message?: string,
  ): {
    action: 'joined' | 'requested';
    detail: CommunityDetail;
    reviewerUids: string[];
  } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const existingMember = this.state.members[communityId]?.[actor.uid];
    if (existingMember?.status === 'banned') {
      throw new CommunityStoreError(403, 'BANNED', 'You are banned from this community and cannot join.');
    }
    if (existingMember?.status === 'approved') {
      throw new CommunityStoreError(409, 'ALREADY_MEMBER', 'You are already a member of this community.');
    }

    const now = new Date().toISOString();

    if (comm.privacy === 'public') {
      this.state.members[communityId] = this.state.members[communityId] ?? {};
      this.state.members[communityId][actor.uid] = {
        uid: actor.uid,
        username: actor.username,
        displayName: actor.displayName,
        avatarColor: normalizeColor(actor.avatarColor),
        avatarPreset: normalizePreset(actor.avatarPreset),
        avatarUrl: actor.avatarUrl,
        role: 'member',
        customRoleId: this.getEffectiveSettings(comm).autoAssignCustomRoleId ?? null,
        status: 'approved',
        joinedAt: now,
        lastVisitedAt: now,
        warningCount: existingMember?.warningCount ?? 0,
      };
      // Clear any stale join request
      if (this.state.joinRequests[communityId]?.[actor.uid]) {
        delete this.state.joinRequests[communityId][actor.uid];
      }
      this.persist();
      return {
        action: 'joined',
        detail: this.getCommunityDetail(communityId, actor.uid),
        reviewerUids: [],
      };
    }

    // Private community -> submit join request
    const existingReq = this.state.joinRequests[communityId]?.[actor.uid];
    if (existingReq && existingReq.status === 'pending') {
      throw new CommunityStoreError(409, 'DUPLICATE_REQUEST', 'You already have a pending join request.');
    }

    this.state.joinRequests[communityId] = this.state.joinRequests[communityId] ?? {};
    this.state.joinRequests[communityId][actor.uid] = {
      userId: actor.uid,
      username: actor.username,
      displayName: actor.displayName,
      avatarColor: normalizeColor(actor.avatarColor),
      avatarPreset: normalizePreset(actor.avatarPreset),
      avatarUrl: actor.avatarUrl,
      message: cleanText(message, 240) || undefined,
      status: 'pending',
      createdAt: now,
    };
    this.persist();

    const reviewerUids = Object.values(this.state.members[communityId] ?? {})
      .filter((m) => m.status === 'approved' && (m.role === 'owner' || m.role === 'admin'))
      .map((m) => m.uid);

    return {
      action: 'requested',
      detail: this.getCommunityDetail(communityId, actor.uid),
      reviewerUids,
    };
  }

  cancelJoinRequest(communityId: string, actorUid: string): CommunityDetail {
    this.getActiveCommunityOrThrow(communityId);
    const req = this.state.joinRequests[communityId]?.[actorUid];
    if (!req || req.status !== 'pending') {
      throw new CommunityStoreError(404, 'NO_REQUEST', 'No pending join request found.');
    }
    req.status = 'cancelled';
    req.reviewedAt = new Date().toISOString();
    this.persist();
    return this.getCommunityDetail(communityId, actorUid);
  }

  leaveCommunity(communityId: string, actorUid: string): CommunityDetail {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const member = this.state.members[communityId]?.[actorUid];
    if (!member || member.status !== 'approved') {
      throw new CommunityStoreError(400, 'NOT_MEMBER', 'You are not a member of this community.');
    }
    if (member.role === 'owner' || comm.ownerId === actorUid) {
      throw new CommunityStoreError(
        400,
        'OWNER_CANNOT_LEAVE',
        'Owners cannot leave without transferring ownership first (or deleting the community).',
      );
    }
    delete this.state.members[communityId][actorUid];
    this.persist();
    return this.getCommunityDetail(communityId, actorUid);
  }

  listJoinRequests(
    communityId: string,
    actorUid: string,
  ): CommunityJoinRequest[] {
    this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canReviewJoinRequests(actor.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only owners and admins can view join requests.');
    }
    return Object.values(this.state.joinRequests[communityId] ?? {})
      .filter((r) => r.status === 'pending')
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  }

  reviewJoinRequest(
    communityId: string,
    actorUid: string,
    targetUid: string,
    approve: boolean,
  ): { request: CommunityJoinRequest; community: StoredCommunity } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    const actorCustom = this.resolveMemberCustomRole(comm, actor);
    if (!hasCommunityPermission(actor.role, actorCustom, 'canManageJoinRequests')) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'You do not have permission to review join requests.');
    }
    const req = this.state.joinRequests[communityId]?.[targetUid];
    if (!req || req.status !== 'pending') {
      throw new CommunityStoreError(404, 'REQUEST_NOT_FOUND', 'Pending join request not found.');
    }

    const existingMember = this.state.members[communityId]?.[targetUid];
    if (approve && existingMember?.status === 'banned') {
      throw new CommunityStoreError(400, 'USER_BANNED', 'Unban this user before approving their join request.');
    }

    const now = new Date().toISOString();
    req.status = approve ? 'approved' : 'rejected';
    req.reviewedAt = now;
    req.reviewedBy = actorUid;

    if (approve) {
      this.state.members[communityId] = this.state.members[communityId] ?? {};
      this.state.members[communityId][targetUid] = {
        uid: req.userId,
        username: req.username,
        displayName: req.displayName,
        avatarColor: req.avatarColor,
        avatarPreset: req.avatarPreset,
        avatarUrl: req.avatarUrl,
        role: 'member',
        customRoleId: this.getEffectiveSettings(comm).autoAssignCustomRoleId ?? null,
        status: 'approved',
        joinedAt: now,
        lastVisitedAt: now,
        warningCount: existingMember?.warningCount ?? 0,
      };
    }

    this.persist();
    return { request: req, community: comm };
  }

  listMembers(
    communityId: string,
    viewerUid: string,
    opts?: {
      search?: string;
      status?: 'approved' | 'banned';
      limit?: number;
      offset?: number;
    },
  ): { items: CommunityMemberProfile[]; total: number; hasMore: boolean } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    this.requireCanViewContent(comm, viewerUid);

    const statusFilter = opts?.status === 'banned' ? 'banned' : 'approved';
    if (statusFilter === 'banned') {
      const actor = this.requireApprovedRole(communityId, viewerUid);
      if (!canModerateCommunity(actor.role)) {
        throw new CommunityStoreError(403, 'FORBIDDEN', 'Only community staff can view banned members.');
      }
    }

    const q = (opts?.search ?? '').trim().toLowerCase();
    const limit = Math.min(50, Math.max(1, Math.floor(opts?.limit ?? 20)));
    const offset = Math.max(0, Math.floor(opts?.offset ?? 0));

    let list = Object.values(this.state.members[communityId] ?? {}).filter(
      (m) => m.status === statusFilter,
    );
    if (q) {
      list = list.filter(
        (m) =>
          m.username.toLowerCase().includes(q) ||
          (m.displayName ?? '').toLowerCase().includes(q),
      );
    }

    list.sort(
      (a, b) =>
        ROLE_RANK[b.role] - ROLE_RANK[a.role] ||
        a.username.localeCompare(b.username),
    );

    const isStaff = canModerateCommunity(this.getViewerMembership(communityId, viewerUid).role);
    const settings = this.getEffectiveSettings(comm);
    const viewerIsApproved = this.getViewerMembership(communityId, viewerUid).status === 'approved';
    if (!viewerIsApproved && !settings.showMemberListToGuests) {
      throw new CommunityStoreError(
        403,
        'MEMBERS_HIDDEN',
        'Join this community to view the member directory.',
      );
    }
    const page = list.slice(offset, offset + limit).map((m) => ({
      uid: m.uid,
      username: m.username,
      displayName: m.displayName,
      avatarColor: m.avatarColor,
      avatarPreset: m.avatarPreset,
      avatarUrl: m.avatarUrl,
      role: m.role,
      customRoleId: m.customRoleId ?? null,
      customRole: this.toCustomRoleSummary(this.resolveMemberCustomRole(comm, m)),
      status: m.status,
      joinedAt: m.joinedAt,
      selectedTags: m.selectedTags ?? [],
      onboardingCompleted: m.onboardingCompleted === true,
      // Only expose moderation flags to community staff
      ...(isStaff
        ? {
            postingRestricted: m.postingRestricted,
            restrictedReason: m.restrictedReason,
            warningCount: m.warningCount ?? 0,
            bannedReason: m.bannedReason,
            bannedAt: m.bannedAt,
          }
        : {}),
    }));

    return {
      items: page,
      total: list.length,
      hasMore: offset + page.length < list.length,
    };
  }

  updateMemberRole(
    communityId: string,
    actorUid: string,
    targetUid: string,
    nextRole: CommunityRole,
  ): { member: CommunityMemberProfile; previousRole: CommunityRole; community: StoredCommunity } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (actorUid === targetUid) {
      throw new CommunityStoreError(400, 'SELF_ROLE_CHANGE', 'You cannot change your own role.');
    }
    const target = this.state.members[communityId]?.[targetUid];
    if (!target || target.status !== 'approved') {
      throw new CommunityStoreError(404, 'MEMBER_NOT_FOUND', 'Approved member not found.');
    }
    if (!canAssignRole(actor.role, target.role, nextRole)) {
      throw new CommunityStoreError(
        403,
        'FORBIDDEN',
        'You do not have permission to assign that role to this member.',
      );
    }

    const previousRole = target.role;
    target.role = nextRole;
    this.persist();
    return { member: target, previousRole, community: comm };
  }

  removeOrBanMember(
    communityId: string,
    actorUid: string,
    targetUid: string,
    opts: { ban: boolean; reason?: string },
  ): { target: CommunityMemberProfile; community: StoredCommunity } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canModerateCommunity(actor.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only community staff can remove members.');
    }
    if (opts.ban && actor.role === 'moderator') {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only owners and admins can ban members.');
    }
    if (actorUid === targetUid) {
      throw new CommunityStoreError(400, 'INVALID_TARGET', 'Use Leave Community to exit.');
    }
    const target = this.state.members[communityId]?.[targetUid];
    if (!target) {
      throw new CommunityStoreError(404, 'MEMBER_NOT_FOUND', 'Member not found.');
    }
    if (!canActOnMember(actor.role, target.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'You cannot remove a member with an equal or higher role.');
    }

    const cleanReason = cleanText(opts.reason, 240) || undefined;
    target.role = 'member';
    target.status = opts.ban ? 'banned' : 'removed';
    if (opts.ban) {
      target.bannedReason = cleanReason;
      target.bannedAt = new Date().toISOString();
    }
    this.persist();
    return { target, community: comm };
  }

  unbanMember(communityId: string, actorUid: string, targetUid: string): void {
    this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canManageCommunitySettings(actor.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only owners and admins can unban members.');
    }
    const target = this.state.members[communityId]?.[targetUid];
    if (!target || target.status !== 'banned') {
      throw new CommunityStoreError(404, 'NOT_BANNED', 'User is not banned in this community.');
    }
    delete this.state.members[communityId][targetUid];
    this.persist();
  }

  togglePostingRestriction(
    communityId: string,
    actorUid: string,
    targetUid: string,
    restricted: boolean,
    reason?: string,
  ): { target: CommunityMemberProfile; community: StoredCommunity } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canModerateCommunity(actor.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only community staff can restrict posting.');
    }
    const target = this.state.members[communityId]?.[targetUid];
    if (!target || target.status !== 'approved') {
      throw new CommunityStoreError(404, 'MEMBER_NOT_FOUND', 'Approved member not found.');
    }
    if (!canActOnMember(actor.role, target.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Cannot restrict a member with an equal or higher role.');
    }
    target.postingRestricted = restricted;
    target.restrictedReason = restricted ? cleanText(reason, 200) || undefined : undefined;
    this.persist();
    return { target, community: comm };
  }

  warnMember(
    communityId: string,
    actor: ActorIdentitySnapshot,
    targetUid: string,
    reason: string,
  ): { warning: CommunityWarningRecord; community: StoredCommunity } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actorMember = this.requireApprovedRole(communityId, actor.uid);
    if (!canModerateCommunity(actorMember.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only community staff can issue warnings.');
    }
    const target = this.state.members[communityId]?.[targetUid];
    if (!target || target.status !== 'approved') {
      throw new CommunityStoreError(404, 'MEMBER_NOT_FOUND', 'Approved member not found.');
    }
    if (!canActOnMember(actorMember.role, target.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Cannot warn a member with an equal or higher role.');
    }
    const cleanReason = cleanText(reason, 280);
    if (cleanReason.length < 3) {
      throw new CommunityStoreError(400, 'INVALID_REASON', 'Please provide a clear warning reason.');
    }

    target.warningCount = (target.warningCount ?? 0) + 1;
    const warning: CommunityWarningRecord = {
      id: `warn_${crypto.randomBytes(6).toString('hex')}`,
      communityId,
      targetUid,
      targetUsername: target.username,
      issuedByUid: actor.uid,
      issuedByUsername: actor.username,
      reason: cleanReason,
      createdAt: new Date().toISOString(),
    };
    this.state.warnings[communityId] = this.state.warnings[communityId] ?? [];
    this.state.warnings[communityId].unshift(warning);
    this.persist();
    return { warning, community: comm };
  }

  // ---------------------------------------------------------------------------
  // Posts & Comments (Private communities strictly gated!)
  // ---------------------------------------------------------------------------

  private toPublicPost(comm: StoredCommunity, post: StoredPost, viewerUid: string): CommunityPost {
    const authorMember = this.state.members[comm.id]?.[post.authorId];
    const viewerMembership = this.getViewerMembership(comm.id, viewerUid);
    const channels = this.getEffectiveChannels(comm);
    const channelId = this.resolvePostChannelId(comm, post, channels);
    const channelObj = channels.find((c) => c.id === channelId);
    return {
      id: post.id,
      communityId: comm.id,
      communityUsername: comm.username,
      communityName: comm.name,
      communityCategory: comm.category,
      communityAvatarUrl: comm.avatarUrl,
      communityAvatarTransform: comm.avatarUrl ? comm.avatarTransform ?? null : null,
      viewerCommunityRole: viewerMembership.role,
      viewerIsApprovedMember: viewerMembership.status === 'approved',
      viewerPostingRestricted: viewerMembership.member?.postingRestricted === true,
      authorId: post.authorId,
      authorUsername: post.authorUsername,
      authorDisplayName: post.authorDisplayName,
      authorAvatarColor: post.authorAvatarColor,
      authorAvatarPreset: post.authorAvatarPreset,
      authorAvatarUrl: post.authorAvatarUrl,
      authorRole: authorMember?.status === 'approved' ? authorMember.role : 'member',
      authorCustomRole: this.toCustomRoleSummary(this.resolveMemberCustomRole(comm, authorMember)),
      authorTags: authorMember?.status === 'approved' ? authorMember.selectedTags ?? [] : [],
      channelId,
      channelName: channelObj?.name ?? 'general',
      type: post.type,
      title: post.title,
      content: post.content,
      formattedContent: post.formattedContent,
      whatITried: post.whatITried,
      imageUrl: post.imageUrl,
      imageAlt: post.imageAlt,
      externalLink: post.externalLink,
      poll: post.poll,
      tags: post.tags,
      isPinned: post.isPinned,
      pinnedAt: post.pinnedAt,
      pinnedBy: post.pinnedBy,
      reactionCount: Object.keys(post.reactions).length,
      commentCount: (this.state.comments[comm.id]?.[post.id] ?? []).filter((c) => !c.deleted).length,
      acceptedCommentId: post.acceptedCommentId ?? null,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
      viewerReacted: Boolean(post.reactions[viewerUid]),
      viewerSaved: Boolean(post.savedBy[viewerUid]),
      viewerVotedOptionIds: post.pollVotes[viewerUid] ?? [],
    };
  }

  /**
   * Returns active posts from active PUBLIC communities whose mods enabled
   * `sharePostsToMainFeed`, sorted newest-first for Reddit-style display on the main feed.
   */
  listPublicFeedPosts(
    viewerUid: string,
    opts?: {
      filter?: 'all' | 'general' | 'question' | 'poll' | 'resource';
      limit?: number;
      offset?: number;
    },
  ): { items: CommunityPost[]; total: number; hasMore: boolean } {
    const filter = opts?.filter ?? 'all';
    const collected: Array<{ comm: StoredCommunity; post: StoredPost }> = [];

    for (const comm of Object.values(this.state.communities)) {
      if (comm.status !== 'active') continue;
      if (comm.privacy !== 'public') continue;
      if (comm.sharePostsToMainFeed !== true) continue;
      // Do not leak posts to users banned from that community
      const vm = this.state.members[comm.id]?.[viewerUid];
      if (vm?.status === 'banned') continue;

      const commPosts = Object.values(this.state.posts[comm.id] ?? {});
      for (const post of commPosts) {
        if (post.deleted) continue;
        if (filter !== 'all' && post.type !== filter) continue;
        collected.push({ comm, post });
      }
    }

    collected.sort((a, b) => Date.parse(b.post.createdAt) - Date.parse(a.post.createdAt));

    const limit = Math.min(Math.max(opts?.limit ?? 30, 1), 60);
    const offset = Math.max(opts?.offset ?? 0, 0);
    const page = collected
      .slice(offset, offset + limit)
      .map(({ comm, post }) => this.toPublicPost(comm, post, viewerUid));

    return {
      items: page,
      total: collected.length,
      hasMore: offset + limit < collected.length,
    };
  }

  listPosts(
    communityId: string,
    viewerUid: string,
    opts?: {
      filter?: 'all' | 'general' | 'question' | 'poll' | 'resource' | 'pinned';
      channelId?: string;
      sort?: CommunityPostSort;
      search?: string;
      limit?: number;
      offset?: number;
      markVisited?: boolean;
    },
  ): { items: CommunityPost[]; total: number; hasMore: boolean } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    this.requireCanViewContent(comm, viewerUid);

    if (opts?.markVisited !== false) {
      const m = this.state.members[communityId]?.[viewerUid];
      if (m && m.status === 'approved') {
        m.lastVisitedAt = new Date().toISOString();
        this.persist();
      }
    }

    const filter = opts?.filter ?? 'all';
    const sort: CommunityPostSort = opts?.sort ?? 'latest';
    const channelFilter = (opts?.channelId ?? '').trim();
    const channels = this.getEffectiveChannels(comm);
    const q = (opts?.search ?? '').trim().toLowerCase();
    const limit = Math.min(30, Math.max(1, Math.floor(opts?.limit ?? 10)));
    const offset = Math.max(0, Math.floor(opts?.offset ?? 0));

    let list = Object.values(this.state.posts[communityId] ?? {}).filter((p) => !p.deleted);
    if (channelFilter && channelFilter !== 'all') {
      list = list.filter((p) => this.resolvePostChannelId(comm, p, channels) === channelFilter);
    }
    if (filter === 'pinned') {
      list = list.filter((p) => p.isPinned);
    } else if (filter !== 'all') {
      list = list.filter((p) => p.type === filter);
    }
    if (sort === 'unanswered') {
      list = list.filter((p) => p.type === 'question' && !p.acceptedCommentId);
    }

    if (q) {
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.content.toLowerCase().includes(q) ||
          p.authorUsername.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }

    const commentCountFor = (postId: string) =>
      (this.state.comments[communityId]?.[postId] ?? []).filter((c) => !c.deleted).length;

    // Pinned posts first, then requested sort
    list.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (sort === 'top') {
        const diff = Object.keys(b.reactions).length - Object.keys(a.reactions).length;
        if (diff !== 0) return diff;
      } else if (sort === 'discussed') {
        const diff = commentCountFor(b.id) - commentCountFor(a.id);
        if (diff !== 0) return diff;
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });

    const page = list.slice(offset, offset + limit).map((p) => this.toPublicPost(comm, p, viewerUid));
    return {
      items: page,
      total: list.length,
      hasMore: offset + page.length < list.length,
    };
  }

  createPost(
    communityId: string,
    author: ActorIdentitySnapshot,
    payload: {
      type: unknown;
      channelId?: unknown;
      title?: unknown;
      content: unknown;
      formattedContent?: unknown;
      whatITried?: unknown;
      imageUrl?: unknown;
      imageAlt?: unknown;
      externalLink?: unknown;
      poll?: unknown;
      tags?: unknown;
    },
  ): CommunityPost {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const member = this.requireApprovedRole(communityId, author.uid);
    if (member.postingRestricted) {
      throw new CommunityStoreError(
        403,
        'POSTING_RESTRICTED',
        member.restrictedReason
          ? `Your posting is restricted in this community: ${member.restrictedReason}`
          : 'Your posting privileges are currently restricted in this community.',
      );
    }

    const type: CommunityPostType =
      payload.type === 'question' || payload.type === 'poll' || payload.type === 'resource'
        ? payload.type
        : 'general';

    const channels = this.getEffectiveChannels(comm);
    const requestedChannelId =
      typeof payload.channelId === 'string' && payload.channelId.trim()
        ? payload.channelId.trim()
        : undefined;
    const chosenChannel = requestedChannelId
      ? channels.find((c) => c.id === requestedChannelId)
      : channels.find((c) =>
          type === 'question'
            ? c.slug === 'help-desk' && !c.staffOnly
            : type === 'resource'
              ? c.slug === 'resources' && !c.staffOnly
              : false,
        ) ?? channels.find((c) => c.id === this.getDefaultMemberChannelId(channels));

    const settings = this.getEffectiveSettings(comm);
    const memberCustom = this.resolveMemberCustomRole(comm, member);
    const canPostStaff = hasCommunityPermission(member.role, memberCustom, 'canPostInStaffChannels');

    if (settings.readOnlyMode && !canPostStaff) {
      throw new CommunityStoreError(
        403,
        'READ_ONLY_MODE',
        'This community is currently in read-only mode. Only staff and authorized roles can post.',
      );
    }

    if (type === 'general' && !settings.allowGeneralPosts && !canModerateCommunity(member.role)) {
      throw new CommunityStoreError(403, 'POST_TYPE_DISABLED', 'General posts are disabled in this community.');
    }
    if (type === 'question' && !settings.allowQuestions && !canModerateCommunity(member.role)) {
      throw new CommunityStoreError(403, 'POST_TYPE_DISABLED', 'Question posts are disabled in this community.');
    }
    if (
      type === 'poll' &&
      !settings.allowPolls &&
      !hasCommunityPermission(member.role, memberCustom, 'canCreatePolls')
    ) {
      throw new CommunityStoreError(403, 'POST_TYPE_DISABLED', 'Polls are disabled for regular members in this community.');
    }
    if (type === 'resource' && !settings.allowResources && !canModerateCommunity(member.role)) {
      throw new CommunityStoreError(403, 'POST_TYPE_DISABLED', 'Resource posts are disabled in this community.');
    }

    // Slow mode cooldown enforcement
    if (
      settings.slowModeSeconds > 0 &&
      !hasCommunityPermission(member.role, memberCustom, 'canBypassSlowMode')
    ) {
      const myPosts = Object.values(this.state.posts[communityId] ?? {}).filter(
        (p) => !p.deleted && p.authorId === author.uid,
      );
      let latestMs = 0;
      for (const p of myPosts) {
        const ms = Date.parse(p.createdAt);
        if (Number.isFinite(ms) && ms > latestMs) latestMs = ms;
      }
      const elapsedSec = (Date.now() - latestMs) / 1000;
      if (latestMs > 0 && elapsedSec < settings.slowModeSeconds) {
        const waitSec = Math.ceil(settings.slowModeSeconds - elapsedSec);
        throw new CommunityStoreError(
          429,
          'SLOW_MODE_ACTIVE',
          `Slow mode is active. Please wait ${waitSec}s before posting again.`,
        );
      }
    }

    if (!chosenChannel) {
      throw new CommunityStoreError(400, 'INVALID_CHANNEL', 'Selected channel does not exist.');
    }
    if (chosenChannel.staffOnly && !canPostStaff) {
      throw new CommunityStoreError(
        403,
        'STAFF_ONLY_CHANNEL',
        `Only community staff and authorized roles can publish in #${chosenChannel.name}.`,
      );
    }

    const title = cleanText(payload.title, COMMUNITY_LIMITS.postTitleMax);
    const content = cleanMultiline(payload.content, COMMUNITY_LIMITS.postContentMax);
    const formattedContent =
      cleanMultiline(payload.formattedContent, COMMUNITY_LIMITS.postFormattedMax) || content;
    const whatITried =
      type === 'question'
        ? cleanMultiline(payload.whatITried, COMMUNITY_LIMITS.whatITriedMax) || undefined
        : undefined;

    if (type === 'question' && title.length < 3) {
      throw new CommunityStoreError(400, 'INVALID_TITLE', 'Please include a clear question title.');
    }

    let imageUrl: string | undefined;
    if (typeof payload.imageUrl === 'string' && payload.imageUrl.trim()) {
      const check = validateCommunityHttpsUrl(payload.imageUrl, { label: 'Image URL' });
      if (!check.valid) throw new CommunityStoreError(400, 'INVALID_IMAGE_URL', check.error!);
      imageUrl = check.url;
    }
    const imageAlt = imageUrl ? cleanText(payload.imageAlt, 140) || undefined : undefined;

    let externalLink: CommunityExternalLink | null = null;
    if (payload.externalLink && typeof payload.externalLink === 'object') {
      const linkObj = payload.externalLink as Record<string, unknown>;
      const check = validateCommunityHttpsUrl(
        typeof linkObj.url === 'string' ? linkObj.url : '',
        { required: type === 'resource', label: 'Resource link' },
      );
      if (!check.valid) throw new CommunityStoreError(400, 'INVALID_LINK', check.error!);
      if (check.url) {
        const parsed = new URL(check.url);
        externalLink = {
          url: check.url,
          domain: parsed.hostname.replace(/^www\./, ''),
          title: cleanText(linkObj.title, 140) || parsed.hostname.replace(/^www\./, ''),
          description: cleanText(linkObj.description, 260),
        };
      }
    } else if (type === 'resource') {
      throw new CommunityStoreError(400, 'MISSING_LINK', 'Resource posts require a valid HTTPS link.');
    }

    let poll: CommunityPoll | null = null;
    if (type === 'poll') {
      const pObj = (payload.poll && typeof payload.poll === 'object'
        ? payload.poll
        : {}) as Record<string, unknown>;
      const question = cleanText(pObj.question, COMMUNITY_LIMITS.pollQuestionMax);
      if (question.length < 3) {
        throw new CommunityStoreError(400, 'INVALID_POLL', 'Poll question must be at least 3 characters.');
      }
      const rawOpts = Array.isArray(pObj.options) ? pObj.options : [];
      const options = rawOpts
        .map((o) => cleanText(typeof o === 'string' ? o : (o as { text?: unknown })?.text, COMMUNITY_LIMITS.pollOptionMax))
        .filter(Boolean)
        .slice(0, COMMUNITY_LIMITS.pollMaxOptions)
        .map((text, idx) => ({ id: `opt_${idx + 1}`, text, votes: 0 }));

      if (options.length < COMMUNITY_LIMITS.pollMinOptions) {
        throw new CommunityStoreError(400, 'INVALID_POLL', 'Polls require at least 2 options.');
      }
      poll = {
        question,
        options,
        allowMultiple: Boolean(pObj.allowMultiple),
        totalVoters: 0,
        closesAt:
          typeof pObj.closesAt === 'string' && Number.isFinite(Date.parse(pObj.closesAt))
            ? new Date(pObj.closesAt).toISOString()
            : null,
      };
    }

    if (
      imageUrl &&
      !settings.allowImages &&
      !hasCommunityPermission(member.role, memberCustom, 'canPostLinksAndImages')
    ) {
      throw new CommunityStoreError(403, 'IMAGES_DISABLED', 'Image attachments are disabled in this community.');
    }
    if (
      externalLink &&
      !settings.allowExternalLinks &&
      !hasCommunityPermission(member.role, memberCustom, 'canPostLinksAndImages')
    ) {
      throw new CommunityStoreError(403, 'LINKS_DISABLED', 'External links are disabled in this community.');
    }

    if (!content && type !== 'poll' && type !== 'resource') {
      throw new CommunityStoreError(400, 'EMPTY_POST', 'Write something before publishing.');
    }
    if (
      settings.minPostLength > 0 &&
      type !== 'poll' &&
      content.length < settings.minPostLength &&
      !canModerateCommunity(member.role)
    ) {
      throw new CommunityStoreError(
        400,
        'POST_TOO_SHORT',
        `Posts in this community must be at least ${settings.minPostLength} characters long.`,
      );
    }
    if (!canModerateCommunity(member.role)) {
      const flagged = this.findBlockedKeyword(settings, title, content, whatITried, poll?.question);
      if (flagged) {
        throw new CommunityStoreError(
          400,
          'BLOCKED_KEYWORD',
          'Your post contains a word that is blocked by this community’s guidelines.',
        );
      }
    }

    const tags = Array.isArray(payload.tags)
      ? Array.from(
          new Set(
            payload.tags
              .map((t) => cleanText(t, 24).toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-'))
              .filter((t) => /^[a-z0-9_-]{1,24}$/.test(t)),
          ),
        ).slice(0, 6)
      : [];

    const now = new Date().toISOString();
    const postId = `cpost_${crypto.randomBytes(8).toString('hex')}`;
    const stored: StoredPost = {
      id: postId,
      communityId,
      authorId: author.uid,
      authorUsername: author.username,
      authorDisplayName: author.displayName,
      authorAvatarColor: normalizeColor(author.avatarColor),
      authorAvatarPreset: normalizePreset(author.avatarPreset),
      authorAvatarUrl: author.avatarUrl,
      channelId: chosenChannel.id,
      type,
      title,
      content,
      formattedContent,
      whatITried,
      imageUrl,
      imageAlt,
      externalLink,
      poll,
      tags,
      isPinned: false,
      pinnedAt: null,
      pinnedBy: null,
      reactionCount: 0,
      commentCount: 0,
      acceptedCommentId: null,
      createdAt: now,
      updatedAt: now,
      reactions: {},
      savedBy: {},
      pollVotes: {},
    };

    this.state.posts[communityId] = this.state.posts[communityId] ?? {};
    this.state.posts[communityId][postId] = stored;
    member.lastVisitedAt = now;
    this.persist();

    return this.toPublicPost(comm, stored, author.uid);
  }

  toggleReaction(communityId: string, postId: string, actorUid: string): CommunityPost {
    const comm = this.getActiveCommunityOrThrow(communityId);
    this.requireCanViewContent(comm, actorUid);
    const post = this.state.posts[communityId]?.[postId];
    if (!post || post.deleted) {
      throw new CommunityStoreError(404, 'POST_NOT_FOUND', 'Post not found.');
    }
    if (post.reactions[actorUid]) {
      delete post.reactions[actorUid];
    } else {
      post.reactions[actorUid] = true;
    }
    this.persist();
    return this.toPublicPost(comm, post, actorUid);
  }

  toggleSave(communityId: string, postId: string, actorUid: string): CommunityPost {
    const comm = this.getActiveCommunityOrThrow(communityId);
    this.requireCanViewContent(comm, actorUid);
    const post = this.state.posts[communityId]?.[postId];
    if (!post || post.deleted) {
      throw new CommunityStoreError(404, 'POST_NOT_FOUND', 'Post not found.');
    }
    if (post.savedBy[actorUid]) {
      delete post.savedBy[actorUid];
    } else {
      post.savedBy[actorUid] = true;
    }
    this.persist();
    return this.toPublicPost(comm, post, actorUid);
  }

  votePoll(
    communityId: string,
    postId: string,
    actorUid: string,
    optionIds: string[],
  ): CommunityPost {
    const comm = this.getActiveCommunityOrThrow(communityId);
    this.requireCanViewContent(comm, actorUid);
    const post = this.state.posts[communityId]?.[postId];
    if (!post || post.deleted || !post.poll) {
      throw new CommunityStoreError(404, 'POLL_NOT_FOUND', 'Poll not found.');
    }
    if (post.poll.closesAt && Date.parse(post.poll.closesAt) <= Date.now()) {
      throw new CommunityStoreError(400, 'POLL_CLOSED', 'This poll has closed.');
    }
    if (post.pollVotes[actorUid]?.length) {
      throw new CommunityStoreError(409, 'ALREADY_VOTED', 'You have already voted on this poll.');
    }

    const validIds = new Set(post.poll.options.map((o) => o.id));
    const unique = Array.from(new Set(optionIds.filter((id) => validIds.has(id))));
    const chosen = post.poll.allowMultiple ? unique : unique.slice(0, 1);
    if (chosen.length === 0) {
      throw new CommunityStoreError(400, 'INVALID_VOTE', 'Select at least one poll option.');
    }

    post.pollVotes[actorUid] = chosen;
    post.poll.totalVoters += 1;
    for (const opt of post.poll.options) {
      if (chosen.includes(opt.id)) opt.votes += 1;
    }
    this.persist();
    return this.toPublicPost(comm, post, actorUid);
  }

  togglePinPost(communityId: string, postId: string, actorUid: string): CommunityPost {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    const actorCustom = this.resolveMemberCustomRole(comm, actor);
    if (!hasCommunityPermission(actor.role, actorCustom, 'canPinPosts')) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'You do not have permission to pin or unpin posts.');
    }
    const post = this.state.posts[communityId]?.[postId];
    if (!post || post.deleted) {
      throw new CommunityStoreError(404, 'POST_NOT_FOUND', 'Post not found.');
    }
    post.isPinned = !post.isPinned;
    post.pinnedAt = post.isPinned ? new Date().toISOString() : null;
    post.pinnedBy = post.isPinned ? actorUid : null;
    this.persist();
    return this.toPublicPost(comm, post, actorUid);
  }

  deletePost(
    communityId: string,
    postId: string,
    actorUid: string,
    reason?: string,
  ): { removedByMod: boolean; authorId: string; community: StoredCommunity } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const post = this.state.posts[communityId]?.[postId];
    if (!post || post.deleted) {
      throw new CommunityStoreError(404, 'POST_NOT_FOUND', 'Post not found.');
    }
    const isAuthor = post.authorId === actorUid;
    if (!isAuthor) {
      const actor = this.requireApprovedRole(communityId, actorUid);
      const actorCustom = this.resolveMemberCustomRole(comm, actor);
      if (!hasCommunityPermission(actor.role, actorCustom, 'canDeleteAnyPost')) {
        throw new CommunityStoreError(403, 'FORBIDDEN', 'You do not have permission to remove this post.');
      }
    }
    post.deleted = true;
    post.isPinned = false;
    post.removedReason = !isAuthor ? cleanText(reason, 240) || undefined : undefined;
    this.persist();
    return { removedByMod: !isAuthor, authorId: post.authorId, community: comm };
  }

  listComments(communityId: string, postId: string, viewerUid: string): CommunityComment[] {
    const comm = this.getActiveCommunityOrThrow(communityId);
    this.requireCanViewContent(comm, viewerUid);
    const post = this.state.posts[communityId]?.[postId];
    if (!post || post.deleted) {
      throw new CommunityStoreError(404, 'POST_NOT_FOUND', 'Post not found.');
    }
    const list = (this.state.comments[communityId]?.[postId] ?? []).filter((c) => !c.deleted);
    return list.map((c) => {
      const m = this.state.members[communityId]?.[c.authorId];
      return {
        ...c,
        authorRole: m?.status === 'approved' ? m.role : 'member',
        authorCustomRole: this.toCustomRoleSummary(this.resolveMemberCustomRole(comm, m)),
      };
    });
  }

  createComment(
    communityId: string,
    postId: string,
    author: ActorIdentitySnapshot,
    rawContent: unknown,
    parentCommentId?: string | null,
  ): { comment: CommunityComment; post: StoredPost; community: StoredCommunity } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const member = this.requireApprovedRole(communityId, author.uid);
    if (member.postingRestricted) {
      throw new CommunityStoreError(
        403,
        'POSTING_RESTRICTED',
        'Your posting and commenting privileges are currently restricted in this community.',
      );
    }
    const post = this.state.posts[communityId]?.[postId];
    if (!post || post.deleted) {
      throw new CommunityStoreError(404, 'POST_NOT_FOUND', 'Post not found.');
    }
    const settings = this.getEffectiveSettings(comm);
    const memberCustom = this.resolveMemberCustomRole(comm, member);
    const canPostStaff = hasCommunityPermission(member.role, memberCustom, 'canPostInStaffChannels');
    if ((settings.readOnlyMode || !settings.allowComments) && !canPostStaff) {
      throw new CommunityStoreError(
        403,
        'COMMENTS_DISABLED',
        settings.readOnlyMode
          ? 'This community is currently in read-only mode.'
          : 'Comments are currently disabled in this community.',
      );
    }

    const content = cleanMultiline(rawContent, COMMUNITY_LIMITS.commentMax);
    if (!content) {
      throw new CommunityStoreError(400, 'EMPTY_COMMENT', 'Comment cannot be empty.');
    }
    if (!canModerateCommunity(member.role)) {
      const flagged = this.findBlockedKeyword(settings, content);
      if (flagged) {
        throw new CommunityStoreError(
          400,
          'BLOCKED_KEYWORD',
          'Your comment contains a word that is blocked by this community’s guidelines.',
        );
      }
    }

    const now = new Date().toISOString();
    const stored: StoredComment = {
      id: `ccom_${crypto.randomBytes(7).toString('hex')}`,
      postId,
      communityId,
      parentCommentId: parentCommentId || null,
      authorId: author.uid,
      authorUsername: author.username,
      authorDisplayName: author.displayName,
      authorAvatarColor: normalizeColor(author.avatarColor),
      authorAvatarPreset: normalizePreset(author.avatarPreset),
      authorAvatarUrl: author.avatarUrl,
      content,
      createdAt: now,
      updatedAt: now,
    };

    this.state.comments[communityId] = this.state.comments[communityId] ?? {};
    this.state.comments[communityId][postId] = this.state.comments[communityId][postId] ?? [];
    this.state.comments[communityId][postId].push(stored);
    this.persist();

    return {
      comment: {
        ...stored,
        authorRole: member.role,
        authorCustomRole: this.toCustomRoleSummary(memberCustom),
      },
      post,
      community: comm,
    };
  }

  deleteComment(
    communityId: string,
    postId: string,
    commentId: string,
    actorUid: string,
  ): void {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const list = this.state.comments[communityId]?.[postId] ?? [];
    const target = list.find((c) => c.id === commentId && !c.deleted);
    if (!target) {
      throw new CommunityStoreError(404, 'COMMENT_NOT_FOUND', 'Comment not found.');
    }
    if (target.authorId !== actorUid) {
      const actor = this.requireApprovedRole(communityId, actorUid);
      const actorCustom = this.resolveMemberCustomRole(comm, actor);
      if (!hasCommunityPermission(actor.role, actorCustom, 'canDeleteAnyPost')) {
        throw new CommunityStoreError(403, 'FORBIDDEN', 'You do not have permission to delete this comment.');
      }
    }
    target.deleted = true;
    const post = this.state.posts[communityId]?.[postId];
    if (post && post.acceptedCommentId === commentId) {
      post.acceptedCommentId = null;
    }
    this.persist();
  }

  toggleAcceptedAnswer(
    communityId: string,
    postId: string,
    commentId: string,
    actorUid: string,
  ): { post: CommunityPost; accepted: boolean; commentAuthorId: string; community: StoredCommunity } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const post = this.state.posts[communityId]?.[postId];
    if (!post || post.deleted || post.type !== 'question') {
      throw new CommunityStoreError(404, 'QUESTION_NOT_FOUND', 'Question not found.');
    }
    if (post.authorId !== actorUid) {
      const actor = this.requireApprovedRole(communityId, actorUid);
      const actorCustom = this.resolveMemberCustomRole(comm, actor);
      if (!hasCommunityPermission(actor.role, actorCustom, 'canAcceptAnyAnswer')) {
        throw new CommunityStoreError(403, 'FORBIDDEN', 'Only the question author or authorized roles can accept an answer.');
      }
    }
    const list = this.state.comments[communityId]?.[postId] ?? [];
    const target = list.find((c) => c.id === commentId && !c.deleted);
    if (!target) {
      throw new CommunityStoreError(404, 'COMMENT_NOT_FOUND', 'Answer not found.');
    }
    const accepted = post.acceptedCommentId !== commentId;
    post.acceptedCommentId = accepted ? commentId : null;
    this.persist();
    return {
      post: this.toPublicPost(comm, post, actorUid),
      accepted,
      commentAuthorId: target.authorId,
      community: comm,
    };
  }

  // ---------------------------------------------------------------------------
  // Community Reports & Moderation Queue
  // ---------------------------------------------------------------------------

  createReport(
    communityId: string,
    reporter: ActorIdentitySnapshot,
    payload: {
      targetType: CommunityReportTargetType;
      targetId: string;
      postId?: string;
      targetAuthorUid?: string;
      targetAuthorUsername?: string;
      excerpt: string;
      reason: string;
      details?: string;
    },
  ): { report: CommunityReportRecord; community: StoredCommunity } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    if (payload.targetType !== 'community') {
      this.requireCanViewContent(comm, reporter.uid);
    }

    const reason = cleanText(payload.reason, 100);
    if (!reason) {
      throw new CommunityStoreError(400, 'INVALID_REASON', 'Select a report reason.');
    }

    const list = this.state.reports[communityId] ?? [];
    const existing = list.find(
      (r) =>
        r.status === 'open' &&
        r.reporterUid === reporter.uid &&
        r.targetType === payload.targetType &&
        r.targetId === payload.targetId,
    );
    if (existing) {
      throw new CommunityStoreError(409, 'DUPLICATE_REPORT', 'You have already reported this item.');
    }

    const report: CommunityReportRecord = {
      id: `crep_${crypto.randomBytes(6).toString('hex')}`,
      communityId,
      targetType: payload.targetType,
      targetId: cleanText(payload.targetId, 128),
      postId: payload.postId ? cleanText(payload.postId, 128) : undefined,
      targetAuthorUid: payload.targetAuthorUid ? cleanText(payload.targetAuthorUid, 128) : undefined,
      targetAuthorUsername: payload.targetAuthorUsername
        ? cleanText(payload.targetAuthorUsername, 40)
        : undefined,
      excerpt: cleanText(payload.excerpt, 280),
      reason,
      details: cleanMultiline(payload.details, 500),
      reporterUid: reporter.uid,
      reporterUsername: reporter.username,
      status: 'open',
      createdAt: new Date().toISOString(),
    };

    this.state.reports[communityId] = [report, ...list];
    this.persist();
    return { report, community: comm };
  }

  listReports(communityId: string, actorUid: string): CommunityReportRecord[] {
    this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canModerateCommunity(actor.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only community staff can review reports.');
    }
    return this.state.reports[communityId] ?? [];
  }

  resolveReport(
    communityId: string,
    reportId: string,
    actorUid: string,
    status: 'resolved' | 'dismissed' | 'escalated',
    note?: string,
  ): { report: CommunityReportRecord; community: StoredCommunity } {
    const comm = this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canModerateCommunity(actor.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only community staff can update reports.');
    }
    const list = this.state.reports[communityId] ?? [];
    const report = list.find((r) => r.id === reportId);
    if (!report) {
      throw new CommunityStoreError(404, 'REPORT_NOT_FOUND', 'Report not found.');
    }
    report.status = status;
    report.reviewedAt = new Date().toISOString();
    report.reviewedBy = actorUid;
    report.resolutionNote = cleanText(note, 280) || undefined;
    this.persist();
    return { report, community: comm };
  }

  listWarnings(communityId: string, actorUid: string): CommunityWarningRecord[] {
    this.getActiveCommunityOrThrow(communityId);
    const actor = this.requireApprovedRole(communityId, actorUid);
    if (!canModerateCommunity(actor.role)) {
      throw new CommunityStoreError(403, 'FORBIDDEN', 'Only community staff can view warnings.');
    }
    return this.state.warnings[communityId] ?? [];
  }
}

export const communityStore = new CommunityStore();
