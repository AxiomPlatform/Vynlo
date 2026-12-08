import type {
  CommunityCategoryId,
  CommunityChannel,
  CommunityComment,
  CommunityCustomRole,
  CommunityDetail,
  CommunityJoinRequest,
  CommunityMemberProfile,
  CommunityOnboardingConfig,
  CommunityPost,
  CommunityPostSort,
  CommunityPostType,
  CommunityPrivacy,
  CommunityReportRecord,
  CommunityReportTargetType,
  CommunityRole,
  CommunityRule,
  CommunitySettings,
  CommunitySummary,
  CommunityWarningRecord,
} from './communityTypes';
import { auth } from './firebase';
import {
  REPORT_COOLDOWN_MS,
  ReportCooldownError,
  setLocalReportCooldownEndsAt,
} from './feedService';
import type { ImageTransform } from './imageTransform';
import type { StudentProfile } from './profileService';

export const COMMUNITIES_CHANGED_EVENT = 'vynlo:communities-changed';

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

function actorFromProfile(profile?: StudentProfile | null) {
  if (!profile) return undefined;
  return {
    username: profile.username,
    displayName: profile.displayName || undefined,
    avatarColor: profile.avatarColor,
    avatarPreset: profile.avatarPreset,
    avatarUrl: profile.avatarUrl || undefined,
  };
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new CommunityApiError(401, 'Please sign in first.');
  const token = await user.getIdToken();
  const normalizedPath =
    path === '/' ? '' : path.startsWith('/?') ? path.slice(1) : path;
  const resp = await fetch(`/api/communities${normalizedPath}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    if (resp.status === 429 && data.code === 'REPORT_COOLDOWN') {
      const retrySecs =
        typeof data.retryAfterSeconds === 'number'
          ? data.retryAfterSeconds
          : Math.ceil(REPORT_COOLDOWN_MS / 1000);
      const endsAt =
        typeof data.cooldownEndsAt === 'number'
          ? data.cooldownEndsAt
          : Date.now() + retrySecs * 1000;
      setLocalReportCooldownEndsAt(user.uid, endsAt);
      throw new ReportCooldownError(retrySecs, endsAt);
    }
    throw new CommunityApiError(
      resp.status,
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `Request failed (HTTP ${resp.status}).`,
      typeof data.code === 'string' ? data.code : undefined,
    );
  }
  return data as T;
}

export function checkCommunityUsernameApi(username: string, excludeId?: string) {
  const params = new URLSearchParams({ username });
  if (excludeId) params.set('excludeId', excludeId);
  return apiFetch<{ available: boolean; normalized: string; error?: string }>(
    `/check-username?${params.toString()}`,
  );
}

export function listCommunitiesApi(opts?: {
  search?: string;
  category?: string;
  tab?: 'recommended' | 'popular' | 'recent' | 'unjoined' | 'mine' | 'all';
  interests?: string[];
  limit?: number;
  offset?: number;
}) {
  const params = new URLSearchParams();
  if (opts?.search) params.set('search', opts.search);
  if (opts?.category && opts.category !== 'all') params.set('category', opts.category);
  if (opts?.tab) params.set('tab', opts.tab);
  if (opts?.interests?.length) params.set('interests', opts.interests.join(','));
  if (opts?.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts?.offset !== undefined) params.set('offset', String(opts.offset));
  const qs = params.toString();
  return apiFetch<{
    items: CommunitySummary[];
    total: number;
    hasMore: boolean;
    myCommunities: CommunitySummary[];
  }>(qs ? `?${qs}` : '');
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
  const res = await apiFetch<{ community: CommunityDetail }>('', {
    method: 'POST',
    body: JSON.stringify({ ...payload, actor: actorFromProfile(profile) }),
  });
  notifyCommunitiesChanged();
  return res;
}

export function getCommunityByUsernameApi(username: string) {
  return apiFetch<{ community: CommunityDetail }>(
    `/by-username/${encodeURIComponent(username.toLowerCase())}`,
  );
}

export function updateCommunityApi(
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
  return apiFetch<{ community: CommunityDetail }>(`/${encodeURIComponent(communityId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function updateCommunityFeedSharingApi(
  communityId: string,
  sharePostsToMainFeed: boolean,
) {
  return apiFetch<{ community: CommunityDetail }>(
    `/${encodeURIComponent(communityId)}/feed-sharing`,
    {
      method: 'PATCH',
      body: JSON.stringify({ sharePostsToMainFeed }),
    },
  );
}

export function listPublicCommunityFeedApi(opts?: {
  filter?: 'all' | 'general' | 'question' | 'poll' | 'resource';
  limit?: number;
  offset?: number;
}) {
  const params = new URLSearchParams();
  if (opts?.filter && opts.filter !== 'all') params.set('filter', opts.filter);
  if (opts?.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts?.offset !== undefined) params.set('offset', String(opts.offset));
  const qs = params.toString();
  return apiFetch<{ items: CommunityPost[]; total: number; hasMore: boolean }>(
    `/public-feed${qs ? `?${qs}` : ''}`,
  );
}

export function updateCommunityRulesApi(
  communityId: string,
  rules: Array<{ id?: string; title: string; description: string }>,
) {
  return apiFetch<{ rules: CommunityRule[] }>(`/${encodeURIComponent(communityId)}/rules`, {
    method: 'PUT',
    body: JSON.stringify({ rules }),
  });
}

export function updateCommunityChannelsApi(
  communityId: string,
  channels: Array<{ id?: string; name: string; description: string; staffOnly: boolean }>,
) {
  return apiFetch<{ channels: CommunityChannel[] }>(
    `/${encodeURIComponent(communityId)}/channels`,
    {
      method: 'PUT',
      body: JSON.stringify({ channels }),
    },
  );
}

export function updateCommunityCustomRolesApi(
  communityId: string,
  customRoles: CommunityCustomRole[],
) {
  return apiFetch<{ customRoles: CommunityCustomRole[] }>(
    `/${encodeURIComponent(communityId)}/custom-roles`,
    {
      method: 'PUT',
      body: JSON.stringify({ customRoles }),
    },
  );
}

export function assignMemberCustomRoleApi(
  communityId: string,
  userId: string,
  customRoleId: string | null,
  profile: StudentProfile,
) {
  return apiFetch<{ member: CommunityMemberProfile }>(
    `/${encodeURIComponent(communityId)}/members/${encodeURIComponent(userId)}/custom-role`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        customRoleId,
        actor: {
          username: profile.username,
          displayName: profile.displayName,
          avatarColor: profile.avatarColor,
          avatarPreset: profile.avatarPreset,
          avatarUrl: profile.avatarUrl,
        },
      }),
    },
  );
}

export function updateCommunitySettingsApi(
  communityId: string,
  settings: Partial<CommunitySettings>,
) {
  return apiFetch<{ community: CommunityDetail }>(
    `/${encodeURIComponent(communityId)}/settings`,
    {
      method: 'PATCH',
      body: JSON.stringify({ settings }),
    },
  );
}

export function updateCommunityOnboardingApi(
  communityId: string,
  onboarding: CommunityOnboardingConfig,
) {
  return apiFetch<{ onboarding: CommunityOnboardingConfig }>(
    `/${encodeURIComponent(communityId)}/onboarding`,
    {
      method: 'PUT',
      body: JSON.stringify({ onboarding }),
    },
  );
}

export function completeCommunityOnboardingApi(
  communityId: string,
  payload: {
    answers: Record<string, string[]>;
    rulesAccepted?: boolean;
    skipped?: boolean;
  },
) {
  return apiFetch<{ community: CommunityDetail }>(
    `/${encodeURIComponent(communityId)}/onboarding/complete`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function transferCommunityOwnershipApi(
  communityId: string,
  profile: StudentProfile,
  targetUid: string,
) {
  return apiFetch<{ community: CommunityDetail }>(
    `/${encodeURIComponent(communityId)}/transfer-ownership`,
    {
      method: 'POST',
      body: JSON.stringify({ targetUid, actor: actorFromProfile(profile) }),
    },
  );
}

export async function deleteCommunityApi(communityId: string, confirmUsername: string) {
  const res = await apiFetch<{ deleted: boolean }>(`/${encodeURIComponent(communityId)}`, {
    method: 'DELETE',
    body: JSON.stringify({ confirmUsername }),
  });
  notifyCommunitiesChanged();
  return res;
}

export async function joinOrRequestCommunityApi(
  communityId: string,
  profile: StudentProfile,
  message?: string,
) {
  const res = await apiFetch<{ action: 'joined' | 'requested'; community: CommunityDetail }>(
    `/${encodeURIComponent(communityId)}/join`,
    {
      method: 'POST',
      body: JSON.stringify({ message, actor: actorFromProfile(profile) }),
    },
  );
  if (res.action === 'joined') notifyCommunitiesChanged();
  return res;
}

export function cancelJoinRequestApi(communityId: string) {
  return apiFetch<{ community: CommunityDetail }>(
    `/${encodeURIComponent(communityId)}/join-request`,
    { method: 'DELETE' },
  );
}

export async function leaveCommunityApi(communityId: string) {
  const res = await apiFetch<{ community: CommunityDetail }>(
    `/${encodeURIComponent(communityId)}/leave`,
    { method: 'POST' },
  );
  notifyCommunitiesChanged();
  return res;
}

export function listJoinRequestsApi(communityId: string) {
  return apiFetch<{ requests: CommunityJoinRequest[] }>(
    `/${encodeURIComponent(communityId)}/join-requests`,
  );
}

export function reviewJoinRequestApi(
  communityId: string,
  profile: StudentProfile,
  userId: string,
  approve: boolean,
) {
  return apiFetch<{ request: CommunityJoinRequest }>(
    `/${encodeURIComponent(communityId)}/join-requests/${encodeURIComponent(userId)}/review`,
    {
      method: 'POST',
      body: JSON.stringify({ approve, actor: actorFromProfile(profile) }),
    },
  );
}

export function listCommunityMembersApi(
  communityId: string,
  opts?: { search?: string; status?: 'approved' | 'banned'; limit?: number; offset?: number },
) {
  const params = new URLSearchParams();
  if (opts?.search) params.set('search', opts.search);
  if (opts?.status) params.set('status', opts.status);
  if (opts?.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts?.offset !== undefined) params.set('offset', String(opts.offset));
  const qs = params.toString();
  return apiFetch<{ items: CommunityMemberProfile[]; total: number; hasMore: boolean }>(
    `/${encodeURIComponent(communityId)}/members${qs ? `?${qs}` : ''}`,
  );
}

export function updateMemberRoleApi(
  communityId: string,
  profile: StudentProfile,
  userId: string,
  role: Exclude<CommunityRole, 'owner'>,
) {
  return apiFetch<{ member: CommunityMemberProfile }>(
    `/${encodeURIComponent(communityId)}/members/${encodeURIComponent(userId)}/role`,
    {
      method: 'PATCH',
      body: JSON.stringify({ role, actor: actorFromProfile(profile) }),
    },
  );
}

export function removeOrBanMemberApi(
  communityId: string,
  profile: StudentProfile,
  userId: string,
  opts: { ban: boolean; reason?: string },
) {
  return apiFetch<{ ok: boolean; status: string }>(
    `/${encodeURIComponent(communityId)}/members/${encodeURIComponent(userId)}/remove`,
    {
      method: 'POST',
      body: JSON.stringify({ ...opts, actor: actorFromProfile(profile) }),
    },
  );
}

export function unbanMemberApi(communityId: string, userId: string) {
  return apiFetch<{ ok: boolean }>(
    `/${encodeURIComponent(communityId)}/members/${encodeURIComponent(userId)}/unban`,
    { method: 'POST' },
  );
}

export function togglePostingRestrictionApi(
  communityId: string,
  profile: StudentProfile,
  userId: string,
  restricted: boolean,
  reason?: string,
) {
  return apiFetch<{ member: CommunityMemberProfile }>(
    `/${encodeURIComponent(communityId)}/members/${encodeURIComponent(userId)}/restrict`,
    {
      method: 'PATCH',
      body: JSON.stringify({ restricted, reason, actor: actorFromProfile(profile) }),
    },
  );
}

export function warnCommunityMemberApi(
  communityId: string,
  profile: StudentProfile,
  userId: string,
  reason: string,
) {
  return apiFetch<{ warning: CommunityWarningRecord }>(
    `/${encodeURIComponent(communityId)}/members/${encodeURIComponent(userId)}/warn`,
    {
      method: 'POST',
      body: JSON.stringify({ reason, actor: actorFromProfile(profile) }),
    },
  );
}

export function listCommunityPostsApi(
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
  const params = new URLSearchParams();
  if (opts?.filter && opts.filter !== 'all') params.set('filter', opts.filter);
  if (opts?.channelId && opts.channelId !== 'all') params.set('channelId', opts.channelId);
  if (opts?.sort && opts.sort !== 'latest') params.set('sort', opts.sort);
  if (opts?.search) params.set('search', opts.search);
  if (opts?.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts?.offset !== undefined) params.set('offset', String(opts.offset));
  if (opts?.markVisited === false) params.set('markVisited', 'false');
  const qs = params.toString();
  return apiFetch<{ items: CommunityPost[]; total: number; hasMore: boolean }>(
    `/${encodeURIComponent(communityId)}/posts${qs ? `?${qs}` : ''}`,
  );
}

export function createCommunityPostApi(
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
  return apiFetch<{ post: CommunityPost }>(`/${encodeURIComponent(communityId)}/posts`, {
    method: 'POST',
    body: JSON.stringify({ ...payload, actor: actorFromProfile(profile) }),
  });
}

export function toggleCommunityPostReactionApi(communityId: string, postId: string) {
  return apiFetch<{ post: CommunityPost }>(
    `/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/react`,
    { method: 'POST' },
  );
}

export function toggleCommunityPostSaveApi(communityId: string, postId: string) {
  return apiFetch<{ post: CommunityPost }>(
    `/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/save`,
    { method: 'POST' },
  );
}

export function voteCommunityPollApi(communityId: string, postId: string, optionIds: string[]) {
  return apiFetch<{ post: CommunityPost }>(
    `/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/vote`,
    {
      method: 'POST',
      body: JSON.stringify({ optionIds }),
    },
  );
}

export function togglePinCommunityPostApi(communityId: string, postId: string) {
  return apiFetch<{ post: CommunityPost }>(
    `/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/pin`,
    { method: 'POST' },
  );
}

export function deleteCommunityPostApi(communityId: string, postId: string, reason?: string) {
  return apiFetch<{ deleted: boolean }>(
    `/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    },
  );
}

export function listCommunityCommentsApi(communityId: string, postId: string) {
  return apiFetch<{ comments: CommunityComment[] }>(
    `/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/comments`,
  );
}

export function createCommunityCommentApi(
  communityId: string,
  postId: string,
  profile: StudentProfile,
  content: string,
  parentCommentId?: string | null,
) {
  return apiFetch<{ comment: CommunityComment }>(
    `/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/comments`,
    {
      method: 'POST',
      body: JSON.stringify({
        content,
        parentCommentId: parentCommentId ?? null,
        actor: actorFromProfile(profile),
      }),
    },
  );
}

export function deleteCommunityCommentApi(
  communityId: string,
  postId: string,
  commentId: string,
) {
  return apiFetch<{ deleted: boolean }>(
    `/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
    { method: 'DELETE' },
  );
}

export function toggleAcceptedCommunityAnswerApi(
  communityId: string,
  postId: string,
  commentId: string,
) {
  return apiFetch<{ post: CommunityPost; accepted: boolean }>(
    `/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}/accept`,
    { method: 'POST' },
  );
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
  const res = await apiFetch<{
    report: CommunityReportRecord;
    cooldownEndsAt: number;
    retryAfterSeconds: number;
  }>(`/${encodeURIComponent(communityId)}/reports`, {
    method: 'POST',
    body: JSON.stringify({ ...payload, actor: actorFromProfile(profile) }),
  });
  if (res.cooldownEndsAt) {
    setLocalReportCooldownEndsAt(profile.uid, res.cooldownEndsAt);
  }
  return res;
}

export function listCommunityReportsApi(communityId: string) {
  return apiFetch<{
    reports: CommunityReportRecord[];
    warnings: CommunityWarningRecord[];
  }>(`/${encodeURIComponent(communityId)}/reports`);
}

export function resolveCommunityReportApi(
  communityId: string,
  reportId: string,
  status: 'resolved' | 'dismissed' | 'escalated',
  note?: string,
) {
  return apiFetch<{ report: CommunityReportRecord }>(
    `/${encodeURIComponent(communityId)}/reports/${encodeURIComponent(reportId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    },
  );
}
