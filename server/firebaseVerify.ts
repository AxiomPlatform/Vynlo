import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { ServiceAccount } from 'firebase-admin/app';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import type { ModeratorRole } from '../src/lib/modPermissions.ts';

export const FIREBASE_PROJECT_ID =
  (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'vynloacc').trim();

export const BOOTSTRAP_OWNER_EMAIL = (
  process.env.VYNLO_OWNER_EMAIL || 'abdirahmanxprog@gmail.com'
)
  .trim()
  .toLowerCase();

const FIREBASE_JWKS_URL = new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
);

const jwks = createRemoteJWKSet(FIREBASE_JWKS_URL);

let configChecked = false;
let parsedServiceAccount: ServiceAccount | null = null;
let adminInitPromise: Promise<boolean> | null = null;
let cachedAdminAuth: Auth | null = null;
let cachedAdminFirestore: Firestore | null = null;

function readServiceAccountConfig(): ServiceAccount | null {
  if (configChecked) return parsedServiceAccount;
  configChecked = true;

  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!rawJson) {
    parsedServiceAccount = null;
    return null;
  }

  try {
    const parsed = JSON.parse(rawJson) as ServiceAccount;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (!parsed.privateKey && !(parsed as Record<string, unknown>).private_key)
    ) {
      parsedServiceAccount = null;
      return null;
    }
    parsedServiceAccount = parsed;
    return parsed;
  } catch (err) {
    console.warn(
      '[mod-auth] FIREBASE_SERVICE_ACCOUNT_JSON could not be parsed; continuing with JWKS-only verification.',
      err instanceof Error ? err.message : '',
    );
    parsedServiceAccount = null;
    return null;
  }
}

async function ensureFirebaseAdminApp(): Promise<boolean> {
  const sa = readServiceAccountConfig();
  if (!sa) return false;
  if (!adminInitPromise) {
    adminInitPromise = (async () => {
      try {
        const appPkg = 'firebase-admin/app';
        const appMod = (await import(appPkg)) as typeof import('firebase-admin/app');
        if (appMod.getApps().length === 0) {
          appMod.initializeApp({
            credential: appMod.cert(sa),
            projectId: FIREBASE_PROJECT_ID,
          });
        }
        return true;
      } catch (err) {
        console.warn(
          '[mod-auth] Could not load firebase-admin; continuing with JWKS-only verification.',
          err instanceof Error ? err.message : '',
        );
        return false;
      }
    })();
  }
  return adminInitPromise;
}

async function getAdminAuth(): Promise<Auth | null> {
  if (cachedAdminAuth) return cachedAdminAuth;
  if (!(await ensureFirebaseAdminApp())) return null;
  try {
    const authPkg = 'firebase-admin/auth';
    const authMod = (await import(authPkg)) as typeof import('firebase-admin/auth');
    cachedAdminAuth = authMod.getAuth();
    return cachedAdminAuth;
  } catch {
    return null;
  }
}

export function isFirebaseAdminConfigured(): boolean {
  return readServiceAccountConfig() !== null;
}

export async function getAdminFirestore(): Promise<Firestore | null> {
  if (cachedAdminFirestore) return cachedAdminFirestore;
  if (!(await ensureFirebaseAdminApp())) return null;
  try {
    const fsPkg = 'firebase-admin/firestore';
    const fsMod = (await import(fsPkg)) as typeof import('firebase-admin/firestore');
    cachedAdminFirestore = fsMod.getFirestore();
    return cachedAdminFirestore;
  } catch {
    return null;
  }
}

export type VerifiedFirebaseIdentity = {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoUrl?: string;
  signInProvider: string;
  linkedProviders: string[];
  authTime?: string;
  customClaimRole?: ModeratorRole;
};

function extractFirebaseProviders(rawFirebaseClaim: unknown): {
  signInProvider: string;
  linkedProviders: string[];
} {
  if (!rawFirebaseClaim || typeof rawFirebaseClaim !== 'object') {
    return { signInProvider: 'password', linkedProviders: [] };
  }
  const fb = rawFirebaseClaim as {
    sign_in_provider?: unknown;
    identities?: Record<string, unknown>;
  };
  const primary =
    typeof fb.sign_in_provider === 'string' && fb.sign_in_provider.trim()
      ? fb.sign_in_provider.trim()
      : 'password';
  const linked = new Set<string>([primary]);
  if (fb.identities && typeof fb.identities === 'object') {
    for (const key of Object.keys(fb.identities)) {
      if (key === 'email') linked.add('password');
      else if (key) linked.add(key);
    }
  }
  return { signInProvider: primary, linkedProviders: Array.from(linked) };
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

/**
 * Cryptographically verifies a Firebase Auth ID token using either Firebase Admin SDK
 * (when configured) or Google's official SecureToken RS256 JWKS endpoint.
 * Never trusts client-supplied UID, email, or role claims.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
): Promise<VerifiedFirebaseIdentity> {
  if (!idToken || idToken.length < 20 || idToken.length > 8192) {
    throw new Error('Invalid authentication token.');
  }

  const adminAuth = await getAdminAuth();
  if (adminAuth) {
    const decoded = await adminAuth.verifyIdToken(idToken, true);
    if (!decoded.uid || !decoded.email) {
      throw new Error('Token missing required account claims.');
    }
    const rawClaim = (decoded as Record<string, unknown>).modRole;
    const customClaimRole =
      rawClaim === 'owner' ||
      rawClaim === 'senior_moderator' ||
      rawClaim === 'moderator' ||
      rawClaim === 'junior_moderator'
        ? rawClaim
        : undefined;
    const { signInProvider, linkedProviders } = extractFirebaseProviders(decoded.firebase);

    return {
      uid: decoded.uid,
      email: decoded.email.trim().toLowerCase(),
      emailVerified: decoded.email_verified === true,
      displayName: typeof decoded.name === 'string' ? decoded.name : '',
      photoUrl: safeHttpUrl(decoded.picture),
      signInProvider,
      linkedProviders,
      authTime:
        typeof decoded.auth_time === 'number' && decoded.auth_time > 0
          ? new Date(decoded.auth_time * 1000).toISOString()
          : undefined,
      customClaimRole,
    };
  }

  const issuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  const { payload } = await jwtVerify(idToken, jwks, {
    algorithms: ['RS256'],
    issuer,
    audience: FIREBASE_PROJECT_ID,
  });

  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true;
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : 0;
  const nowSec = Math.floor(Date.now() / 1000);

  if (!sub || sub.length > 128 || !email) {
    throw new Error('Token missing required identity claims.');
  }
  if (authTime <= 0 || authTime > nowSec + 60) {
    throw new Error('Token auth_time is invalid.');
  }

  const rawClaim = (payload as Record<string, unknown>).modRole;
  const customClaimRole =
    rawClaim === 'owner' ||
    rawClaim === 'senior_moderator' ||
    rawClaim === 'moderator' ||
    rawClaim === 'junior_moderator'
      ? rawClaim
      : undefined;
  const { signInProvider, linkedProviders } = extractFirebaseProviders(
    (payload as Record<string, unknown>).firebase,
  );

  return {
    uid: sub,
    email,
    emailVerified,
    displayName: typeof payload.name === 'string' ? payload.name : '',
    photoUrl: safeHttpUrl((payload as Record<string, unknown>).picture),
    signInProvider,
    linkedProviders,
    authTime: new Date(authTime * 1000).toISOString(),
    customClaimRole,
  };
}

/**
 * Syncs authoritative Firebase Auth custom claims when Firebase Admin SDK is configured.
 * Returns true if claims were successfully pushed to Firebase Auth, false otherwise.
 */
export async function syncFirebaseModCustomClaim(
  uid: string,
  role: ModeratorRole | null,
): Promise<boolean> {
  if (!uid || uid.startsWith('pending_')) return false;
  const auth = await getAdminAuth();
  if (!auth) return false;
  try {
    const userRecord = await auth.getUser(uid);
    const existing = userRecord.customClaims ?? {};
    const nextClaims: Record<string, unknown> = { ...existing };
    if (role) {
      nextClaims.modRole = role;
      delete nextClaims.modRevokedAt;
    } else {
      delete nextClaims.modRole;
      nextClaims.modRevokedAt = Date.now();
    }
    await auth.setCustomUserClaims(uid, nextClaims);
    if (!role) {
      // Force immediate refresh-token revocation when moderator permissions are removed
      await auth.revokeRefreshTokens(uid);
    }
    return true;
  } catch (err) {
    console.warn(
      '[mod-auth] Could not sync custom claims for uid:',
      uid,
      err instanceof Error ? err.message : '',
    );
    return false;
  }
}

export async function lookupFirebaseUidByEmail(
  email: string,
): Promise<{ uid: string; email: string; displayName: string } | null> {
  const auth = await getAdminAuth();
  if (!auth) return null;
  try {
    const rec = await auth.getUserByEmail(email.trim().toLowerCase());
    return {
      uid: rec.uid,
      email: (rec.email ?? email).trim().toLowerCase(),
      displayName: rec.displayName ?? '',
    };
  } catch {
    return null;
  }
}

export async function disableFirebaseUser(uid: string): Promise<boolean> {
  if (!uid || uid.startsWith('user_') || uid.startsWith('pending_')) return false;
  const auth = await getAdminAuth();
  if (!auth) return false;
  try {
    await auth.updateUser(uid, { disabled: true });
    await auth.revokeRefreshTokens(uid);
    return true;
  } catch {
    return false;
  }
}

export async function enableFirebaseUser(uid: string): Promise<boolean> {
  if (!uid || uid.startsWith('user_') || uid.startsWith('pending_')) return false;
  const auth = await getAdminAuth();
  if (!auth) return false;
  try {
    await auth.updateUser(uid, { disabled: false });
    return true;
  } catch {
    return false;
  }
}

export async function listFirebaseAuthUsers(maxResults = 250): Promise<
  Array<{
    uid: string;
    email: string;
    emailVerified: boolean;
    displayName: string;
    photoUrl?: string;
    phoneNumber?: string;
    disabled: boolean;
    createdAt?: string;
    lastSignInAt?: string;
    lastRefreshAt?: string;
    tokensValidAfterAt?: string;
    customClaims?: Record<string, unknown>;
    providerData: Array<{
      providerId: string;
      email?: string;
      displayName?: string;
      photoUrl?: string;
    }>;
  }>
> {
  const auth = await getAdminAuth();
  if (!auth) return [];
  try {
    const result = await auth.listUsers(Math.min(500, Math.max(1, maxResults)));
    return result.users.map((u) => ({
      uid: u.uid,
      email: (u.email ?? '').trim().toLowerCase(),
      emailVerified: u.emailVerified === true,
      displayName: u.displayName ?? '',
      photoUrl: safeHttpUrl(u.photoURL),
      phoneNumber: u.phoneNumber || undefined,
      disabled: u.disabled === true,
      createdAt: u.metadata.creationTime || undefined,
      lastSignInAt: u.metadata.lastSignInTime || undefined,
      lastRefreshAt: u.metadata.lastRefreshTime || undefined,
      tokensValidAfterAt: u.tokensValidAfterTime || undefined,
      customClaims: u.customClaims ? { ...u.customClaims } : undefined,
      providerData: (u.providerData ?? []).map((p) => ({
        providerId: p.providerId || 'password',
        email: p.email || undefined,
        displayName: p.displayName || undefined,
        photoUrl: safeHttpUrl(p.photoURL),
      })),
    }));
  } catch {
    return [];
  }
}
