import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  COMMUNITY_CATEGORY_MAP,
  COMMUNITY_LIMITS,
  ROLE_RANK,
  canActOnMember,
  canAssignRole,
  createDefaultCommunityChannels,
  createDefaultCommunityOnboarding,
  createDefaultCommunitySettings,
  hasCommunityPermission,
  isValidCommunityCategory,
  normalizeCommunityUsername,
  validateCommunityHttpsUrl,
  validateCommunityUsername,
  type CommunityCategoryId,
  type CommunityChannel,
  type CommunityComment,
  type CommunityContributorSummary,
  type CommunityCustomRole,
  type CommunityCustomRoleSummary,
  type CommunityDetail,
  type CommunityExternalLink,
  type CommunityInsights,
  type CommunityJoinRequest,
  type CommunityMemberProfile,
  type CommunityOnboardingConfig,
  type CommunityPoll,
  type CommunityPost,
  type CommunityPostSort,
  type CommunityPostType,
  type CommunityPrivacy,
  type CommunityReportRecord,
  type CommunityReportTargetType,
  type CommunityRole,
  type CommunityRule,
  type CommunitySettings,
  type CommunitySummary,
  type CommunityWarningRecord,
  type MembershipStatus,
} from './communityTypes';
import { auth, db } from './firebase';
import {
  REPORT_COOLDOWN_MS,
  ReportCooldownError,
  setLocalReportCooldownEndsAt,
} from './feedService';
import {
  formatFirestoreError,
  generateClientId,
  isPermissionDeniedError,
  stripUndefined,
} from './firestoreHelpers';
import type { ImageTransform } from './imageTransform';
import { emitNotificationEvent, extractMentionedUsernames } from './notificationApi';
import type { StudentProfile } from './profileService';
import type { AvatarColorId, AvatarPresetId } from './validation';

export const COMMUNITIES_CHANGED_EVENT = 'vynlo:communities-changed';

const communityReportCooldownMap = new Map<string, number>();

export function notifyCommunitiesChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COMMUNITIES_CHANGED_EVENT));
  }
}

export class CommunityApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = 'CommunityApiError';
  }
}

type StoredCommunityDoc = {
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
  memberCount: number;
  postCount: number;
  rules?: CommunityRule[];
  channels?: CommunityChannel[];
  customRoles?: CommunityCustomRole[];
  settings?: Partial<CommunitySettings>;
  onboarding?: CommunityOnboardingConfig;
  createdAt: string;
  updatedAt: string;
  status: 'active' | 'deleted';
};

type StoredMemberDoc = CommunityMemberProfile & {
  onboardingAnswers?: Record<string, string[]>;
  onboardingCompletedAt?: string;
  lastVisitedAt?: string;
};

type StoredPostDoc = Omit<
  CommunityPost,
  'viewerReacted' | 'viewerSaved' | 'viewerVotedOptionIds'
> & {
  likedBy?: string[];
  savedBy?: string[];
  pollVotes?: Record<string, string[]>;
};

export type PublicCommunityCard = {
  id: string;
  name: string;
  username: string;
  description: string;
  category: CommunityCategoryId;
  avatarUrl: string | null;
  memberCount: number;
  postCount: number;
};

function requireAuthUser() {
  const user = auth.currentUser;
  if (!user) throw new CommunityApiError(401, 'Please sign in first.');
  return user;
}

function wrapError(err: unknown, fallback: string, status = 500): never {
  if (err instanceof CommunityApiError || err instanceof ReportCooldownError) {
    throw err;
  }
  const code = isPermissionDeniedError(err) ? 'permission-denied' : undefined;
  throw new CommunityApiError(
    isPermissionDeniedError(err) ? 403 : status,
    formatFirestoreError(err, fallback),
    code,
  );
}

function toCustomRoleSummary(
  role: CommunityCustomRole | null | undefined,
): CommunityCustomRoleSummary | null {
  if (!role) return null;
  return {
    id: role.id,
    name: role.name,
    color: role.color,
    icon: role.icon,
    description: role.description || undefined,
  };
}

function hydrateCommunityDoc(id: string, raw: Record<string, unknown>): StoredCommunityDoc {
  const name = typeof raw.name === 'string' ? raw.name : 'Community';
  const username = typeof raw.username === 'string' ? raw.username : id;
  const category = isValidCommunityCategory(raw.category) ? raw.category : 'other';
  const privacy: CommunityPrivacy = raw.privacy === 'private' ? 'private' : 'public';
  const now = new Date(0).toISOString();
  return {
    id,
    name,
    username,
    description: typeof raw.description === 'string' ? raw.description : '',
    category,
    avatarUrl: typeof raw.avatarUrl === 'string' ? raw.avatarUrl : undefined,
    avatarTransform: (raw.avatarTransform as ImageTransform | null | undefined) ?? null,
    bannerUrl: typeof raw.bannerUrl === 'string' ? raw.bannerUrl : undefined,
    bannerTransform: (raw.bannerTransform as ImageTransform | null | undefined) ?? null,
    privacy,
    sharePostsToMainFeed: privacy === 'public' ? Boolean(raw.sharePostsToMainFeed) : false,
    ownerId: typeof raw.ownerId === 'string' ? raw.ownerId : '',
    ownerUsername: typeof raw.ownerUsername === 'string' ? raw.ownerUsername : 'student',
    ownerDisplayName:
      typeof raw.ownerDisplayName === 'string' ? raw.ownerDisplayName : undefined,
    memberCount: typeof raw.memberCount === 'number' && raw.memberCount >= 0 ? raw.memberCount : 1,
    postCount: typeof raw.postCount === 'number' && raw.postCount >= 0 ? raw.postCount : 0,
    rules: Array.isArray(raw.rules) ? (raw.rules as CommunityRule[]) : [],
    channels:
      Array.isArray(raw.channels) && raw.channels.length > 0
        ? (raw.channels as CommunityChannel[])
        : createDefaultCommunityChannels(),
    customRoles: Array.isArray(raw.customRoles)
      ? (raw.customRoles as CommunityCustomRole[])
      : [],
    settings: {
      ...createDefaultCommunitySettings(),
      ...((raw.settings as Partial<CommunitySettings> | undefined) ?? {}),
    },
    onboarding:
      raw.onboarding && typeof raw.onboarding === 'object'
        ? (raw.onboarding as CommunityOnboardingConfig)
        : createDefaultCommunityOnboarding(name),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    status: raw.status === 'deleted' ? 'deleted' : 'active',
  };
}

function hydrateMember(uid: string, raw: Record<string, unknown>, customRoles: CommunityCustomRole[]): StoredMemberDoc {
  const customRoleId = typeof raw.customRoleId === 'string' ? raw.customRoleId : null;
  const matchedCustom = customRoleId
    ? customRoles.find((r) => r.id === customRoleId) ?? null
    : null;
  const role: CommunityRole =
    raw.role === 'owner' || raw.role === 'admin' || raw.role === 'moderator'
      ? raw.role
      : 'member';
  const status: 'approved' | 'removed' | 'banned' =
    raw.status === 'banned' ? 'banned' : raw.status === 'removed' ? 'removed' : 'approved';
  return {
    uid,
    username: typeof raw.username === 'string' ? raw.username : 'student',
    displayName: typeof raw.displayName === 'string' ? raw.displayName : undefined,
    avatarColor: (raw.avatarColor as AvatarColorId) ?? 'cobalt',
    avatarPreset: (raw.avatarPreset as AvatarPresetId) ?? 'initials',
    avatarUrl: typeof raw.avatarUrl === 'string' ? raw.avatarUrl : undefined,
    role,
    customRoleId,
    customRole: toCustomRoleSummary(matchedCustom),
    status,
    joinedAt: typeof raw.joinedAt === 'string' ? raw.joinedAt : new Date(0).toISOString(),
    selectedTags: Array.isArray(raw.selectedTags)
      ? raw.selectedTags.filter((x): x is string => typeof x === 'string')
      : [],
    onboardingCompleted: Boolean(raw.onboardingCompleted),
    onboardingCompletedAt:
      typeof raw.onboardingCompletedAt === 'string' ? raw.onboardingCompletedAt : undefined,
    onboardingAnswers:
      raw.onboardingAnswers && typeof raw.onboardingAnswers === 'object'
        ? (raw.onboardingAnswers as Record<string, string[]>)
        : {},
    lastVisitedAt: typeof raw.lastVisitedAt === 'string' ? raw.lastVisitedAt : undefined,
    postingRestricted: Boolean(raw.postingRestricted),
    restrictedReason:
      typeof raw.restrictedReason === 'string' ? raw.restrictedReason : undefined,
    warningCount: typeof raw.warningCount === 'number' ? raw.warningCount : 0,
    bannedReason: typeof raw.bannedReason === 'string' ? raw.bannedReason : undefined,
    bannedAt: typeof raw.bannedAt === 'string' ? raw.bannedAt : undefined,
  };
}

function hydratePost(
  id: string,
  raw: Record<string, unknown>,
  viewerUid: string,
  community?: StoredCommunityDoc,
  viewerMember?: StoredMemberDoc | null,
): CommunityPost {
  const likedBy = Array.isArray(raw.likedBy)
    ? raw.likedBy.filter((x): x is string => typeof x === 'string')
    : [];
  const savedBy = Array.isArray(raw.savedBy)
    ? raw.savedBy.filter((x): x is string => typeof x === 'string')
    : [];
  const pollVotes =
    raw.pollVotes && typeof raw.pollVotes === 'object'
      ? (raw.pollVotes as Record<string, string[]>)
      : {};
  const viewerVotedOptionIds = Array.isArray(pollVotes[viewerUid]) ? pollVotes[viewerUid] : [];
  const channels = community?.channels ?? [];
  const channelId = typeof raw.channelId === 'string' ? raw.channelId : 'ch_general';
  const channel = channels.find((c) => c.id === channelId);
  const now = new Date(0).toISOString();

  return {
    id,
    communityId:
      typeof raw.communityId === 'string' ? raw.communityId : community?.id ?? '',
    communityUsername:
      typeof raw.communityUsername === 'string'
        ? raw.communityUsername
        : community?.username ?? '',
    communityName:
      typeof raw.communityName === 'string' ? raw.communityName : community?.name ?? '',
    communityCategory:
      (raw.communityCategory as CommunityCategoryId | undefined) ?? community?.category,
    communityAvatarUrl:
      (typeof raw.communityAvatarUrl === 'string' ? raw.communityAvatarUrl : undefined) ??
      community?.avatarUrl,
    communityAvatarTransform:
      (raw.communityAvatarTransform as ImageTransform | null | undefined) ??
      community?.avatarTransform ??
      null,
    viewerCommunityRole:
      viewerMember && viewerMember.status === 'approved' ? viewerMember.role : null,
    viewerIsApprovedMember: Boolean(viewerMember && viewerMember.status === 'approved'),
    viewerPostingRestricted: Boolean(viewerMember?.postingRestricted),
    authorId: typeof raw.authorId === 'string' ? raw.authorId : '',
    authorUsername: typeof raw.authorUsername === 'string' ? raw.authorUsername : 'student',
    authorDisplayName:
      typeof raw.authorDisplayName === 'string' ? raw.authorDisplayName : undefined,
    authorAvatarColor: (raw.authorAvatarColor as AvatarColorId) ?? 'cobalt',
    authorAvatarPreset: (raw.authorAvatarPreset as AvatarPresetId) ?? 'initials',
    authorAvatarUrl: typeof raw.authorAvatarUrl === 'string' ? raw.authorAvatarUrl : undefined,
    authorRole:
      raw.authorRole === 'owner' ||
      raw.authorRole === 'admin' ||
      raw.authorRole === 'moderator'
        ? raw.authorRole
        : 'member',
    authorCustomRole:
      (raw.authorCustomRole as CommunityCustomRoleSummary | null | undefined) ?? null,
    authorTags: Array.isArray(raw.authorTags)
      ? raw.authorTags.filter((x): x is string => typeof x === 'string')
      : [],
    channelId,
    channelName:
      typeof raw.channelName === 'string' ? raw.channelName : channel?.name ?? 'general',
    type:
      raw.type === 'question' || raw.type === 'poll' || raw.type === 'resource'
        ? raw.type
        : 'general',
    title: typeof raw.title === 'string' ? raw.title : '',
    content: typeof raw.content === 'string' ? raw.content : '',
    formattedContent:
      typeof raw.formattedContent === 'string'
        ? raw.formattedContent
        : typeof raw.content === 'string'
          ? raw.content
          : '',
    whatITried: typeof raw.whatITried === 'string' ? raw.whatITried : undefined,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
    imageAlt: typeof raw.imageAlt === 'string' ? raw.imageAlt : undefined,
    externalLink: (raw.externalLink as CommunityExternalLink | null | undefined) ?? null,
    poll: (raw.poll as CommunityPoll | null | undefined) ?? null,
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((x): x is string => typeof x === 'string')
      : [],
    isPinned: Boolean(raw.isPinned),
    pinnedAt: typeof raw.pinnedAt === 'string' ? raw.pinnedAt : null,
    pinnedBy: typeof raw.pinnedBy === 'string' ? raw.pinnedBy : null,
    reactionCount:
      typeof raw.reactionCount === 'number' ? raw.reactionCount : likedBy.length,
    commentCount: typeof raw.commentCount === 'number' ? raw.commentCount : 0,
    acceptedCommentId:
      typeof raw.acceptedCommentId === 'string' ? raw.acceptedCommentId : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    viewerReacted: likedBy.includes(viewerUid),
    viewerSaved: savedBy.includes(viewerUid),
    viewerVotedOptionIds,
  };
}

function buildSummary(
  c: StoredCommunityDoc,
  member: StoredMemberDoc | null,
  hasPendingRequest: boolean,
): CommunitySummary {
  let viewerStatus: MembershipStatus = 'none';
  let viewerRole: CommunityRole | null = null;
  if (member) {
    if (member.status === 'approved') {
      viewerStatus = 'approved';
      viewerRole = member.role;
    } else if (member.status === 'banned') {
      viewerStatus = 'banned';
    } else if (member.status === 'removed') {
      viewerStatus = 'removed';
    }
  } else if (hasPendingRequest) {
    viewerStatus = 'pending';
  }

  return {
    id: c.id,
    name: c.name,
    username: c.username,
    description: c.description,
    category: c.category,
    avatarUrl: c.avatarUrl,
    avatarTransform: c.avatarTransform ?? null,
    bannerUrl: c.bannerUrl,
    bannerTransform: c.bannerTransform ?? null,
    privacy: c.privacy,
    sharePostsToMainFeed: c.privacy === 'public' ? Boolean(c.sharePostsToMainFeed) : false,
    ownerId: c.ownerId,
    ownerUsername: c.ownerUsername,
    ownerDisplayName: c.ownerDisplayName,
    memberCount: c.memberCount,
    postCount: c.postCount,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    status: c.status,
    viewerStatus,
    viewerRole,
    viewerPostingRestricted: Boolean(member?.postingRestricted),
  };
}

async function fetchStoredCommunity(communityId: string): Promise<StoredCommunityDoc> {
  const snap = await getDoc(doc(db, 'communities', communityId));
  if (!snap.exists()) {
    throw new CommunityApiError(404, 'Community not found.');
  }
  const c = hydrateCommunityDoc(snap.id, snap.data() as Record<string, unknown>);
  if (c.status === 'deleted') {
    throw new CommunityApiError(404, 'Community not found.');
  }
  return c;
}

async function fetchViewerMember(
  communityId: string,
  uid: string,
  customRoles: CommunityCustomRole[],
): Promise<StoredMemberDoc | null> {
  const snap = await getDoc(doc(db, 'communities', communityId, 'members', uid)).catch(() => null);
  if (!snap || !snap.exists()) return null;
  return hydrateMember(snap.id, snap.data() as Record<string, unknown>, customRoles);
}

async function buildCommunityDetail(
  c: StoredCommunityDoc,
  viewerUid: string,
): Promise<CommunityDetail> {
  const customRoles = c.customRoles ?? [];
  const [viewerMember, pendingSnap, membersSnap] = await Promise.all([
    fetchViewerMember(c.id, viewerUid, customRoles),
    getDoc(doc(db, 'communities', c.id, 'joinRequests', viewerUid)).catch(() => null),
    getDocs(query(collection(db, 'communities', c.id, 'members'), limit(200))).catch(() => null),
  ]);

  const hasPending = Boolean(
    pendingSnap &&
      pendingSnap.exists() &&
      (pendingSnap.data() as { status?: string }).status === 'pending',
  );
  const summary = buildSummary(c, viewerMember, hasPending);
  const isStaff =
    summary.viewerStatus === 'approved' &&
    (summary.viewerRole === 'owner' ||
      summary.viewerRole === 'admin' ||
      summary.viewerRole === 'moderator');
  const canViewContent = c.privacy === 'public' || summary.viewerStatus === 'approved';

  const allMembers: StoredMemberDoc[] = [];
  if (membersSnap) {
    membersSnap.forEach((docSnap) => {
      allMembers.push(hydrateMember(docSnap.id, docSnap.data() as Record<string, unknown>, customRoles));
    });
  }
  const approvedMembers = allMembers.filter((m) => m.status === 'approved');
  const staff = approvedMembers
    .filter((m): m is StoredMemberDoc & { role: 'owner' | 'admin' | 'moderator' } =>
      m.role === 'owner' || m.role === 'admin' || m.role === 'moderator',
    )
    .sort((a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role])
    .map((m) => ({
      uid: m.uid,
      username: m.username,
      displayName: m.displayName,
      avatarColor: m.avatarColor,
      avatarPreset: m.avatarPreset,
      avatarUrl: m.avatarUrl,
      role: m.role,
    }));

  let pendingRequestCount: number | undefined;
  let openReportCount: number | undefined;
  if (isStaff) {
    const [reqSnap, repSnap] = await Promise.all([
      getDocs(query(collection(db, 'communities', c.id, 'joinRequests'), limit(100))).catch(
        () => null,
      ),
      getDocs(query(collection(db, 'communities', c.id, 'reports'), limit(100))).catch(() => null),
    ]);
    pendingRequestCount = 0;
    reqSnap?.forEach((d) => {
      if ((d.data() as { status?: string }).status === 'pending') pendingRequestCount! += 1;
    });
    openReportCount = 0;
    repSnap?.forEach((d) => {
      if ((d.data() as { status?: string }).status === 'open') openReportCount! += 1;
    });
  }

  let insights: CommunityInsights | undefined;
  const channels = (c.channels ?? createDefaultCommunityChannels()).map((ch) => ({ ...ch }));
  if (canViewContent) {
    const postsSnap = await getDocs(
      query(collection(db, 'communities', c.id, 'posts'), limit(100)),
    ).catch(() => null);
    if (postsSnap) {
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      let postsThisWeek = 0;
      let questionsCount = 0;
      let solvedQuestionsCount = 0;
      const contribMap = new Map<string, CommunityContributorSummary>();
      const recentResources: CommunityInsights['recentResources'] = [];
      const channelCounts = new Map<string, number>();

      postsSnap.forEach((docSnap) => {
        const p = docSnap.data() as Record<string, unknown>;
        const chId = typeof p.channelId === 'string' ? p.channelId : 'ch_general';
        channelCounts.set(chId, (channelCounts.get(chId) ?? 0) + 1);
        const createdIso = typeof p.createdAt === 'string' ? p.createdAt : '';
        if (Date.parse(createdIso) >= weekAgo) postsThisWeek += 1;
        if (p.type === 'question') {
          questionsCount += 1;
          if (typeof p.acceptedCommentId === 'string' && p.acceptedCommentId) {
            solvedQuestionsCount += 1;
          }
        }
        const authorId = typeof p.authorId === 'string' ? p.authorId : '';
        if (authorId) {
          const existing = contribMap.get(authorId) ?? {
            uid: authorId,
            username: typeof p.authorUsername === 'string' ? p.authorUsername : 'student',
            displayName:
              typeof p.authorDisplayName === 'string' ? p.authorDisplayName : undefined,
            avatarColor: (p.authorAvatarColor as AvatarColorId) ?? 'cobalt',
            avatarPreset: (p.authorAvatarPreset as AvatarPresetId) ?? 'initials',
            avatarUrl: typeof p.authorAvatarUrl === 'string' ? p.authorAvatarUrl : undefined,
            role: (p.authorRole as CommunityRole) ?? 'member',
            postCount: 0,
            commentCount: 0,
            score: 0,
          };
          existing.postCount += 1;
          existing.score += 3 + (typeof p.reactionCount === 'number' ? p.reactionCount : 0);
          contribMap.set(authorId, existing);
        }
        const ext = p.externalLink as CommunityExternalLink | null | undefined;
        if (ext && typeof ext.url === 'string' && ext.url) {
          recentResources.push({
            postId: docSnap.id,
            title:
              (typeof p.title === 'string' && p.title.trim()) ||
              ext.title ||
              ext.domain ||
              'Shared resource',
            url: ext.url,
            domain: ext.domain || '',
            authorUsername: typeof p.authorUsername === 'string' ? p.authorUsername : 'student',
            createdAt: createdIso,
          });
        }
      });

      for (const ch of channels) {
        ch.postCount = channelCounts.get(ch.id) ?? 0;
      }

      recentResources.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      const topContributors = Array.from(contribMap.values())
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);

      insights = {
        postsThisWeek,
        questionsCount,
        solvedQuestionsCount,
        onboardingCompletedCount: approvedMembers.filter((m) => m.onboardingCompleted).length,
        topContributors,
        recentResources: recentResources.slice(0, 6),
      };
    }
  }

  const viewerCustomRole =
    viewerMember?.customRoleId
      ? customRoles.find((r) => r.id === viewerMember.customRoleId) ?? null
      : null;

  return {
    ...summary,
    memberCount: Math.max(summary.memberCount, approvedMembers.length || summary.memberCount),
    rules: (c.rules ?? []).slice().sort((a, b) => a.order - b.order),
    channels: channels.sort((a, b) => a.order - b.order),
    customRoles: customRoles.slice().sort((a, b) => a.order - b.order),
    settings: {
      ...createDefaultCommunitySettings(),
      ...(c.settings ?? {}),
    },
    viewerCustomRole,
    onboarding: c.onboarding ?? createDefaultCommunityOnboarding(c.name),
    viewerOnboardingCompleted: Boolean(viewerMember?.onboardingCompleted),
    viewerOnboardingAnswers: viewerMember?.onboardingAnswers ?? {},
    viewerSelectedTags: viewerMember?.selectedTags ?? [],
    insights,
    staff,
    pendingRequestCount,
    openReportCount,
    canViewContent,
  };
}

function sanitizeRules(
  rules: Array<{ id?: string; title: string; description: string }>,
): CommunityRule[] {
  const out: CommunityRule[] = [];
  for (const r of rules.slice(0, COMMUNITY_LIMITS.maxRules)) {
    const title = r.title.trim().slice(0, COMMUNITY_LIMITS.ruleTitleMax);
    const description = r.description.trim().slice(0, COMMUNITY_LIMITS.ruleDescriptionMax);
    if (!title) continue;
    out.push({
      id: r.id?.trim() || generateClientId('rule'),
      title,
      description,
      order: out.length,
    });
  }
  return out;
}

function slugifyChannel(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, COMMUNITY_LIMITS.channelNameMax);
  return slug || 'channel';
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Public landing-page reader: fetches top public communities ranked by member count.
 * Never throws on unauthenticated / unpublished rules so the landing page stays clean.
 */
export async function fetchPublicTopCommunitiesApi(
  limitCount = 6,
): Promise<PublicCommunityCard[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'communities'), where('privacy', '==', 'public'), limit(50)),
    );
    const list: PublicCommunityCard[] = [];
    snap.forEach((docSnap) => {
      const c = hydrateCommunityDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
      if (c.status !== 'active') return;
      list.push({
        id: c.id,
        name: c.name,
        username: c.username,
        description: c.description,
        category: c.category,
        avatarUrl: c.avatarUrl ?? null,
        memberCount: c.memberCount,
        postCount: c.postCount,
      });
    });
    list.sort((a, b) => b.memberCount - a.memberCount || b.postCount - a.postCount);
    return list.slice(0, Math.max(1, Math.min(limitCount, 24)));
  } catch {
    return [];
  }
}

export async function checkCommunityUsernameApi(username: string, excludeId?: string) {
  const validation = validateCommunityUsername(username);
  if (!validation.valid) {
    return {
      available: false,
      normalized: validation.normalized,
      error: validation.error,
    };
  }
  try {
    const snap = await getDoc(doc(db, 'communityUsernames', validation.normalized));
    if (!snap.exists()) {
      return { available: true, normalized: validation.normalized };
    }
    const data = snap.data() as { communityId?: string };
    if (excludeId && data.communityId === excludeId) {
      return { available: true, normalized: validation.normalized };
    }
    return {
      available: false,
      normalized: validation.normalized,
      error: 'That community URL is already taken.',
    };
  } catch (err) {
    wrapError(err, 'Could not verify username availability.');
  }
}

export async function listCommunitiesApi(opts?: {
  search?: string;
  category?: string;
  tab?: 'recommended' | 'popular' | 'recent' | 'unjoined' | 'mine' | 'all';
  interests?: string[];
  limit?: number;
  offset?: number;
}) {
  const user = requireAuthUser();
  try {
    const snap = await getDocs(query(collection(db, 'communities'), limit(100)));
    const docs: StoredCommunityDoc[] = [];
    snap.forEach((docSnap) => {
      const c = hydrateCommunityDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
      if (c.status === 'active') docs.push(c);
    });

    const summaries = await Promise.all(
      docs.map(async (c) => {
        const [member, pendingSnap] = await Promise.all([
          fetchViewerMember(c.id, user.uid, c.customRoles ?? []),
          c.privacy === 'private'
            ? getDoc(doc(db, 'communities', c.id, 'joinRequests', user.uid)).catch(() => null)
            : Promise.resolve(null),
        ]);
        const hasPending = Boolean(
          pendingSnap &&
            pendingSnap.exists() &&
            (pendingSnap.data() as { status?: string }).status === 'pending',
        );
        return buildSummary(c, member, hasPending);
      }),
    );

    const myCommunities = summaries
      .filter((s) => s.viewerStatus === 'approved')
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    let filtered = summaries.slice();
    const qStr = opts?.search?.trim().toLowerCase() ?? '';
    if (qStr) {
      filtered = filtered.filter(
        (c) =>
          c.name.toLowerCase().includes(qStr) ||
          c.username.toLowerCase().includes(qStr) ||
          c.description.toLowerCase().includes(qStr),
      );
    }
    if (opts?.category && opts.category !== 'all') {
      filtered = filtered.filter((c) => c.category === opts.category);
    }

    const tab = opts?.tab ?? 'all';
    const userInterests = new Set((opts?.interests ?? []).map((x) => x.toLowerCase()));
    if (tab === 'mine') {
      filtered = filtered.filter((c) => c.viewerStatus === 'approved');
      filtered.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    } else if (tab === 'unjoined') {
      filtered = filtered.filter((c) => c.viewerStatus !== 'approved');
      filtered.sort((a, b) => b.memberCount - a.memberCount);
    } else if (tab === 'popular') {
      filtered.sort((a, b) => b.memberCount - a.memberCount || b.postCount - a.postCount);
    } else if (tab === 'recent') {
      filtered.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    } else if (tab === 'recommended') {
      filtered.sort((a, b) => {
        const aScore =
          (COMMUNITY_CATEGORY_MAP[a.category]?.relatedInterests.some((i) =>
            userInterests.has(i.toLowerCase()),
          )
            ? 25
            : 0) +
          a.memberCount * 2 +
          a.postCount;
        const bScore =
          (COMMUNITY_CATEGORY_MAP[b.category]?.relatedInterests.some((i) =>
            userInterests.has(i.toLowerCase()),
          )
            ? 25
            : 0) +
          b.memberCount * 2 +
          b.postCount;
        return bScore - aScore;
      });
    } else {
      filtered.sort((a, b) => b.memberCount - a.memberCount || Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }

    const offset = Math.max(0, opts?.offset ?? 0);
    const pageLimit = Math.min(Math.max(opts?.limit ?? 40, 1), 100);
    const items = filtered.slice(offset, offset + pageLimit);
    return {
      items,
      total: filtered.length,
      hasMore: offset + pageLimit < filtered.length,
      myCommunities,
    };
  } catch (err) {
    wrapError(err, 'Could not load communities.');
  }
}

export async function createCommunityApi(
  profile: StudentProfile,
  payload: {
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
    rules: Array<{ id?: string; title: string; description: string }>;
  },
) {
  const user = requireAuthUser();
  const name = payload.name.trim();
  const description = payload.description.trim();

  if (name.length < COMMUNITY_LIMITS.nameMin || name.length > COMMUNITY_LIMITS.nameMax) {
    throw new CommunityApiError(
      400,
      `Community name must be between ${COMMUNITY_LIMITS.nameMin} and ${COMMUNITY_LIMITS.nameMax} characters.`,
    );
  }
  if (
    description.length < COMMUNITY_LIMITS.descriptionMin ||
    description.length > COMMUNITY_LIMITS.descriptionMax
  ) {
    throw new CommunityApiError(
      400,
      `Description must be between ${COMMUNITY_LIMITS.descriptionMin} and ${COMMUNITY_LIMITS.descriptionMax} characters.`,
    );
  }
  if (!isValidCommunityCategory(payload.category)) {
    throw new CommunityApiError(400, 'Please pick a valid category.');
  }
  const usernameCheck = validateCommunityUsername(payload.username);
  if (!usernameCheck.valid) {
    throw new CommunityApiError(400, usernameCheck.error || 'Invalid community URL.');
  }
  const avatarCheck = validateCommunityHttpsUrl(payload.avatarUrl ?? '', { label: 'Avatar URL' });
  if (!avatarCheck.valid) {
    throw new CommunityApiError(400, avatarCheck.error || 'Invalid avatar URL.');
  }
  const bannerCheck = validateCommunityHttpsUrl(payload.bannerUrl ?? '', { label: 'Banner URL' });
  if (!bannerCheck.valid) {
    throw new CommunityApiError(400, bannerCheck.error || 'Invalid banner URL.');
  }

  const slug = usernameCheck.normalized;
  try {
    const slugRef = doc(db, 'communityUsernames', slug);
    const existingSlug = await getDoc(slugRef);
    if (existingSlug.exists()) {
      throw new CommunityApiError(409, 'That community URL is already taken.', 'USERNAME_TAKEN');
    }

    const id = generateClientId('comm');
    const now = new Date().toISOString();
    const privacy: CommunityPrivacy = payload.privacy === 'private' ? 'private' : 'public';
    const communityDoc: StoredCommunityDoc = stripUndefined({
      id,
      name,
      username: slug,
      description,
      category: payload.category,
      avatarUrl: avatarCheck.url,
      avatarTransform: payload.avatarTransform ?? null,
      bannerUrl: bannerCheck.url,
      bannerTransform: payload.bannerTransform ?? null,
      privacy,
      sharePostsToMainFeed: privacy === 'public' ? Boolean(payload.sharePostsToMainFeed) : false,
      ownerId: user.uid,
      ownerUsername: profile.username,
      ownerDisplayName: profile.displayName || undefined,
      memberCount: 1,
      postCount: 0,
      rules: sanitizeRules(payload.rules ?? []),
      channels: createDefaultCommunityChannels(),
      customRoles: [],
      settings: createDefaultCommunitySettings(),
      onboarding: createDefaultCommunityOnboarding(name),
      createdAt: now,
      updatedAt: now,
      status: 'active',
    });

    const ownerMember: StoredMemberDoc = stripUndefined({
      uid: user.uid,
      username: profile.username,
      displayName: profile.displayName || undefined,
      avatarColor: profile.avatarColor,
      avatarPreset: profile.avatarPreset,
      avatarUrl: profile.avatarUrl || undefined,
      role: 'owner',
      customRoleId: null,
      status: 'approved',
      joinedAt: now,
      selectedTags: [],
      onboardingCompleted: true,
      onboardingCompletedAt: now,
      onboardingAnswers: {},
      lastVisitedAt: now,
      postingRestricted: false,
      warningCount: 0,
    });

    const batch = writeBatch(db);
    batch.set(slugRef, {
      username: slug,
      communityId: id,
      ownerId: user.uid,
      createdAt: now,
    });
    batch.set(doc(db, 'communities', id), communityDoc);
    batch.set(doc(db, 'communities', id, 'members', user.uid), ownerMember);
    await batch.commit();

    const detail = await buildCommunityDetail(communityDoc, user.uid);
    notifyCommunitiesChanged();
    return { community: detail };
  } catch (err) {
    wrapError(err, 'Could not create community.');
  }
}

export async function getCommunityByUsernameApi(username: string) {
  const user = requireAuthUser();
  const normalized = normalizeCommunityUsername(username);
  if (!normalized) {
    throw new CommunityApiError(404, 'Community not found.');
  }
  try {
    const slugSnap = await getDoc(doc(db, 'communityUsernames', normalized));
    if (slugSnap.exists()) {
      const communityId = (slugSnap.data() as { communityId?: string }).communityId;
      if (communityId) {
        const c = await fetchStoredCommunity(communityId);
        return { community: await buildCommunityDetail(c, user.uid) };
      }
    }

    // Fallback scan by username field if reservation doc is missing
    const qSnap = await getDocs(
      query(collection(db, 'communities'), where('username', '==', normalized), limit(1)),
    );
    if (!qSnap.empty) {
      const d = qSnap.docs[0];
      const c = hydrateCommunityDoc(d.id, d.data() as Record<string, unknown>);
      if (c.status === 'active') {
        return { community: await buildCommunityDetail(c, user.uid) };
      }
    }
    throw new CommunityApiError(404, 'Community not found.');
  } catch (err) {
    wrapError(err, 'Could not load community.');
  }
}

export async function updateCommunityApi(
  communityId: string,
  patch: Partial<{
    name: string;
    username: string;
    description: string;
    category: CommunityCategoryId;
    avatarUrl: string;
    avatarTransform: ImageTransform | null;
    bannerUrl: string;
    bannerTransform: ImageTransform | null;
    privacy: CommunityPrivacy;
    sharePostsToMainFeed: boolean;
  }>,
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };

    if (patch.name !== undefined) {
      const n = patch.name.trim();
      if (n.length < COMMUNITY_LIMITS.nameMin || n.length > COMMUNITY_LIMITS.nameMax) {
        throw new CommunityApiError(400, 'Invalid community name length.');
      }
      updates.name = n;
    }
    if (patch.description !== undefined) {
      const d = patch.description.trim();
      if (
        d.length < COMMUNITY_LIMITS.descriptionMin ||
        d.length > COMMUNITY_LIMITS.descriptionMax
      ) {
        throw new CommunityApiError(400, 'Invalid description length.');
      }
      updates.description = d;
    }
    if (patch.category !== undefined) {
      if (!isValidCommunityCategory(patch.category)) {
        throw new CommunityApiError(400, 'Invalid category.');
      }
      updates.category = patch.category;
    }
    if (patch.avatarUrl !== undefined) {
      const check = validateCommunityHttpsUrl(patch.avatarUrl, { label: 'Avatar URL' });
      if (!check.valid) throw new CommunityApiError(400, check.error || 'Invalid avatar URL.');
      updates.avatarUrl = check.url ?? '';
    }
    if (patch.avatarTransform !== undefined) updates.avatarTransform = patch.avatarTransform;
    if (patch.bannerUrl !== undefined) {
      const check = validateCommunityHttpsUrl(patch.bannerUrl, { label: 'Banner URL' });
      if (!check.valid) throw new CommunityApiError(400, check.error || 'Invalid banner URL.');
      updates.bannerUrl = check.url ?? '';
    }
    if (patch.bannerTransform !== undefined) updates.bannerTransform = patch.bannerTransform;
    if (patch.privacy !== undefined) {
      updates.privacy = patch.privacy === 'private' ? 'private' : 'public';
      if (updates.privacy === 'private') {
        updates.sharePostsToMainFeed = false;
      }
    }
    if (patch.sharePostsToMainFeed !== undefined) {
      const nextPrivacy = (updates.privacy as CommunityPrivacy | undefined) ?? c.privacy;
      updates.sharePostsToMainFeed =
        nextPrivacy === 'public' ? Boolean(patch.sharePostsToMainFeed) : false;
    }

    const batch = writeBatch(db);
    if (patch.username !== undefined) {
      const check = validateCommunityUsername(patch.username);
      if (!check.valid) throw new CommunityApiError(400, check.error || 'Invalid community URL.');
      if (check.normalized !== c.username) {
        const nextSlugRef = doc(db, 'communityUsernames', check.normalized);
        const taken = await getDoc(nextSlugRef);
        if (taken.exists()) {
          throw new CommunityApiError(409, 'That community URL is already taken.');
        }
        batch.set(nextSlugRef, {
          username: check.normalized,
          communityId: c.id,
          ownerId: c.ownerId,
          createdAt: new Date().toISOString(),
        });
        batch.delete(doc(db, 'communityUsernames', c.username));
        updates.username = check.normalized;
      }
    }

    batch.update(doc(db, 'communities', c.id), stripUndefined(updates));
    await batch.commit();

    const updated = await fetchStoredCommunity(c.id);
    notifyCommunitiesChanged();
    return { community: await buildCommunityDetail(updated, user.uid) };
  } catch (err) {
    wrapError(err, 'Could not update community.');
  }
}

export async function updateCommunityFeedSharingApi(
  communityId: string,
  sharePostsToMainFeed: boolean,
) {
  return updateCommunityApi(communityId, { sharePostsToMainFeed });
}

export async function listPublicCommunityFeedApi(opts?: {
  filter?: 'all' | 'general' | 'question' | 'poll' | 'resource';
  limit?: number;
  offset?: number;
}) {
  const user = requireAuthUser();
  try {
    const commSnap = await getDocs(
      query(collection(db, 'communities'), where('privacy', '==', 'public'), limit(40)),
    );
    const sharedCommunities: StoredCommunityDoc[] = [];
    commSnap.forEach((d) => {
      const c = hydrateCommunityDoc(d.id, d.data() as Record<string, unknown>);
      if (c.status === 'active' && c.sharePostsToMainFeed) {
        sharedCommunities.push(c);
      }
    });

    const postGroups = await Promise.all(
      sharedCommunities.slice(0, 15).map(async (c) => {
        const [pSnap, viewerMember] = await Promise.all([
          getDocs(query(collection(db, 'communities', c.id, 'posts'), limit(25))).catch(() => null),
          fetchViewerMember(c.id, user.uid, c.customRoles ?? []),
        ]);
        const list: CommunityPost[] = [];
        pSnap?.forEach((pd) => {
          list.push(
            hydratePost(pd.id, pd.data() as Record<string, unknown>, user.uid, c, viewerMember),
          );
        });
        return list;
      }),
    );

    let all = postGroups.flat();
    if (opts?.filter && opts.filter !== 'all') {
      all = all.filter((p) => p.type === opts.filter);
    }
    all.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const offset = Math.max(0, opts?.offset ?? 0);
    const pageLimit = Math.min(Math.max(opts?.limit ?? 20, 1), 60);
    const items = all.slice(offset, offset + pageLimit);
    return { items, total: all.length, hasMore: offset + pageLimit < all.length };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return { items: [], total: 0, hasMore: false };
    }
    wrapError(err, 'Could not load community feed.');
  }
}

export async function updateCommunityRulesApi(
  communityId: string,
  rules: Array<{ id?: string; title: string; description: string }>,
) {
  requireAuthUser();
  try {
    const cleaned = sanitizeRules(rules);
    await updateDoc(doc(db, 'communities', communityId), {
      rules: cleaned,
      updatedAt: new Date().toISOString(),
    });
    return { rules: cleaned };
  } catch (err) {
    wrapError(err, 'Could not update community rules.');
  }
}

export async function updateCommunityChannelsApi(
  communityId: string,
  channels: Array<{ id?: string; name: string; description: string; staffOnly: boolean }>,
) {
  requireAuthUser();
  try {
    const cleaned: CommunityChannel[] = [];
    for (const ch of channels.slice(0, COMMUNITY_LIMITS.maxChannels)) {
      const slug = slugifyChannel(ch.name);
      if (!slug) continue;
      cleaned.push({
        id: ch.id?.trim() || generateClientId('ch'),
        slug,
        name: slug,
        description: ch.description.trim().slice(0, COMMUNITY_LIMITS.channelDescMax),
        staffOnly: Boolean(ch.staffOnly),
        order: cleaned.length,
      });
    }
    if (cleaned.length === 0) {
      throw new CommunityApiError(400, 'Keep at least one channel in your community.');
    }
    await updateDoc(doc(db, 'communities', communityId), {
      channels: cleaned,
      updatedAt: new Date().toISOString(),
    });
    return { channels: cleaned };
  } catch (err) {
    wrapError(err, 'Could not update channels.');
  }
}

export async function updateCommunityCustomRolesApi(
  communityId: string,
  customRoles: CommunityCustomRole[],
) {
  requireAuthUser();
  try {
    const cleaned = customRoles.slice(0, 15).map((r, idx) =>
      stripUndefined({
        ...r,
        id: r.id?.trim() || generateClientId('role'),
        name: r.name.trim().slice(0, 32),
        description: r.description.trim().slice(0, 160),
        order: idx,
      }),
    );
    await updateDoc(doc(db, 'communities', communityId), {
      customRoles: cleaned,
      updatedAt: new Date().toISOString(),
    });
    return { customRoles: cleaned };
  } catch (err) {
    wrapError(err, 'Could not update custom roles.');
  }
}

export async function assignMemberCustomRoleApi(
  communityId: string,
  userId: string,
  customRoleId: string | null,
  _profile: StudentProfile,
) {
  requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const ref = doc(db, 'communities', communityId, 'members', userId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new CommunityApiError(404, 'Member not found.');
    await updateDoc(ref, { customRoleId: customRoleId || null });
    const updatedSnap = await getDoc(ref);
    return {
      member: hydrateMember(
        userId,
        updatedSnap.data() as Record<string, unknown>,
        c.customRoles ?? [],
      ),
    };
  } catch (err) {
    wrapError(err, 'Could not assign custom role.');
  }
}

export async function updateCommunitySettingsApi(
  communityId: string,
  settings: Partial<CommunitySettings>,
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const nextSettings: CommunitySettings = stripUndefined({
      ...createDefaultCommunitySettings(),
      ...(c.settings ?? {}),
      ...settings,
    });
    await updateDoc(doc(db, 'communities', communityId), {
      settings: nextSettings,
      updatedAt: new Date().toISOString(),
    });
    const updated = await fetchStoredCommunity(communityId);
    return { community: await buildCommunityDetail(updated, user.uid) };
  } catch (err) {
    wrapError(err, 'Could not update community settings.');
  }
}

export async function updateCommunityOnboardingApi(
  communityId: string,
  onboarding: CommunityOnboardingConfig,
) {
  requireAuthUser();
  try {
    const next: CommunityOnboardingConfig = stripUndefined({
      ...onboarding,
      updatedAt: new Date().toISOString(),
    });
    await updateDoc(doc(db, 'communities', communityId), {
      onboarding: next,
      updatedAt: new Date().toISOString(),
    });
    return { onboarding: next };
  } catch (err) {
    wrapError(err, 'Could not update onboarding setup.');
  }
}

export async function completeCommunityOnboardingApi(
  communityId: string,
  payload: {
    answers: Record<string, string[]>;
    rulesAccepted?: boolean;
    skipped?: boolean;
  },
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const selectedTags = new Set<string>();
    if (!payload.skipped && c.onboarding?.prompts) {
      for (const prompt of c.onboarding.prompts) {
        const picked = payload.answers[prompt.id] ?? [];
        for (const opt of prompt.options) {
          if (picked.includes(opt.id) && opt.assignsTag?.trim()) {
            selectedTags.add(opt.assignsTag.trim().slice(0, COMMUNITY_LIMITS.tagLabelMax));
          }
        }
      }
    }
    const now = new Date().toISOString();
    await updateDoc(doc(db, 'communities', communityId, 'members', user.uid), {
      onboardingCompleted: true,
      onboardingCompletedAt: now,
      onboardingAnswers: payload.answers ?? {},
      selectedTags: Array.from(selectedTags),
    });
    return { community: await buildCommunityDetail(c, user.uid) };
  } catch (err) {
    wrapError(err, 'Could not save onboarding answers.');
  }
}

export async function transferCommunityOwnershipApi(
  communityId: string,
  _profile: StudentProfile,
  targetUid: string,
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    if (c.ownerId !== user.uid) {
      throw new CommunityApiError(403, 'Only the community owner can transfer ownership.');
    }
    const targetRef = doc(db, 'communities', communityId, 'members', targetUid);
    const targetSnap = await getDoc(targetRef);
    if (!targetSnap.exists()) throw new CommunityApiError(404, 'Target member not found.');
    const targetData = targetSnap.data() as Record<string, unknown>;
    if (targetData.status !== 'approved') {
      throw new CommunityApiError(400, 'Target user must be an approved member.');
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'communities', communityId), {
      ownerId: targetUid,
      ownerUsername:
        typeof targetData.username === 'string' ? targetData.username : c.ownerUsername,
      ownerDisplayName:
        typeof targetData.displayName === 'string' ? targetData.displayName : '',
      updatedAt: new Date().toISOString(),
    });
    batch.update(targetRef, { role: 'owner' });
    batch.update(doc(db, 'communities', communityId, 'members', user.uid), { role: 'admin' });
    await batch.commit();

    const updated = await fetchStoredCommunity(communityId);
    notifyCommunitiesChanged();
    return { community: await buildCommunityDetail(updated, user.uid) };
  } catch (err) {
    wrapError(err, 'Could not transfer ownership.');
  }
}

export async function deleteCommunityApi(communityId: string, confirmUsername: string) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    if (c.ownerId !== user.uid) {
      throw new CommunityApiError(403, 'Only the owner can delete this community.');
    }
    if (normalizeCommunityUsername(confirmUsername) !== c.username) {
      throw new CommunityApiError(400, 'Confirmation username does not match.');
    }
    const batch = writeBatch(db);
    batch.delete(doc(db, 'communities', communityId));
    batch.delete(doc(db, 'communityUsernames', c.username));
    await batch.commit();
    notifyCommunitiesChanged();
    return { deleted: true };
  } catch (err) {
    wrapError(err, 'Could not delete community.');
  }
}

export async function joinOrRequestCommunityApi(
  communityId: string,
  profile: StudentProfile,
  message?: string,
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const existing = await fetchViewerMember(communityId, user.uid, c.customRoles ?? []);
    if (existing?.status === 'banned') {
      throw new CommunityApiError(403, 'You are banned from this community.');
    }
    if (existing?.status === 'approved') {
      return { action: 'joined' as const, community: await buildCommunityDetail(c, user.uid) };
    }

    const now = new Date().toISOString();
    if (c.privacy === 'private') {
      const reqDoc: CommunityJoinRequest & { uid: string } = stripUndefined({
        uid: user.uid,
        userId: user.uid,
        username: profile.username,
        displayName: profile.displayName || undefined,
        avatarColor: profile.avatarColor,
        avatarPreset: profile.avatarPreset,
        avatarUrl: profile.avatarUrl || undefined,
        message: message?.trim().slice(0, 300) || undefined,
        status: 'pending',
        createdAt: now,
      });
      await setDoc(doc(db, 'communities', communityId, 'joinRequests', user.uid), reqDoc);
      void emitNotificationEvent({
        recipientId: c.ownerId,
        actorUsername: profile.username,
        actorDisplayName: profile.displayName,
        actorAvatarColor: profile.avatarColor,
        actorAvatarPreset: profile.avatarPreset,
        actorAvatarUrl: profile.avatarUrl,
        type: 'community_invite',
        title: `New join request in ${c.name}`,
        message: `${profile.displayName || `@${profile.username}`} requested to join c/${c.username}.`,
        targetType: 'community',
        targetId: c.id,
        targetUrl: `/c/${c.username}`,
        communityId: c.id,
      });
      return { action: 'requested' as const, community: await buildCommunityDetail(c, user.uid) };
    }

    const memberDoc: StoredMemberDoc = stripUndefined({
      uid: user.uid,
      username: profile.username,
      displayName: profile.displayName || undefined,
      avatarColor: profile.avatarColor,
      avatarPreset: profile.avatarPreset,
      avatarUrl: profile.avatarUrl || undefined,
      role: 'member',
      customRoleId: c.settings?.autoAssignCustomRoleId ?? null,
      status: 'approved',
      joinedAt: now,
      selectedTags: [],
      onboardingCompleted: !c.onboarding?.enabled,
      onboardingAnswers: {},
      lastVisitedAt: now,
      postingRestricted: false,
      warningCount: 0,
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'communities', communityId, 'members', user.uid), memberDoc);
    batch.update(doc(db, 'communities', communityId), {
      memberCount: increment(1),
      updatedAt: now,
    });
    await batch.commit();

    const updated = await fetchStoredCommunity(communityId);
    notifyCommunitiesChanged();
    return { action: 'joined' as const, community: await buildCommunityDetail(updated, user.uid) };
  } catch (err) {
    wrapError(err, 'Could not join community.');
  }
}

export async function cancelJoinRequestApi(communityId: string) {
  const user = requireAuthUser();
  try {
    await deleteDoc(doc(db, 'communities', communityId, 'joinRequests', user.uid));
    const c = await fetchStoredCommunity(communityId);
    return { community: await buildCommunityDetail(c, user.uid) };
  } catch (err) {
    wrapError(err, 'Could not cancel join request.');
  }
}

export async function leaveCommunityApi(communityId: string) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    if (c.ownerId === user.uid) {
      throw new CommunityApiError(
        400,
        'Transfer ownership before leaving a community you own.',
      );
    }
    const batch = writeBatch(db);
    batch.delete(doc(db, 'communities', communityId, 'members', user.uid));
    batch.update(doc(db, 'communities', communityId), {
      memberCount: Math.max(1, c.memberCount - 1),
      updatedAt: new Date().toISOString(),
    });
    await batch.commit();

    const updated = await fetchStoredCommunity(communityId);
    notifyCommunitiesChanged();
    return { community: await buildCommunityDetail(updated, user.uid) };
  } catch (err) {
    wrapError(err, 'Could not leave community.');
  }
}

export async function listJoinRequestsApi(communityId: string) {
  requireAuthUser();
  try {
    const snap = await getDocs(
      query(collection(db, 'communities', communityId, 'joinRequests'), limit(100)),
    );
    const requests: CommunityJoinRequest[] = [];
    snap.forEach((d) => {
      const r = d.data() as Record<string, unknown>;
      if (r.status === 'pending') {
        requests.push({
          userId: typeof r.userId === 'string' ? r.userId : d.id,
          username: typeof r.username === 'string' ? r.username : 'student',
          displayName: typeof r.displayName === 'string' ? r.displayName : undefined,
          avatarColor: (r.avatarColor as AvatarColorId) ?? 'cobalt',
          avatarPreset: (r.avatarPreset as AvatarPresetId) ?? 'initials',
          avatarUrl: typeof r.avatarUrl === 'string' ? r.avatarUrl : undefined,
          message: typeof r.message === 'string' ? r.message : undefined,
          status: 'pending',
          createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date(0).toISOString(),
        });
      }
    });
    requests.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return { requests };
  } catch (err) {
    wrapError(err, 'Could not load join requests.');
  }
}

export async function reviewJoinRequestApi(
  communityId: string,
  profile: StudentProfile,
  userId: string,
  approve: boolean,
) {
  requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const reqRef = doc(db, 'communities', communityId, 'joinRequests', userId);
    const reqSnap = await getDoc(reqRef);
    if (!reqSnap.exists()) throw new CommunityApiError(404, 'Join request not found.');
    const r = reqSnap.data() as Record<string, unknown>;
    const now = new Date().toISOString();

    const updatedReq: CommunityJoinRequest = stripUndefined({
      userId,
      username: typeof r.username === 'string' ? r.username : 'student',
      displayName: typeof r.displayName === 'string' ? r.displayName : undefined,
      avatarColor: (r.avatarColor as AvatarColorId) ?? 'cobalt',
      avatarPreset: (r.avatarPreset as AvatarPresetId) ?? 'initials',
      avatarUrl: typeof r.avatarUrl === 'string' ? r.avatarUrl : undefined,
      message: typeof r.message === 'string' ? r.message : undefined,
      status: approve ? 'approved' : 'rejected',
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
      reviewedAt: now,
      reviewedBy: profile.username,
    });

    const batch = writeBatch(db);
    batch.update(reqRef, {
      status: updatedReq.status,
      reviewedAt: now,
      reviewedBy: profile.username,
    });
    if (approve) {
      const memberDoc: StoredMemberDoc = stripUndefined({
        uid: userId,
        username: updatedReq.username,
        displayName: updatedReq.displayName,
        avatarColor: updatedReq.avatarColor,
        avatarPreset: updatedReq.avatarPreset,
        avatarUrl: updatedReq.avatarUrl,
        role: 'member',
        customRoleId: c.settings?.autoAssignCustomRoleId ?? null,
        status: 'approved',
        joinedAt: now,
        selectedTags: [],
        onboardingCompleted: !c.onboarding?.enabled,
        onboardingAnswers: {},
        lastVisitedAt: now,
        postingRestricted: false,
        warningCount: 0,
      });
      batch.set(doc(db, 'communities', communityId, 'members', userId), memberDoc);
      batch.update(doc(db, 'communities', communityId), {
        memberCount: increment(1),
        updatedAt: now,
      });
    }
    await batch.commit();

    void emitNotificationEvent({
      recipientId: userId,
      actorUsername: profile.username,
      actorDisplayName: profile.displayName,
      actorAvatarColor: profile.avatarColor,
      actorAvatarPreset: profile.avatarPreset,
      actorAvatarUrl: profile.avatarUrl,
      type: approve ? 'community_join_approved' : 'community_join_rejected',
      title: approve ? `Joined ${c.name}` : `Join request declined`,
      message: approve
        ? `Your request to join c/${c.username} was approved.`
        : `Your request to join c/${c.username} was declined.`,
      targetType: 'community',
      targetId: c.id,
      targetUrl: `/c/${c.username}`,
      communityId: c.id,
    });

    return { request: updatedReq };
  } catch (err) {
    wrapError(err, 'Could not review join request.');
  }
}

export async function listCommunityMembersApi(
  communityId: string,
  opts?: { search?: string; status?: 'approved' | 'banned'; limit?: number; offset?: number },
) {
  requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const snap = await getDocs(
      query(collection(db, 'communities', communityId, 'members'), limit(200)),
    );
    const wantedStatus = opts?.status ?? 'approved';
    let members: CommunityMemberProfile[] = [];
    snap.forEach((d) => {
      const m = hydrateMember(d.id, d.data() as Record<string, unknown>, c.customRoles ?? []);
      if (m.status === wantedStatus) members.push(m);
    });
    const qStr = opts?.search?.trim().toLowerCase() ?? '';
    if (qStr) {
      members = members.filter(
        (m) =>
          m.username.toLowerCase().includes(qStr) ||
          (m.displayName?.toLowerCase().includes(qStr) ?? false),
      );
    }
    members.sort(
      (a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role] || Date.parse(a.joinedAt) - Date.parse(b.joinedAt),
    );
    const offset = Math.max(0, opts?.offset ?? 0);
    const pageLimit = Math.min(Math.max(opts?.limit ?? 50, 1), 200);
    return {
      items: members.slice(offset, offset + pageLimit),
      total: members.length,
      hasMore: offset + pageLimit < members.length,
    };
  } catch (err) {
    wrapError(err, 'Could not load members.');
  }
}

export async function updateMemberRoleApi(
  communityId: string,
  profile: StudentProfile,
  userId: string,
  role: Exclude<CommunityRole, 'owner'>,
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const [actor, target] = await Promise.all([
      fetchViewerMember(communityId, user.uid, c.customRoles ?? []),
      fetchViewerMember(communityId, userId, c.customRoles ?? []),
    ]);
    if (!target) throw new CommunityApiError(404, 'Member not found.');
    if (!canAssignRole(actor?.role ?? null, target.role, role)) {
      throw new CommunityApiError(403, 'You do not have permission to assign that role.');
    }
    await updateDoc(doc(db, 'communities', communityId, 'members', userId), { role });

    void emitNotificationEvent({
      recipientId: userId,
      actorUsername: profile.username,
      actorDisplayName: profile.displayName,
      actorAvatarColor: profile.avatarColor,
      actorAvatarPreset: profile.avatarPreset,
      actorAvatarUrl: profile.avatarUrl,
      type: 'community_role_change',
      title: `Role updated in ${c.name}`,
      message: `Your role in c/${c.username} is now ${role}.`,
      targetType: 'community',
      targetId: c.id,
      targetUrl: `/c/${c.username}`,
      communityId: c.id,
    });

    return { member: { ...target, role } };
  } catch (err) {
    wrapError(err, 'Could not update member role.');
  }
}

export async function removeOrBanMemberApi(
  communityId: string,
  profile: StudentProfile,
  userId: string,
  opts: { ban: boolean; reason?: string },
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const [actor, target] = await Promise.all([
      fetchViewerMember(communityId, user.uid, c.customRoles ?? []),
      fetchViewerMember(communityId, userId, c.customRoles ?? []),
    ]);
    if (!target) throw new CommunityApiError(404, 'Member not found.');
    if (!canActOnMember(actor?.role ?? null, target.role)) {
      throw new CommunityApiError(403, 'You cannot remove or ban this member.');
    }
    const now = new Date().toISOString();
    const batch = writeBatch(db);
    if (opts.ban) {
      batch.update(
        doc(db, 'communities', communityId, 'members', userId),
        stripUndefined({
          status: 'banned',
          role: 'member',
          bannedAt: now,
          bannedReason: opts.reason?.trim().slice(0, 280) || undefined,
        }),
      );
    } else {
      batch.delete(doc(db, 'communities', communityId, 'members', userId));
    }
    if (target.status === 'approved') {
      batch.update(doc(db, 'communities', communityId), {
        memberCount: Math.max(1, c.memberCount - 1),
        updatedAt: now,
      });
    }
    await batch.commit();

    void emitNotificationEvent({
      recipientId: userId,
      actorUsername: profile.username,
      actorDisplayName: profile.displayName,
      type: 'community_mod_action',
      title: opts.ban ? `Banned from ${c.name}` : `Removed from ${c.name}`,
      message: opts.reason?.trim()
        ? `${opts.ban ? 'Banned' : 'Removed'} from c/${c.username}: ${opts.reason.trim()}`
        : `You were ${opts.ban ? 'banned' : 'removed'} from c/${c.username}.`,
      targetType: 'community',
      targetId: c.id,
      targetUrl: `/communities`,
      communityId: c.id,
    });

    return { ok: true, status: opts.ban ? 'banned' : 'removed' };
  } catch (err) {
    wrapError(err, 'Could not remove member.');
  }
}

export async function unbanMemberApi(communityId: string, userId: string) {
  requireAuthUser();
  try {
    await deleteDoc(doc(db, 'communities', communityId, 'members', userId));
    return { ok: true };
  } catch (err) {
    wrapError(err, 'Could not unban member.');
  }
}

export async function togglePostingRestrictionApi(
  communityId: string,
  profile: StudentProfile,
  userId: string,
  restricted: boolean,
  reason?: string,
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const [actor, target] = await Promise.all([
      fetchViewerMember(communityId, user.uid, c.customRoles ?? []),
      fetchViewerMember(communityId, userId, c.customRoles ?? []),
    ]);
    if (!target) throw new CommunityApiError(404, 'Member not found.');
    if (!canActOnMember(actor?.role ?? null, target.role)) {
      throw new CommunityApiError(403, 'You cannot restrict this member.');
    }
    const cleanReason = restricted ? reason?.trim().slice(0, 240) || '' : '';
    await updateDoc(doc(db, 'communities', communityId, 'members', userId), {
      postingRestricted: restricted,
      restrictedReason: cleanReason,
    });

    void emitNotificationEvent({
      recipientId: userId,
      actorUsername: profile.username,
      actorDisplayName: profile.displayName,
      type: 'community_mod_action',
      title: restricted ? `Posting restricted in ${c.name}` : `Posting restored in ${c.name}`,
      message: restricted
        ? cleanReason || `Moderators temporarily restricted your posting in c/${c.username}.`
        : `You can post again in c/${c.username}.`,
      targetType: 'community',
      targetId: c.id,
      targetUrl: `/c/${c.username}`,
      communityId: c.id,
    });

    return {
      member: { ...target, postingRestricted: restricted, restrictedReason: cleanReason || undefined },
    };
  } catch (err) {
    wrapError(err, 'Could not update posting restriction.');
  }
}

export async function warnCommunityMemberApi(
  communityId: string,
  profile: StudentProfile,
  userId: string,
  reason: string,
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const target = await fetchViewerMember(communityId, userId, c.customRoles ?? []);
    if (!target) throw new CommunityApiError(404, 'Member not found.');
    const cleanReason = reason.trim().slice(0, 300);
    if (!cleanReason) throw new CommunityApiError(400, 'Please include a warning reason.');

    const id = generateClientId('warn');
    const now = new Date().toISOString();
    const warning: CommunityWarningRecord = {
      id,
      communityId,
      targetUid: userId,
      targetUsername: target.username,
      issuedByUid: user.uid,
      issuedByUsername: profile.username,
      reason: cleanReason,
      createdAt: now,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'communities', communityId, 'warnings', id), warning);
    batch.update(doc(db, 'communities', communityId, 'members', userId), {
      warningCount: increment(1),
    });
    await batch.commit();

    void emitNotificationEvent({
      recipientId: userId,
      actorUsername: profile.username,
      actorDisplayName: profile.displayName,
      type: 'community_mod_action',
      title: `Warning in ${c.name}`,
      message: cleanReason,
      targetType: 'community',
      targetId: c.id,
      targetUrl: `/c/${c.username}`,
      communityId: c.id,
    });

    return { warning };
  } catch (err) {
    wrapError(err, 'Could not issue warning.');
  }
}

export async function listCommunityPostsApi(
  communityId: string,
  opts?: {
    filter?: 'all' | 'general' | 'question' | 'poll' | 'resource' | 'pinned';
    channelId?: string;
    sort?: CommunityPostSort;
    search?: string;
    limit?: number;
    offset?: number;
    markVisited?: boolean;
  },
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const [postsSnap, viewerMember] = await Promise.all([
      getDocs(query(collection(db, 'communities', communityId, 'posts'), limit(100))),
      fetchViewerMember(communityId, user.uid, c.customRoles ?? []),
    ]);

    if (opts?.markVisited !== false && viewerMember?.status === 'approved') {
      void updateDoc(doc(db, 'communities', communityId, 'members', user.uid), {
        lastVisitedAt: new Date().toISOString(),
      }).catch(() => {});
    }

    let posts: CommunityPost[] = [];
    postsSnap.forEach((d) => {
      posts.push(hydratePost(d.id, d.data() as Record<string, unknown>, user.uid, c, viewerMember));
    });

    if (opts?.channelId && opts.channelId !== 'all') {
      posts = posts.filter((p) => p.channelId === opts.channelId);
    }
    if (opts?.filter && opts.filter !== 'all') {
      if (opts.filter === 'pinned') posts = posts.filter((p) => p.isPinned);
      else posts = posts.filter((p) => p.type === opts.filter);
    }
    const qStr = opts?.search?.trim().toLowerCase() ?? '';
    if (qStr) {
      posts = posts.filter(
        (p) =>
          p.title.toLowerCase().includes(qStr) ||
          p.content.toLowerCase().includes(qStr) ||
          p.tags.some((t) => t.toLowerCase().includes(qStr)),
      );
    }

    const sort = opts?.sort ?? 'latest';
    if (sort === 'unanswered') {
      posts = posts.filter((p) => p.type === 'question' && !p.acceptedCommentId);
      posts.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    } else if (sort === 'top') {
      posts.sort(
        (a, b) =>
          Number(b.isPinned) - Number(a.isPinned) ||
          b.reactionCount - a.reactionCount ||
          Date.parse(b.createdAt) - Date.parse(a.createdAt),
      );
    } else if (sort === 'discussed') {
      posts.sort(
        (a, b) =>
          Number(b.isPinned) - Number(a.isPinned) ||
          b.commentCount - a.commentCount ||
          Date.parse(b.createdAt) - Date.parse(a.createdAt),
      );
    } else {
      posts.sort(
        (a, b) =>
          Number(b.isPinned) - Number(a.isPinned) ||
          Date.parse(b.createdAt) - Date.parse(a.createdAt),
      );
    }

    const offset = Math.max(0, opts?.offset ?? 0);
    const pageLimit = Math.min(Math.max(opts?.limit ?? 30, 1), 100);
    return {
      items: posts.slice(offset, offset + pageLimit),
      total: posts.length,
      hasMore: offset + pageLimit < posts.length,
    };
  } catch (err) {
    wrapError(err, 'Could not load community posts.');
  }
}

export async function createCommunityPostApi(
  communityId: string,
  profile: StudentProfile,
  payload: {
    type: CommunityPostType;
    channelId?: string;
    title?: string;
    content: string;
    formattedContent?: string;
    whatITried?: string;
    imageUrl?: string;
    imageAlt?: string;
    externalLink?: { url: string; title?: string; description?: string } | null;
    poll?: {
      question: string;
      options: string[];
      allowMultiple?: boolean;
      closesAt?: string | null;
    } | null;
    tags?: string[];
  },
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const customRoles = c.customRoles ?? [];
    const member = await fetchViewerMember(communityId, user.uid, customRoles);
    if (!member || member.status !== 'approved') {
      throw new CommunityApiError(403, 'Join this community before posting.');
    }
    if (member.postingRestricted) {
      throw new CommunityApiError(403, 'Your posting privileges are currently restricted.');
    }
    const viewerCustomRole = member.customRoleId
      ? customRoles.find((r) => r.id === member.customRoleId) ?? null
      : null;
    const settings = { ...createDefaultCommunitySettings(), ...(c.settings ?? {}) };
    if (
      settings.readOnlyMode &&
      !hasCommunityPermission(member.role, viewerCustomRole, 'canPostInStaffChannels')
    ) {
      throw new CommunityApiError(403, 'This community is currently in read-only mode.');
    }

    const channels = c.channels ?? createDefaultCommunityChannels();
    const channel =
      channels.find((ch) => ch.id === payload.channelId) ??
      channels.find((ch) => !ch.staffOnly) ??
      channels[0];
    if (
      channel?.staffOnly &&
      !hasCommunityPermission(member.role, viewerCustomRole, 'canPostInStaffChannels')
    ) {
      throw new CommunityApiError(403, `Only staff can post in #${channel.name}.`);
    }

    const content = payload.content.trim().slice(0, COMMUNITY_LIMITS.postContentMax);
    if (!content) throw new CommunityApiError(400, 'Post content cannot be empty.');
    if (settings.minPostLength > 0 && content.length < settings.minPostLength) {
      throw new CommunityApiError(
        400,
        `Posts in this community must be at least ${settings.minPostLength} characters.`,
      );
    }

    let externalLink: CommunityExternalLink | null = null;
    if (payload.externalLink?.url?.trim()) {
      const check = validateCommunityHttpsUrl(payload.externalLink.url, { label: 'Link URL' });
      if (!check.valid || !check.url) {
        throw new CommunityApiError(400, check.error || 'Invalid external link.');
      }
      externalLink = {
        url: check.url,
        domain: extractDomain(check.url),
        title: payload.externalLink.title?.trim().slice(0, 120) || extractDomain(check.url),
        description: payload.externalLink.description?.trim().slice(0, 240) || '',
      };
    }

    let imageUrl: string | undefined;
    if (payload.imageUrl?.trim()) {
      const check = validateCommunityHttpsUrl(payload.imageUrl, { label: 'Image URL' });
      if (!check.valid) throw new CommunityApiError(400, check.error || 'Invalid image URL.');
      imageUrl = check.url;
    }

    let poll: CommunityPoll | null = null;
    if (payload.type === 'poll' && payload.poll) {
      const options = payload.poll.options
        .map((o) => o.trim().slice(0, COMMUNITY_LIMITS.pollOptionMax))
        .filter(Boolean)
        .slice(0, COMMUNITY_LIMITS.pollMaxOptions);
      if (options.length < COMMUNITY_LIMITS.pollMinOptions) {
        throw new CommunityApiError(400, 'Add at least 2 poll options.');
      }
      poll = {
        question:
          payload.poll.question.trim().slice(0, COMMUNITY_LIMITS.pollQuestionMax) ||
          payload.title?.trim() ||
          content.slice(0, 120),
        options: options.map((text, idx) => ({ id: `opt_${idx + 1}`, text, votes: 0 })),
        allowMultiple: Boolean(payload.poll.allowMultiple),
        totalVoters: 0,
        closesAt: payload.poll.closesAt ?? null,
      };
    }

    const id = generateClientId('cpost');
    const now = new Date().toISOString();
    const stored: StoredPostDoc = stripUndefined({
      id,
      communityId: c.id,
      communityUsername: c.username,
      communityName: c.name,
      communityCategory: c.category,
      communityAvatarUrl: c.avatarUrl,
      communityAvatarTransform: c.avatarTransform ?? null,
      authorId: user.uid,
      authorUsername: profile.username,
      authorDisplayName: profile.displayName || undefined,
      authorAvatarColor: profile.avatarColor,
      authorAvatarPreset: profile.avatarPreset,
      authorAvatarUrl: profile.avatarUrl || undefined,
      authorRole: member.role,
      authorCustomRole: toCustomRoleSummary(viewerCustomRole),
      authorTags: member.selectedTags ?? [],
      channelId: channel?.id ?? 'ch_general',
      channelName: channel?.name ?? 'general',
      type: payload.type,
      title: (payload.title ?? '').trim().slice(0, COMMUNITY_LIMITS.postTitleMax),
      content,
      formattedContent: (payload.formattedContent ?? content)
        .trim()
        .slice(0, COMMUNITY_LIMITS.postFormattedMax),
      whatITried: payload.whatITried?.trim().slice(0, COMMUNITY_LIMITS.whatITriedMax) || undefined,
      imageUrl,
      imageAlt: payload.imageAlt?.trim().slice(0, 160) || undefined,
      externalLink,
      poll,
      tags: Array.from(
        new Set(
          (payload.tags ?? [])
            .map((t) => t.trim().toLowerCase().replace(/^#+/, '').slice(0, 24))
            .filter(Boolean),
        ),
      ).slice(0, 6),
      isPinned: false,
      pinnedAt: null,
      pinnedBy: null,
      reactionCount: 0,
      commentCount: 0,
      acceptedCommentId: null,
      createdAt: now,
      updatedAt: now,
      likedBy: [],
      savedBy: [],
      pollVotes: {},
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'communities', c.id, 'posts', id), stored);
    batch.update(doc(db, 'communities', c.id), {
      postCount: increment(1),
      updatedAt: now,
    });
    await batch.commit();

    void notifyCommunityMentions({
      text: `${stored.title} ${stored.content} ${stored.whatITried ?? ''}`,
      actor: profile,
      community: c,
      postId: id,
      sourceId: id,
      contextLabel: `a post in c/${c.username}`,
      previewText: (stored.title || stored.content).slice(0, 140),
    });

    return {
      post: hydratePost(id, stored as unknown as Record<string, unknown>, user.uid, c, member),
    };
  } catch (err) {
    wrapError(err, 'Could not publish post.');
  }
}

async function notifyCommunityMentions(opts: {
  text: string;
  actor: StudentProfile;
  community: { id: string; username: string; name: string };
  postId: string;
  sourceId: string;
  contextLabel: string;
  previewText: string;
  skipUid?: string;
}): Promise<void> {
  const handles = extractMentionedUsernames(opts.text);
  if (handles.length === 0) return;
  const actorLabel = opts.actor.displayName || `@${opts.actor.username}`;
  await Promise.allSettled(
    handles.map(async (handle) => {
      if (handle === opts.actor.username.toLowerCase()) return;
      const usernameSnap = await getDoc(doc(db, 'usernames', handle));
      if (!usernameSnap.exists()) return;
      const targetUid = String(usernameSnap.data()?.uid ?? '').trim();
      if (!targetUid || targetUid === opts.actor.uid || targetUid === opts.skipUid) return;
      await emitNotificationEvent({
        recipientId: targetUid,
        actorUsername: opts.actor.username,
        actorDisplayName: opts.actor.displayName,
        actorAvatarColor: opts.actor.avatarColor,
        actorAvatarPreset: opts.actor.avatarPreset,
        actorAvatarUrl: opts.actor.avatarUrl,
        type: 'mention',
        title: `You were mentioned in ${opts.community.name}`,
        message: `${actorLabel} mentioned you in ${opts.contextLabel}`,
        previewText: opts.previewText,
        targetType: 'community',
        targetId: opts.postId,
        targetUrl: `/c/${encodeURIComponent(opts.community.username)}`,
        communityId: opts.community.id,
        idempotencyKey: `mention:comm:${opts.sourceId}:${targetUid}`,
      });
    }),
  );
}

export async function toggleCommunityPostReactionApi(communityId: string, postId: string) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const ref = doc(db, 'communities', communityId, 'posts', postId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new CommunityApiError(404, 'Post not found.');
    const raw = snap.data() as Record<string, unknown>;
    const likedBy = new Set<string>(
      Array.isArray(raw.likedBy) ? raw.likedBy.filter((x): x is string => typeof x === 'string') : [],
    );
    if (likedBy.has(user.uid)) likedBy.delete(user.uid);
    else likedBy.add(user.uid);
    const nextLiked = Array.from(likedBy);
    const now = new Date().toISOString();
    await updateDoc(ref, {
      likedBy: nextLiked,
      reactionCount: nextLiked.length,
      updatedAt: now,
    });
    const viewerMember = await fetchViewerMember(communityId, user.uid, c.customRoles ?? []);
    return {
      post: hydratePost(
        postId,
        { ...raw, likedBy: nextLiked, reactionCount: nextLiked.length, updatedAt: now },
        user.uid,
        c,
        viewerMember,
      ),
    };
  } catch (err) {
    wrapError(err, 'Could not update reaction.');
  }
}

export async function toggleCommunityPostSaveApi(communityId: string, postId: string) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const ref = doc(db, 'communities', communityId, 'posts', postId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new CommunityApiError(404, 'Post not found.');
    const raw = snap.data() as Record<string, unknown>;
    const savedBy = new Set<string>(
      Array.isArray(raw.savedBy) ? raw.savedBy.filter((x): x is string => typeof x === 'string') : [],
    );
    if (savedBy.has(user.uid)) savedBy.delete(user.uid);
    else savedBy.add(user.uid);
    const nextSaved = Array.from(savedBy);
    const now = new Date().toISOString();
    await updateDoc(ref, { savedBy: nextSaved, updatedAt: now });
    const viewerMember = await fetchViewerMember(communityId, user.uid, c.customRoles ?? []);
    return {
      post: hydratePost(
        postId,
        { ...raw, savedBy: nextSaved, updatedAt: now },
        user.uid,
        c,
        viewerMember,
      ),
    };
  } catch (err) {
    wrapError(err, 'Could not update saved state.');
  }
}

export async function voteCommunityPollApi(
  communityId: string,
  postId: string,
  optionIds: string[],
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const ref = doc(db, 'communities', communityId, 'posts', postId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new CommunityApiError(404, 'Post not found.');
    const raw = snap.data() as Record<string, unknown>;
    const poll = raw.poll as CommunityPoll | null | undefined;
    if (!poll) throw new CommunityApiError(400, 'This post does not have a poll.');

    const validIds = new Set(poll.options.map((o) => o.id));
    let picked = Array.from(new Set(optionIds)).filter((id) => validIds.has(id));
    if (!poll.allowMultiple) picked = picked.slice(0, 1);

    const pollVotes: Record<string, string[]> = {
      ...((raw.pollVotes as Record<string, string[]> | undefined) ?? {}),
    };
    if (picked.length === 0) delete pollVotes[user.uid];
    else pollVotes[user.uid] = picked;

    const counts = new Map<string, number>();
    for (const ids of Object.values(pollVotes)) {
      for (const id of ids) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    const nextPoll: CommunityPoll = {
      ...poll,
      options: poll.options.map((o) => ({ ...o, votes: counts.get(o.id) ?? 0 })),
      totalVoters: Object.keys(pollVotes).length,
    };
    const now = new Date().toISOString();
    await updateDoc(ref, { poll: nextPoll, pollVotes, updatedAt: now });
    const viewerMember = await fetchViewerMember(communityId, user.uid, c.customRoles ?? []);
    return {
      post: hydratePost(
        postId,
        { ...raw, poll: nextPoll, pollVotes, updatedAt: now },
        user.uid,
        c,
        viewerMember,
      ),
    };
  } catch (err) {
    wrapError(err, 'Could not record poll vote.');
  }
}

export async function togglePinCommunityPostApi(communityId: string, postId: string) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const ref = doc(db, 'communities', communityId, 'posts', postId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new CommunityApiError(404, 'Post not found.');
    const raw = snap.data() as Record<string, unknown>;
    const nextPinned = !Boolean(raw.isPinned);
    const now = new Date().toISOString();
    await updateDoc(ref, {
      isPinned: nextPinned,
      pinnedAt: nextPinned ? now : null,
      pinnedBy: nextPinned ? user.uid : null,
      updatedAt: now,
    });
    const viewerMember = await fetchViewerMember(communityId, user.uid, c.customRoles ?? []);
    return {
      post: hydratePost(
        postId,
        {
          ...raw,
          isPinned: nextPinned,
          pinnedAt: nextPinned ? now : null,
          pinnedBy: nextPinned ? user.uid : null,
          updatedAt: now,
        },
        user.uid,
        c,
        viewerMember,
      ),
    };
  } catch (err) {
    wrapError(err, 'Could not update pin status.');
  }
}

export async function deleteCommunityPostApi(
  communityId: string,
  postId: string,
  _reason?: string,
) {
  requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const batch = writeBatch(db);
    batch.delete(doc(db, 'communities', communityId, 'posts', postId));
    batch.update(doc(db, 'communities', communityId), {
      postCount: Math.max(0, c.postCount - 1),
      updatedAt: new Date().toISOString(),
    });
    await batch.commit();
    return { deleted: true };
  } catch (err) {
    wrapError(err, 'Could not delete post.');
  }
}

export async function listCommunityCommentsApi(communityId: string, postId: string) {
  requireAuthUser();
  try {
    const snap = await getDocs(
      query(collection(db, 'communities', communityId, 'posts', postId, 'comments'), limit(100)),
    );
    const comments: CommunityComment[] = [];
    snap.forEach((d) => {
      const r = d.data() as Record<string, unknown>;
      const now = new Date(0).toISOString();
      comments.push({
        id: d.id,
        postId,
        communityId,
        parentCommentId: typeof r.parentCommentId === 'string' ? r.parentCommentId : null,
        authorId: typeof r.authorId === 'string' ? r.authorId : '',
        authorUsername: typeof r.authorUsername === 'string' ? r.authorUsername : 'student',
        authorDisplayName:
          typeof r.authorDisplayName === 'string' ? r.authorDisplayName : undefined,
        authorAvatarColor: (r.authorAvatarColor as AvatarColorId) ?? 'cobalt',
        authorAvatarPreset: (r.authorAvatarPreset as AvatarPresetId) ?? 'initials',
        authorAvatarUrl: typeof r.authorAvatarUrl === 'string' ? r.authorAvatarUrl : undefined,
        authorRole: (r.authorRole as CommunityRole) ?? 'member',
        authorCustomRole:
          (r.authorCustomRole as CommunityCustomRoleSummary | null | undefined) ?? null,
        content: typeof r.content === 'string' ? r.content : '',
        createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
        updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now,
      });
    });
    comments.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    return { comments };
  } catch (err) {
    wrapError(err, 'Could not load comments.');
  }
}

export async function createCommunityCommentApi(
  communityId: string,
  postId: string,
  profile: StudentProfile,
  content: string,
  parentCommentId?: string | null,
) {
  const user = requireAuthUser();
  try {
    const clean = content.trim().slice(0, COMMUNITY_LIMITS.commentMax);
    if (!clean) throw new CommunityApiError(400, 'Comment cannot be empty.');
    const c = await fetchStoredCommunity(communityId);
    const customRoles = c.customRoles ?? [];
    const member = await fetchViewerMember(communityId, user.uid, customRoles);
    if (!member || member.status !== 'approved') {
      throw new CommunityApiError(403, 'Join this community to reply.');
    }
    const postRef = doc(db, 'communities', communityId, 'posts', postId);
    const postSnap = await getDoc(postRef);
    if (!postSnap.exists()) throw new CommunityApiError(404, 'Post not found.');
    const postData = postSnap.data() as Record<string, unknown>;

    const customRole = member.customRoleId
      ? customRoles.find((r) => r.id === member.customRoleId) ?? null
      : null;

    const id = generateClientId('ccmt');
    const now = new Date().toISOString();
    const comment: CommunityComment = stripUndefined({
      id,
      postId,
      communityId,
      parentCommentId: parentCommentId ?? null,
      authorId: user.uid,
      authorUsername: profile.username,
      authorDisplayName: profile.displayName || undefined,
      authorAvatarColor: profile.avatarColor,
      authorAvatarPreset: profile.avatarPreset,
      authorAvatarUrl: profile.avatarUrl || undefined,
      authorRole: member.role,
      authorCustomRole: toCustomRoleSummary(customRole),
      content: clean,
      createdAt: now,
      updatedAt: now,
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'communities', communityId, 'posts', postId, 'comments', id), comment);
    batch.update(postRef, { commentCount: increment(1), updatedAt: now });
    await batch.commit();

    const postAuthorId = typeof postData.authorId === 'string' ? postData.authorId : '';
    if (postAuthorId && postAuthorId !== user.uid) {
      void emitNotificationEvent({
        recipientId: postAuthorId,
        actorUsername: profile.username,
        actorDisplayName: profile.displayName,
        actorAvatarColor: profile.avatarColor,
        actorAvatarPreset: profile.avatarPreset,
        actorAvatarUrl: profile.avatarUrl,
        type: postData.type === 'question' ? 'question_answer' : 'post_comment',
        title: `New reply in ${c.name}`,
        message: `${profile.displayName || `@${profile.username}`} replied in c/${c.username}.`,
        previewText: clean.slice(0, 120),
        targetType: 'community',
        targetId: postId,
        targetUrl: `/c/${c.username}`,
        communityId: c.id,
      });
    }

    void notifyCommunityMentions({
      text: clean,
      actor: profile,
      community: c,
      postId,
      sourceId: id,
      contextLabel: `a reply in c/${c.username}`,
      previewText: clean.slice(0, 140),
      skipUid: postAuthorId && postAuthorId !== user.uid ? postAuthorId : undefined,
    });

    return { comment };
  } catch (err) {
    wrapError(err, 'Could not post comment.');
  }
}

export async function deleteCommunityCommentApi(
  communityId: string,
  postId: string,
  commentId: string,
) {
  requireAuthUser();
  try {
    const postRef = doc(db, 'communities', communityId, 'posts', postId);
    const postSnap = await getDoc(postRef);
    const currentCount =
      postSnap.exists() && typeof postSnap.data().commentCount === 'number'
        ? (postSnap.data().commentCount as number)
        : 1;
    const batch = writeBatch(db);
    batch.delete(doc(db, 'communities', communityId, 'posts', postId, 'comments', commentId));
    if (postSnap.exists()) {
      batch.update(postRef, {
        commentCount: Math.max(0, currentCount - 1),
        updatedAt: new Date().toISOString(),
      });
    }
    await batch.commit();
    return { deleted: true };
  } catch (err) {
    wrapError(err, 'Could not delete comment.');
  }
}

export async function toggleAcceptedCommunityAnswerApi(
  communityId: string,
  postId: string,
  commentId: string,
) {
  const user = requireAuthUser();
  try {
    const c = await fetchStoredCommunity(communityId);
    const ref = doc(db, 'communities', communityId, 'posts', postId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new CommunityApiError(404, 'Post not found.');
    const raw = snap.data() as Record<string, unknown>;
    const accepted = raw.acceptedCommentId !== commentId;
    const nextAcceptedId = accepted ? commentId : null;
    const now = new Date().toISOString();
    await updateDoc(ref, { acceptedCommentId: nextAcceptedId, updatedAt: now });
    const viewerMember = await fetchViewerMember(communityId, user.uid, c.customRoles ?? []);
    return {
      post: hydratePost(
        postId,
        { ...raw, acceptedCommentId: nextAcceptedId, updatedAt: now },
        user.uid,
        c,
        viewerMember,
      ),
      accepted,
    };
  } catch (err) {
    wrapError(err, 'Could not update accepted answer.');
  }
}

export async function submitCommunityReportApi(
  communityId: string,
  profile: StudentProfile,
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
) {
  const user = requireAuthUser();
  const existingCooldown = communityReportCooldownMap.get(user.uid) ?? 0;
  if (existingCooldown > Date.now()) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existingCooldown - Date.now()) / 1000));
    throw new ReportCooldownError(retryAfterSeconds, existingCooldown);
  }
  try {
    const id = generateClientId('crep');
    const now = new Date().toISOString();
    const report: CommunityReportRecord = stripUndefined({
      id,
      communityId,
      targetType: payload.targetType,
      targetId: payload.targetId,
      postId: payload.postId,
      targetAuthorUid: payload.targetAuthorUid,
      targetAuthorUsername: payload.targetAuthorUsername,
      excerpt: payload.excerpt.trim().slice(0, 300),
      reason: payload.reason.trim().slice(0, 120),
      details: (payload.details ?? '').trim().slice(0, 600),
      reporterUid: user.uid,
      reporterUsername: profile.username,
      status: 'open',
      createdAt: now,
    });
    await setDoc(doc(db, 'communities', communityId, 'reports', id), report);
    const cooldownEndsAt = Date.now() + REPORT_COOLDOWN_MS;
    const retryAfterSeconds = Math.ceil(REPORT_COOLDOWN_MS / 1000);
    communityReportCooldownMap.set(user.uid, cooldownEndsAt);
    setLocalReportCooldownEndsAt(user.uid, cooldownEndsAt);
    return { report, cooldownEndsAt, retryAfterSeconds };
  } catch (err) {
    wrapError(err, 'Could not submit report.');
  }
}

export async function listCommunityReportsApi(communityId: string) {
  requireAuthUser();
  try {
    const [repSnap, warnSnap] = await Promise.all([
      getDocs(query(collection(db, 'communities', communityId, 'reports'), limit(100))),
      getDocs(query(collection(db, 'communities', communityId, 'warnings'), limit(100))),
    ]);
    const reports: CommunityReportRecord[] = [];
    repSnap.forEach((d) => {
      reports.push({ id: d.id, ...(d.data() as Omit<CommunityReportRecord, 'id'>) });
    });
    reports.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const warnings: CommunityWarningRecord[] = [];
    warnSnap.forEach((d) => {
      warnings.push({ id: d.id, ...(d.data() as Omit<CommunityWarningRecord, 'id'>) });
    });
    warnings.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    return { reports, warnings };
  } catch (err) {
    wrapError(err, 'Could not load moderation reports.');
  }
}

export async function resolveCommunityReportApi(
  communityId: string,
  reportId: string,
  status: 'resolved' | 'dismissed' | 'escalated',
  note?: string,
) {
  const user = requireAuthUser();
  try {
    const ref = doc(db, 'communities', communityId, 'reports', reportId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new CommunityApiError(404, 'Report not found.');
    const now = new Date().toISOString();
    const patch = stripUndefined({
      status,
      reviewedAt: now,
      reviewedBy: user.uid,
      resolutionNote: note?.trim().slice(0, 400) || undefined,
    });
    await updateDoc(ref, patch);
    return {
      report: {
        id: reportId,
        ...(snap.data() as Omit<CommunityReportRecord, 'id'>),
        ...patch,
      },
    };
  } catch (err) {
    wrapError(err, 'Could not update report.');
  }
}
