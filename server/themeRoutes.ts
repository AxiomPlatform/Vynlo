import express, { type Request, type Response } from 'express';
import {
  ALL_APP_THEME_IDS,
  getRequiredThemeForAnimation,
  isThemeOwner,
  isValidAppThemeId,
  isValidProfileAnimationId,
  type AppThemeId,
  type ProfileAnimationId,
  type ThemeVisibility,
} from '../src/lib/appThemes.ts';
import { hasModPermission } from '../src/lib/modPermissions.ts';
import {
  getRequiredThemeForBioStyle,
  getRequiredThemeForFrame,
  isValidBioStyleId,
  isValidProfileFrameId,
  type BioStyleId,
  type ProfileFrameId,
} from '../src/lib/profileCosmetics.ts';
import { verifyFirebaseIdToken, type VerifiedFirebaseIdentity } from './firebaseVerify.ts';
import { modStore, type StoredModerator } from './modStore.ts';
import { notificationStore } from './notificationStore.ts';
import { themeStore } from './themeStore.ts';

const VALID_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const VALID_UID_RE = /^[a-zA-Z0-9_-]{3,128}$/;

function extractBearer(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

function extractModSession(req: Request): string {
  const raw = req.headers['x-mod-session'];
  return typeof raw === 'string' ? raw.trim() : '';
}

async function resolveOptionalIdentity(req: Request): Promise<VerifiedFirebaseIdentity | null> {
  const token = extractBearer(req);
  if (!token) return null;
  try {
    return await verifyFirebaseIdToken(token);
  } catch {
    return null;
  }
}

async function requireModAdmin(
  req: Request,
  res: Response,
  requiredPerm: 'view' | 'manage_visibility' | 'manage_grants',
): Promise<{ identity: VerifiedFirebaseIdentity; mod: StoredModerator } | null> {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return null;
  }

  let identity: VerifiedFirebaseIdentity;
  try {
    identity = await verifyFirebaseIdToken(token);
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }

  if (!identity.emailVerified || !identity.email) {
    res.status(403).json({ error: 'Verified email required.' });
    return null;
  }

  const mod =
    modStore.getModeratorByUid(identity.uid) ?? modStore.getModeratorByEmail(identity.email);
  if (!mod || mod.status !== 'active') {
    res.status(403).json({ error: 'Active moderator access required.' });
    return null;
  }

  const sessionToken = extractModSession(req);
  const sessionCheck = modStore.validateSession(sessionToken, identity.uid, true);
  if (!sessionCheck.ok) {
    res.status(401).json({
      error: 'Moderator session expired or locked. Please unlock with your passkey.',
      code: sessionCheck.code,
    });
    return null;
  }

  const owner = isThemeOwner(identity.email, identity.emailVerified) || mod.isBootstrapOwner;
  if (!owner) {
    if (requiredPerm === 'manage_visibility' && !hasModPermission(mod.role, 'config:manage')) {
      res.status(403).json({ error: 'Only the owner or super admins can change theme visibility.' });
      return null;
    }
    if (
      requiredPerm === 'manage_grants' &&
      !hasModPermission(mod.role, 'config:manage') &&
      !hasModPermission(mod.role, 'accounts:suspend')
    ) {
      res.status(403).json({ error: 'Insufficient permissions to manage theme access grants.' });
      return null;
    }
  }

  return { identity, mod };
}

export function createThemesRouter() {
  const router = express.Router();

  /**
   * GET /api/themes/bootstrap
   * Returns caller's unlocked themes, granted themes, public theme visibility,
   * and public profile cosmetic overrides for all users (no PII).
   */
  router.get('/bootstrap', async (req, res) => {
    const identity = await resolveOptionalIdentity(req);
    if (identity) {
      themeStore.syncUserIdentityAndSanitize(
        identity.uid,
        identity.email,
        identity.emailVerified,
      );
    }
    const fullVisibility = themeStore.getVisibility();
    const owner = Boolean(identity && isThemeOwner(identity.email, identity.emailVerified));

    const grantedThemes = identity?.emailVerified
      ? themeStore.getGrantedThemesForUser(identity.uid, identity.email)
      : [];
    const unlockedThemes = themeStore.getUnlockedThemesForUser(
      identity?.uid ?? null,
      identity?.email ?? null,
      identity?.emailVerified ?? false,
    );

    // Non-owners only see visibility for public themes + their own granted themes
    const safeVisibility: Partial<Record<AppThemeId, ThemeVisibility>> = {};
    for (const id of ALL_APP_THEME_IDS) {
      if (owner || fullVisibility[id] === 'public' || grantedThemes.includes(id)) {
        safeVisibility[id] = fullVisibility[id];
      }
    }

    res.json({
      isOwner: owner,
      unlockedThemes,
      grantedThemes,
      visibility: safeVisibility,
      publicCosmetics: themeStore.getAllPublicCosmetics(),
    });
  });

  /**
   * PUT /api/themes/my-cosmetics
   * Authenticated user updates their own public avatar frame, bio font, and profile animation.
   * Server strictly enforces theme entitlement checks so users cannot equip locked cosmetics.
   */
  router.put('/my-cosmetics', async (req, res) => {
    const token = extractBearer(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    let identity: VerifiedFirebaseIdentity;
    try {
      identity = await verifyFirebaseIdToken(token);
    } catch {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
      return;
    }

    if (!identity.emailVerified) {
      res.status(403).json({ error: 'Please verify your email first.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const unlocked = new Set(
      themeStore.getUnlockedThemesForUser(identity.uid, identity.email, identity.emailVerified),
    );

    let nextFrame: ProfileFrameId | undefined;
    if (body.avatarFrame !== undefined) {
      if (!isValidProfileFrameId(body.avatarFrame)) {
        res.status(400).json({ error: 'Invalid avatar frame.' });
        return;
      }
      const reqTheme = getRequiredThemeForFrame(body.avatarFrame);
      if (reqTheme && !unlocked.has(reqTheme)) {
        res.status(403).json({ error: 'You do not have access to this avatar frame.' });
        return;
      }
      nextFrame = body.avatarFrame;
    }

    let nextBioStyle: BioStyleId | undefined;
    if (body.bioStyle !== undefined) {
      if (!isValidBioStyleId(body.bioStyle)) {
        res.status(400).json({ error: 'Invalid bio typography style.' });
        return;
      }
      const reqTheme = getRequiredThemeForBioStyle(body.bioStyle);
      if (reqTheme && !unlocked.has(reqTheme)) {
        res.status(403).json({ error: 'You do not have access to this bio typography style.' });
        return;
      }
      nextBioStyle = body.bioStyle;
    }

    let nextAnimation: ProfileAnimationId | undefined;
    if (body.profileAnimation !== undefined) {
      if (!isValidProfileAnimationId(body.profileAnimation)) {
        res.status(400).json({ error: 'Invalid profile animation.' });
        return;
      }
      const reqTheme = getRequiredThemeForAnimation(body.profileAnimation);
      if (reqTheme && !unlocked.has(reqTheme)) {
        res.status(403).json({ error: 'You do not have access to this profile animation.' });
        return;
      }
      nextAnimation = body.profileAnimation;
    }

    const usernameLower =
      typeof body.username === 'string' && body.username.trim()
        ? body.username.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40)
        : undefined;

    const updated = themeStore.setUserCosmetics(identity.uid, {
      usernameLower,
      emailLower: identity.email || undefined,
      avatarFrame: nextFrame,
      bioStyle: nextBioStyle,
      profileAnimation: nextAnimation,
    });

    res.json({
      cosmetics: updated,
      publicCosmetics: themeStore.getAllPublicCosmetics(),
    });
  });

  /**
   * GET /api/themes/admin/state
   * Moderator view of full theme visibility & per-user access grants.
   */
  router.get('/admin/state', async (req, res) => {
    const authCtx = await requireModAdmin(req, res, 'view');
    if (!authCtx) return;

    res.json({
      visibility: themeStore.getVisibility(),
      grants: themeStore.listGrants(),
      canManageVisibility:
        isThemeOwner(authCtx.identity.email, authCtx.identity.emailVerified) ||
        authCtx.mod.isBootstrapOwner ||
        hasModPermission(authCtx.mod.role, 'config:manage'),
    });
  });

  /**
   * PUT /api/themes/admin/visibility
   * Toggle any theme (except 'default') between 'public' and 'private'.
   */
  router.put('/admin/visibility', async (req, res) => {
    const authCtx = await requireModAdmin(req, res, 'manage_visibility');
    if (!authCtx) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isValidAppThemeId(body.themeId)) {
      res.status(400).json({ error: 'Invalid theme ID.' });
      return;
    }
    if (body.themeId === 'default') {
      res.status(400).json({ error: 'Vynlo Classic must remain public.' });
      return;
    }
    if (body.visibility !== 'public' && body.visibility !== 'private') {
      res.status(400).json({ error: 'Visibility must be "public" or "private".' });
      return;
    }

    const visibility = themeStore.setThemeVisibility(body.themeId, body.visibility);
    res.json({ visibility });
  });

  /**
   * PUT /api/themes/admin/grants
   * Grant or revoke specific themes for an individual account (by UID and/or email).
   */
  router.put('/admin/grants', async (req, res) => {
    const authCtx = await requireModAdmin(req, res, 'manage_grants');
    if (!authCtx) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawUid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const rawUsername = typeof body.username === 'string' ? body.username.trim().slice(0, 40) : '';

    if (rawUid && !VALID_UID_RE.test(rawUid)) {
      res.status(400).json({ error: 'Invalid user UID format.' });
      return;
    }
    if (rawEmail && !VALID_EMAIL_RE.test(rawEmail)) {
      res.status(400).json({ error: 'Invalid email address format.' });
      return;
    }
    if (!rawUid && !rawEmail) {
      res.status(400).json({ error: 'Provide either a user UID or email address.' });
      return;
    }
    if (!Array.isArray(body.themes)) {
      res.status(400).json({ error: 'themes must be an array of theme IDs.' });
      return;
    }

    const cleanThemes: AppThemeId[] = [];
    for (const item of body.themes) {
      if (!isValidAppThemeId(item)) {
        res.status(400).json({ error: `Invalid theme ID: ${String(item)}` });
        return;
      }
      if (item !== 'default') cleanThemes.push(item);
    }

    const previousGrants = new Set(
      themeStore.getGrantedThemesForUser(rawUid || null, rawEmail || null),
    );

    const grants = themeStore.setUserGrant({
      uid: rawUid || undefined,
      email: rawEmail || undefined,
      username: rawUsername || undefined,
      themes: cleanThemes,
      updatedBy: authCtx.identity.email || authCtx.identity.uid,
    });

    const newlyGranted = cleanThemes.filter((id) => !previousGrants.has(id));
    if (newlyGranted.length > 0 && rawUid) {
      const labelList = newlyGranted.map((id) => id.replace(/_/g, ' ')).join(', ');
      notificationStore.create({
        recipientId: rawUid,
        actorId: 'system',
        type: 'system_announcement',
        title: 'New theme access unlocked',
        message: `You were granted access to custom theme${newlyGranted.length > 1 ? 's' : ''}: ${labelList}. Open Settings to equip.`,
        targetType: 'settings',
        targetId: newlyGranted.join(','),
        targetUrl: '/app',
      });
    }

    res.json({ grants });
  });

  return router;
}
