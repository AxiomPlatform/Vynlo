import express, { type Request, type Response } from 'express';
import {
  getRoleLabel,
  type CommunityReportTargetType,
  type CommunityRole,
} from '../src/lib/communityTypes.ts';
import {
  communityStore,
  CommunityStoreError,
  type ActorIdentitySnapshot,
} from './communityStore.ts';
import { verifyFirebaseIdToken, type VerifiedFirebaseIdentity } from './firebaseVerify.ts';
import { modStore } from './modStore.ts';
import { notificationStore } from './notificationStore.ts';

const REPORT_COOLDOWN_MS = 5 * 60 * 1000;
const lastCommunityReportByUid = new Map<string, number>();

function extractBearer(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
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
      res.status(403).json({ error: 'Please verify your email to access communities.' });
      return null;
    }
    return identity;
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }
}

function buildActorSnapshot(
  identity: VerifiedFirebaseIdentity,
  body?: Record<string, unknown>,
): ActorIdentitySnapshot {
  const tracked = modStore.listSignedInAccounts().find((a) => a.uid === identity.uid);
  const hint =
    body && typeof body.actor === 'object' && body.actor !== null
      ? (body.actor as Record<string, unknown>)
      : {};
  const rawUsername =
    (typeof hint.username === 'string' && hint.username.trim()) ||
    tracked?.username ||
    identity.email?.split('@')[0] ||
    `student_${identity.uid.slice(0, 6)}`;
  const username = rawUsername.replace(/^@+/, '').slice(0, 32);
  const displayName =
    (typeof hint.displayName === 'string' && hint.displayName.trim().slice(0, 60)) ||
    tracked?.displayName ||
    undefined;
  const avatarColor =
    (typeof hint.avatarColor === 'string' && hint.avatarColor) || tracked?.avatarColor;
  const avatarPreset =
    (typeof hint.avatarPreset === 'string' && hint.avatarPreset) || tracked?.avatarPreset;
  const rawAvatarUrl =
    (typeof hint.avatarUrl === 'string' && hint.avatarUrl.trim()) || tracked?.photoUrl;
  let avatarUrl: string | undefined;
  if (rawAvatarUrl) {
    try {
      const u = new URL(rawAvatarUrl);
      if (u.protocol === 'https:') avatarUrl = u.toString();
    } catch {
      avatarUrl = undefined;
    }
  }
  return {
    uid: identity.uid,
    username,
    displayName,
    avatarColor,
    avatarPreset,
    avatarUrl,
  };
}

function sendStoreError(res: Response, err: unknown): void {
  if (err instanceof CommunityStoreError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  console.error('[communityRoutes] Unexpected error:', err);
  res.status(500).json({ error: 'Something went wrong while processing that community action.' });
}

export function createCommunitiesRouter() {
  const router = express.Router();

  /**
   * GET /api/communities/check-username?username=...&excludeId=...
   */
  router.get('/check-username', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    const raw = typeof req.query.username === 'string' ? req.query.username : '';
    const excludeId = typeof req.query.excludeId === 'string' ? req.query.excludeId : undefined;
    res.json(communityStore.checkUsernameAvailability(raw, excludeId));
  });

  /**
   * GET /api/communities/public-feed
   * Returns posts from active public communities with sharePostsToMainFeed enabled.
   */
  router.get('/public-feed', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    const rawFilter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
    const filter =
      rawFilter === 'general' ||
      rawFilter === 'question' ||
      rawFilter === 'poll' ||
      rawFilter === 'resource'
        ? rawFilter
        : 'all';
    const limit = Number(req.query.limit ?? 30);
    const offset = Number(req.query.offset ?? 0);
    res.json(
      communityStore.listPublicFeedPosts(identity.uid, {
        filter,
        limit: Number.isFinite(limit) ? limit : 30,
        offset: Number.isFinite(offset) ? offset : 0,
      }),
    );
  });

  /**
   * GET /api/communities/public-top
   * Public read-only list of top active public communities ranked by member count (no PII).
   */
  router.get('/public-top', (req, res) => {
    const rawLimit = Number(req.query.limit ?? 6);
    const limit = Number.isFinite(rawLimit) ? Math.min(12, Math.max(1, Math.floor(rawLimit))) : 6;
    const { items } = communityStore.listCommunities('', {
      tab: 'popular',
      limit: 40,
      offset: 0,
    });
    const publicTop = items
      .filter((c) => c.privacy === 'public')
      .sort((a, b) => b.memberCount - a.memberCount || b.postCount - a.postCount || a.name.localeCompare(b.name))
      .slice(0, limit)
      .map((c) => ({
        id: c.id,
        name: c.name,
        username: c.username,
        description: c.description,
        category: c.category,
        avatarUrl: c.avatarUrl ?? null,
        memberCount: c.memberCount,
        postCount: c.postCount,
      }));

    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json({ items: publicTop });
  });

  /**
   * GET /api/communities
   * Paginated discovery with real filtering, search, interest recommendations, and My Communities.
   */
  router.get('/', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const rawTab = typeof req.query.tab === 'string' ? req.query.tab : 'recommended';
    const tab =
      rawTab === 'popular' ||
      rawTab === 'recent' ||
      rawTab === 'unjoined' ||
      rawTab === 'mine' ||
      rawTab === 'all'
        ? rawTab
        : 'recommended';
    const interestsRaw = typeof req.query.interests === 'string' ? req.query.interests : '';
    const interests = interestsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
    const limit = Number(req.query.limit ?? 12);
    const offset = Number(req.query.offset ?? 0);

    res.json(
      communityStore.listCommunities(identity.uid, {
        search,
        category,
        tab,
        interests,
        limit: Number.isFinite(limit) ? limit : 12,
        offset: Number.isFinite(offset) ? offset : 0,
      }),
    );
  });

  /**
   * POST /api/communities
   * Create a new community; creator automatically becomes Owner.
   */
  router.post('/', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const actor = buildActorSnapshot(identity, body);
      const detail = communityStore.createCommunity(actor, {
        name: body.name,
        username: body.username,
        description: body.description,
        category: body.category,
        avatarUrl: body.avatarUrl,
        avatarTransform: body.avatarTransform,
        bannerUrl: body.bannerUrl,
        bannerTransform: body.bannerTransform,
        privacy: body.privacy,
        sharePostsToMainFeed: body.sharePostsToMainFeed,
        rules: body.rules,
      });
      res.status(201).json({ community: detail });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  /**
   * GET /api/communities/by-username/:username
   */
  router.get('/by-username/:username', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const detail = communityStore.getCommunityDetailByUsername(req.params.username, identity.uid);
      res.json({ community: detail });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  /**
   * PATCH /api/communities/:id
   * Owner & Admin update general settings or privacy.
   */
  router.patch('/:id', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const detail = communityStore.updateCommunity(req.params.id, identity.uid, {
        name: body.name,
        username: body.username,
        description: body.description,
        category: body.category,
        avatarUrl: body.avatarUrl,
        avatarTransform: body.avatarTransform,
        bannerUrl: body.bannerUrl,
        bannerTransform: body.bannerTransform,
        privacy: body.privacy,
        sharePostsToMainFeed: body.sharePostsToMainFeed,
      });
      res.json({ community: detail });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  /**
   * PATCH /api/communities/:id/feed-sharing
   * Moderators, admins, and owners can toggle sharing all community posts to the public main feed.
   */
  router.patch('/:id/feed-sharing', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const detail = communityStore.updateFeedSharing(
        req.params.id,
        identity.uid,
        body.sharePostsToMainFeed === true,
      );
      res.json({ community: detail });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  /**
   * PUT /api/communities/:id/rules
   */
  router.put('/:id/rules', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rules = communityStore.updateRules(req.params.id, identity.uid, body.rules);
      res.json({ rules });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  /**
   * PUT /api/communities/:id/channels
   * Owner & Admin update community channels/topics.
   */
  router.put('/:id/channels', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const channels = communityStore.updateChannels(req.params.id, identity.uid, body.channels);
      res.json({ channels });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  /**
   * PUT /api/communities/:id/custom-roles
   * Owners, admins, and roles with canManageRoles update custom community roles.
   */
  router.put('/:id/custom-roles', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const customRoles = communityStore.updateCustomRoles(
        req.params.id,
        identity.uid,
        body.customRoles,
      );
      res.json({ customRoles });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  /**
   * PATCH /api/communities/:id/settings
   * Owners and admins update advanced community settings (post types, slow mode, filters, etc.).
   */
  router.patch('/:id/settings', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const detail = communityStore.updateCommunitySettings(
        req.params.id,
        identity.uid,
        body.settings ?? body,
      );
      res.json({ community: detail });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  /**
   * PUT /api/communities/:id/onboarding
   * Owner & Admin update Discord-style onboarding configuration.
   */
  router.put('/:id/onboarding', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const onboarding = communityStore.updateOnboardingConfig(
        req.params.id,
        identity.uid,
        body.onboarding ?? body,
      );
      res.json({ onboarding });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  /**
   * POST /api/communities/:id/onboarding/complete
   * Approved member saves onboarding prompt answers & rule acceptance.
   */
  router.post('/:id/onboarding/complete', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const detail = communityStore.completeMemberOnboarding(req.params.id, identity.uid, {
        answers: body.answers,
        rulesAccepted: body.rulesAccepted,
        skipped: body.skipped,
      });
      res.json({ community: detail });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  /**
   * POST /api/communities/:id/transfer-ownership
   */
  router.post('/:id/transfer-ownership', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const targetUid = typeof body.targetUid === 'string' ? body.targetUid.trim() : '';
      const actor = buildActorSnapshot(identity, body);
      const detail = communityStore.transferOwnership(req.params.id, identity.uid, targetUid);

      notificationStore.create({
        recipientId: targetUid,
        actorId: identity.uid,
        actorUsername: actor.username,
        actorDisplayName: actor.displayName,
        type: 'community_role_change',
        title: `You are now Owner of ${detail.name}`,
        message: `@${actor.username} transferred ownership of /c/${detail.username} to you.`,
        targetType: 'community',
        targetId: detail.id,
        targetUrl: `/c/${detail.username}`,
        communityId: detail.id,
        idempotencyKey: `comm_owner_transfer:${detail.id}:${targetUid}:${Date.now()}`,
      });

      res.json({ community: detail });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  /**
   * DELETE /api/communities/:id
   */
  router.delete('/:id', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const confirmUsername =
        typeof body.confirmUsername === 'string' ? body.confirmUsername : '';
      communityStore.deleteCommunity(req.params.id, identity.uid, confirmUsername);
      res.json({ deleted: true });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // Membership & Join Requests
  // ---------------------------------------------------------------------------

  router.post('/:id/join', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const actor = buildActorSnapshot(identity, body);
      const message = typeof body.message === 'string' ? body.message : undefined;
      const result = communityStore.joinOrRequest(req.params.id, actor, message);

      if (result.action === 'requested') {
        for (const reviewerUid of result.reviewerUids) {
          if (reviewerUid === identity.uid) continue;
          notificationStore.create({
            recipientId: reviewerUid,
            actorId: identity.uid,
            actorUsername: actor.username,
            actorDisplayName: actor.displayName,
            actorAvatarUrl: actor.avatarUrl,
            type: 'community_announcement',
            title: `Join request for ${result.detail.name}`,
            message: `@${actor.username} requested to join /c/${result.detail.username}.`,
            targetType: 'community',
            targetId: result.detail.id,
            targetUrl: `/c/${result.detail.username}/manage`,
            communityId: result.detail.id,
            idempotencyKey: `comm_join_req:${result.detail.id}:${identity.uid}:${reviewerUid}`,
          });
        }
      }

      res.json({ action: result.action, community: result.detail });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.delete('/:id/join-request', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const detail = communityStore.cancelJoinRequest(req.params.id, identity.uid);
      res.json({ community: detail });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/leave', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const detail = communityStore.leaveCommunity(req.params.id, identity.uid);
      res.json({ community: detail });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.get('/:id/join-requests', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const requests = communityStore.listJoinRequests(req.params.id, identity.uid);
      res.json({ requests });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/join-requests/:userId/review', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const approve = body.approve === true;
      const actor = buildActorSnapshot(identity, body);
      const { request, community } = communityStore.reviewJoinRequest(
        req.params.id,
        identity.uid,
        req.params.userId,
        approve,
      );

      notificationStore.create({
        recipientId: req.params.userId,
        actorId: identity.uid,
        actorUsername: actor.username,
        actorDisplayName: actor.displayName,
        type: approve ? 'community_join_approved' : 'community_join_rejected',
        title: approve
          ? `Request approved: ${community.name}`
          : `Request declined: ${community.name}`,
        message: approve
          ? `You are now a member of /c/${community.username}.`
          : `Your request to join /c/${community.username} was not approved.`,
        targetType: 'community',
        targetId: community.id,
        targetUrl: approve ? `/c/${community.username}` : '/communities',
        communityId: community.id,
        idempotencyKey: `comm_join_review:${community.id}:${req.params.userId}:${request.status}:${request.reviewedAt}`,
      });

      res.json({ request });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // Members & Roles
  // ---------------------------------------------------------------------------

  router.get('/:id/members', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const status = req.query.status === 'banned' ? 'banned' : 'approved';
      const limit = Number(req.query.limit ?? 20);
      const offset = Number(req.query.offset ?? 0);
      res.json(
        communityStore.listMembers(req.params.id, identity.uid, {
          search,
          status,
          limit: Number.isFinite(limit) ? limit : 20,
          offset: Number.isFinite(offset) ? offset : 0,
        }),
      );
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.patch('/:id/members/:userId/role', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawRole = body.role;
      if (rawRole !== 'admin' && rawRole !== 'moderator' && rawRole !== 'member') {
        res.status(400).json({ error: 'Invalid role.' });
        return;
      }
      const actor = buildActorSnapshot(identity, body);
      const { member, previousRole, community } = communityStore.updateMemberRole(
        req.params.id,
        identity.uid,
        req.params.userId,
        rawRole as CommunityRole,
      );

      if (previousRole !== member.role) {
        notificationStore.create({
          recipientId: member.uid,
          actorId: identity.uid,
          actorUsername: actor.username,
          actorDisplayName: actor.displayName,
          type: 'community_role_change',
          title: `Role updated in ${community.name}`,
          message: `Your role in /c/${community.username} changed from ${getRoleLabel(previousRole)} to ${getRoleLabel(member.role)}.`,
          targetType: 'community',
          targetId: community.id,
          targetUrl: `/c/${community.username}`,
          communityId: community.id,
          idempotencyKey: `comm_role:${community.id}:${member.uid}:${member.role}:${Date.now()}`,
        });
      }

      res.json({ member });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.patch('/:id/members/:userId/custom-role', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawId =
        typeof body.customRoleId === 'string' && body.customRoleId.trim()
          ? body.customRoleId.trim()
          : null;
      const actor = buildActorSnapshot(identity, body);
      const { member, community, roleName } = communityStore.assignMemberCustomRole(
        req.params.id,
        identity.uid,
        req.params.userId,
        rawId,
      );

      if (member.uid !== identity.uid) {
        notificationStore.create({
          recipientId: member.uid,
          actorId: identity.uid,
          actorUsername: actor.username,
          actorDisplayName: actor.displayName,
          type: 'community_role_change',
          title: `Custom role updated in ${community.name}`,
          message: roleName
            ? `You were assigned the "${roleName}" role in /c/${community.username}.`
            : `Your custom role was removed in /c/${community.username}.`,
          targetType: 'community',
          targetId: community.id,
          targetUrl: `/c/${community.username}`,
          communityId: community.id,
          idempotencyKey: `comm_crole:${community.id}:${member.uid}:${rawId ?? 'none'}:${Date.now()}`,
        });
      }

      res.json({ member });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/members/:userId/remove', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const ban = body.ban === true;
      const reason = typeof body.reason === 'string' ? body.reason : undefined;
      const actor = buildActorSnapshot(identity, body);
      const { target, community } = communityStore.removeOrBanMember(
        req.params.id,
        identity.uid,
        req.params.userId,
        { ban, reason },
      );

      notificationStore.create({
        recipientId: target.uid,
        actorId: identity.uid,
        actorUsername: actor.username,
        type: 'community_mod_action',
        title: ban ? `Banned from ${community.name}` : `Removed from ${community.name}`,
        message: ban
          ? `You were banned from /c/${community.username}.`
          : `You were removed from /c/${community.username}.`,
        targetType: 'community',
        targetId: community.id,
        targetUrl: '/communities',
        communityId: community.id,
        idempotencyKey: `comm_remove:${community.id}:${target.uid}:${ban ? 'ban' : 'kick'}:${Date.now()}`,
      });

      res.json({ ok: true, status: target.status });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/members/:userId/unban', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      communityStore.unbanMember(req.params.id, identity.uid, req.params.userId);
      res.json({ ok: true });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.patch('/:id/members/:userId/restrict', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const restricted = body.restricted === true;
      const reason = typeof body.reason === 'string' ? body.reason : undefined;
      const actor = buildActorSnapshot(identity, body);
      const { target, community } = communityStore.togglePostingRestriction(
        req.params.id,
        identity.uid,
        req.params.userId,
        restricted,
        reason,
      );

      notificationStore.create({
        recipientId: target.uid,
        actorId: identity.uid,
        actorUsername: actor.username,
        type: 'community_mod_action',
        title: restricted
          ? `Posting restricted in ${community.name}`
          : `Posting restored in ${community.name}`,
        message: restricted
          ? `A moderator restricted your posting privileges in /c/${community.username}.`
          : `Your posting privileges were restored in /c/${community.username}.`,
        targetType: 'community',
        targetId: community.id,
        targetUrl: `/c/${community.username}`,
        communityId: community.id,
      });

      res.json({ member: target });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/members/:userId/warn', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const reason = typeof body.reason === 'string' ? body.reason : '';
      const actor = buildActorSnapshot(identity, body);
      const { warning, community } = communityStore.warnMember(
        req.params.id,
        actor,
        req.params.userId,
        reason,
      );

      notificationStore.create({
        recipientId: warning.targetUid,
        actorId: identity.uid,
        actorUsername: actor.username,
        type: 'community_mod_action',
        title: `Warning in ${community.name}`,
        message: `You received a community warning in /c/${community.username}.`,
        previewText: community.privacy === 'public' ? warning.reason.slice(0, 120) : undefined,
        targetType: 'community',
        targetId: community.id,
        targetUrl: `/c/${community.username}`,
        communityId: community.id,
      });

      res.status(201).json({ warning });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // Community Posts & Comments
  // ---------------------------------------------------------------------------

  router.get('/:id/posts', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const rawFilter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
      const filter =
        rawFilter === 'general' ||
        rawFilter === 'question' ||
        rawFilter === 'poll' ||
        rawFilter === 'resource' ||
        rawFilter === 'pinned'
          ? rawFilter
          : 'all';
      const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'latest';
      const sort =
        rawSort === 'top' || rawSort === 'discussed' || rawSort === 'unanswered'
          ? rawSort
          : 'latest';
      const channelId =
        typeof req.query.channelId === 'string' ? req.query.channelId : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const limit = Number(req.query.limit ?? 10);
      const offset = Number(req.query.offset ?? 0);
      const markVisited = req.query.markVisited !== 'false';
      res.json(
        communityStore.listPosts(req.params.id, identity.uid, {
          filter,
          channelId,
          sort,
          search,
          limit: Number.isFinite(limit) ? limit : 10,
          offset: Number.isFinite(offset) ? offset : 0,
          markVisited,
        }),
      );
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/posts', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const actor = buildActorSnapshot(identity, body);
      const post = communityStore.createPost(req.params.id, actor, {
        type: body.type,
        channelId: body.channelId,
        title: body.title,
        content: body.content,
        formattedContent: body.formattedContent,
        whatITried: body.whatITried,
        imageUrl: body.imageUrl,
        imageAlt: body.imageAlt,
        externalLink: body.externalLink,
        poll: body.poll,
        tags: body.tags,
      });
      res.status(201).json({ post });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/posts/:postId/react', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const post = communityStore.toggleReaction(req.params.id, req.params.postId, identity.uid);
      res.json({ post });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/posts/:postId/save', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const post = communityStore.toggleSave(req.params.id, req.params.postId, identity.uid);
      res.json({ post });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/posts/:postId/vote', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const optionIds = Array.isArray(body.optionIds)
        ? body.optionIds.filter((x): x is string => typeof x === 'string')
        : [];
      const post = communityStore.votePoll(
        req.params.id,
        req.params.postId,
        identity.uid,
        optionIds,
      );
      res.json({ post });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/posts/:postId/pin', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const post = communityStore.togglePinPost(req.params.id, req.params.postId, identity.uid);
      res.json({ post });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.delete('/:id/posts/:postId', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const reason = typeof body.reason === 'string' ? body.reason : undefined;
      const { removedByMod, authorId, community } = communityStore.deletePost(
        req.params.id,
        req.params.postId,
        identity.uid,
        reason,
      );

      if (removedByMod && authorId !== identity.uid) {
        notificationStore.create({
          recipientId: authorId,
          actorId: identity.uid,
          type: 'community_mod_action',
          title: `Post removed in ${community.name}`,
          message: `A moderator removed your post in /c/${community.username}.`,
          targetType: 'community',
          targetId: community.id,
          targetUrl: `/c/${community.username}`,
          communityId: community.id,
        });
      }

      res.json({ deleted: true });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.get('/:id/posts/:postId/comments', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const comments = communityStore.listComments(req.params.id, req.params.postId, identity.uid);
      res.json({ comments });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/posts/:postId/comments', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const actor = buildActorSnapshot(identity, body);
      const parentCommentId =
        typeof body.parentCommentId === 'string' ? body.parentCommentId : null;
      const { comment, post, community } = communityStore.createComment(
        req.params.id,
        req.params.postId,
        actor,
        body.content,
        parentCommentId,
      );

      if (post.authorId !== identity.uid) {
        notificationStore.create({
          recipientId: post.authorId,
          actorId: identity.uid,
          actorUsername: actor.username,
          actorDisplayName: actor.displayName,
          actorAvatarUrl: actor.avatarUrl,
          type: post.type === 'question' ? 'question_answer' : 'post_comment',
          title:
            post.type === 'question'
              ? `New answer in ${community.name}`
              : `New comment in ${community.name}`,
          message: `@${actor.username} ${post.type === 'question' ? 'answered your question' : 'commented on your post'} in /c/${community.username}.`,
          // Never leak private community content in notification previews
          previewText: community.privacy === 'public' ? comment.content.slice(0, 120) : undefined,
          targetType: 'community',
          targetId: post.id,
          targetUrl: `/c/${community.username}`,
          communityId: community.id,
        });
      }

      res.status(201).json({ comment });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.delete('/:id/posts/:postId/comments/:commentId', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      communityStore.deleteComment(
        req.params.id,
        req.params.postId,
        req.params.commentId,
        identity.uid,
      );
      res.json({ deleted: true });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.post('/:id/posts/:postId/comments/:commentId/accept', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const actor = buildActorSnapshot(identity);
      const { post, accepted, commentAuthorId, community } =
        communityStore.toggleAcceptedAnswer(
          req.params.id,
          req.params.postId,
          req.params.commentId,
          identity.uid,
        );

      if (accepted && commentAuthorId !== identity.uid) {
        notificationStore.create({
          recipientId: commentAuthorId,
          actorId: identity.uid,
          actorUsername: actor.username,
          type: 'accepted_answer',
          title: `Answer accepted in ${community.name}`,
          message: `@${actor.username} marked your answer as accepted in /c/${community.username}.`,
          targetType: 'community',
          targetId: post.id,
          targetUrl: `/c/${community.username}`,
          communityId: community.id,
        });
      }

      res.json({ post, accepted });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // Community Reports & Moderation Queue
  // ---------------------------------------------------------------------------

  router.post('/:id/reports', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const lastAt = lastCommunityReportByUid.get(identity.uid) ?? 0;
      const endsAt = lastAt + REPORT_COOLDOWN_MS;
      const remainingMs = Math.max(0, endsAt - Date.now());
      if (remainingMs > 0) {
        const retryAfterSeconds = Math.ceil(remainingMs / 1000);
        res.setHeader('Retry-After', String(retryAfterSeconds));
        res.status(429).json({
          error: 'You can submit one report every 5 minutes.',
          code: 'REPORT_COOLDOWN',
          retryAfterSeconds,
          cooldownEndsAt: endsAt,
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawType = body.targetType;
      const targetType: CommunityReportTargetType =
        rawType === 'community' ||
        rawType === 'post' ||
        rawType === 'comment' ||
        rawType === 'member' ||
        rawType === 'link'
          ? rawType
          : 'post';

      const actor = buildActorSnapshot(identity, body);
      const { report, community } = communityStore.createReport(req.params.id, actor, {
        targetType,
        targetId: typeof body.targetId === 'string' ? body.targetId : req.params.id,
        postId: typeof body.postId === 'string' ? body.postId : undefined,
        targetAuthorUid:
          typeof body.targetAuthorUid === 'string' ? body.targetAuthorUid : undefined,
        targetAuthorUsername:
          typeof body.targetAuthorUsername === 'string' ? body.targetAuthorUsername : undefined,
        excerpt: typeof body.excerpt === 'string' ? body.excerpt : '',
        reason: typeof body.reason === 'string' ? body.reason : '',
        details: typeof body.details === 'string' ? body.details : '',
      });

      const now = Date.now();
      lastCommunityReportByUid.set(identity.uid, now);

      // Reporting the community itself also forwards to Vynlo platform moderation queue
      if (targetType === 'community') {
        modStore.createStudentReport({
          id: `comm_${community.id}_${identity.uid}`,
          targetType: 'post',
          targetId: community.id,
          postId: community.id,
          targetAuthorUsername: community.ownerUsername,
          targetAuthorUid: community.ownerId,
          reporterUid: identity.uid,
          reason: `[Community Report] ${report.reason}`,
          details: report.details,
          excerpt: `/c/${community.username} — ${community.name}`,
        });
      }

      res.status(201).json({
        report,
        cooldownEndsAt: now + REPORT_COOLDOWN_MS,
        retryAfterSeconds: Math.ceil(REPORT_COOLDOWN_MS / 1000),
      });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.get('/:id/reports', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const reports = communityStore.listReports(req.params.id, identity.uid);
      const warnings = communityStore.listWarnings(req.params.id, identity.uid);
      res.json({ reports, warnings });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  router.patch('/:id/reports/:reportId', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const status =
        body.status === 'resolved' || body.status === 'dismissed' || body.status === 'escalated'
          ? body.status
          : 'resolved';
      const note = typeof body.note === 'string' ? body.note : undefined;
      const { report, community } = communityStore.resolveReport(
        req.params.id,
        req.params.reportId,
        identity.uid,
        status,
        note,
      );

      // Escalate serious reports to Vynlo platform moderators
      if (status === 'escalated') {
        modStore.createStudentReport({
          id: `esc_${report.id}`,
          targetType:
            report.targetType === 'comment'
              ? 'comment'
              : report.targetType === 'member'
                ? 'user'
                : 'post',
          targetId: report.targetId,
          postId: report.postId || report.targetId,
          targetAuthorUsername: report.targetAuthorUsername || community.ownerUsername,
          targetAuthorUid: report.targetAuthorUid,
          reporterUid: identity.uid,
          reason: `[Escalated from /c/${community.username}] ${report.reason}`,
          details: `${report.details}${note ? ` | Mod note: ${note}` : ''}`.slice(0, 500),
          excerpt: report.excerpt.slice(0, 280),
        });
      }

      res.json({ report });
    } catch (err) {
      sendStoreError(res, err);
    }
  });

  return router;
}
