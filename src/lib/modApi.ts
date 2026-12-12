import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  startAfter,
  Timestamp,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { fetchFirestoreBetaFeedbackForMod } from './feedbackService';
import type {
  AccountSanctionItem,
  AuditActionResult,
  AuditEntry,
  BetaFeedbackItem,
  BetaFeedbackStatus,
  ModAccountsSummary,
  ModActiveSessionView,
  ModeratorPermission,
  ModeratorRecordView,
  ModeratorRole,
  ModPasskeySummary,
  ModReportItem,
  ModSecurityConfig,
  ModSignedInAccount,
  ModUserAnnotation,
  ModUserDirectoryItem,
  RoleDefinition,
  SensitiveActionId,
} from './modPermissions';

/**
 * In-memory session cache ONLY (never localStorage or sessionStorage).
 * Lets moderators hop between /mod and /app in the same browser tab
 * without re-scanning their passkey, while still clearing on reload/lock/timeout.
 */
export type CachedModSession = {
  uid: string;
  sessionToken: string;
  role: ModeratorRole;
  idleTimeoutMs: number;
  expiresAt: number;
  lastActivityAt: number;
};

let memoryModSession: CachedModSession | null = null;

export function getCachedModSession(uid: string | undefined): CachedModSession | null {
  if (!uid || !memoryModSession || memoryModSession.uid !== uid) return null;
  const now = Date.now();
  if (now >= memoryModSession.expiresAt) {
    memoryModSession = null;
    return null;
  }
  if (now - memoryModSession.lastActivityAt >= memoryModSession.idleTimeoutMs) {
    memoryModSession = null;
    return null;
  }
  return memoryModSession;
}

export function setCachedModSession(session: CachedModSession | null): void {
  memoryModSession = session;
}

export function touchCachedModSession(
  updates?: Partial<Pick<CachedModSession, 'idleTimeoutMs' | 'expiresAt' | 'role'>>,
): void {
  if (!memoryModSession) return;
  memoryModSession.lastActivityAt = Date.now();
  if (updates?.idleTimeoutMs !== undefined) memoryModSession.idleTimeoutMs = updates.idleTimeoutMs;
  if (updates?.expiresAt !== undefined) memoryModSession.expiresAt = updates.expiresAt;
  if (updates?.role !== undefined) memoryModSession.role = updates.role;
}

export function clearCachedModSession(): void {
  memoryModSession = null;
}

export class ModApiError extends Error {
  status: number;
  code: string;
  action?: SensitiveActionId;

  constructor(message: string, status: number, code = 'UNKNOWN', action?: SensitiveActionId) {
    super(message);
    this.name = 'ModApiError';
    this.status = status;
    this.code = code;
    this.action = action;
  }
}

export type ModEligibilityResponse =
  | { eligible: false; code?: string }
  | {
      eligible: true;
      uid: string;
      role: ModeratorRole;
      roleLabel: string;
      isBootstrapOwner: boolean;
      hasPasskey: boolean;
      passkeyCount: number;
      config: ModSecurityConfig;
    };

export type ModOverviewResponse = {
  me: {
    uid: string;
    email: string;
    displayLabel: string;
    role: ModeratorRole;
    roleDefinition: RoleDefinition;
    isBootstrapOwner: boolean;
    customClaimsSynced: boolean;
    passkeyCount: number;
  };
  stats: {
    activeModerators: number;
    activeSessions: number;
    openReports: number;
    escalatedReports: number;
    totalSanctions: number;
    auditCount: number | null;
    auditChainValid: boolean | null;
  };
  config: ModSecurityConfig;
  session: {
    idleTimeoutMs: number;
    idleRemainingMs: number;
    sessionRemainingMs: number;
  };
};

export type ModUnlockResult = {
  verified: true;
  sessionToken: string;
  role: ModeratorRole;
  permissions: ModeratorPermission[];
  idleTimeoutMs: number;
  idleRemainingMs: number;
  sessionRemainingMs: number;
  expiresAt: number;
  signedPasskeyBlob?: string;
};

function decodePasskeyBlobId(blob: string): string | null {
  try {
    const parts = blob.split('.');
    if (parts.length !== 3 || parts[0] !== 'vpk') return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const json = atob(`${b64}${pad}`);
    const parsed = JSON.parse(json) as { pk?: { id?: unknown } };
    return typeof parsed?.pk?.id === 'string' && parsed.pk.id ? parsed.pk.id : null;
  } catch {
    return null;
  }
}

async function loadStoredPasskeyBlobs(uid?: string): Promise<string[]> {
  try {
    const targetUid = uid ?? auth.currentUser?.uid;
    if (!targetUid) return [];
    const snap = await getDoc(doc(db, 'users', targetUid, 'private', 'notificationPrefs'));
    if (!snap.exists()) return [];
    const raw = snap.data()?.modPasskeyBlobs;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is string => typeof item === 'string' && item.startsWith('vpk.'))
      .slice(0, 10);
  } catch {
    return [];
  }
}

async function upsertStoredPasskeyBlob(
  uid: string | undefined,
  signedBlob: string | undefined,
): Promise<void> {
  if (!uid || !signedBlob || !signedBlob.startsWith('vpk.')) return;
  try {
    const existing = await loadStoredPasskeyBlobs(uid);
    const newId = decodePasskeyBlobId(signedBlob);
    const filtered = newId
      ? existing.filter((b) => decodePasskeyBlobId(b) !== newId)
      : existing.filter((b) => b !== signedBlob);
    const nextBlobs = [...filtered, signedBlob].slice(-10);
    await setDoc(
      doc(db, 'users', uid, 'private', 'notificationPrefs'),
      {
        uid,
        modPasskeyBlobs: nextBlobs,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  } catch {
    // Best-effort Firestore backup; server-local store remains active when writable
  }
}

async function removeStoredPasskeyBlob(uid: string | undefined, passkeyId: string): Promise<void> {
  if (!uid || !passkeyId) return;
  try {
    const existing = await loadStoredPasskeyBlobs(uid);
    const nextBlobs = existing.filter((b) => decodePasskeyBlobId(b) !== passkeyId);
    if (nextBlobs.length === existing.length) return;
    await setDoc(
      doc(db, 'users', uid, 'private', 'notificationPrefs'),
      {
        uid,
        modPasskeyBlobs: nextBlobs,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  } catch {
    // Ignore best-effort cleanup error
  }
}

async function getFirebaseIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new ModApiError('Please sign in first.', 401, 'AUTH_REQUIRED');
  }
  return user.getIdToken();
}

async function modFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    sessionToken?: string | null;
    stepUpTicket?: string | null;
  } = {},
): Promise<T> {
  const idToken = await getFirebaseIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
    'X-Requested-With': 'VynloModConsole',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.sessionToken) {
    headers['X-Mod-Session'] = options.sessionToken;
  }
  if (options.stepUpTicket) {
    headers['X-Mod-Step-Up'] = options.stepUpTicket;
  }

  let res: Response;
  try {
    res = await fetch(`/api/mod${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ModApiError(
      'Unable to reach the Vynlo moderator security backend.',
      0,
      'NETWORK_ERROR',
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? ((await res.json().catch(() => ({}))) as Record<string, unknown>)
    : {};

  if (!res.ok) {
    throw new ModApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status}).`,
      res.status,
      typeof data.code === 'string' ? data.code : 'HTTP_ERROR',
      typeof data.action === 'string' ? (data.action as SensitiveActionId) : undefined,
    );
  }

  return data as T;
}

export function isWebAuthnSupported(): boolean {
  try {
    return typeof window !== 'undefined' && window.isSecureContext && browserSupportsWebAuthn();
  } catch {
    return false;
  }
}

export function isRunningInsideIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function formatWebAuthnError(err: unknown): {
  message: string;
  iframeHint: boolean;
} {
  if (err instanceof ModApiError) {
    return { message: err.message, iframeHint: false };
  }
  const name = err instanceof Error ? err.name : '';
  const rawMsg = err instanceof Error ? err.message : String(err ?? '');
  const lower = rawMsg.toLowerCase();

  if (
    lower.includes('permissions policy') ||
    lower.includes('publickey-credentials') ||
    lower.includes('not allowed in this document') ||
    (name === 'NotAllowedError' && isRunningInsideIframe())
  ) {
    return {
      message:
        'Your browser blocked passkey access inside an embedded preview frame. Open the direct app URL in its own browser tab to register or verify your passkey.',
      iframeHint: true,
    };
  }
  if (name === 'NotAllowedError' || lower.includes('timed out') || lower.includes('cancel')) {
    return {
      message: 'Passkey verification was cancelled or timed out. No access was granted.',
      iframeHint: false,
    };
  }
  if (name === 'InvalidStateError') {
    return {
      message: 'This passkey is already registered to your account.',
      iframeHint: false,
    };
  }
  if (name === 'SecurityError') {
    return {
      message:
        'Passkeys require a trusted HTTPS origin matching the site address. Try opening the direct HTTPS URL in a standalone browser tab.',
      iframeHint: isRunningInsideIframe(),
    };
  }
  return {
    message: rawMsg || 'Passkey verification could not be completed.',
    iframeHint: false,
  };
}

export async function checkModEligibility(): Promise<ModEligibilityResponse> {
  try {
    const res = await modFetch<ModEligibilityResponse>('/eligibility');
    if (!res.eligible) return res;

    const blobs = await loadStoredPasskeyBlobs(res.uid);
    if (blobs.length > 0 && (!res.hasPasskey || res.passkeyCount < blobs.length)) {
      try {
        const hydrated = await modFetch<{
          hasPasskey: boolean;
          passkeyCount: number;
          passkeys: ModPasskeySummary[];
        }>('/passkeys/hydrate', {
          method: 'POST',
          body: { blobs },
        });
        return {
          ...res,
          hasPasskey: hydrated.hasPasskey || res.hasPasskey,
          passkeyCount: Math.max(res.passkeyCount, hydrated.passkeyCount),
        };
      } catch {
        // Fallback to direct eligibility response
      }
    }
    return res;
  } catch {
    return { eligible: false };
  }
}

export type RegisterPasskeyResult =
  | {
      registered: true;
      autoUnlocked: true;
      sessionToken: string;
      role: ModeratorRole;
      permissions: ModeratorPermission[];
      idleTimeoutMs: number;
      idleRemainingMs: number;
      sessionRemainingMs: number;
      expiresAt: number;
      signedPasskeyBlob?: string;
      passkey: ModPasskeySummary;
    }
  | {
      registered: true;
      autoUnlocked?: false;
      requireVerification?: boolean;
      signedPasskeyBlob?: string;
      passkey: ModPasskeySummary;
    };

export async function registerModeratorPasskey(
  label: string,
  existingSessionToken?: string | null,
): Promise<RegisterPasskeyResult> {
  if (!isWebAuthnSupported()) {
    throw new ModApiError(
      'This browser or device does not support WebAuthn passkeys in the current context.',
      400,
      'WEBAUTHN_UNSUPPORTED',
    );
  }
  const passkeyBlobs = await loadStoredPasskeyBlobs();
  const start = await modFetch<{
    challengeId: string;
    options: PublicKeyCredentialCreationOptionsJSON;
  }>('/passkey/register/options', {
    method: 'POST',
    body: { label, passkeyBlobs },
    sessionToken: existingSessionToken,
  });

  const attestation = await startRegistration({ optionsJSON: start.options });

  const result = await modFetch<RegisterPasskeyResult>('/passkey/register/verify', {
    method: 'POST',
    body: { challengeId: start.challengeId, response: attestation },
    sessionToken: existingSessionToken,
  });

  if (result.registered && result.signedPasskeyBlob) {
    await upsertStoredPasskeyBlob(auth.currentUser?.uid, result.signedPasskeyBlob);
  }
  return result;
}

export async function unlockWithPasskey(): Promise<ModUnlockResult> {
  if (!isWebAuthnSupported()) {
    throw new ModApiError(
      'This browser or device does not support WebAuthn passkeys.',
      400,
      'WEBAUTHN_UNSUPPORTED',
    );
  }
  const passkeyBlobs = await loadStoredPasskeyBlobs();
  const start = await modFetch<{
    challengeId: string;
    options: PublicKeyCredentialRequestOptionsJSON;
  }>('/passkey/auth/options', {
    method: 'POST',
    body: { purpose: 'unlock', passkeyBlobs },
  });

  const assertion = await startAuthentication({ optionsJSON: start.options });

  const result = await modFetch<ModUnlockResult>('/passkey/auth/verify', {
    method: 'POST',
    body: {
      challengeId: start.challengeId,
      purpose: 'unlock',
      response: assertion,
      passkeyBlobs,
    },
  });

  if (result.verified && result.signedPasskeyBlob) {
    void upsertStoredPasskeyBlob(auth.currentUser?.uid, result.signedPasskeyBlob);
  }
  return result;
}

export async function verifyStepUpWithPasskey(
  sessionToken: string,
  action: SensitiveActionId,
): Promise<{ stepUpTicket: string; expiresAt: number }> {
  if (!isWebAuthnSupported()) {
    throw new ModApiError(
      'WebAuthn passkey support is required to confirm this sensitive action.',
      400,
      'WEBAUTHN_UNSUPPORTED',
    );
  }
  const passkeyBlobs = await loadStoredPasskeyBlobs();
  const start = await modFetch<{
    challengeId: string;
    options: PublicKeyCredentialRequestOptionsJSON;
  }>('/passkey/auth/options', {
    method: 'POST',
    body: { purpose: 'step_up', action, passkeyBlobs },
    sessionToken,
  });

  const assertion = await startAuthentication({ optionsJSON: start.options });

  const result = await modFetch<{
    stepUpTicket: string;
    expiresAt: number;
    signedPasskeyBlob?: string;
  }>('/passkey/auth/verify', {
    method: 'POST',
    body: {
      challengeId: start.challengeId,
      purpose: 'step_up',
      response: assertion,
      passkeyBlobs,
    },
    sessionToken,
  });

  if (result.signedPasskeyBlob) {
    void upsertStoredPasskeyBlob(auth.currentUser?.uid, result.signedPasskeyBlob);
  }
  return { stepUpTicket: result.stepUpTicket, expiresAt: result.expiresAt };
}

export async function pingModSession(sessionToken: string): Promise<{
  active: true;
  role: ModeratorRole;
  permissions: ModeratorPermission[];
  idleTimeoutMs: number;
  idleRemainingMs: number;
  sessionRemainingMs: number;
}> {
  return modFetch('/session/ping', { method: 'POST', sessionToken });
}

export async function lockModSession(sessionToken: string | null): Promise<void> {
  if (!sessionToken) return;
  try {
    await modFetch('/session/lock', { method: 'POST', sessionToken });
  } catch {
    // Always clear client token even if server already expired it
  }
}

export async function fetchModOverview(sessionToken: string): Promise<ModOverviewResponse> {
  return modFetch('/overview', { sessionToken });
}

export async function fetchMyPasskeys(
  sessionToken: string,
): Promise<{ passkeys: ModPasskeySummary[] }> {
  const blobs = await loadStoredPasskeyBlobs();
  if (blobs.length > 0) {
    try {
      const hydrated = await modFetch<{ passkeys: ModPasskeySummary[] }>('/passkeys/hydrate', {
        method: 'POST',
        body: { blobs },
      });
      if (hydrated.passkeys.length > 0) {
        return { passkeys: hydrated.passkeys };
      }
    } catch {
      // Fall through to GET /passkeys
    }
  }
  return modFetch('/passkeys', { sessionToken });
}

export async function deleteMyPasskey(
  sessionToken: string,
  passkeyId: string,
): Promise<{ removed: true; passkeys: ModPasskeySummary[] }> {
  const passkeyBlobs = await loadStoredPasskeyBlobs();
  const res = await modFetch<{ removed: true; passkeys: ModPasskeySummary[] }>(
    `/passkeys/${encodeURIComponent(passkeyId)}`,
    {
      method: 'DELETE',
      body: { passkeyBlobs },
      sessionToken,
    },
  );
  await removeStoredPasskeyBlob(auth.currentUser?.uid, passkeyId);
  return res;
}

export async function fetchModReports(
  sessionToken: string,
): Promise<{ firebaseAdminConfigured: boolean; reports: ModReportItem[] }> {
  return modFetch('/reports', { sessionToken });
}

export async function addModReportNote(
  sessionToken: string,
  reportId: string,
  text: string,
): Promise<void> {
  await modFetch(`/reports/${encodeURIComponent(reportId)}/note`, {
    method: 'POST',
    body: { text },
    sessionToken,
  });
}

export async function escalateModReport(
  sessionToken: string,
  reportId: string,
  escalatedTo: 'moderator' | 'senior_moderator' | 'owner',
  reason: string,
): Promise<void> {
  await modFetch(`/reports/${encodeURIComponent(reportId)}/escalate`, {
    method: 'POST',
    body: { escalatedTo, reason },
    sessionToken,
  });
}

export async function resolveModReport(
  sessionToken: string,
  reportId: string,
  status: 'resolved_action_taken' | 'dismissed',
  summary: string,
): Promise<void> {
  await modFetch(`/reports/${encodeURIComponent(reportId)}/resolve`, {
    method: 'POST',
    body: { status, summary },
    sessionToken,
  });
}

export async function removeFlaggedContent(
  sessionToken: string,
  params: {
    targetType: 'post' | 'comment';
    postId: string;
    targetId: string;
    reportId?: string;
    reason: string;
  },
): Promise<void> {
  await modFetch('/content/remove', {
    method: 'POST',
    body: params,
    sessionToken,
  });
}

export async function fetchAccountSanctions(
  sessionToken: string,
): Promise<{ sanctions: AccountSanctionItem[] }> {
  return modFetch('/sanctions', { sessionToken });
}

export async function issueAccountSanction(
  sessionToken: string,
  params: {
    type: 'warning' | 'suspension' | 'permanent_ban';
    targetUsername: string;
    targetUid?: string;
    reason: string;
    durationHours?: number;
  },
  stepUpTicket?: string,
): Promise<{
  sanction: AccountSanctionItem;
  authDisabled: boolean;
  autoEscalatedSuspension?: AccountSanctionItem | null;
  activeWarningsCount: number;
  totalSuspensionsCount: number;
  banRecommended: boolean;
}> {
  return modFetch('/accounts/sanction', {
    method: 'POST',
    body: params,
    sessionToken,
    stepUpTicket,
  });
}

export async function fetchModeratorsList(
  sessionToken: string,
): Promise<{ moderators: ModeratorRecordView[]; canSeeEmails: boolean }> {
  return modFetch('/moderators', { sessionToken });
}

export async function assignModeratorRole(
  sessionToken: string,
  params: {
    email: string;
    displayLabel?: string;
    role: ModeratorRole;
    reason?: string;
  },
): Promise<{ moderators: ModeratorRecordView[]; customClaimsSynced: boolean }> {
  return modFetch('/moderators/assign', {
    method: 'POST',
    body: params,
    sessionToken,
  });
}

export async function revokeModeratorAccess(
  sessionToken: string,
  targetUid: string,
  reason: string,
  stepUpTicket: string,
): Promise<{ revoked: true; terminatedSessions: number; moderators: ModeratorRecordView[] }> {
  return modFetch(`/moderators/${encodeURIComponent(targetUid)}/revoke`, {
    method: 'POST',
    body: { reason },
    sessionToken,
    stepUpTicket,
  });
}

export async function emergencyRevokeAllModSessions(
  sessionToken: string,
  reason: string,
  stepUpTicket: string,
): Promise<{ terminated: number }> {
  return modFetch('/moderators/emergency-revoke-all', {
    method: 'POST',
    body: { reason },
    sessionToken,
    stepUpTicket,
  });
}

export async function fetchModAuditLogs(
  sessionToken: string,
  params?: { result?: AuditActionResult; q?: string; limit?: number },
): Promise<{ entries: AuditEntry[]; total: number; chainValid: boolean }> {
  const query = new URLSearchParams();
  if (params?.result) query.set('result', params.result);
  if (params?.q) query.set('q', params.q);
  if (params?.limit) query.set('limit', String(params.limit));
  const qs = query.toString();
  return modFetch(`/audit${qs ? `?${qs}` : ''}`, { sessionToken });
}

export async function updateModSecurityConfig(
  sessionToken: string,
  params: {
    inactivityTimeoutSeconds?: number;
    maxSessionDurationMinutes?: number;
    watchwords?: string[];
    slowModeSeconds?: number;
    modBannerMessage?: string;
  },
): Promise<{ config: ModSecurityConfig }> {
  return modFetch('/config', {
    method: 'PATCH',
    body: params,
    sessionToken,
  });
}

export async function createManualModReport(
  sessionToken: string,
  params: {
    targetType: 'post' | 'comment' | 'user';
    targetAuthorUsername: string;
    targetAuthorUid?: string;
    reason: string;
    details?: string;
    excerpt?: string;
  },
): Promise<{ report: ModReportItem }> {
  return modFetch('/reports/manual', {
    method: 'POST',
    body: params,
    sessionToken,
  });
}

export async function liftAccountSanction(
  sessionToken: string,
  sanctionId: string,
  reason?: string,
): Promise<{ sanction: AccountSanctionItem; authReenabled: boolean }> {
  return modFetch(`/sanctions/${encodeURIComponent(sanctionId)}/lift`, {
    method: 'POST',
    body: { reason },
    sessionToken,
  });
}

export async function fetchModUsers(sessionToken: string): Promise<{
  firebaseAdminConfigured: boolean;
  canSeeEmails: boolean;
  users: ModUserDirectoryItem[];
  annotations: ModUserAnnotation[];
}> {
  return modFetch('/users', { sessionToken });
}

export async function fetchModAccounts(sessionToken: string): Promise<{
  firebaseAdminConfigured: boolean;
  canSeeEmails: boolean;
  summary: ModAccountsSummary;
  accounts: ModSignedInAccount[];
}> {
  return modFetch('/accounts', { sessionToken });
}

export type DiscoveredFirestoreAccount = {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  avatarColor?: string;
  avatarPreset?: string;
  bio?: string;
  gradeLevel?: string;
  followerCount?: number;
  followingCount?: number;
  onboardingCompleted?: boolean;
  createdAt?: string;
  lastSeenAt?: string;
};

function toIsoString(raw: unknown): string | undefined {
  if (raw instanceof Timestamp) {
    return raw.toDate().toISOString();
  }
  if (raw && typeof raw === 'object' && 'toDate' in raw && typeof (raw as { toDate: unknown }).toDate === 'function') {
    try {
      const d = (raw as { toDate: () => Date }).toDate();
      return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
    } catch {
      return undefined;
    }
  }
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return new Date(raw).toISOString();
  }
  return undefined;
}

function pickEarlierIso(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}

function pickLaterIso(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

function isDiscoverableUid(raw: unknown): raw is string {
  return (
    typeof raw === 'string' &&
    raw.length >= 4 &&
    raw.length <= 128 &&
    !raw.includes('/') &&
    raw !== 'system' &&
    !raw.startsWith('user_') &&
    !raw.startsWith('pending_')
  );
}

/**
 * Discovers verified student accounts across Firestore collections using only
 * bounded queries permitted by firestore.rules when Firebase Admin SDK is not configured.
 */
export async function discoverFirestoreAccounts(
  seedUids: string[] = [],
): Promise<DiscoveredFirestoreAccount[]> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) return [];

  type AccountSeed = Partial<DiscoveredFirestoreAccount> & { uid: string };
  const seeds = new Map<string, AccountSeed>();
  const fetchedProfileUids = new Set<string>();
  const publicSocialCandidates: Array<{ uid: string; score: number }> = [];

  const upsertSeed = (uid: unknown, patch: Partial<DiscoveredFirestoreAccount>) => {
    if (!isDiscoverableUid(uid)) return;
    const prev = seeds.get(uid) ?? { uid };
    const nextCreatedAt = pickEarlierIso(prev.createdAt, patch.createdAt);
    const nextLastSeenAt = pickLaterIso(prev.lastSeenAt, patch.lastSeenAt);
    seeds.set(uid, {
      ...prev,
      uid,
      username: patch.username?.trim() || prev.username,
      displayName: patch.displayName?.trim() || prev.displayName,
      avatarUrl: patch.avatarUrl?.trim() || prev.avatarUrl,
      avatarColor: patch.avatarColor?.trim() || prev.avatarColor,
      avatarPreset: patch.avatarPreset?.trim() || prev.avatarPreset,
      bio: patch.bio !== undefined ? patch.bio : prev.bio,
      gradeLevel: patch.gradeLevel !== undefined ? patch.gradeLevel : prev.gradeLevel,
      followerCount:
        typeof patch.followerCount === 'number' ? patch.followerCount : prev.followerCount,
      followingCount:
        typeof patch.followingCount === 'number' ? patch.followingCount : prev.followingCount,
      onboardingCompleted:
        patch.onboardingCompleted !== undefined
          ? patch.onboardingCompleted
          : prev.onboardingCompleted,
      createdAt: nextCreatedAt,
      lastSeenAt: nextLastSeenAt,
    });
  };

  upsertSeed(currentUser.uid, {
    displayName: currentUser.displayName ?? undefined,
    avatarUrl: currentUser.photoURL ?? undefined,
  });
  for (const uid of seedUids) {
    upsertSeed(uid, {});
  }

  // 1. Bounded parallel queries across listable collections in firestore.rules
  const [
    cosmeticsSnap,
    postsSnap1,
    commentsSnap,
    communitiesSnap,
    studyGroupsSnap,
    myFollowersSnap,
    myFollowingSnap,
  ] = await Promise.all([
    getDocs(query(collection(db, 'userCosmetics'), limit(200))).catch(() => null),
    getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(35))).catch(() => null),
    getDocs(query(collectionGroup(db, 'comments'), limit(30))).catch(() => null),
    getDocs(query(collection(db, 'communities'), limit(100))).catch(() => null),
    getDocs(query(collection(db, 'studyGroups'), limit(100))).catch(() => null),
    getDocs(query(collection(db, 'profiles', currentUser.uid, 'followers'), limit(50))).catch(
      () => null,
    ),
    getDocs(query(collection(db, 'profiles', currentUser.uid, 'following'), limit(50))).catch(
      () => null,
    ),
  ]);

  if (cosmeticsSnap) {
    for (const d of cosmeticsSnap.docs) {
      const data = d.data();
      const uid = typeof data.uid === 'string' && data.uid ? data.uid : d.id;
      const username =
        typeof data.usernameLower === 'string' && data.usernameLower
          ? data.usernameLower
          : undefined;
      const updatedAt = toIsoString(data.updatedAt);
      upsertSeed(uid, { username, lastSeenAt: updatedAt });
    }
  }

  const processPostSnap = (snap: typeof postsSnap1) => {
    if (!snap) return;
    for (const d of snap.docs) {
      const data = d.data();
      const ts = toIsoString(data.createdAt);
      upsertSeed(data.authorId, {
        username: typeof data.authorUsername === 'string' ? data.authorUsername : undefined,
        displayName:
          typeof data.authorDisplayName === 'string' ? data.authorDisplayName : undefined,
        avatarUrl: typeof data.authorAvatarUrl === 'string' ? data.authorAvatarUrl : undefined,
        avatarColor:
          typeof data.authorAvatarColor === 'string' ? data.authorAvatarColor : undefined,
        avatarPreset:
          typeof data.authorAvatarPreset === 'string' ? data.authorAvatarPreset : undefined,
        lastSeenAt: ts,
      });
    }
  };
  processPostSnap(postsSnap1);

  if (postsSnap1 && postsSnap1.size === 35) {
    const lastPostDoc = postsSnap1.docs[postsSnap1.docs.length - 1];
    if (lastPostDoc) {
      const postsSnap2 = await getDocs(
        query(collection(db, 'posts'), orderBy('createdAt', 'desc'), startAfter(lastPostDoc), limit(35)),
      ).catch(() => null);
      processPostSnap(postsSnap2);
    }
  }

  if (commentsSnap) {
    for (const d of commentsSnap.docs) {
      const data = d.data();
      const ts = toIsoString(data.createdAt);
      upsertSeed(data.authorId, {
        username: typeof data.authorUsername === 'string' ? data.authorUsername : undefined,
        displayName:
          typeof data.authorDisplayName === 'string' ? data.authorDisplayName : undefined,
        avatarUrl: typeof data.authorAvatarUrl === 'string' ? data.authorAvatarUrl : undefined,
        avatarColor:
          typeof data.authorAvatarColor === 'string' ? data.authorAvatarColor : undefined,
        avatarPreset:
          typeof data.authorAvatarPreset === 'string' ? data.authorAvatarPreset : undefined,
        lastSeenAt: ts,
      });
    }
  }

  const communityIds: string[] = [];
  if (communitiesSnap) {
    for (const d of communitiesSnap.docs) {
      communityIds.push(d.id);
      const data = d.data();
      upsertSeed(data.ownerId, {
        createdAt: toIsoString(data.createdAt),
        lastSeenAt: toIsoString(data.updatedAt) ?? toIsoString(data.createdAt),
      });
    }
  }

  if (studyGroupsSnap) {
    for (const d of studyGroupsSnap.docs) {
      const data = d.data();
      const ts = toIsoString(data.createdAt);
      upsertSeed(data.hostUid, {
        username: typeof data.hostUsername === 'string' ? data.hostUsername : undefined,
        displayName: typeof data.hostDisplayName === 'string' ? data.hostDisplayName : undefined,
        lastSeenAt: ts,
      });
      if (Array.isArray(data.cohostUids)) {
        for (const coUid of data.cohostUids) {
          upsertSeed(coUid, { lastSeenAt: ts });
        }
      }
      if (data.members && typeof data.members === 'object') {
        for (const [mKey, mVal] of Object.entries(data.members as Record<string, unknown>)) {
          if (!mVal || typeof mVal !== 'object') continue;
          const m = mVal as Record<string, unknown>;
          upsertSeed(typeof m.uid === 'string' ? m.uid : mKey, {
            username: typeof m.username === 'string' ? m.username : undefined,
            displayName: typeof m.displayName === 'string' ? m.displayName : undefined,
            avatarUrl: typeof m.avatarUrl === 'string' ? m.avatarUrl : undefined,
            avatarColor: typeof m.avatarColor === 'string' ? m.avatarColor : undefined,
            avatarPreset: typeof m.avatarPreset === 'string' ? m.avatarPreset : undefined,
            lastSeenAt: toIsoString(m.joinedAt) ?? ts,
          });
        }
      }
      if (data.pendingKnocks && typeof data.pendingKnocks === 'object') {
        for (const [kKey, kVal] of Object.entries(data.pendingKnocks as Record<string, unknown>)) {
          if (!kVal || typeof kVal !== 'object') continue;
          const k = kVal as Record<string, unknown>;
          upsertSeed(typeof k.uid === 'string' ? k.uid : kKey, {
            username: typeof k.username === 'string' ? k.username : undefined,
            displayName: typeof k.displayName === 'string' ? k.displayName : undefined,
            avatarUrl: typeof k.avatarUrl === 'string' ? k.avatarUrl : undefined,
            avatarColor: typeof k.avatarColor === 'string' ? k.avatarColor : undefined,
            avatarPreset: typeof k.avatarPreset === 'string' ? k.avatarPreset : undefined,
            lastSeenAt: toIsoString(k.requestedAt) ?? ts,
          });
        }
      }
    }
  }

  const processFollowSnap = (snap: typeof myFollowersSnap) => {
    if (!snap) return;
    for (const d of snap.docs) {
      const data = d.data();
      upsertSeed(typeof data.uid === 'string' ? data.uid : d.id, {
        username: typeof data.username === 'string' ? data.username : undefined,
        displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
        avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : undefined,
        avatarColor: typeof data.avatarColor === 'string' ? data.avatarColor : undefined,
        avatarPreset: typeof data.avatarPreset === 'string' ? data.avatarPreset : undefined,
        lastSeenAt: toIsoString(data.createdAt),
      });
    }
  };
  processFollowSnap(myFollowersSnap);
  processFollowSnap(myFollowingSnap);

  // Also scan members of top 15 communities in parallel
  if (communityIds.length > 0) {
    const memberSnaps = await Promise.all(
      communityIds
        .slice(0, 15)
        .map((cid) =>
          getDocs(query(collection(db, 'communities', cid, 'members'), limit(200))).catch(() => null),
        ),
    );
    for (const snap of memberSnaps) {
      if (!snap) continue;
      for (const d of snap.docs) {
        const data = d.data();
        upsertSeed(typeof data.uid === 'string' ? data.uid : d.id, {
          username: typeof data.username === 'string' ? data.username : undefined,
          displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : undefined,
          avatarColor: typeof data.avatarColor === 'string' ? data.avatarColor : undefined,
          avatarPreset: typeof data.avatarPreset === 'string' ? data.avatarPreset : undefined,
          lastSeenAt: toIsoString(data.joinedAt),
        });
      }
    }
  }

  // Helper to hydrate /profiles/{uid} in bounded chunks of 20
  const hydrateProfiles = async (uids: string[], collectSocialCandidates: boolean) => {
    const pending = uids.filter((uid) => !fetchedProfileUids.has(uid));
    for (let i = 0; i < pending.length; i += 20) {
      const chunk = pending.slice(i, i + 20);
      for (const uid of chunk) fetchedProfileUids.add(uid);
      const snaps = await Promise.all(
        chunk.map((uid) => getDoc(doc(db, 'profiles', uid)).catch(() => null)),
      );
      for (const snap of snaps) {
        if (!snap || !snap.exists()) continue;
        const d = snap.data();
        const createdAt = toIsoString(d.createdAt);
        const updatedAt = toIsoString(d.updatedAt);
        const followerCount =
          typeof d.followerCount === 'number' ? Math.max(0, Math.floor(d.followerCount)) : undefined;
        const followingCount =
          typeof d.followingCount === 'number'
            ? Math.max(0, Math.floor(d.followingCount))
            : undefined;
        upsertSeed(snap.id, {
          username: typeof d.username === 'string' ? d.username : undefined,
          displayName: typeof d.displayName === 'string' ? d.displayName : undefined,
          avatarUrl: typeof d.avatarUrl === 'string' && d.avatarUrl ? d.avatarUrl : undefined,
          avatarColor: typeof d.avatarColor === 'string' ? d.avatarColor : undefined,
          avatarPreset: typeof d.avatarPreset === 'string' ? d.avatarPreset : undefined,
          bio: typeof d.bio === 'string' ? d.bio : undefined,
          gradeLevel: typeof d.publicGradeLevel === 'string' ? d.publicGradeLevel : undefined,
          followerCount,
          followingCount,
          onboardingCompleted: true,
          createdAt,
          lastSeenAt: updatedAt ?? createdAt,
        });

        if (
          collectSocialCandidates &&
          snap.id !== currentUser.uid &&
          d.profileVisibility !== 'private' &&
          ((followerCount ?? 0) > 0 || (followingCount ?? 0) > 0)
        ) {
          publicSocialCandidates.push({
            uid: snap.id,
            score: (followerCount ?? 0) + (followingCount ?? 0),
          });
        }
      }
    }
  };

  await hydrateProfiles(Array.from(seeds.keys()), true);

  // 2. One-hop social graph expansion for public profiles with followers/following
  if (publicSocialCandidates.length > 0) {
    publicSocialCandidates.sort((a, b) => b.score - a.score);
    const expandTargets = publicSocialCandidates.slice(0, 15);
    const socialSnaps = await Promise.all(
      expandTargets.flatMap(({ uid }) => [
        getDocs(query(collection(db, 'profiles', uid, 'followers'), limit(50))).catch(() => null),
        getDocs(query(collection(db, 'profiles', uid, 'following'), limit(50))).catch(() => null),
      ]),
    );
    for (const snap of socialSnaps) {
      processFollowSnap(snap);
    }
    await hydrateProfiles(Array.from(seeds.keys()), false);
  }

  const results: DiscoveredFirestoreAccount[] = [];
  for (const seed of seeds.values()) {
    const username = (seed.username || seed.uid.slice(0, 8)).trim();
    const displayName = (seed.displayName || username).trim();
    if (!seed.username && !seed.displayName) continue;
    results.push({
      uid: seed.uid,
      username,
      displayName,
      avatarUrl: seed.avatarUrl,
      avatarColor: seed.avatarColor,
      avatarPreset: seed.avatarPreset,
      bio: seed.bio,
      gradeLevel: seed.gradeLevel,
      followerCount: seed.followerCount,
      followingCount: seed.followingCount,
      onboardingCompleted: seed.onboardingCompleted,
      createdAt: seed.createdAt,
      lastSeenAt: seed.lastSeenAt ?? seed.createdAt,
    });
  }

  results.sort((a, b) => {
    const aTime = a.lastSeenAt || a.createdAt || '';
    const bTime = b.lastSeenAt || b.createdAt || '';
    return bTime.localeCompare(aTime);
  });

  return results;
}

export async function addModUserNote(
  sessionToken: string,
  uid: string,
  text: string,
  username?: string,
): Promise<{ annotation: ModUserAnnotation }> {
  return modFetch(`/users/${encodeURIComponent(uid)}/note`, {
    method: 'POST',
    body: { text, username },
    sessionToken,
  });
}

export async function toggleModUserWatchlist(
  sessionToken: string,
  uid: string,
  params: { watchlisted: boolean; reason?: string; username?: string },
): Promise<{ annotation: ModUserAnnotation }> {
  return modFetch(`/users/${encodeURIComponent(uid)}/watchlist`, {
    method: 'POST',
    body: params,
    sessionToken,
  });
}

export async function fetchModSessions(
  sessionToken: string,
): Promise<{ sessions: ModActiveSessionView[] }> {
  return modFetch('/sessions', { sessionToken });
}

export async function terminateModSession(
  sessionToken: string,
  sessionId: string,
): Promise<{ terminated: true; sessions: ModActiveSessionView[] }> {
  return modFetch(`/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    sessionToken,
  });
}

export type LegalDocument = {
  id: 'terms' | 'privacy';
  title: string;
  content: string;
  updatedAt: string;
  updatedBy: string;
};

export async function fetchLegalDocument(docId: 'terms' | 'privacy'): Promise<LegalDocument> {
  const res = await fetch(`/api/legal/${docId}`);
  if (!res.ok) throw new Error('Could not fetch legal document.');
  return (await res.json()) as LegalDocument;
}

export async function updateLegalDocument(
  sessionToken: string,
  docId: 'terms' | 'privacy',
  title: string,
  content: string,
): Promise<LegalDocument> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to update legal documents.');
  const idToken = await user.getIdToken();
  const res = await fetch(`/api/legal/${docId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'x-mod-session': sessionToken,
    },
    body: JSON.stringify({ title, content }),
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new ModApiError(
      errData.error || 'Could not update legal document.',
      res.status,
      errData.code || 'LEGAL_UPDATE_FAILED',
    );
  }
  return (await res.json()) as LegalDocument;
}

let cachedPlatformRoles: Record<string, ModeratorRole> | null = null;
let cachedPlatformRolesAt = 0;
let inflightPlatformRoles: Promise<Record<string, ModeratorRole>> | null = null;

export async function fetchPublicPlatformRoles(
  force = false,
): Promise<Record<string, ModeratorRole>> {
  const now = Date.now();
  if (!force && cachedPlatformRoles && now - cachedPlatformRolesAt < 60_000) {
    return cachedPlatformRoles;
  }
  if (inflightPlatformRoles) return inflightPlatformRoles;
  inflightPlatformRoles = fetch('/api/legal/platform-roles')
    .then(async (res) => {
      if (!res.ok) return cachedPlatformRoles ?? {};
      const data = (await res.json()) as { roles?: Record<string, ModeratorRole> };
      cachedPlatformRoles = data.roles && typeof data.roles === 'object' ? data.roles : {};
      cachedPlatformRolesAt = Date.now();
      return cachedPlatformRoles;
    })
    .catch(() => cachedPlatformRoles ?? {})
    .finally(() => {
      inflightPlatformRoles = null;
    });
  return inflightPlatformRoles;
}

export function getCachedPlatformRole(uid?: string | null): ModeratorRole | null {
  if (!uid || !cachedPlatformRoles) return null;
  return cachedPlatformRoles[uid] ?? null;
}

export async function fetchModBetaFeedback(sessionToken: string): Promise<{
  firebaseAdminConfigured: boolean;
  feedback: BetaFeedbackItem[];
}> {
  const res = await modFetch<{
    firebaseAdminConfigured: boolean;
    feedback: BetaFeedbackItem[];
  }>('/feedback', { sessionToken });

  const merged = new Map<string, BetaFeedbackItem>();
  for (const item of res.feedback) {
    merged.set(item.id, item);
  }

  if (!res.firebaseAdminConfigured) {
    try {
      const firestoreItems = await fetchFirestoreBetaFeedbackForMod();
      for (const item of firestoreItems) {
        const existing = merged.get(item.id);
        if (!existing || item.updatedAt > existing.updatedAt) {
          merged.set(item.id, item);
        }
      }
    } catch {
      // Non-fatal: continue with backend modStore items
    }
  }

  const feedback = Array.from(merged.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  return {
    firebaseAdminConfigured: res.firebaseAdminConfigured,
    feedback,
  };
}

export async function updateModBetaFeedback(
  sessionToken: string,
  feedbackId: string,
  payload: {
    status: BetaFeedbackStatus;
    modNote?: string;
    seedItem?: BetaFeedbackItem;
  },
): Promise<{ feedback: BetaFeedbackItem }> {
  const res = await modFetch<{ feedback: BetaFeedbackItem }>(
    `/feedback/${encodeURIComponent(feedbackId)}`,
    {
      method: 'PATCH',
      sessionToken,
      body: {
        status: payload.status,
        modNote: payload.modNote,
        seedItem: payload.seedItem,
      },
    },
  );

  try {
    await setDoc(
      doc(db, 'betaFeedback', feedbackId),
      {
        status: payload.status,
        ...(payload.modNote !== undefined ? { modNote: payload.modNote || null } : {}),
        reviewedByUid: res.feedback.reviewedByUid ?? auth.currentUser?.uid ?? '',
        reviewedByLabel: res.feedback.reviewedByLabel ?? 'Moderator',
        reviewedAt: res.feedback.reviewedAt ?? new Date().toISOString(),
        updatedAt: res.feedback.updatedAt ?? new Date().toISOString(),
      },
      { merge: true },
    );
  } catch {
    // Non-fatal if client Firestore update isn't applicable (e.g., server-only item)
  }

  return res;
}


