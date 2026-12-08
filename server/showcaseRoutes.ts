import express, { type Request, type Response } from 'express';
import {
  summarizeShowcasePrivacy,
  type ShowcaseViewerResponse,
} from '../src/lib/showcaseTypes.ts';
import {
  getAdminFirestore,
  isFirebaseAdminConfigured,
  verifyFirebaseIdToken,
  type VerifiedFirebaseIdentity,
} from './firebaseVerify.ts';
import { modStore } from './modStore.ts';
import { showcaseStore } from './showcaseStore.ts';
import { studyStore } from './studyStore.ts';
import { themeStore } from './themeStore.ts';

const VALID_UID_RE = /^[a-zA-Z0-9_-]{3,128}$/;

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
      res.status(403).json({ error: 'Verified email required.' });
      return null;
    }
    return identity;
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }
}

async function checkFollowerOnServer(targetUid: string, viewerUid: string): Promise<boolean | null> {
  if (!isFirebaseAdminConfigured()) return null;
  try {
    const db = await getAdminFirestore();
    if (!db) return null;
    const snap = await db.doc(`profiles/${targetUid}/followers/${viewerUid}`).get();
    return snap.exists;
  } catch {
    return null;
  }
}

async function resolveViewerUsername(
  viewer: VerifiedFirebaseIdentity,
  hintRaw: unknown,
): Promise<string | null> {
  const cosmetics = themeStore.getAllPublicCosmetics()[viewer.uid];
  if (cosmetics?.usernameLower) return cosmetics.usernameLower;

  const accounts = modStore.listSignedInAccounts();
  const matched = accounts.find((a) => a.uid === viewer.uid);
  if (matched?.username) return matched.username.trim().toLowerCase();

  if (isFirebaseAdminConfigured()) {
    try {
      const db = await getAdminFirestore();
      if (db) {
        const snap = await db.doc(`profiles/${viewer.uid}`).get();
        const u = snap.data()?.username;
        if (typeof u === 'string' && u.trim()) return u.trim().toLowerCase();
      }
    } catch {
      // Ignore fallback
    }
  }

  if (typeof hintRaw === 'string') {
    const clean = hintRaw.trim().replace(/^@+/, '').toLowerCase();
    if (/^[a-z0-9_.-]{2,32}$/.test(clean)) return clean;
  }
  return null;
}

export function createShowcaseRouter() {
  const router = express.Router();

  /**
   * GET /api/showcase/me
   * Returns caller's full showcase configuration, privacy settings, and currently unlocked themes.
   */
  router.get('/me', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const unlockedThemes = themeStore.getUnlockedThemesForUser(
      identity.uid,
      identity.email,
      identity.emailVerified,
    );
    const unlockedSet = new Set(unlockedThemes);
    const showcase = showcaseStore.getShowcase(identity.uid);
    showcase.themeIds = showcase.themeIds.filter((id) => unlockedSet.has(id));

    res.json({
      showcase,
      unlockedThemes,
    });
  });

  /**
   * PUT /api/showcase/me
   * Saves caller's showcase items and optional privacy settings.
   * Server strictly enforces HTTPS URLs and genuine theme ownership.
   */
  router.put('/me', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const unlockedThemes = themeStore.getUnlockedThemesForUser(
      identity.uid,
      identity.email,
      identity.emailVerified,
    );

    const { record } = showcaseStore.updateShowcase(identity.uid, body, unlockedThemes);
    res.json({
      showcase: record,
      unlockedThemes,
    });
  });

  /**
   * PUT /api/showcase/me/privacy
   * Updates only who can view the caller's profile showcase.
   */
  router.put('/me/privacy', async (req, res) => {
    const identity = await requireVerifiedUser(req, res);
    if (!identity) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const privacy = showcaseStore.updatePrivacy(identity.uid, body.privacy ?? body);
    res.json({ privacy });
  });

  /**
   * GET /api/showcase/user/:targetUid
   * Server-authorized read of another user's (or caller's own) showcase.
   */
  router.get('/user/:targetUid', async (req, res) => {
    const viewer = await requireVerifiedUser(req, res);
    if (!viewer) return;

    const targetUid = String(req.params.targetUid ?? '').trim();
    if (!VALID_UID_RE.test(targetUid)) {
      res.status(400).json({ error: 'Invalid target user ID.' });
      return;
    }

    const isOwner = viewer.uid === targetUid;
    const showcase = showcaseStore.getShowcase(targetUid);
    const unlockedThemes = isOwner
      ? themeStore.getUnlockedThemesForUser(viewer.uid, viewer.email, viewer.emailVerified)
      : themeStore.getUnlockedThemesForTargetUid(targetUid);
    const unlockedSet = new Set(unlockedThemes);
    showcase.themeIds = showcase.themeIds.filter((id) => unlockedSet.has(id));

    if (isOwner) {
      const payload: ShowcaseViewerResponse = {
        canView: true,
        isOwner: true,
        showcase,
        unlockedThemes,
      };
      res.json(payload);
      return;
    }

    const { privacy } = showcase;
    if (privacy.mode === 'private') {
      const payload: ShowcaseViewerResponse = {
        canView: false,
        isOwner: false,
        reason: 'private',
        audienceSummary: 'This student keeps their showcase private.',
      };
      res.json(payload);
      return;
    }

    let allowed = privacy.mode === 'everyone';

    if (!allowed && privacy.mode === 'selected') {
      // 1. Explicit allowed users list (@username)
      if (privacy.allowedUsernames.length > 0) {
        const viewerUsername = await resolveViewerUsername(viewer, req.query.viewerUsername);
        if (viewerUsername && privacy.allowedUsernames.includes(viewerUsername)) {
          allowed = true;
        }
      }

      // 2. Recently grouped up in a live Study Group (last 30 days)
      if (!allowed && privacy.allowRecentStudyGroups) {
        if (studyStore.haveUsersGroupedRecently(targetUid, viewer.uid, 30)) {
          allowed = true;
        }
      }

      // 3. Followers check (authoritative Admin SDK check when configured; explicit header fallback otherwise)
      if (!allowed && privacy.allowFollowers) {
        const serverFollower = await checkFollowerOnServer(targetUid, viewer.uid);
        if (serverFollower === true) {
          allowed = true;
        } else if (serverFollower === null && req.query.isFollowing === 'true') {
          allowed = true;
        }
      }
    }

    if (!allowed) {
      const payload: ShowcaseViewerResponse = {
        canView: false,
        isOwner: false,
        reason: 'restricted',
        audienceSummary: summarizeShowcasePrivacy(privacy),
      };
      res.json(payload);
      return;
    }

    // Never expose the owner's allowedUsernames list to other viewers!
    const redactedShowcase = {
      ...showcase,
      privacy: {
        mode: showcase.privacy.mode,
        allowFollowers: showcase.privacy.allowFollowers,
        allowRecentStudyGroups: showcase.privacy.allowRecentStudyGroups,
        allowedUsernames: [],
      },
    };

    const payload: ShowcaseViewerResponse = {
      canView: true,
      isOwner: false,
      showcase: redactedShowcase,
      unlockedThemes,
    };
    res.json(payload);
  });

  return router;
}
