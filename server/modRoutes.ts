import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from '@simplewebauthn/server';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  canActorManageTargetRole,
  hasModPermission,
  isValidModeratorRole,
  ROLE_DEFINITIONS,
  SENSITIVE_ACTION_LABELS,
  SUSPENSIONS_FOR_BAN_REVIEW,
  WARNINGS_FOR_AUTO_SUSPENSION,
  type AccountProviderDetail,
  type AccountSanctionItem,
  type AuditActionResult,
  type BetaFeedbackItem,
  type BetaFeedbackStatus,
  type ModAccountsSummary,
  type ModeratorPermission,
  type ModeratorRole,
  type ModReportItem,
  type ModSignedInAccount,
  type ModUserDirectoryItem,
  type SensitiveActionId,
} from '../src/lib/modPermissions.ts';
import {
  BOOTSTRAP_OWNER_EMAIL,
  disableFirebaseUser,
  enableFirebaseUser,
  FIREBASE_PROJECT_ID,
  getAdminFirestore,
  isFirebaseAdminConfigured,
  listFirebaseAuthUsers,
  lookupFirebaseUidByEmail,
  syncFirebaseModCustomClaim,
  verifyFirebaseIdToken,
  type VerifiedFirebaseIdentity,
} from './firebaseVerify.ts';
import { notificationStore } from './notificationStore.ts';
import {
  maskEmail,
  maskUid,
  modStore,
  type ActiveModSession,
  type StoredModerator,
  type StoredPasskey,
} from './modStore.ts';

type ModAuthedRequest = Request & {
  fbIdentity?: VerifiedFirebaseIdentity;
  moderator?: StoredModerator;
  modSession?: ActiveModSession;
  modSessionToken?: string;
  idleRemainingMs?: number;
  sessionRemainingMs?: number;
};

const RP_NAME = 'Vynlo Moderator Control Centre';
const VALID_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,200}$/;
const VALID_STEP_UP_ACTIONS = new Set<string>(Object.keys(SENSITIVE_ACTION_LABELS));

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return '';
  if (!header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

function extractModSessionToken(req: Request): string {
  const raw = req.headers['x-mod-session'];
  return typeof raw === 'string' ? raw.trim() : '';
}

function extractStepUpTicket(req: Request): string {
  const raw = req.headers['x-mod-step-up'];
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * Derives expected WebAuthn RP ID & Origin from trusted request headers.
 * Never allows arbitrary wildcard origins.
 */
function resolveWebAuthnContext(req: Request): { rpID: string; expectedOrigin: string } {
  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '';
  const hostHeader = forwardedHost || (typeof req.headers.host === 'string' ? req.headers.host.trim() : '');
  const forwardedProto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : '';
  const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';

  if (reqOrigin) {
    try {
      const parsed = new URL(reqOrigin);
      const isHttps = parsed.protocol === 'https:';
      const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      if (isHttps || isLocal) {
        // Confirm origin host matches the request host when host header is present
        const normalizedReqHost = hostHeader.toLowerCase();
        if (!normalizedReqHost || parsed.host.toLowerCase() === normalizedReqHost) {
          return { rpID: parsed.hostname, expectedOrigin: parsed.origin };
        }
      }
    } catch {
      // Fall through to host header
    }
  }

  const hostWithoutPort = hostHeader.split(':')[0] || 'localhost';
  const isLocal = hostWithoutPort === 'localhost' || hostWithoutPort === '127.0.0.1';
  const proto = forwardedProto || (isLocal ? 'http' : 'https');
  return {
    rpID: hostWithoutPort,
    expectedOrigin: `${proto}://${hostHeader || 'localhost:3000'}`,
  };
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function safeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
  } catch {
    return undefined;
  }
  return undefined;
}

function safeIsoDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

function maskIpAddress(req: Request): string | undefined {
  const fwd = typeof req.headers['x-forwarded-for'] === 'string'
    ? req.headers['x-forwarded-for'].split(',')[0].trim()
    : '';
  const raw = (fwd || req.ip || '').replace(/^::ffff:/, '').trim();
  if (!raw) return undefined;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(raw)) {
    const parts = raw.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (raw.includes(':')) {
    const parts = raw.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}::/48`;
  }
  return undefined;
}

function summarizeUserAgent(rawUa: unknown): string | undefined {
  if (typeof rawUa !== 'string' || !rawUa.trim()) return undefined;
  const ua = rawUa;
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\/|CriOS\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\/|FxiOS\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Unknown OS';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  const device = /Mobile|iPhone|Android.*Mobile/i.test(ua)
    ? 'Mobile'
    : /iPad|Tablet/i.test(ua)
      ? 'Tablet'
      : 'Desktop';

  return `${browser} · ${os} (${device})`;
}

/**
 * Middleware 1: Verifies Firebase Auth ID Token cryptographically & confirms verified email
 * + active moderator role in server-controlled store.
 */
async function requireModeratorIdentity(
  req: ModAuthedRequest,
  res: Response,
  next: NextFunction,
) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    return;
  }

  let identity: VerifiedFirebaseIdentity;
  try {
    identity = await verifyFirebaseIdToken(token);
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.', code: 'AUTH_INVALID' });
    return;
  }

  if (!identity.emailVerified) {
    res.status(403).json({
      error: 'Email verification is required for moderator access.',
      code: 'EMAIL_UNVERIFIED',
    });
    return;
  }

  const mod = modStore.resolveActiveModerator(identity.uid, identity.email, identity.displayName);
  if (!mod) {
    modStore.appendAudit({
      actorUid: identity.uid,
      actorLabel: identity.displayName || maskUid(identity.uid),
      actorEmail: identity.email,
      actorRole: 'unauthorized',
      permissionUsed: 'mod:access',
      action: 'unauthorized_mod_access_attempt',
      targetType: 'session',
      targetId: req.path,
      result: 'denied',
      summary: `Blocked unauthorized access attempt to ${req.path}.`,
    });
    res.status(403).json({
      error: 'You do not have permission to access the Moderator Control Centre.',
      code: 'NOT_A_MODERATOR',
    });
    return;
  }

  req.fbIdentity = identity;
  req.moderator = mod;
  next();
}

/**
 * Middleware 2: Enforces an active, server-verified WebAuthn passkey session,
 * checking 60-second inactivity lock, max session duration, and immediate role revocation.
 */
function requireActiveModSession(
  req: ModAuthedRequest,
  res: Response,
  next: NextFunction,
) {
  const mod = req.moderator;
  if (!mod) {
    res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    return;
  }

  const rawSession = extractModSessionToken(req);
  const check = modStore.validateSession(rawSession, mod.uid, true);
  if (!check.ok) {
    const messages: Record<typeof check.code, string> = {
      SESSION_MISSING: 'Passkey verification is required to unlock the Moderator Control Centre.',
      SESSION_IDLE_EXPIRED:
        'Session locked due to inactivity. Please verify your passkey to unlock.',
      SESSION_MAX_EXPIRED:
        'Moderator session reached its maximum duration. Please verify your passkey again.',
      ROLE_REVOKED: 'Your moderator access has been revoked.',
    };
    res.status(check.code === 'ROLE_REVOKED' ? 403 : 401).json({
      error: messages[check.code],
      code: check.code,
    });
    return;
  }

  req.modSession = check.session;
  req.modSessionToken = rawSession;
  req.idleRemainingMs = check.idleRemainingMs;
  req.sessionRemainingMs = check.sessionRemainingMs;
  next();
}

function requirePermission(permission: ModeratorPermission) {
  return (req: ModAuthedRequest, res: Response, next: NextFunction) => {
    const mod = req.moderator;
    if (!mod || !hasModPermission(mod.role, permission)) {
      if (mod) {
        modStore.appendAudit({
          actorUid: mod.uid,
          actorLabel: mod.displayLabel,
          actorEmail: mod.email,
          actorRole: mod.role,
          permissionUsed: permission,
          action: 'permission_denied',
          targetType: 'session',
          targetId: req.path,
          result: 'denied',
          summary: `${ROLE_DEFINITIONS[mod.role].label} lacked required permission "${permission}" for ${req.method} ${req.path}.`,
        });
      }
      res.status(403).json({
        error: `Insufficient permissions (${permission}).`,
        code: 'FORBIDDEN_PERMISSION',
      });
      return;
    }
    next();
  };
}

function verifyFreshStepUp(
  req: ModAuthedRequest,
  res: Response,
  action: SensitiveActionId,
): boolean {
  const mod = req.moderator!;
  const session = req.modSession!;
  const ticket = extractStepUpTicket(req);
  const ok = modStore.consumeStepUpTicket(ticket, session.tokenHash, mod.uid, action);
  if (!ok) {
    res.status(428).json({
      error: `Fresh passkey verification is required to: ${SENSITIVE_ACTION_LABELS[action]}.`,
      code: 'STEP_UP_REQUIRED',
      action,
    });
    return false;
  }
  return true;
}

export function createModRouter(): express.Router {
  const router = express.Router();

  // Never cache sensitive moderation API responses
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // ---------------------------------------------------------------------------
  // 1. Eligibility check (does NOT leak moderator details to non-moderators)
  // ---------------------------------------------------------------------------
  router.get('/eligibility', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ eligible: false, code: 'AUTH_REQUIRED' });
      return;
    }
    try {
      const identity = await verifyFirebaseIdToken(token);
      if (!identity.emailVerified) {
        res.status(200).json({ eligible: false });
        return;
      }
      const mod = modStore.resolveActiveModerator(identity.uid, identity.email, identity.displayName);
      if (!mod) {
        res.status(200).json({ eligible: false });
        return;
      }

      // Optionally sync custom claims in background if Admin SDK is configured
      if (!mod.customClaimsSynced && isFirebaseAdminConfigured()) {
        void syncFirebaseModCustomClaim(mod.uid, mod.role).then((synced) => {
          if (synced) modStore.setModeratorClaimsSynced(mod.uid, true);
        });
      }

      const passkeys = modStore.getPasskeysForUser(mod.uid);
      const config = modStore.getConfig();
      res.status(200).json({
        eligible: true,
        uid: mod.uid,
        role: mod.role,
        roleLabel: ROLE_DEFINITIONS[mod.role].label,
        isBootstrapOwner: mod.isBootstrapOwner,
        hasPasskey: passkeys.length > 0,
        passkeyCount: passkeys.length,
        config: {
          ...config,
          firebaseAdminConfigured: isFirebaseAdminConfigured(),
          firebaseProjectId: FIREBASE_PROJECT_ID,
          ownerEmailConfigured: BOOTSTRAP_OWNER_EMAIL,
        },
      });
    } catch {
      res.status(401).json({ eligible: false, code: 'AUTH_INVALID' });
    }
  });

  // ---------------------------------------------------------------------------
  // 1b. Authenticated Student Intake (Verified Firebase ID token required)
  //     Allows live account sign-in tracking & student reports without requiring
  //     a Firebase Admin service account key.
  // ---------------------------------------------------------------------------
  router.post('/intake/checkin', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const identity = await verifyFirebaseIdToken(token);
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const rawProviders = Array.isArray(body.providerDetails) ? body.providerDetails : [];
      const providerDetails = rawProviders
        .slice(0, 8)
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .map((p) => ({
          providerId: sanitizeText(p.providerId, 64),
          email: sanitizeText(p.email, 160) || undefined,
          displayName: sanitizeText(p.displayName, 120) || undefined,
          photoUrl: safeHttpUrl(p.photoUrl),
        }))
        .filter((p) => Boolean(p.providerId));

      const linkedFromClient = providerDetails.map((p) => p.providerId);
      const linkedProviders = Array.from(
        new Set([...identity.linkedProviders, ...linkedFromClient, identity.signInProvider]),
      );

      modStore.recordAccountCheckin({
        uid: identity.uid,
        email: identity.email,
        emailVerified: identity.emailVerified,
        displayName:
          sanitizeText(body.displayName, 80) ||
          identity.displayName ||
          sanitizeText(body.username, 40) ||
          identity.email.split('@')[0] ||
          'Student',
        username: sanitizeText(body.username, 40).replace(/^@/, '') || undefined,
        photoUrl: safeHttpUrl(body.avatarUrl) ?? identity.photoUrl,
        avatarColor: sanitizeText(body.avatarColor, 24) || undefined,
        avatarPreset: sanitizeText(body.avatarPreset, 24) || undefined,
        signInProvider: identity.signInProvider,
        linkedProviders,
        providerDetails,
        authTime: identity.authTime,
        createdAt: safeIsoDate(body.createdAt),
        lastSignInAt: safeIsoDate(body.lastSignInAt) ?? identity.authTime,
        onboardingCompleted:
          typeof body.onboardingCompleted === 'boolean' ? body.onboardingCompleted : undefined,
        gradeLevel:
          typeof body.gradeLevel === 'string' ? sanitizeText(body.gradeLevel, 40) : undefined,
        bio: typeof body.bio === 'string' ? sanitizeText(body.bio, 240) : undefined,
        followerCount:
          typeof body.followerCount === 'number' && Number.isFinite(body.followerCount)
            ? Math.max(0, Math.floor(body.followerCount))
            : undefined,
        followingCount:
          typeof body.followingCount === 'number' && Number.isFinite(body.followingCount)
            ? Math.max(0, Math.floor(body.followingCount))
            : undefined,
        timezone: sanitizeText(body.timezone, 64) || undefined,
        locale: sanitizeText(body.locale, 24) || undefined,
        userAgentSummary: summarizeUserAgent(req.headers['user-agent']),
        ipMasked: maskIpAddress(req),
      });

      res.status(200).json({ ok: true });
    } catch {
      res.status(401).json({ error: 'Invalid authentication token.' });
    }
  });

  const REPORT_COOLDOWN_MS = 5 * 60 * 1000;
  const lastReportAtByUid = new Map<string, number>();

  const getReportCooldownState = (uid: string) => {
    const lastAt = lastReportAtByUid.get(uid) ?? 0;
    const endsAt = lastAt + REPORT_COOLDOWN_MS;
    const remainingMs = Math.max(0, endsAt - Date.now());
    const retryAfterSeconds = Math.ceil(remainingMs / 1000);
    return {
      onCooldown: remainingMs > 0,
      retryAfterSeconds,
      cooldownEndsAt: remainingMs > 0 ? endsAt : null,
    };
  };

  router.get('/intake/report-cooldown', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const identity = await verifyFirebaseIdToken(token);
      res.status(200).json(getReportCooldownState(identity.uid));
    } catch {
      res.status(401).json({ error: 'Invalid authentication token.' });
    }
  });

  router.post('/intake/report', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const identity = await verifyFirebaseIdToken(token);

      const cooldown = getReportCooldownState(identity.uid);
      if (cooldown.onCooldown) {
        const mins = Math.floor(cooldown.retryAfterSeconds / 60);
        const secs = String(cooldown.retryAfterSeconds % 60).padStart(2, '0');
        res.setHeader('Retry-After', String(cooldown.retryAfterSeconds));
        res.status(429).json({
          error: `You can submit one report every 5 minutes. Please wait ${mins}:${secs}.`,
          code: 'REPORT_COOLDOWN',
          retryAfterSeconds: cooldown.retryAfterSeconds,
          cooldownEndsAt: cooldown.cooldownEndsAt,
        });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const rawType = sanitizeText(body.targetType, 20);
      const targetType: 'post' | 'comment' | 'user' =
        rawType === 'comment' || rawType === 'user' ? rawType : 'post';
      const targetId = sanitizeText(body.targetId, 160);
      const postId = sanitizeText(body.postId, 160) || targetId;
      const reason = sanitizeText(body.reason, 120);
      const details = sanitizeText(body.details, 600);
      const excerpt = sanitizeText(body.excerpt, 300);
      const targetAuthorUsername =
        sanitizeText(body.targetAuthorUsername, 40).replace(/^@/, '') || 'unknown';
      const targetAuthorUid = sanitizeText(body.targetAuthorUid, 128) || undefined;

      if (!targetId || !VALID_ID_RE.test(targetId) || !reason) {
        res.status(400).json({ error: 'Invalid report payload.' });
        return;
      }
      if (targetType === 'user' && targetId === identity.uid) {
        res.status(400).json({ error: 'You cannot report your own account.' });
        return;
      }

      const reportId = `${targetType}_${targetId}_${identity.uid}`;
      const { report, duplicate } = modStore.createStudentReport({
        id: reportId,
        targetType,
        targetId,
        postId,
        targetAuthorUsername,
        targetAuthorUid,
        reporterUid: identity.uid,
        reason,
        details,
        excerpt,
      });

      let cooldownEndsAt: number | null = null;
      let retryAfterSeconds = 0;
      if (!duplicate) {
        const now = Date.now();
        lastReportAtByUid.set(identity.uid, now);
        cooldownEndsAt = now + REPORT_COOLDOWN_MS;
        retryAfterSeconds = Math.ceil(REPORT_COOLDOWN_MS / 1000);
      }

      res.status(duplicate ? 200 : 201).json({
        ok: true,
        id: report.id,
        duplicate,
        cooldownEndsAt,
        retryAfterSeconds,
      });
    } catch {
      res.status(401).json({ error: 'Invalid authentication token.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 1c. Authenticated Student Enforcement Status & Warning Acknowledgment
  // ---------------------------------------------------------------------------
  router.get('/me/enforcement', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const identity = await verifyFirebaseIdToken(token);
      const enforcement = modStore.getUserEnforcementStatus(identity.uid);
      res.status(200).json(enforcement);
    } catch {
      res.status(401).json({ error: 'Invalid authentication token.' });
    }
  });

  router.post('/me/enforcement/ack', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const identity = await verifyFirebaseIdToken(token);
      const sanctionId = sanitizeText(req.body?.sanctionId, 128);
      if (!sanctionId) {
        res.status(400).json({ error: 'sanctionId is required.' });
        return;
      }
      const updated = modStore.acknowledgeWarning(sanctionId, identity.uid);
      if (!updated) {
        res.status(404).json({ error: 'Warning not found for your account.' });
        return;
      }
      const enforcement = modStore.getUserEnforcementStatus(identity.uid);
      res.status(200).json({ ok: true, acknowledged: updated, enforcement });
    } catch {
      res.status(401).json({ error: 'Invalid authentication token.' });
    }
  });

  // All routes below require verified Firebase ID token + active moderator role
  router.use(requireModeratorIdentity);

  // Hydrate server passkey cache on stateless serverless instances using server-HMAC-signed blobs
  router.post('/passkeys/hydrate', (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    const passkeys = modStore.importPasskeyBlobs(mod.uid, req.body?.blobs);
    res.status(200).json({
      hasPasskey: passkeys.length > 0,
      passkeyCount: passkeys.length,
      passkeys: modStore.listPasskeySummaries(mod.uid),
    });
  });

  // ---------------------------------------------------------------------------
  // 2. WebAuthn Passkey Registration (Public Key Only, Stored Server-Side)
  // ---------------------------------------------------------------------------
  router.post('/passkey/register/options', async (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    if (req.body?.passkeyBlobs !== undefined) {
      modStore.importPasskeyBlobs(mod.uid, req.body.passkeyBlobs);
    }
    const existingPasskeys = modStore.getPasskeysForUser(mod.uid);

    // If user already has a passkey, require an active unlocked session to add another
    if (existingPasskeys.length > 0) {
      const check = modStore.validateSession(extractModSessionToken(req), mod.uid, true);
      if (!check.ok) {
        res.status(401).json({
          error: 'Unlock the Moderator Control Centre with your existing passkey before adding another.',
          code: check.code,
        });
        return;
      }
    }

    const label = sanitizeText(req.body?.label, 48) || `Passkey ${existingPasskeys.length + 1}`;
    const { rpID } = resolveWebAuthnContext(req);

    try {
      const options = await generateRegistrationOptions({
        rpName: RP_NAME,
        rpID,
        userID: new TextEncoder().encode(mod.uid),
        userName: mod.email,
        userDisplayName: mod.displayLabel || mod.email,
        attestationType: 'none',
        excludeCredentials: existingPasskeys.map((pk) => ({
          id: pk.id,
          transports: pk.transports as AuthenticatorTransport[],
        })),
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'required',
        },
        timeout: 120_000,
      });

      const challengeId = modStore.storeChallenge({
        challenge: options.challenge,
        uid: mod.uid,
        purpose: 'register',
        label,
      });

      res.status(200).json({ challengeId, options, rpID });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not initialize passkey registration.',
      });
    }
  });

  router.post('/passkey/register/verify', async (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    const challengeId = sanitizeText(req.body?.challengeId, 2048);
    const response = req.body?.response as RegistrationResponseJSON | undefined;

    if (!challengeId || !response || typeof response !== 'object') {
      res.status(400).json({ error: 'Invalid passkey registration payload.' });
      return;
    }

    const pending = modStore.consumeChallenge(challengeId, mod.uid, 'register');
    if (!pending) {
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'passkey:register',
        action: 'passkey_register_failed',
        targetType: 'passkey',
        targetId: mod.uid,
        result: 'failed',
        summary: 'Passkey registration challenge was missing, expired, or already used.',
      });
      res.status(400).json({ error: 'Registration challenge expired. Please try again.' });
      return;
    }

    const { rpID, expectedOrigin } = resolveWebAuthnContext(req);

    try {
      const verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: pending.challenge,
        expectedOrigin,
        expectedRPID: rpID,
        requireUserVerification: true,
      });

      if (!verification.verified || !verification.registrationInfo) {
        modStore.appendAudit({
          actorUid: mod.uid,
          actorLabel: mod.displayLabel,
          actorEmail: mod.email,
          actorRole: mod.role,
          permissionUsed: 'passkey:register',
          action: 'passkey_register_failed',
          targetType: 'passkey',
          targetId: mod.uid,
          result: 'failed',
          summary: 'Passkey cryptographic verification returned false.',
        });
        res.status(400).json({ error: 'Passkey verification failed.' });
        return;
      }

      const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
      const nowIso = new Date().toISOString();
      const label = pending.label || 'Moderator Passkey';

      const savedPasskey: StoredPasskey = {
        id: credential.id,
        uid: mod.uid,
        label,
        publicKeyBase64: Buffer.from(credential.publicKey).toString('base64'),
        counter: credential.counter,
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
        transports: Array.isArray(credential.transports) ? credential.transports : [],
        createdAt: nowIso,
      };
      modStore.savePasskey(savedPasskey);
      const signedPasskeyBlob = modStore.signPasskeyBlob(savedPasskey);

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'passkey:register',
        action: 'passkey_registered',
        targetType: 'passkey',
        targetId: credential.id.slice(0, 16),
        result: 'success',
        summary: `Registered WebAuthn passkey "${label}" (${credentialDeviceType}). Public key stored server-side.`,
      });

      // If registering a first passkey (no existing active session), auto-unlock directly
      // since WebAuthn registration already verified biometric/PIN user presence.
      const existingToken = extractModSessionToken(req);
      const hasActiveSession = existingToken
        ? modStore.validateSession(existingToken, mod.uid, false).ok
        : false;

      if (!hasActiveSession) {
        const { token, session } = modStore.createSession(mod);
        const cfg = modStore.getConfig();
        modStore.appendAudit({
          actorUid: mod.uid,
          actorLabel: mod.displayLabel,
          actorEmail: mod.email,
          actorRole: mod.role,
          permissionUsed: 'session:unlock',
          action: 'session_unlocked',
          targetType: 'session',
          targetId: session.tokenHash.slice(0, 12),
          result: 'success',
          summary: `Auto-unlocked Moderator Control Centre after verifying new passkey "${label}".`,
        });

        res.status(200).json({
          registered: true,
          autoUnlocked: true,
          sessionToken: token,
          role: mod.role,
          permissions: ROLE_DEFINITIONS[mod.role].permissions,
          idleTimeoutMs: cfg.inactivityTimeoutSeconds * 1000,
          idleRemainingMs: cfg.inactivityTimeoutSeconds * 1000,
          sessionRemainingMs: session.expiresAt - Date.now(),
          expiresAt: session.expiresAt,
          signedPasskeyBlob,
          passkey: {
            id: credential.id,
            label,
            deviceType: credentialDeviceType,
            backedUp: credentialBackedUp,
            createdAt: nowIso,
          },
        });
        return;
      }

      res.status(200).json({
        registered: true,
        autoUnlocked: false,
        signedPasskeyBlob,
        passkey: {
          id: credential.id,
          label,
          deviceType: credentialDeviceType,
          backedUp: credentialBackedUp,
          createdAt: nowIso,
        },
      });
    } catch (err) {
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'passkey:register',
        action: 'passkey_register_failed',
        targetType: 'passkey',
        targetId: mod.uid,
        result: 'failed',
        summary: `Passkey registration failed: ${err instanceof Error ? err.message : 'verification error'}`,
      });
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Passkey registration verification failed.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // 3. WebAuthn Passkey Authentication (Unlock Console & Fresh Step-Up)
  // ---------------------------------------------------------------------------
  router.post('/passkey/auth/options', async (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    if (req.body?.passkeyBlobs !== undefined) {
      modStore.importPasskeyBlobs(mod.uid, req.body.passkeyBlobs);
    }
    const passkeys = modStore.getPasskeysForUser(mod.uid);
    if (passkeys.length === 0) {
      res.status(400).json({
        error: 'No passkey is registered for this account yet. Set up a passkey first.',
        code: 'NO_PASSKEY',
      });
      return;
    }

    const purpose = req.body?.purpose === 'step_up' ? 'step_up' : 'unlock';
    let stepUpAction: SensitiveActionId | undefined;
    let sessionHash: string | undefined;

    if (purpose === 'step_up') {
      const check = modStore.validateSession(extractModSessionToken(req), mod.uid, true);
      if (!check.ok) {
        res.status(401).json({ error: 'Active moderator session required.', code: check.code });
        return;
      }
      const rawAction = sanitizeText(req.body?.action, 60);
      if (!VALID_STEP_UP_ACTIONS.has(rawAction)) {
        res.status(400).json({ error: 'Invalid sensitive action identifier.' });
        return;
      }
      stepUpAction = rawAction as SensitiveActionId;
      sessionHash = check.session.tokenHash;
    }

    const { rpID } = resolveWebAuthnContext(req);
    try {
      const options = await generateAuthenticationOptions({
        rpID,
        userVerification: 'required',
        allowCredentials: passkeys.map((pk) => ({
          id: pk.id,
          transports: pk.transports as AuthenticatorTransport[],
        })),
        timeout: 90_000,
      });

      const challengeId = modStore.storeChallenge({
        challenge: options.challenge,
        uid: mod.uid,
        purpose,
        action: stepUpAction,
        sessionHash,
      });

      res.status(200).json({ challengeId, options, purpose, rpID });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not start passkey verification.',
      });
    }
  });

  router.post('/passkey/auth/verify', async (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    const challengeId = sanitizeText(req.body?.challengeId, 2048);
    const purpose = req.body?.purpose === 'step_up' ? 'step_up' : 'unlock';
    const response = req.body?.response as AuthenticationResponseJSON | undefined;

    if (!challengeId || !response || typeof response !== 'object' || typeof response.id !== 'string') {
      res.status(400).json({ error: 'Invalid passkey verification payload.' });
      return;
    }

    const pending = modStore.consumeChallenge(challengeId, mod.uid, purpose);
    if (!pending) {
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: purpose === 'step_up' ? 'passkey:step_up' : 'passkey:unlock',
        action: 'passkey_auth_failed',
        targetType: 'session',
        targetId: mod.uid,
        result: 'failed',
        summary: 'Passkey verification challenge was missing, expired, or already used.',
      });
      res.status(400).json({ error: 'Verification challenge expired. Please try again.' });
      return;
    }

    if (req.body?.passkeyBlobs !== undefined) {
      modStore.importPasskeyBlobs(mod.uid, req.body.passkeyBlobs);
    }
    const stored = modStore.getPasskeyById(mod.uid, response.id);
    if (!stored) {
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'passkey:unlock',
        action: 'passkey_auth_failed',
        targetType: 'passkey',
        targetId: response.id.slice(0, 16),
        result: 'denied',
        summary: 'Presented passkey does not belong to this moderator account.',
      });
      res.status(403).json({ error: 'Passkey is not registered to your account.' });
      return;
    }

    const { rpID, expectedOrigin } = resolveWebAuthnContext(req);
    try {
      const verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: pending.challenge,
        expectedOrigin,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: stored.id,
          publicKey: new Uint8Array(Buffer.from(stored.publicKeyBase64, 'base64')),
          counter: stored.counter,
          transports: stored.transports as AuthenticatorTransport[],
        },
      });

      if (!verification.verified) {
        modStore.appendAudit({
          actorUid: mod.uid,
          actorLabel: mod.displayLabel,
          actorEmail: mod.email,
          actorRole: mod.role,
          permissionUsed: purpose === 'step_up' ? 'passkey:step_up' : 'passkey:unlock',
          action: 'passkey_auth_failed',
          targetType: 'passkey',
          targetId: stored.id.slice(0, 16),
          result: 'failed',
          summary: 'WebAuthn signature verification failed.',
        });
        res.status(401).json({ error: 'Passkey verification failed.' });
        return;
      }

      const updatedPasskey = modStore.updatePasskeyUsage(
        stored.id,
        verification.authenticationInfo.newCounter,
      );
      const signedPasskeyBlob = updatedPasskey ? modStore.signPasskeyBlob(updatedPasskey) : undefined;

      if (purpose === 'step_up') {
        if (!pending.sessionHash || !pending.action) {
          res.status(400).json({ error: 'Invalid step-up challenge context.' });
          return;
        }
        const { ticket, expiresAt } = modStore.issueStepUpTicket(
          pending.sessionHash,
          mod.uid,
          pending.action,
        );
        modStore.appendAudit({
          actorUid: mod.uid,
          actorLabel: mod.displayLabel,
          actorEmail: mod.email,
          actorRole: mod.role,
          permissionUsed: `step_up:${pending.action}`,
          action: 'passkey_step_up_verified',
          targetType: 'passkey',
          targetId: stored.id.slice(0, 16),
          result: 'success',
          summary: `Completed fresh passkey verification for "${SENSITIVE_ACTION_LABELS[pending.action]}".`,
        });
        res.status(200).json({
          verified: true,
          stepUpTicket: ticket,
          expiresAt,
          action: pending.action,
          signedPasskeyBlob,
        });
        return;
      }

      const { token, session } = modStore.createSession(mod);
      const cfg = modStore.getConfig();
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'session:unlock',
        action: 'session_unlocked',
        targetType: 'session',
        targetId: session.tokenHash.slice(0, 12),
        result: 'success',
        summary: `Unlocked Moderator Control Centre via passkey "${stored.label}".`,
      });

      res.status(200).json({
        verified: true,
        sessionToken: token,
        role: mod.role,
        permissions: ROLE_DEFINITIONS[mod.role].permissions,
        idleTimeoutMs: cfg.inactivityTimeoutSeconds * 1000,
        idleRemainingMs: cfg.inactivityTimeoutSeconds * 1000,
        sessionRemainingMs: session.expiresAt - Date.now(),
        expiresAt: session.expiresAt,
        signedPasskeyBlob,
      });
    } catch (err) {
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: purpose === 'step_up' ? 'passkey:step_up' : 'passkey:unlock',
        action: 'passkey_auth_failed',
        targetType: 'passkey',
        targetId: stored.id.slice(0, 16),
        result: 'failed',
        summary: `Passkey assertion rejected: ${err instanceof Error ? err.message : 'unknown error'}`,
      });
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Passkey verification failed.',
      });
    }
  });

  // Manual lock allowed even if session is nearly expired
  router.post('/session/lock', (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    const raw = extractModSessionToken(req);
    const removed = modStore.destroySession(raw);
    if (removed) {
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'session:lock',
        action: 'session_locked_manual',
        targetType: 'session',
        targetId: removed.tokenHash.slice(0, 12),
        result: 'success',
        summary: 'Moderator manually locked their console session.',
      });
    }
    res.status(200).json({ locked: true });
  });

  // ---------------------------------------------------------------------------
  // ALL ROUTES BELOW REQUIRE AN ACTIVE, NON-EXPIRED PASSKEY SESSION
  // ---------------------------------------------------------------------------
  router.use(requireActiveModSession);

  router.post('/session/ping', (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    const cfg = modStore.getConfig();
    res.status(200).json({
      active: true,
      role: mod.role,
      permissions: ROLE_DEFINITIONS[mod.role].permissions,
      idleTimeoutMs: cfg.inactivityTimeoutSeconds * 1000,
      idleRemainingMs: req.idleRemainingMs ?? cfg.inactivityTimeoutSeconds * 1000,
      sessionRemainingMs: req.sessionRemainingMs ?? 0,
    });
  });

  router.get('/passkeys', (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    res.status(200).json({ passkeys: modStore.listPasskeySummaries(mod.uid) });
  });

  router.delete('/passkeys/:id', (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    const passkeyId = sanitizeText(req.params.id, 256);
    if (req.body?.passkeyBlobs !== undefined) {
      modStore.importPasskeyBlobs(mod.uid, req.body.passkeyBlobs);
    }
    const list = modStore.getPasskeysForUser(mod.uid);
    if (list.length <= 1) {
      res.status(400).json({
        error: 'You must keep at least one registered passkey on your moderator account.',
      });
      return;
    }

    const deleted = modStore.deletePasskey(mod.uid, passkeyId);
    if (!deleted) {
      res.status(404).json({ error: 'Passkey not found.' });
      return;
    }
    modStore.appendAudit({
      actorUid: mod.uid,
      actorLabel: mod.displayLabel,
      actorEmail: mod.email,
      actorRole: mod.role,
      permissionUsed: 'passkey:delete',
      action: 'passkey_removed',
      targetType: 'passkey',
      targetId: passkeyId.slice(0, 16),
      result: 'success',
      summary: 'Removed a backup WebAuthn passkey from own moderator account.',
    });
    res.status(200).json({ removed: true, passkeys: modStore.listPasskeySummaries(mod.uid) });
  });

  // ---------------------------------------------------------------------------
  // 4. Overview & Security Configuration
  // ---------------------------------------------------------------------------
  router.get('/overview', async (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    const cfg = modStore.getConfig();
    const moderators = modStore.listModeratorViews(hasModPermission(mod.role, 'audit:view_emails'));
    const activeMods = moderators.filter((m) => m.status === 'active').length;
    const auditMeta = hasModPermission(mod.role, 'audit:view')
      ? modStore.queryAuditLogs({ includeEmails: false, limit: 1 })
      : null;

    let openReportsCount = 0;
    let escalatedReportsCount = 0;
    for (const mr of modStore.listManualReports()) {
      if (mr.status === 'open') openReportsCount++;
      if (mr.status === 'escalated') escalatedReportsCount++;
    }
    const adminDb = await getAdminFirestore();
    if (adminDb) {
      try {
        const snap = await adminDb.collection('reports').orderBy('createdAt', 'desc').limit(100).get();
        for (const d of snap.docs) {
          const overlay = modStore.getReportOverlay(d.id);
          const status = overlay?.status ?? 'open';
          if (status === 'open') openReportsCount++;
          if (status === 'escalated') escalatedReportsCount++;
        }
      } catch {
        // Keep manual report counts if Firestore query fails
      }
    }

    res.status(200).json({
      me: {
        uid: mod.uid,
        email: mod.email,
        displayLabel: mod.displayLabel,
        role: mod.role,
        roleDefinition: ROLE_DEFINITIONS[mod.role],
        isBootstrapOwner: mod.isBootstrapOwner,
        customClaimsSynced: mod.customClaimsSynced,
        passkeyCount: modStore.getPasskeysForUser(mod.uid).length,
      },
      stats: {
        activeModerators: activeMods,
        activeSessions: modStore.getActiveSessionCount(),
        openReports: openReportsCount,
        escalatedReports: escalatedReportsCount,
        totalSanctions: modStore.listSanctions().filter((s) => s.active).length,
        auditCount: auditMeta?.total ?? null,
        auditChainValid: auditMeta?.chainValid ?? null,
      },
      config: {
        ...cfg,
        firebaseAdminConfigured: isFirebaseAdminConfigured(),
        firebaseProjectId: FIREBASE_PROJECT_ID,
        ownerEmailConfigured: BOOTSTRAP_OWNER_EMAIL,
      },
      session: {
        idleTimeoutMs: cfg.inactivityTimeoutSeconds * 1000,
        idleRemainingMs: req.idleRemainingMs ?? cfg.inactivityTimeoutSeconds * 1000,
        sessionRemainingMs: req.sessionRemainingMs ?? 0,
      },
    });
  });

  router.patch(
    '/config',
    requirePermission('config:manage'),
    (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const inactivity =
        typeof req.body?.inactivityTimeoutSeconds === 'number'
          ? req.body.inactivityTimeoutSeconds
          : undefined;
      const maxDuration =
        typeof req.body?.maxSessionDurationMinutes === 'number'
          ? req.body.maxSessionDurationMinutes
          : undefined;
      const watchwords = Array.isArray(req.body?.watchwords)
        ? (req.body.watchwords as string[])
        : undefined;
      const slowModeSeconds =
        typeof req.body?.slowModeSeconds === 'number'
          ? req.body.slowModeSeconds
          : undefined;
      const modBannerMessage =
        typeof req.body?.modBannerMessage === 'string'
          ? req.body.modBannerMessage
          : undefined;

      const updated = modStore.updateConfig({
        inactivityTimeoutSeconds: inactivity,
        maxSessionDurationMinutes: maxDuration,
        watchwords,
        slowModeSeconds,
        modBannerMessage,
      });

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'config:manage',
        action: 'security_config_updated',
        targetType: 'config',
        targetId: 'session_policy',
        result: 'success',
        summary: `Updated policy: idle ${updated.inactivityTimeoutSeconds}s, max ${updated.maxSessionDurationMinutes}m, slow-mode ${updated.slowModeSeconds}s, ${updated.watchwords.length} watchword(s).`,
      });

      res.status(200).json({
        config: {
          ...updated,
          firebaseAdminConfigured: isFirebaseAdminConfigured(),
          firebaseProjectId: FIREBASE_PROJECT_ID,
          ownerEmailConfigured: BOOTSTRAP_OWNER_EMAIL,
        },
      });
    },
  );

  // ---------------------------------------------------------------------------
  // 5. Safety Reports Queue (Restricted to Authorized Moderators Only)
  // ---------------------------------------------------------------------------
  router.get(
    '/reports',
    requirePermission('reports:view'),
    async (_req: ModAuthedRequest, res: Response) => {
      const manualReports = modStore.listManualReports();
      const adminDb = await getAdminFirestore();
      if (!adminDb) {
        res.status(200).json({
          firebaseAdminConfigured: false,
          reports: manualReports,
        });
        return;
      }

      try {
        const snap = await adminDb.collection('reports').orderBy('createdAt', 'desc').limit(100).get();
        const firestoreReports: ModReportItem[] = snap.docs.map((d) => {
          const data = d.data();
          const createdTs = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString();
          const reporterRaw = String(data.reporterUid ?? data.reporterId ?? '');
          const base: ModReportItem = {
            id: d.id,
            source: 'firestore',
            targetType:
              data.targetType === 'comment' || data.targetType === 'user' ? data.targetType : 'post',
            targetId: String(data.targetId ?? ''),
            postId: String(data.postId ?? ''),
            targetAuthorUsername: String(data.targetAuthorUsername ?? 'unknown'),
            targetAuthorUid:
              typeof data.targetAuthorUid === 'string' ? data.targetAuthorUid : undefined,
            reporterUidMasked: maskUid(reporterRaw),
            reason: String(data.reason ?? 'other'),
            details: String(data.details ?? ''),
            excerpt: String(data.targetExcerpt ?? ''),
            status: 'open',
            createdAt: createdTs,
            updatedAt: createdTs,
            notes: [],
          };
          return modStore.applyReportOverlay(base);
        });

        // Deduplicate by report id (prefer richer intake/manual entry metadata merged with Firestore)
        const byId = new Map<string, ModReportItem>();
        for (const r of firestoreReports) {
          byId.set(r.id, r);
        }
        for (const r of manualReports) {
          const existing = byId.get(r.id);
          if (!existing) {
            byId.set(r.id, r);
          } else {
            byId.set(r.id, {
              ...existing,
              targetAuthorUsername:
                existing.targetAuthorUsername !== 'unknown'
                  ? existing.targetAuthorUsername
                  : r.targetAuthorUsername,
              excerpt: existing.excerpt || r.excerpt,
              details: existing.details || r.details,
            });
          }
        }

        const merged = Array.from(byId.values()).sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt),
        );

        res.status(200).json({
          firebaseAdminConfigured: true,
          reports: merged,
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Could not fetch reports from Firestore.',
        });
      }
    },
  );

  router.post(
    '/reports/manual',
    requirePermission('reports:note'),
    (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const rawType = sanitizeText(req.body?.targetType, 20);
      const targetType: 'post' | 'comment' | 'user' =
        rawType === 'post' || rawType === 'comment' ? rawType : 'user';
      const targetAuthorUsername = sanitizeText(req.body?.targetAuthorUsername, 40).replace(/^@/, '');
      const targetAuthorUid = sanitizeText(req.body?.targetAuthorUid, 128) || undefined;
      const reason = sanitizeText(req.body?.reason, 120);
      const details = sanitizeText(req.body?.details, 600);
      const excerpt = sanitizeText(req.body?.excerpt, 400);

      if (!targetAuthorUsername || !reason) {
        res.status(400).json({ error: 'Target username and reason are required.' });
        return;
      }

      const report = modStore.addManualReport({
        targetType,
        targetAuthorUsername,
        targetAuthorUid,
        reason,
        details,
        excerpt,
        reporterUid: mod.uid,
      });

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'reports:note',
        action: 'manual_report_created',
        targetType: 'report',
        targetId: report.id,
        result: 'success',
        summary: `Opened internal safety ticket for @${targetAuthorUsername}: ${reason}`,
      });

      res.status(201).json({ report });
    },
  );

  router.post(
    '/reports/:id/note',
    requirePermission('reports:note'),
    (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const reportId = sanitizeText(req.params.id, 300);
      const text = sanitizeText(req.body?.text, 500);
      if (!reportId || text.length < 2) {
        res.status(400).json({ error: 'Please enter a moderator note (at least 2 characters).' });
        return;
      }

      const note = modStore.addReportNote(reportId, {
        authorUid: mod.uid,
        authorLabel: mod.displayLabel,
        authorRole: mod.role,
        text,
      });

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'reports:note',
        action: 'report_note_added',
        targetType: 'report',
        targetId: reportId,
        result: 'success',
        summary: `Added internal moderation note to report ${reportId}.`,
      });

      res.status(200).json({ note });
    },
  );

  router.post(
    '/reports/:id/escalate',
    requirePermission('reports:escalate'),
    (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const reportId = sanitizeText(req.params.id, 300);
      const rawTier = sanitizeText(req.body?.escalatedTo, 32);
      const reason = sanitizeText(req.body?.reason, 400);
      const escalatedTo =
        rawTier === 'owner' || rawTier === 'senior_moderator' ? rawTier : 'moderator';

      if (!reportId || reason.length < 3) {
        res.status(400).json({ error: 'Please provide an escalation reason.' });
        return;
      }

      const overlay = modStore.escalateReport(reportId, escalatedTo, {
        authorUid: mod.uid,
        authorLabel: mod.displayLabel,
        authorRole: mod.role,
        text: `Escalated to ${ROLE_DEFINITIONS[escalatedTo].label}: ${reason}`,
      });

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'reports:escalate',
        action: 'report_escalated',
        targetType: 'report',
        targetId: reportId,
        result: 'success',
        summary: `Escalated report to ${ROLE_DEFINITIONS[escalatedTo].label}.`,
        reason,
      });

      res.status(200).json({ overlay });
    },
  );

  router.post(
    '/reports/:id/resolve',
    requirePermission('reports:resolve'),
    (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const reportId = sanitizeText(req.params.id, 300);
      const status =
        req.body?.status === 'dismissed' ? 'dismissed' : 'resolved_action_taken';
      const summary = sanitizeText(req.body?.summary, 400);

      if (!reportId || summary.length < 3) {
        res.status(400).json({ error: 'Please provide a brief resolution summary.' });
        return;
      }

      const overlay = modStore.resolveReport(reportId, status, summary);

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'reports:resolve',
        action: status === 'dismissed' ? 'report_dismissed' : 'report_resolved',
        targetType: 'report',
        targetId: reportId,
        result: 'success',
        summary: `${status === 'dismissed' ? 'Dismissed' : 'Resolved'} report ${reportId}.`,
        reason: summary,
      });

      res.status(200).json({ overlay });
    },
  );

  // ---------------------------------------------------------------------------
  // 6. Content Removal & Account Sanctions (Strict Role Enforcement)
  // ---------------------------------------------------------------------------
  router.post(
    '/content/remove',
    requirePermission('content:remove'),
    async (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const targetType = req.body?.targetType === 'comment' ? 'comment' : 'post';
      const postId = sanitizeText(req.body?.postId, 128);
      const targetId = sanitizeText(req.body?.targetId, 128);
      const reportId = sanitizeText(req.body?.reportId, 300);
      const reason = sanitizeText(req.body?.reason, 400);

      if (!VALID_ID_RE.test(postId) || !VALID_ID_RE.test(targetId) || reason.length < 3) {
        res.status(400).json({ error: 'Valid content ID and reason are required.' });
        return;
      }

      const adminDb = await getAdminFirestore();
      if (!adminDb) {
        res.status(503).json({
          error:
            'Firebase Admin SDK is not configured. Add FIREBASE_SERVICE_ACCOUNT_JSON on the server to delete live Firestore content.',
          code: 'ADMIN_SDK_REQUIRED',
        });
        return;
      }

      try {
        if (targetType === 'comment') {
          await adminDb.collection('posts').doc(postId).collection('comments').doc(targetId).delete();
        } else {
          await adminDb.collection('posts').doc(postId).delete();
        }
        if (reportId) {
          modStore.resolveReport(reportId, 'resolved_action_taken', `Removed ${targetType}: ${reason}`, true);
        }
        modStore.appendAudit({
          actorUid: mod.uid,
          actorLabel: mod.displayLabel,
          actorEmail: mod.email,
          actorRole: mod.role,
          permissionUsed: 'content:remove',
          action: targetType === 'comment' ? 'comment_removed' : 'post_removed',
          targetType,
          targetId,
          result: 'success',
          summary: `Removed ${targetType} ${targetId} from Firestore.`,
          reason,
        });
        res.status(200).json({ removed: true });
      } catch (err) {
        modStore.appendAudit({
          actorUid: mod.uid,
          actorLabel: mod.displayLabel,
          actorEmail: mod.email,
          actorRole: mod.role,
          permissionUsed: 'content:remove',
          action: 'content_remove_failed',
          targetType,
          targetId,
          result: 'failed',
          summary: err instanceof Error ? err.message : 'Failed to remove content.',
          reason,
        });
        res.status(500).json({ error: 'Could not remove content right now.' });
      }
    },
  );

  router.get(
    '/sanctions',
    requirePermission('reports:view'),
    (_req: ModAuthedRequest, res: Response) => {
      res.status(200).json({ sanctions: modStore.listSanctions() });
    },
  );

  router.post('/accounts/sanction', async (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    const rawType = req.body?.type;
    const type =
      rawType === 'permanent_ban' || rawType === 'suspension' ? rawType : 'warning';
    const targetUsername = sanitizeText(req.body?.targetUsername, 40).replace(/^@+/, '');
    const targetUid = sanitizeText(req.body?.targetUid, 128) || `user_${targetUsername.toLowerCase()}`;
    const reason = sanitizeText(req.body?.reason, 400);
    const durationHours =
      type === 'suspension' && typeof req.body?.durationHours === 'number'
        ? Math.min(24 * 30, Math.max(1, Math.floor(req.body.durationHours)))
        : undefined;

    if (!targetUsername || reason.length < 5) {
      res.status(400).json({ error: 'Target username and a clear reason (5+ characters) are required.' });
      return;
    }

    // Explicit permission check per sanction tier
    const neededPermission: ModeratorPermission =
      type === 'permanent_ban'
        ? 'accounts:ban_permanent'
        : type === 'suspension'
          ? 'accounts:suspend'
          : 'accounts:warn';

    if (!hasModPermission(mod.role, neededPermission)) {
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: neededPermission,
        action: `sanction_${type}_denied`,
        targetType: 'user',
        targetId: targetUsername,
        result: 'denied',
        summary: `${ROLE_DEFINITIONS[mod.role].label} attempted "${type}" on @${targetUsername} without permission.`,
        reason,
      });
      res.status(403).json({
        error:
          type === 'permanent_ban'
            ? 'Junior Moderators and Moderators cannot permanently ban accounts.'
            : `Your role does not permit issuing a ${type}.`,
        code: 'FORBIDDEN_PERMISSION',
      });
      return;
    }

    // Prevent sanctioning self or Owner
    const targetMod = modStore.getModeratorByUid(targetUid);
    if (targetUid === mod.uid) {
      res.status(403).json({ error: 'You cannot sanction your own account.' });
      return;
    }
    if (targetMod?.role === 'owner') {
      res.status(403).json({ error: 'The Owner account cannot be sanctioned.' });
      return;
    }

    // Permanent ban ALWAYS requires a fresh single-use passkey verification
    if (type === 'permanent_ban') {
      if (!verifyFreshStepUp(req, res, 'ban_permanent')) return;
    }

    const rawTargetUid = sanitizeText(req.body?.targetUid, 128);
    const matchedAccount =
      !rawTargetUid || rawTargetUid.startsWith('user_')
        ? modStore.findAccountByUsername(targetUsername)
        : null;
    const resolvedTargetUid =
      (rawTargetUid && !rawTargetUid.startsWith('user_') ? rawTargetUid : matchedAccount?.uid) ||
      rawTargetUid ||
      `user_${targetUsername.toLowerCase()}`;

    // If Admin SDK is configured and real UID is supplied for permanent ban, also disable account
    let authDisabled = false;
    if (
      type === 'permanent_ban' &&
      isFirebaseAdminConfigured() &&
      !resolvedTargetUid.startsWith('user_')
    ) {
      authDisabled = await disableFirebaseUser(resolvedTargetUid);
    }

    const sanction = modStore.addSanction({
      targetUid: resolvedTargetUid,
      targetUsername,
      type,
      reason,
      durationHours,
      issuedByUid: mod.uid,
      issuedByRole: mod.role,
    });

    modStore.appendAudit({
      actorUid: mod.uid,
      actorLabel: mod.displayLabel,
      actorEmail: mod.email,
      actorRole: mod.role,
      permissionUsed: neededPermission,
      action: `account_${type}`,
      targetType: 'user',
      targetId: `@${targetUsername}`,
      result: 'success',
      summary: `Issued ${type.replace('_', ' ')} to @${targetUsername}${durationHours ? ` (${durationHours}h)` : ''}${authDisabled ? ' (Firebase Auth disabled)' : ''}.`,
      reason,
    });

    if (resolvedTargetUid && !resolvedTargetUid.startsWith('user_')) {
      const actionLabel =
        type === 'warning'
          ? 'Account warning issued'
          : type === 'suspension'
            ? `Account suspended${durationHours ? ` (${durationHours}h)` : ''}`
            : type === 'permanent_ban'
              ? 'Account permanently banned'
              : 'Account moderation update';
      notificationStore.create({
        recipientId: resolvedTargetUid,
        actorId: 'system',
        type: 'moderation_sanction',
        title: actionLabel,
        message: `${actionLabel}: ${reason}`,
        targetType: 'settings',
        targetId: sanction.id,
        targetUrl: '/app',
        idempotencyKey: `sanction:${sanction.id}`,
      });
    }

    // Progressive enforcement: 3 unlifted warnings -> automatic temporary suspension
    let autoEscalatedSuspension: AccountSanctionItem | null = null;
    let enforcementAfter = modStore.getUserEnforcementStatus(resolvedTargetUid, targetUsername);

    if (
      type === 'warning' &&
      !enforcementAfter.activeBan &&
      !enforcementAfter.activeSuspension &&
      enforcementAfter.activeWarningsCount >= WARNINGS_FOR_AUTO_SUSPENSION &&
      enforcementAfter.activeWarningsCount % WARNINGS_FOR_AUTO_SUSPENSION === 0
    ) {
      const priorSuspensions = enforcementAfter.totalSuspensionsCount;
      const autoHours = priorSuspensions === 0 ? 24 : priorSuspensions === 1 ? 72 : 168;
      const autoReason = `Automatic ${autoHours}h suspension after reaching ${enforcementAfter.activeWarningsCount} unlifted warnings (latest: "${reason}").`;

      autoEscalatedSuspension = modStore.addSanction({
        targetUid: resolvedTargetUid,
        targetUsername,
        type: 'suspension',
        reason: autoReason,
        durationHours: autoHours,
        issuedByUid: mod.uid,
        issuedByRole: mod.role,
        autoEscalated: true,
        escalationNote: `Auto-triggered at ${enforcementAfter.activeWarningsCount} unlifted warnings`,
      });

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'accounts:warn',
        action: 'account_auto_suspension',
        targetType: 'user',
        targetId: `@${targetUsername}`,
        result: 'success',
        summary: `Automatic ${autoHours}h suspension triggered for @${targetUsername} (${enforcementAfter.activeWarningsCount} unlifted warnings).`,
        reason: autoReason,
      });

      if (resolvedTargetUid && !resolvedTargetUid.startsWith('user_')) {
        notificationStore.create({
          recipientId: resolvedTargetUid,
          actorId: 'system',
          type: 'moderation_sanction',
          title: `Automatic suspension (${autoHours}h)`,
          message: autoReason,
          targetType: 'settings',
          targetId: autoEscalatedSuspension.id,
          targetUrl: '/app',
          idempotencyKey: `sanction:${autoEscalatedSuspension.id}`,
        });
      }

      enforcementAfter = modStore.getUserEnforcementStatus(resolvedTargetUid, targetUsername);
    }

    const banRecommended =
      !enforcementAfter.activeBan &&
      enforcementAfter.totalSuspensionsCount >= SUSPENSIONS_FOR_BAN_REVIEW;

    res.status(200).json({
      sanction,
      authDisabled,
      autoEscalatedSuspension,
      activeWarningsCount: enforcementAfter.activeWarningsCount,
      totalSuspensionsCount: enforcementAfter.totalSuspensionsCount,
      banRecommended,
    });
  });

  // ---------------------------------------------------------------------------
  // 7. Moderator Team & Role Management (Strictly Hierarchical + Step-Up)
  // ---------------------------------------------------------------------------
  router.get(
    '/moderators',
    requirePermission('moderators:view'),
    (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const canSeeEmails = hasModPermission(mod.role, 'audit:view_emails');
      res.status(200).json({
        moderators: modStore.listModeratorViews(canSeeEmails),
        canSeeEmails,
      });
    },
  );

  router.post('/moderators/assign', async (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const displayLabel = sanitizeText(req.body?.displayLabel, 40);
    const rawRole = req.body?.role;
    const reason = sanitizeText(req.body?.reason, 300);

    if (!VALID_EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Please enter a valid account email address.' });
      return;
    }
    if (!isValidModeratorRole(rawRole)) {
      res.status(400).json({ error: 'Invalid moderator role selected.' });
      return;
    }

    const existing = modStore.getModeratorByEmail(email);
    const targetUid = existing?.uid ?? '';
    const isSelfEmail = email === mod.email.toLowerCase();

    const hierarchyCheck = canActorManageTargetRole({
      actorRole: mod.role,
      actorUid: mod.uid,
      targetUid: isSelfEmail ? mod.uid : targetUid,
      currentTargetRole: existing && existing.status === 'active' ? existing.role : null,
      nextTargetRole: rawRole as ModeratorRole,
    });

    if (!hierarchyCheck.allowed) {
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'moderators:manage',
        action: 'role_change_denied',
        targetType: 'moderator',
        targetId: email,
        result: 'denied',
        summary: hierarchyCheck.reason || 'Blocked unauthorized role change.',
        reason,
      });
      res.status(403).json({ error: hierarchyCheck.reason, code: 'ROLE_HIERARCHY_DENIED' });
      return;
    }

    // Role assignment & updates rely on the already passkey-verified session + strict RBAC hierarchy.
    // Revocation (role_revoke) remains high-risk and requires a fresh passkey check.
    const fbLookup = await lookupFirebaseUidByEmail(email);
    const resolvedUid = fbLookup?.uid ?? (existing && !existing.uid.startsWith('pending_') ? existing.uid : null);
    const claimsSynced = resolvedUid
      ? await syncFirebaseModCustomClaim(resolvedUid, rawRole)
      : false;

    const { record, previousRole, isNew } = modStore.upsertModerator({
      uid: resolvedUid,
      email,
      displayLabel: displayLabel || fbLookup?.displayName || undefined,
      role: rawRole,
      assignedByUid: mod.uid,
      customClaimsSynced: claimsSynced,
    });

    modStore.appendAudit({
      actorUid: mod.uid,
      actorLabel: mod.displayLabel,
      actorEmail: mod.email,
      actorRole: mod.role,
      permissionUsed:
        mod.role === 'owner' ? 'moderators:manage_all' : 'moderators:manage_junior_mod',
      action: isNew ? 'moderator_role_assigned' : 'moderator_role_changed',
      targetType: 'moderator',
      targetId: record.uid,
      result: 'success',
      summary: previousRole
        ? `Changed ${record.displayLabel}'s role from ${ROLE_DEFINITIONS[previousRole].label} to ${ROLE_DEFINITIONS[rawRole].label}${claimsSynced ? ' (custom claims synced)' : ''}.`
        : `Assigned ${ROLE_DEFINITIONS[rawRole].label} role to ${record.displayLabel}${claimsSynced ? ' (custom claims synced)' : ''}.`,
      reason,
    });

    res.status(200).json({
      moderators: modStore.listModeratorViews(hasModPermission(mod.role, 'audit:view_emails')),
      customClaimsSynced: claimsSynced,
    });
  });

  router.post('/moderators/:uid/revoke', async (req: ModAuthedRequest, res: Response) => {
    const mod = req.moderator!;
    const targetUid = sanitizeText(req.params.uid, 128);
    const reason = sanitizeText(req.body?.reason, 300);

    const target = modStore.getModeratorByUid(targetUid);
    if (!target) {
      res.status(404).json({ error: 'Moderator record not found.' });
      return;
    }

    const hierarchyCheck = canActorManageTargetRole({
      actorRole: mod.role,
      actorUid: mod.uid,
      targetUid: target.uid,
      currentTargetRole: target.status === 'active' ? target.role : null,
      nextTargetRole: null,
    });

    if (!hierarchyCheck.allowed || target.isBootstrapOwner) {
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'moderators:revoke',
        action: 'moderator_revoke_denied',
        targetType: 'moderator',
        targetId: targetUid,
        result: 'denied',
        summary: hierarchyCheck.reason || 'Owner access cannot be revoked.',
        reason,
      });
      res.status(403).json({
        error: target.isBootstrapOwner
          ? 'The bootstrap Owner account cannot be revoked.'
          : hierarchyCheck.reason,
      });
      return;
    }

    if (!verifyFreshStepUp(req, res, 'role_revoke')) return;

    const claimsCleared = !target.uid.startsWith('pending_')
      ? await syncFirebaseModCustomClaim(target.uid, null)
      : false;

    const { terminatedSessions } = modStore.revokeModerator(target.uid, mod.uid, claimsCleared);

    modStore.appendAudit({
      actorUid: mod.uid,
      actorLabel: mod.displayLabel,
      actorEmail: mod.email,
      actorRole: mod.role,
      permissionUsed:
        mod.role === 'owner' ? 'moderators:manage_all' : 'moderators:manage_junior_mod',
      action: 'moderator_access_revoked',
      targetType: 'moderator',
      targetId: target.uid,
      result: 'success',
      summary: `Immediately revoked ${ROLE_DEFINITIONS[target.role].label} access for ${target.displayLabel}. Terminated ${terminatedSessions} active session(s).`,
      reason: reason || 'Immediate revocation triggered.',
    });

    res.status(200).json({
      revoked: true,
      terminatedSessions,
      moderators: modStore.listModeratorViews(hasModPermission(mod.role, 'audit:view_emails')),
    });
  });

  router.post(
    '/moderators/emergency-revoke-all',
    requirePermission('moderators:emergency_revoke'),
    (req: ModAuthedRequest, res: Response) => {
      if (!verifyFreshStepUp(req, res, 'emergency_revoke_all')) return;
      const mod = req.moderator!;
      const reason = sanitizeText(req.body?.reason, 300) || 'Owner triggered emergency session lockdown.';
      const terminated = modStore.terminateAllOtherSessions(mod.uid);

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'moderators:emergency_revoke',
        action: 'emergency_revoke_all_sessions',
        targetType: 'session',
        targetId: 'all_other_moderators',
        result: 'success',
        summary: `Owner terminated ${terminated} active moderator session(s) immediately.`,
        reason,
      });

      res.status(200).json({ terminated });
    },
  );

  // ---------------------------------------------------------------------------
  // 8. Immutable Audit Log (Read-Only — NO edit or delete endpoints exist)
  // ---------------------------------------------------------------------------
  router.get(
    '/audit',
    requirePermission('audit:view'),
    (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const rawResult = sanitizeText(req.query.result, 20);
      const resultFilter: AuditActionResult | undefined =
        rawResult === 'success' || rawResult === 'denied' || rawResult === 'failed'
          ? rawResult
          : undefined;
      const actionFilter = sanitizeText(req.query.q, 80);
      const rawLimit = Number(req.query.limit ?? 100);
      const limit = Number.isFinite(rawLimit) ? rawLimit : 100;

      const data = modStore.queryAuditLogs({
        includeEmails: hasModPermission(mod.role, 'audit:view_emails'),
        limit,
        result: resultFilter,
        actionFilter,
      });

      res.status(200).json(data);
    },
  );

  // ---------------------------------------------------------------------------
  // 9. Sanction Lifting, User Directory, Watchlist & Active Sessions
  // ---------------------------------------------------------------------------
  router.post(
    '/sanctions/:id/lift',
    requirePermission('accounts:suspend'),
    async (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const sanctionId = sanitizeText(req.params.id, 128);
      const reason = sanitizeText(req.body?.reason, 300) || 'Lifted by moderator review.';

      const existing = modStore.listSanctions().find((s) => s.id === sanctionId);
      if (!existing) {
        res.status(404).json({ error: 'Sanction record not found.' });
        return;
      }
      if (existing.type === 'permanent_ban' && !hasModPermission(mod.role, 'accounts:ban_permanent')) {
        res.status(403).json({ error: 'Only Senior Moderators or Owner can lift permanent bans.' });
        return;
      }

      const lifted = modStore.liftSanction(sanctionId, mod.uid);
      if (!lifted) {
        res.status(400).json({ error: 'Sanction is already inactive or lifted.' });
        return;
      }

      let authReenabled = false;
      if (lifted.type === 'permanent_ban' && isFirebaseAdminConfigured()) {
        authReenabled = await enableFirebaseUser(lifted.targetUid);
      }

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed:
          lifted.type === 'permanent_ban' ? 'accounts:ban_permanent' : 'accounts:suspend',
        action: 'sanction_lifted',
        targetType: 'user',
        targetId: lifted.targetUid,
        result: 'success',
        summary: `Lifted ${lifted.type.replace('_', ' ')} for @${lifted.targetUsername}${
          authReenabled ? ' (Firebase Auth re-enabled)' : ''
        }.`,
        reason,
      });

      res.status(200).json({ sanction: lifted, authReenabled });
    },
  );

  router.get(
    '/users',
    requirePermission('reports:view'),
    async (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const includeEmails = hasModPermission(mod.role, 'audit:view_emails');
      const allSanctions = modStore.listSanctions();
      const allMods = modStore.listModeratorViews(true);
      const allAnnotations = modStore.listUserAnnotations();
      const adminDb = await getAdminFirestore();
      const adminConfigured = isFirebaseAdminConfigured();

      const byUid = new Map<string, ModUserDirectoryItem>();

      const getSanctionStats = (uid: string, username?: string) => {
        const cleanHandle = (username || '').toLowerCase();
        const matches = allSanctions.filter(
          (s) =>
            (uid && s.targetUid === uid) ||
            (cleanHandle && s.targetUsername.toLowerCase() === cleanHandle),
        );
        const active = matches.filter((s) => s.active);
        return {
          activeSanctionCount: active.length,
          totalSanctionCount: matches.length,
          latestSanctionType: active[0]?.type ?? matches[0]?.type ?? null,
        };
      };

      const modRoleByUid = new Map<string, ModeratorRole>();
      for (const m of allMods) {
        if (m.status === 'active') modRoleByUid.set(m.uid, m.role);
      }

      const annByUid = new Map(allAnnotations.map((a) => [a.uid, a]));

      if (adminConfigured) {
        const [authUsers, profileSnap] = await Promise.all([
          listFirebaseAuthUsers(250),
          adminDb
            ? adminDb.collection('profiles').limit(300).get().catch(() => null)
            : Promise.resolve(null),
        ]);

        const profilesByUid = new Map<string, Record<string, unknown>>();
        if (profileSnap) {
          for (const doc of profileSnap.docs) {
            profilesByUid.set(doc.id, doc.data() as Record<string, unknown>);
          }
        }

        for (const u of authUsers) {
          const p = profilesByUid.get(u.uid);
          const username =
            (typeof p?.username === 'string' && p.username) ||
            u.email.split('@')[0] ||
            u.uid.slice(0, 8);
          const displayName =
            (typeof p?.displayName === 'string' && p.displayName.trim()) ||
            u.displayName ||
            username;
          const ann = annByUid.get(u.uid);
          const st = getSanctionStats(u.uid, username);

          byUid.set(u.uid, {
            uid: u.uid,
            username,
            displayName,
            email: includeEmails ? u.email : undefined,
            emailMasked: u.email ? maskEmail(u.email) : undefined,
            emailVerified: u.emailVerified,
            disabled: u.disabled,
            avatarUrl: typeof p?.avatarUrl === 'string' ? p.avatarUrl : undefined,
            avatarColor: typeof p?.avatarColor === 'string' ? p.avatarColor : undefined,
            avatarPreset: typeof p?.avatarPreset === 'string' ? p.avatarPreset : undefined,
            bio: typeof p?.bio === 'string' ? p.bio : undefined,
            gradeLevel:
              typeof p?.publicGradeLevel === 'string' && p.publicGradeLevel
                ? p.publicGradeLevel
                : typeof p?.gradeLevel === 'string'
                  ? p.gradeLevel
                  : undefined,
            followerCount: typeof p?.followerCount === 'number' ? p.followerCount : undefined,
            followingCount: typeof p?.followingCount === 'number' ? p.followingCount : undefined,
            createdAt: u.createdAt,
            lastSignInAt: u.lastSignInAt,
            modRole: modRoleByUid.get(u.uid) ?? null,
            ...st,
            watchlisted: ann?.watchlisted ?? false,
            watchlistReason: ann?.watchlistReason,
            notes: ann?.notes ?? [],
            source: 'admin_sdk',
          });
        }
      }

      // Always include active/revoked moderators from modStore
      for (const m of allMods) {
        if (byUid.has(m.uid)) continue;
        const ann = annByUid.get(m.uid);
        const handle = m.displayLabel.replace(/^@/, '') || m.email.split('@')[0] || 'staff';
        const st = getSanctionStats(m.uid, handle);
        byUid.set(m.uid, {
          uid: m.uid,
          username: handle,
          displayName: m.displayLabel,
          email: includeEmails ? m.email : undefined,
          emailMasked: m.emailMasked,
          createdAt: m.assignedAt,
          modRole: m.status === 'active' ? m.role : null,
          ...st,
          watchlisted: ann?.watchlisted ?? false,
          watchlistReason: ann?.watchlistReason,
          notes: ann?.notes ?? [],
          source: 'mod_store',
        });
      }

      // Include sanctioned or annotated users not already present
      for (const s of allSanctions) {
        const key = s.targetUid || `handle_${s.targetUsername.toLowerCase()}`;
        if (byUid.has(key)) continue;
        const ann = annByUid.get(key);
        const st = getSanctionStats(key, s.targetUsername);
        byUid.set(key, {
          uid: key,
          username: s.targetUsername,
          displayName: `@${s.targetUsername}`,
          modRole: modRoleByUid.get(key) ?? null,
          ...st,
          watchlisted: ann?.watchlisted ?? false,
          watchlistReason: ann?.watchlistReason,
          notes: ann?.notes ?? [],
          source: 'mod_store',
        });
      }

      for (const ann of allAnnotations) {
        if (byUid.has(ann.uid)) continue;
        const handle = ann.username || ann.uid.slice(0, 10);
        const st = getSanctionStats(ann.uid, handle);
        byUid.set(ann.uid, {
          uid: ann.uid,
          username: handle,
          displayName: ann.username ? `@${ann.username}` : ann.uid,
          modRole: modRoleByUid.get(ann.uid) ?? null,
          ...st,
          watchlisted: ann.watchlisted,
          watchlistReason: ann.watchlistReason,
          notes: ann.notes,
          source: 'mod_store',
        });
      }

      // Include tracked signed-in accounts when not already present
      for (const acc of modStore.listSignedInAccounts()) {
        if (byUid.has(acc.uid)) continue;
        const ann = annByUid.get(acc.uid);
        const st = getSanctionStats(acc.uid, acc.username);
        byUid.set(acc.uid, {
          uid: acc.uid,
          username: acc.username,
          displayName: acc.displayName,
          email: includeEmails ? acc.email : undefined,
          emailMasked: acc.email ? maskEmail(acc.email) : undefined,
          emailVerified: acc.emailVerified,
          disabled: false,
          avatarUrl: acc.photoUrl,
          avatarColor: acc.avatarColor,
          avatarPreset: acc.avatarPreset,
          bio: acc.bio,
          gradeLevel: acc.gradeLevel,
          followerCount: acc.followerCount,
          followingCount: acc.followingCount,
          createdAt: acc.createdAt,
          lastSignInAt: acc.lastSignInAt ?? acc.lastSeenAt,
          modRole: modRoleByUid.get(acc.uid) ?? null,
          ...st,
          watchlisted: ann?.watchlisted ?? false,
          watchlistReason: ann?.watchlistReason,
          notes: ann?.notes ?? [],
          source: 'mod_store',
        });
      }

      res.status(200).json({
        firebaseAdminConfigured: adminConfigured,
        canSeeEmails: includeEmails,
        users: Array.from(byUid.values()),
        annotations: allAnnotations,
      });
    },
  );

  // Full Signed-In Accounts Registry (includes sign-in options/providers + full metadata)
  router.get(
    '/accounts',
    requirePermission('reports:view'),
    async (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const includeEmails = hasModPermission(mod.role, 'audit:view_emails');
      const allSanctions = modStore.listSanctions();
      const allMods = modStore.listModeratorViews(true);
      const allAnnotations = modStore.listUserAnnotations();
      const trackedAccounts = modStore.listSignedInAccounts();
      const adminDb = await getAdminFirestore();
      const adminConfigured = isFirebaseAdminConfigured();

      const modRoleByUid = new Map<string, ModeratorRole>();
      for (const m of allMods) {
        if (m.status === 'active') modRoleByUid.set(m.uid, m.role);
      }
      const annByUid = new Map(allAnnotations.map((a) => [a.uid, a]));
      const trackedByUid = new Map(trackedAccounts.map((a) => [a.uid, a]));

      const getSanctionStats = (uid: string, username?: string) => {
        const cleanHandle = (username || '').toLowerCase();
        const matches = allSanctions.filter(
          (s) =>
            (uid && s.targetUid === uid) ||
            (cleanHandle && s.targetUsername.toLowerCase() === cleanHandle),
        );
        const active = matches.filter((s) => s.active);
        return {
          activeSanctionCount: active.length,
          totalSanctionCount: matches.length,
          latestSanctionType: active[0]?.type ?? matches[0]?.type ?? null,
        };
      };

      const sanitizeProviderDetails = (
        list: AccountProviderDetail[],
      ): AccountProviderDetail[] =>
        list.map((p) => ({
          providerId: p.providerId,
          email: includeEmails ? p.email : p.email ? maskEmail(p.email) : undefined,
          displayName: p.displayName,
          photoUrl: p.photoUrl,
        }));

      const byUid = new Map<string, ModSignedInAccount>();

      if (adminConfigured) {
        const [authUsers, profileSnap] = await Promise.all([
          listFirebaseAuthUsers(500),
          adminDb
            ? adminDb.collection('profiles').limit(500).get().catch(() => null)
            : Promise.resolve(null),
        ]);

        const profilesByUid = new Map<string, Record<string, unknown>>();
        if (profileSnap) {
          for (const doc of profileSnap.docs) {
            profilesByUid.set(doc.id, doc.data() as Record<string, unknown>);
          }
        }

        for (const u of authUsers) {
          const p = profilesByUid.get(u.uid);
          const tracked = trackedByUid.get(u.uid);
          const ann = annByUid.get(u.uid);
          const username =
            (typeof p?.username === 'string' && p.username) ||
            tracked?.username ||
            u.email.split('@')[0] ||
            u.uid.slice(0, 8);
          const displayName =
            (typeof p?.displayName === 'string' && p.displayName.trim()) ||
            tracked?.displayName ||
            u.displayName ||
            username;
          const st = getSanctionStats(u.uid, username);

          const adminProviders = u.providerData.map((pd) => pd.providerId);
          const primaryProvider =
            tracked?.signInProvider || adminProviders[0] || 'password';
          const linkedProviders = Array.from(
            new Set([primaryProvider, ...adminProviders, ...(tracked?.linkedProviders ?? [])]),
          );
          const mergedProviderDetails =
            u.providerData.length > 0
              ? u.providerData
              : tracked?.providerDetails ?? [{ providerId: primaryProvider, email: u.email }];

          byUid.set(u.uid, {
            uid: u.uid,
            email: includeEmails ? u.email : undefined,
            emailMasked: u.email ? maskEmail(u.email) : '—',
            emailVerified: u.emailVerified,
            displayName,
            username,
            photoUrl:
              (typeof p?.avatarUrl === 'string' && p.avatarUrl) ||
              tracked?.photoUrl ||
              u.photoUrl,
            avatarColor:
              (typeof p?.avatarColor === 'string' ? p.avatarColor : undefined) ??
              tracked?.avatarColor,
            avatarPreset:
              (typeof p?.avatarPreset === 'string' ? p.avatarPreset : undefined) ??
              tracked?.avatarPreset,
            phoneNumber: includeEmails ? u.phoneNumber : u.phoneNumber ? '•••-••••' : undefined,
            disabled: u.disabled,
            signInProvider: primaryProvider,
            linkedProviders,
            providerDetails: sanitizeProviderDetails(mergedProviderDetails),
            authTime: tracked?.authTime,
            createdAt: u.createdAt ?? tracked?.createdAt,
            lastSignInAt: u.lastSignInAt ?? tracked?.lastSignInAt,
            firstSeenAt: tracked?.firstSeenAt,
            lastSeenAt: tracked?.lastSeenAt ?? u.lastSignInAt,
            lastRefreshAt: u.lastRefreshAt,
            tokensValidAfterAt: u.tokensValidAfterAt,
            signInCount: tracked?.signInCount ?? (u.lastSignInAt ? 1 : 0),
            onboardingCompleted: tracked?.onboardingCompleted ?? Boolean(p),
            gradeLevel:
              (typeof p?.publicGradeLevel === 'string' && p.publicGradeLevel) ||
              (typeof p?.gradeLevel === 'string' && p.gradeLevel) ||
              tracked?.gradeLevel,
            bio: (typeof p?.bio === 'string' ? p.bio : undefined) ?? tracked?.bio,
            followerCount:
              typeof p?.followerCount === 'number' ? p.followerCount : tracked?.followerCount,
            followingCount:
              typeof p?.followingCount === 'number' ? p.followingCount : tracked?.followingCount,
            timezone: tracked?.timezone,
            locale: tracked?.locale,
            userAgentSummary: tracked?.userAgentSummary,
            ipMasked: includeEmails ? tracked?.ipMasked : undefined,
            customClaims: u.customClaims,
            modRole: modRoleByUid.get(u.uid) ?? null,
            ...st,
            watchlisted: ann?.watchlisted ?? false,
            watchlistReason: ann?.watchlistReason,
            source: tracked ? 'both' : 'firebase_admin',
          });
        }
      }

      // Add live-tracked signed-in accounts (works even without FIREBASE_SERVICE_ACCOUNT_JSON)
      for (const acc of trackedAccounts) {
        if (byUid.has(acc.uid)) continue;
        const ann = annByUid.get(acc.uid);
        const st = getSanctionStats(acc.uid, acc.username);
        byUid.set(acc.uid, {
          uid: acc.uid,
          email: includeEmails ? acc.email : undefined,
          emailMasked: acc.email ? maskEmail(acc.email) : '—',
          emailVerified: acc.emailVerified,
          displayName: acc.displayName,
          username: acc.username,
          photoUrl: acc.photoUrl,
          avatarColor: acc.avatarColor,
          avatarPreset: acc.avatarPreset,
          phoneNumber: includeEmails ? acc.phoneNumber : acc.phoneNumber ? '•••-••••' : undefined,
          disabled: false,
          signInProvider: acc.signInProvider,
          linkedProviders: acc.linkedProviders,
          providerDetails: sanitizeProviderDetails(acc.providerDetails),
          authTime: acc.authTime,
          createdAt: acc.createdAt,
          lastSignInAt: acc.lastSignInAt,
          firstSeenAt: acc.firstSeenAt,
          lastSeenAt: acc.lastSeenAt,
          signInCount: acc.signInCount,
          onboardingCompleted: acc.onboardingCompleted,
          gradeLevel: acc.gradeLevel,
          bio: acc.bio,
          followerCount: acc.followerCount,
          followingCount: acc.followingCount,
          timezone: acc.timezone,
          locale: acc.locale,
          userAgentSummary: acc.userAgentSummary,
          ipMasked: includeEmails ? acc.ipMasked : undefined,
          modRole: modRoleByUid.get(acc.uid) ?? null,
          ...st,
          watchlisted: ann?.watchlisted ?? false,
          watchlistReason: ann?.watchlistReason,
          source: 'live_session',
        });
      }

      // Ensure moderator accounts not yet seen in check-in also appear (deduped by UID and email)
      const seenEmails = new Set<string>();
      for (const acc of trackedAccounts) {
        if (acc.email) seenEmails.add(acc.email.trim().toLowerCase());
      }
      for (const entry of byUid.values()) {
        if (entry.email) seenEmails.add(entry.email.trim().toLowerCase());
      }
      for (const m of allMods) {
        const normEmail = (m.email || '').trim().toLowerCase();
        if (byUid.has(m.uid) || (normEmail && seenEmails.has(normEmail))) {
          // Ensure modRole is reflected on matching account if linked by email
          if (m.status === 'active' && normEmail) {
            for (const entry of byUid.values()) {
              const trackedMatch = trackedByUid.get(entry.uid)?.email?.trim().toLowerCase();
              if ((entry.email?.toLowerCase() === normEmail || trackedMatch === normEmail) && !entry.modRole) {
                entry.modRole = m.role;
              }
            }
          }
          continue;
        }
        if (normEmail) seenEmails.add(normEmail);
        const ann = annByUid.get(m.uid);
        const handle = m.displayLabel.replace(/^@/, '') || m.email.split('@')[0] || 'staff';
        const st = getSanctionStats(m.uid, handle);
        byUid.set(m.uid, {
          uid: m.uid,
          email: includeEmails ? m.email : undefined,
          emailMasked: m.emailMasked,
          emailVerified: true,
          displayName: m.displayLabel,
          username: handle,
          disabled: m.status === 'revoked',
          signInProvider: 'password',
          linkedProviders: ['password'],
          providerDetails: sanitizeProviderDetails([{ providerId: 'password', email: m.email }]),
          createdAt: m.assignedAt,
          lastSeenAt: m.updatedAt,
          signInCount: 0,
          modRole: m.status === 'active' ? m.role : null,
          ...st,
          watchlisted: ann?.watchlisted ?? false,
          watchlistReason: ann?.watchlistReason,
          source: 'mod_store',
        });
      }

      const accounts = Array.from(byUid.values()).sort((a, b) => {
        const aTime = a.lastSeenAt || a.lastSignInAt || a.createdAt || '';
        const bTime = b.lastSeenAt || b.lastSignInAt || b.createdAt || '';
        return bTime.localeCompare(aTime);
      });

      const dayAgoMs = Date.now() - 24 * 60 * 60 * 1000;
      const byProvider: Record<string, number> = {};
      let verified = 0;
      let activeLast24h = 0;
      let disabled = 0;
      let sanctioned = 0;
      let staff = 0;

      for (const a of accounts) {
        if (a.emailVerified) verified++;
        if (a.disabled) disabled++;
        if (a.activeSanctionCount > 0) sanctioned++;
        if (a.modRole) staff++;
        const seenStr = a.lastSeenAt || a.lastSignInAt;
        if (seenStr && new Date(seenStr).getTime() >= dayAgoMs) activeLast24h++;
        const pKey = a.signInProvider || 'password';
        byProvider[pKey] = (byProvider[pKey] ?? 0) + 1;
      }

      const summary: ModAccountsSummary = {
        total: accounts.length,
        verified,
        unverified: accounts.length - verified,
        activeLast24h,
        disabled,
        sanctioned,
        staff,
        byProvider,
      };

      res.status(200).json({
        firebaseAdminConfigured: adminConfigured,
        canSeeEmails: includeEmails,
        summary,
        accounts,
      });
    },
  );

  router.post(
    '/users/:uid/note',
    requirePermission('reports:note'),
    (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const targetUid = sanitizeText(req.params.uid, 128);
      const username = sanitizeText(req.body?.username, 40).replace(/^@/, '') || undefined;
      const text = sanitizeText(req.body?.text, 500);
      if (!targetUid || text.length < 2) {
        res.status(400).json({ error: 'Enter a note (at least 2 characters).' });
        return;
      }

      const annotation = modStore.addUserNote(targetUid, username, {
        authorUid: mod.uid,
        authorLabel: mod.displayLabel,
        authorRole: mod.role,
        text,
      });

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'reports:note',
        action: 'user_note_added',
        targetType: 'user',
        targetId: targetUid,
        result: 'success',
        summary: `Added internal moderator note on ${username ? `@${username}` : targetUid}.`,
      });

      res.status(200).json({ annotation });
    },
  );

  router.post(
    '/users/:uid/watchlist',
    requirePermission('reports:note'),
    (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const targetUid = sanitizeText(req.params.uid, 128);
      const username = sanitizeText(req.body?.username, 40).replace(/^@/, '') || undefined;
      const watchlisted = req.body?.watchlisted === true;
      const reason = sanitizeText(req.body?.reason, 240);

      if (!targetUid) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }

      const annotation = modStore.setUserWatchlist({
        uid: targetUid,
        username,
        watchlisted,
        reason,
        actorLabel: mod.displayLabel,
      });

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'reports:note',
        action: watchlisted ? 'user_watchlisted' : 'user_watchlist_removed',
        targetType: 'user',
        targetId: targetUid,
        result: 'success',
        summary: `${watchlisted ? 'Added' : 'Removed'} ${username ? `@${username}` : targetUid} ${
          watchlisted ? 'to' : 'from'
        } moderator watchlist.`,
        reason: reason || undefined,
      });

      res.status(200).json({ annotation });
    },
  );

  router.get(
    '/sessions',
    requirePermission('moderators:view'),
    (req: ModAuthedRequest, res: Response) => {
      const currentHash = req.modSession?.tokenHash;
      res.status(200).json({
        sessions: modStore.listActiveSessionViews(currentHash),
      });
    },
  );

  router.delete(
    '/sessions/:id',
    requirePermission('moderators:manage_all'),
    (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const sessionId = sanitizeText(req.params.id, 32);
      if (req.modSession?.tokenHash.startsWith(sessionId)) {
        res.status(400).json({ error: 'Use "Lock now" to end your own active session.' });
        return;
      }
      const terminated = modStore.terminateSessionByPrefix(sessionId);
      if (!terminated) {
        res.status(404).json({ error: 'Active session not found or already expired.' });
        return;
      }
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'moderators:manage_all',
        action: 'session_terminated',
        targetType: 'session',
        targetId: sessionId,
        result: 'success',
        summary: `Owner terminated active session for ${maskEmail(terminated.email)}.`,
      });
      res.status(200).json({
        terminated: true,
        sessions: modStore.listActiveSessionViews(req.modSession?.tokenHash),
      });
    },
  );

  // ---------------------------------------------------------------------------
  // 10. Beta Feedback Review & Triage Queue
  // ---------------------------------------------------------------------------
  router.get(
    '/feedback',
    requirePermission('reports:view'),
    async (_req: ModAuthedRequest, res: Response) => {
      const merged = new Map<string, BetaFeedbackItem>();
      for (const item of modStore.listBetaFeedback()) {
        merged.set(item.id, item);
      }

      const adminDb = await getAdminFirestore();
      if (adminDb) {
        try {
          const snap = await adminDb
            .collection('betaFeedback')
            .orderBy('createdAt', 'desc')
            .limit(150)
            .get();
          for (const docSnap of snap.docs) {
            const raw = docSnap.data() as BetaFeedbackItem;
            const local = merged.get(docSnap.id);
            if (!local || (raw.updatedAt ?? '') > (local.updatedAt ?? '')) {
              merged.set(docSnap.id, { ...raw, id: docSnap.id });
            }
          }
        } catch {
          // Non-fatal: continue with modStore records
        }
      }

      const feedback = Array.from(merged.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
      res.status(200).json({
        firebaseAdminConfigured: isFirebaseAdminConfigured(),
        feedback,
      });
    },
  );

  router.patch(
    '/feedback/:id',
    requirePermission('reports:note'),
    async (req: ModAuthedRequest, res: Response) => {
      const mod = req.moderator!;
      const feedbackId = sanitizeText(req.params.id, 128);
      if (!feedbackId || !VALID_ID_RE.test(feedbackId)) {
        res.status(400).json({ error: 'Invalid feedback ID.' });
        return;
      }

      const statusRaw = sanitizeText(req.body?.status, 32) as BetaFeedbackStatus;
      const validStatuses = new Set<BetaFeedbackStatus>([
        'new',
        'reviewed',
        'planned',
        'resolved',
        'dismissed',
      ]);
      if (!validStatuses.has(statusRaw)) {
        res.status(400).json({ error: 'Select a valid triage status.' });
        return;
      }

      const modNote =
        typeof req.body?.modNote === 'string' ? sanitizeText(req.body.modNote, 500) : undefined;

      let seedItem: BetaFeedbackItem | undefined;
      const adminDb = await getAdminFirestore();
      if (adminDb) {
        try {
          const snap = await adminDb.collection('betaFeedback').doc(feedbackId).get();
          if (snap.exists) {
            seedItem = { ...(snap.data() as BetaFeedbackItem), id: snap.id };
          }
        } catch {
          // Ignore seed lookup error
        }
      }

      if (!seedItem && req.body?.seedItem && typeof req.body.seedItem === 'object') {
        const raw = req.body.seedItem as Record<string, unknown>;
        const cat =
          raw.category === 'bug' ||
          raw.category === 'feature' ||
          raw.category === 'ux' ||
          raw.category === 'other'
            ? raw.category
            : 'other';
        seedItem = {
          id: feedbackId,
          authorId: typeof raw.authorId === 'string' ? raw.authorId.slice(0, 128) : 'guest',
          authorUsername:
            typeof raw.authorUsername === 'string' ? raw.authorUsername.slice(0, 40) : undefined,
          authorDisplayName:
            typeof raw.authorDisplayName === 'string'
              ? raw.authorDisplayName.slice(0, 60)
              : undefined,
          isGuest: Boolean(raw.isGuest),
          category: cat,
          rating:
            typeof raw.rating === 'number' && raw.rating >= 1 && raw.rating <= 5
              ? Math.round(raw.rating)
              : undefined,
          summary: typeof raw.summary === 'string' ? raw.summary.slice(0, 140) : 'Beta feedback',
          details: typeof raw.details === 'string' ? raw.details.slice(0, 1500) : '',
          pagePath: typeof raw.pagePath === 'string' ? raw.pagePath.slice(0, 160) : '/',
          appRelease: 'beta',
          status: 'new',
          createdAt:
            typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
          updatedAt:
            typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
        };
      }

      const updated = modStore.updateBetaFeedbackStatus({
        id: feedbackId,
        status: statusRaw,
        modNote,
        reviewedByUid: mod.uid,
        reviewedByLabel: mod.displayLabel,
        seedItem,
      });

      if (!updated && !adminDb) {
        res.status(404).json({ error: 'Feedback item not found.' });
        return;
      }

      if (adminDb) {
        try {
          const now = new Date().toISOString();
          await adminDb.collection('betaFeedback').doc(feedbackId).set(
            {
              ...(updated ?? {}),
              id: feedbackId,
              status: statusRaw,
              ...(modNote !== undefined ? { modNote: modNote || null } : {}),
              reviewedByUid: mod.uid,
              reviewedByLabel: mod.displayLabel,
              reviewedAt: now,
              updatedAt: now,
            },
            { merge: true },
          );
        } catch {
          // Non-fatal
        }
      }

      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'reports:note',
        action: 'beta_feedback_triaged',
        targetType: 'feedback',
        targetId: feedbackId,
        result: 'success',
        summary: `Updated beta feedback ${feedbackId} status to "${statusRaw}".`,
        reason: modNote || undefined,
      });

      res.status(200).json({ feedback: updated });
    },
  );

  return router;
}
