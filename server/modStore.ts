import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir.ts';
import {
  DEFAULT_INACTIVITY_SECONDS,
  DEFAULT_MAX_SESSION_MINUTES,
  MAX_INACTIVITY_SECONDS,
  MAX_SESSION_MINUTES,
  MIN_INACTIVITY_SECONDS,
  MIN_SESSION_MINUTES,
  ROLE_DEFINITIONS,
  SUSPENSIONS_FOR_BAN_REVIEW,
  WARNINGS_FOR_AUTO_SUSPENSION,
  type AccountSanctionItem,
  type AuditActionResult,
  type AuditEntry,
  type BetaFeedbackCategory,
  type BetaFeedbackItem,
  type BetaFeedbackStatus,
  type ModActiveSessionView,
  type ModeratorRecordView,
  type ModeratorRole,
  type ModPasskeySummary,
  type ModReportItem,
  type ModReportNote,
  type ModReportStatus,
  type ModUserAnnotation,
  type ModUserNote,
  type SensitiveActionId,
  type UserEnforcementStatus,
} from '../src/lib/modPermissions.ts';
import { BOOTSTRAP_OWNER_EMAIL, FIREBASE_PROJECT_ID } from './firebaseVerify.ts';

/**
 * Stored WebAuthn public credential (server-side ONLY — NEVER written to Firestore,
 * and NEVER contains any private key material).
 */
export type StoredPasskey = {
  id: string; // base64url credentialID
  uid: string;
  label: string;
  publicKeyBase64: string; // COSE public key bytes (base64)
  counter: number;
  deviceType: string;
  backedUp: boolean;
  transports: string[];
  createdAt: string;
  lastUsedAt?: string;
};

export type StoredModerator = {
  uid: string; // Real Firebase UID once signed in, or `pending_<hash>` if invited by email before first login
  email: string; // lowercase verified email
  displayLabel: string;
  role: ModeratorRole;
  status: 'active' | 'revoked';
  isBootstrapOwner: boolean;
  assignedByUid: string;
  assignedAt: string;
  updatedAt: string;
  revokedAt?: string;
  revokedByUid?: string;
  customClaimsSynced: boolean;
};

export type ReportOverlay = {
  status: ModReportStatus;
  escalatedTo?: 'moderator' | 'senior_moderator' | 'owner';
  resolutionSummary?: string;
  contentRemoved?: boolean;
  updatedAt: string;
  notes: ModReportNote[];
};

export type StoredSignedInAccount = {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  username: string;
  photoUrl?: string;
  avatarColor?: string;
  avatarPreset?: string;
  phoneNumber?: string;
  signInProvider: string;
  linkedProviders: string[];
  providerDetails: Array<{
    providerId: string;
    email?: string;
    displayName?: string;
    photoUrl?: string;
  }>;
  authTime?: string;
  createdAt?: string;
  lastSignInAt?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  signInCount: number;
  onboardingCompleted?: boolean;
  gradeLevel?: string;
  bio?: string;
  followerCount?: number;
  followingCount?: number;
  timezone?: string;
  locale?: string;
  userAgentSummary?: string;
  ipMasked?: string;
};

type PersistedModState = {
  version: 2;
  config: {
    inactivityTimeoutSeconds: number;
    maxSessionDurationMinutes: number;
    requireStepUpForSensitiveActions: boolean;
    watchwords: string[];
    slowModeSeconds: number;
    modBannerMessage: string;
  };
  moderators: StoredModerator[];
  passkeys: StoredPasskey[];
  auditLogs: AuditEntry[];
  reportOverlays: Record<string, ReportOverlay>;
  manualReports: ModReportItem[];
  sanctions: AccountSanctionItem[];
  userAnnotations: Record<string, ModUserAnnotation>;
  signedInAccounts: Record<string, StoredSignedInAccount>;
  legalDocuments: Record<string, { title: string; content: string; updatedAt: string; updatedBy: string }>;
  betaFeedback: BetaFeedbackItem[];
};

export type ActiveModSession = {
  tokenHash: string;
  uid: string;
  email: string;
  role: ModeratorRole;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
  lastStepUpAt: number;
};

type PendingChallenge = {
  challenge: string;
  uid: string;
  purpose: 'register' | 'unlock' | 'step_up';
  action?: SensitiveActionId;
  sessionHash?: string;
  label?: string;
  createdAt: number;
  expiresAt: number;
};

type StepUpTicket = {
  ticketHash: string;
  sessionHash: string;
  uid: string;
  action: SensitiveActionId;
  expiresAt: number;
};

const DATA_DIR = resolveDataDir('.vynlo-mod-data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');
const SIGNING_KEY_PATH = path.resolve(DATA_DIR, 'signing.key');
const CHALLENGE_TTL_MS = 2 * 60 * 1000;
const STEP_UP_TICKET_TTL_MS = 60 * 1000;
const MAX_AUDIT_ENTRIES = 5000;

let cachedSigningSecret: Buffer | null = null;

function getModSigningSecret(): Buffer {
  if (cachedSigningSecret) return cachedSigningSecret;

  const envSecret = process.env.MOD_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    cachedSigningSecret = crypto.createHash('sha256').update(envSecret, 'utf8').digest();
    return cachedSigningSecret;
  }

  // On persistent Node hosts (local / Cloud Run), reuse or create a random 32-byte key on disk.
  if (!process.env.VERCEL) {
    try {
      if (fs.existsSync(SIGNING_KEY_PATH)) {
        const hex = fs.readFileSync(SIGNING_KEY_PATH, 'utf8').trim();
        if (/^[0-9a-f]{64}$/i.test(hex)) {
          cachedSigningSecret = Buffer.from(hex, 'hex');
          return cachedSigningSecret;
        }
      }
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      }
      const generated = crypto.randomBytes(32);
      fs.writeFileSync(SIGNING_KEY_PATH, generated.toString('hex'), {
        encoding: 'utf8',
        mode: 0o600,
      });
      cachedSigningSecret = generated;
      return cachedSigningSecret;
    } catch {
      // Fall through to deterministic server-derived secret
    }
  }

  // On Vercel serverless (or read-only FS), derive a consistent HMAC key across all Lambda instances.
  const material = [
    'vynlo-mod-hmac-v1',
    process.env.VERCEL_PROJECT_ID || process.env.VERCEL_GIT_REPO_ID || 'vynlo-runtime',
    FIREBASE_PROJECT_ID,
    BOOTSTRAP_OWNER_EMAIL,
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
    process.env.GEMINI_API_KEY || '',
  ].join('|');
  cachedSigningSecret = crypto.createHash('sha256').update(material, 'utf8').digest();
  return cachedSigningSecret;
}

type TokenPrefix = 'vms' | 'vch' | 'vsu' | 'vpk';

function signTokenPayload(prefix: TokenPrefix, payload: unknown): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getModSigningSecret())
    .update(`${prefix}.${payloadB64}`, 'utf8')
    .digest('base64url');
  return `${prefix}.${payloadB64}.${sigB64}`;
}

function verifyTokenPayload<T>(raw: string, expectedPrefix: TokenPrefix): T | null {
  if (!raw || typeof raw !== 'string' || raw.length > 8192) return null;
  const parts = raw.split('.');
  if (parts.length !== 3) return null;
  const [prefix, payloadB64, sigB64] = parts;
  if (prefix !== expectedPrefix || !payloadB64 || !sigB64) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getModSigningSecret())
      .update(`${prefix}.${payloadB64}`, 'utf8')
      .digest();
    const actualSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== actualSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;
    const decoded = Buffer.from(payloadB64, 'base64url').toString('utf8');
    return JSON.parse(decoded) as T;
  } catch {
    return null;
  }
}

function parseBoundedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '••••';
  const [local, domain] = parts;
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}••••@${domain}`;
}

export function maskUid(uid: string): string {
  if (!uid) return '••••';
  if (uid.length <= 6) return `••${uid.slice(-2)}`;
  return `${uid.slice(0, 3)}••••${uid.slice(-4)}`;
}

function computeAuditHash(entry: Omit<AuditEntry, 'entryHash'>): string {
  const canonical = JSON.stringify({
    id: entry.id,
    timestamp: entry.timestamp,
    actorUid: entry.actorUid,
    actorRole: entry.actorRole,
    permissionLevel: entry.permissionLevel,
    permissionUsed: entry.permissionUsed,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId,
    result: entry.result,
    summary: entry.summary,
    reason: entry.reason ?? '',
    prevHash: entry.prevHash,
  });
  return sha256Hex(canonical);
}

function createInitialState(): PersistedModState {
  const now = new Date().toISOString();
  const ownerPendingId = `pending_${sha256Hex(BOOTSTRAP_OWNER_EMAIL).slice(0, 16)}`;
  const ownerRecord: StoredModerator = {
    uid: ownerPendingId,
    email: BOOTSTRAP_OWNER_EMAIL,
    displayLabel: BOOTSTRAP_OWNER_EMAIL.split('@')[0] || 'owner',
    role: 'owner',
    status: 'active',
    isBootstrapOwner: true,
    assignedByUid: 'system_bootstrap',
    assignedAt: now,
    updatedAt: now,
    customClaimsSynced: false,
  };

  return {
    version: 2,
    config: {
      inactivityTimeoutSeconds: parseBoundedInt(
        process.env.MOD_INACTIVITY_SECONDS,
        DEFAULT_INACTIVITY_SECONDS,
        MIN_INACTIVITY_SECONDS,
        MAX_INACTIVITY_SECONDS,
      ),
      maxSessionDurationMinutes: parseBoundedInt(
        process.env.MOD_MAX_SESSION_MINUTES,
        DEFAULT_MAX_SESSION_MINUTES,
        MIN_SESSION_MINUTES,
        MAX_SESSION_MINUTES,
      ),
      requireStepUpForSensitiveActions: true,
      watchwords: [],
      slowModeSeconds: 0,
      modBannerMessage: '',
    },
    moderators: [ownerRecord],
    passkeys: [],
    auditLogs: [],
    reportOverlays: {},
    manualReports: [],
    sanctions: [],
    userAnnotations: {},
    signedInAccounts: {},
    legalDocuments: {
      privacy: {
        title: 'Privacy Policy',
        content: [
          'Effective Date: December 7, 2026',
          '',
          'Vynlo ("we", "our", or "us") is a student-focused social and learning platform. Protecting student privacy is central to how Vynlo is designed and operated. This Privacy Policy explains what information we collect, how we use it, and the controls you have over your data.',
          '',
          '1. Information We Collect',
          '- Account Information: When you create an account using email/password or Google Sign-In via Firebase Authentication, we process your email address, display name, unique username, verification status, and optional profile photo URL. Your email address is never shown publicly to other students.',
          '- Profile & Preferences: Optional bio, grade/level label, learning interests, privacy preferences, notification preferences, custom theme selections, and profile showcase items you choose to share.',
          '- Community & Learning Content: Posts, general discussions, questions, accepted answers, comments, replies, polls, resource links, bookmarks, study room notes/tasks/flashcards, and community onboarding responses you submit.',
          '- Safety & Moderation Records: Reports submitted by or about accounts, community warnings, active sanctions, and immutable moderator audit logs used to keep the platform safe.',
          '',
          '2. Data Minimization',
          '- We do not ask for or require your home address, phone number, government ID, or exact geolocation.',
          '- Passwords are handled exclusively by Firebase Authentication and are never stored in plaintext or accessible to Vynlo moderators.',
          '- Images shared in profiles, showcases, posts, or communities use external HTTPS URLs; you remain in control of what links you attach.',
          '',
          '3. How We Use Information',
          '- To operate, maintain, and improve Vynlo feeds, communities, Q&A, study groups, mentions, and notifications.',
          '- To personalize community discovery based on the interests you select in your profile.',
          '- To enforce our Terms & Conditions, prevent spam or abuse, investigate user reports, and protect student safety.',
          '',
          '4. Visibility & Your Privacy Controls',
          '- You can manage profile visibility and showcase audiences (everyone, followers, recent study group peers, allowed users list, or private) in Settings.',
          '- Public communities may allow moderators to cross-post community posts to the main discovery feed with clear community attribution; private communities remain accessible only to approved members.',
          '- You can edit or delete your own posts, comments, showcase items, and leave communities at any time.',
          '',
          '5. Data Sharing & Third Parties',
          '- We do not sell, rent, or trade student personal data to advertisers or third-party data brokers.',
          '- Core authentication and data hosting rely on Google Firebase services and our application backend strictly to deliver platform features.',
          '',
          '6. Security & Retention',
          '- Platform moderation actions require verified accounts and passkey-protected moderator sessions with automatic inactivity locks.',
          '- We retain account and safety records only as long as necessary to provide Vynlo services and enforce community safety.',
          '',
          '7. Updates to This Policy',
          '- Platform administrators may update this Privacy Policy as Vynlo evolves. The "Last updated" timestamp on this page always reflects the latest active version.',
        ].join('\n'),
        updatedAt: now,
        updatedBy: 'Vynlo Team',
      },
      terms: {
        title: 'Terms & Conditions',
        content: [
          'Effective Date: December 7, 2026',
          '',
          'Welcome to Vynlo. By creating an account, accessing, or using Vynlo, you agree to these Terms & Conditions ("Terms"). If you do not agree, please do not use the platform.',
          '',
          '1. Eligibility & Student Accounts',
          '- You must provide accurate registration details and verify your email address before posting, joining communities, or creating study rooms.',
          '- You are responsible for maintaining the security of your account and all activity that occurs under your credentials.',
          '- Impersonating other students, educators, community owners, or Vynlo platform staff is prohibited.',
          '',
          '2. Respectful Conduct & Safety',
          '- Treat peers with respect. Harassment, hate speech, bullying, threats, doxxing, or sexually explicit content are strictly prohibited.',
          '- Do not share private personal contact details (such as phone numbers, home addresses, or private emails) publicly.',
          '- Do not post spam, scams, malware, phishing links, or automated scraping/bot traffic.',
          '',
          '3. Academic Integrity',
          '- Vynlo is built to help students learn together through Q&A, shared notes, polls, and study rooms.',
          '- Help peers understand concepts rather than facilitating cheating on active exams or graded assessments where collaboration is prohibited.',
          '',
          '4. User Content & External Media',
          '- You retain ownership of the posts, comments, study materials, and custom profile themes you create.',
          '- By posting content on Vynlo, you grant us a limited, non-exclusive license to host, display, and distribute that content within the platform according to your visibility and community settings.',
          '- You are responsible for ensuring that any external image URLs or resource links you share are safe, lawful, and respectful of copyright.',
          '',
          '5. Communities & Community Roles',
          '- Verified students may create and manage communities with their own rules, channels, onboarding questions, and custom member roles.',
          '- Community owners, admins, and moderators may moderate posts, comments, and memberships within their community, provided their rules do not conflict with Vynlo platform rules.',
          '- Community roles apply only inside their respective community and do not represent official Vynlo platform staff.',
          '',
          '6. Reporting, Moderation & Enforcement',
          '- Students can report posts, comments, users, links, showcase images, and communities for review.',
          '- Platform moderators may remove violating content, issue warnings, apply temporary suspensions, or permanently ban accounts that breach these Terms.',
          '- Abusing the reporting system with malicious false reports is prohibited.',
          '',
          '7. Platform Availability & Changes',
          '- Vynlo is provided "as is" without warranties of uninterrupted availability. We may add, modify, or discontinue features over time.',
          '- We may update these Terms when needed. Continued use of Vynlo after updates are published constitutes acceptance of the revised Terms.',
        ].join('\n'),
        updatedAt: now,
        updatedBy: 'Vynlo Team',
      },
    },
    betaFeedback: [],
  };
}

class ModeratorStore {
  private state: PersistedModState;
  private sessions = new Map<string, ActiveModSession>();
  private challenges = new Map<string, PendingChallenge>();
  private stepUpTickets = new Map<string, StepUpTicket>();
  private consumedChallengeJtis = new Map<string, number>();
  private consumedStepUpJtis = new Map<string, number>();
  private revokedTokenHashes = new Map<string, number>();
  private revokedBeforeByUid = new Map<string, number>();
  private revokedOtherBeforeByKeepUid: { keepUid: string; cutoffMs: number } | null = null;

  constructor() {
    this.state = this.loadFromDisk();
    this.ensureBootstrapOwnerPresent();
  }

  private loadFromDisk(): PersistedModState {
    try {
      if (!fs.existsSync(STORE_PATH)) {
        const fresh = createInitialState();
        this.persistState(fresh);
        return fresh;
      }
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedModState> & { version?: number };
      const fallback = createInitialState();
      const isLegacyV1 = (parsed.version ?? 1) < 2;
      const rawIdle = parsed.config?.inactivityTimeoutSeconds;
      const rawMax = parsed.config?.maxSessionDurationMinutes;
      const migratedIdle =
        isLegacyV1 && rawIdle === 60
          ? DEFAULT_INACTIVITY_SECONDS
          : typeof rawIdle === 'number'
            ? Math.min(MAX_INACTIVITY_SECONDS, Math.max(MIN_INACTIVITY_SECONDS, Math.floor(rawIdle)))
            : fallback.config.inactivityTimeoutSeconds;
      const migratedMax =
        isLegacyV1 && rawMax === 30
          ? DEFAULT_MAX_SESSION_MINUTES
          : typeof rawMax === 'number'
            ? Math.min(MAX_SESSION_MINUTES, Math.max(MIN_SESSION_MINUTES, Math.floor(rawMax)))
            : fallback.config.maxSessionDurationMinutes;

      const loaded: PersistedModState = {
        version: 2,
        config: {
          inactivityTimeoutSeconds: migratedIdle,
          maxSessionDurationMinutes: migratedMax,
          requireStepUpForSensitiveActions: true,
          watchwords: Array.isArray(parsed.config?.watchwords)
            ? parsed.config!.watchwords
                .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
                .map((w) => w.trim().toLowerCase().slice(0, 40))
                .slice(0, 50)
            : [],
          slowModeSeconds:
            typeof parsed.config?.slowModeSeconds === 'number' && Number.isFinite(parsed.config.slowModeSeconds)
              ? Math.min(3600, Math.max(0, Math.floor(parsed.config.slowModeSeconds)))
              : 0,
          modBannerMessage:
            typeof parsed.config?.modBannerMessage === 'string'
              ? parsed.config.modBannerMessage.trim().slice(0, 240)
              : '',
        },
        moderators: Array.isArray(parsed.moderators) ? parsed.moderators : fallback.moderators,
        passkeys: Array.isArray(parsed.passkeys) ? parsed.passkeys : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        reportOverlays:
          parsed.reportOverlays && typeof parsed.reportOverlays === 'object'
            ? parsed.reportOverlays
            : {},
        manualReports: Array.isArray(parsed.manualReports) ? parsed.manualReports : [],
        sanctions: Array.isArray(parsed.sanctions) ? parsed.sanctions : [],
        userAnnotations:
          parsed.userAnnotations && typeof parsed.userAnnotations === 'object'
            ? parsed.userAnnotations
            : {},
        signedInAccounts:
          parsed.signedInAccounts && typeof parsed.signedInAccounts === 'object'
            ? parsed.signedInAccounts
            : {},
        legalDocuments: {
          privacy:
            parsed.legalDocuments?.privacy &&
            typeof parsed.legalDocuments.privacy.content === 'string' &&
            parsed.legalDocuments.privacy.content.trim().length > 0
              ? {
                  title:
                    typeof parsed.legalDocuments.privacy.title === 'string' &&
                    parsed.legalDocuments.privacy.title.trim()
                      ? parsed.legalDocuments.privacy.title.trim()
                      : fallback.legalDocuments.privacy.title,
                  content: parsed.legalDocuments.privacy.content,
                  updatedAt:
                    typeof parsed.legalDocuments.privacy.updatedAt === 'string'
                      ? parsed.legalDocuments.privacy.updatedAt
                      : fallback.legalDocuments.privacy.updatedAt,
                  updatedBy:
                    typeof parsed.legalDocuments.privacy.updatedBy === 'string'
                      ? parsed.legalDocuments.privacy.updatedBy
                      : 'Vynlo Team',
                }
              : fallback.legalDocuments.privacy,
          terms:
            parsed.legalDocuments?.terms &&
            typeof parsed.legalDocuments.terms.content === 'string' &&
            parsed.legalDocuments.terms.content.trim().length > 0
              ? {
                  title:
                    typeof parsed.legalDocuments.terms.title === 'string' &&
                    parsed.legalDocuments.terms.title.trim()
                      ? parsed.legalDocuments.terms.title.trim()
                      : fallback.legalDocuments.terms.title,
                  content: parsed.legalDocuments.terms.content,
                  updatedAt:
                    typeof parsed.legalDocuments.terms.updatedAt === 'string'
                      ? parsed.legalDocuments.terms.updatedAt
                      : fallback.legalDocuments.terms.updatedAt,
                  updatedBy:
                    typeof parsed.legalDocuments.terms.updatedBy === 'string'
                      ? parsed.legalDocuments.terms.updatedBy
                      : 'Vynlo Team',
                }
              : fallback.legalDocuments.terms,
        },
        betaFeedback: Array.isArray(parsed.betaFeedback) ? parsed.betaFeedback : [],
      };
      if (isLegacyV1) {
        this.persistState(loaded);
      }
      return loaded;
    } catch {
      const fresh = createInitialState();
      this.persistState(fresh);
      return fresh;
    }
  }

  private persistState(target: PersistedModState = this.state): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      }
      const tmpPath = `${STORE_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(target, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, STORE_PATH);
    } catch (err) {
      console.error(
        '[mod-store] Failed to persist state:',
        err instanceof Error ? err.message : 'unknown error',
      );
    }
  }

  private ensureBootstrapOwnerPresent(): void {
    const existing = this.state.moderators.find(
      (m) => m.email.toLowerCase() === BOOTSTRAP_OWNER_EMAIL,
    );
    if (!existing) {
      const now = new Date().toISOString();
      this.state.moderators.unshift({
        uid: `pending_${sha256Hex(BOOTSTRAP_OWNER_EMAIL).slice(0, 16)}`,
        email: BOOTSTRAP_OWNER_EMAIL,
        displayLabel: BOOTSTRAP_OWNER_EMAIL.split('@')[0] || 'owner',
        role: 'owner',
        status: 'active',
        isBootstrapOwner: true,
        assignedByUid: 'system_bootstrap',
        assignedAt: now,
        updatedAt: now,
        customClaimsSynced: false,
      });
      this.persistState();
    } else if (existing.role !== 'owner' || existing.status !== 'active' || !existing.isBootstrapOwner) {
      existing.role = 'owner';
      existing.status = 'active';
      existing.isBootstrapOwner = true;
      existing.updatedAt = new Date().toISOString();
      this.persistState();
    }
  }

  getConfig() {
    return {
      ...this.state.config,
      watchwords: [...this.state.config.watchwords],
    };
  }

  updateConfig(params: {
    inactivityTimeoutSeconds?: number;
    maxSessionDurationMinutes?: number;
    watchwords?: string[];
    slowModeSeconds?: number;
    modBannerMessage?: string;
  }) {
    if (typeof params.inactivityTimeoutSeconds === 'number' && Number.isFinite(params.inactivityTimeoutSeconds)) {
      this.state.config.inactivityTimeoutSeconds = Math.min(
        MAX_INACTIVITY_SECONDS,
        Math.max(MIN_INACTIVITY_SECONDS, Math.floor(params.inactivityTimeoutSeconds)),
      );
    }
    if (typeof params.maxSessionDurationMinutes === 'number' && Number.isFinite(params.maxSessionDurationMinutes)) {
      this.state.config.maxSessionDurationMinutes = Math.min(
        MAX_SESSION_MINUTES,
        Math.max(MIN_SESSION_MINUTES, Math.floor(params.maxSessionDurationMinutes)),
      );
    }
    if (Array.isArray(params.watchwords)) {
      const unique = new Set<string>();
      for (const raw of params.watchwords) {
        if (typeof raw !== 'string') continue;
        const clean = raw.trim().toLowerCase().slice(0, 40);
        if (clean.length >= 2) unique.add(clean);
        if (unique.size >= 50) break;
      }
      this.state.config.watchwords = Array.from(unique);
    }
    if (typeof params.slowModeSeconds === 'number' && Number.isFinite(params.slowModeSeconds)) {
      this.state.config.slowModeSeconds = Math.min(
        3600,
        Math.max(0, Math.floor(params.slowModeSeconds)),
      );
    }
    if (typeof params.modBannerMessage === 'string') {
      this.state.config.modBannerMessage = params.modBannerMessage.trim().slice(0, 240);
    }
    this.state.config.requireStepUpForSensitiveActions = true;
    this.persistState();
    return this.getConfig();
  }

  /**
   * Resolves an active moderator for a cryptographically verified Firebase user.
   * Automatically binds the real Firebase UID when a pending invited email (or bootstrap Owner)
   * authenticates for the first time.
   */
  resolveActiveModerator(uid: string, email: string, displayName?: string): StoredModerator | null {
    const cleanEmail = email.trim().toLowerCase();
    let record = this.state.moderators.find((m) => m.uid === uid);

    if (!record) {
      record = this.state.moderators.find(
        (m) => m.email.toLowerCase() === cleanEmail && m.uid.startsWith('pending_'),
      );
      if (record) {
        const oldUid = record.uid;
        record.uid = uid;
        if (displayName && displayName.trim()) {
          record.displayLabel = displayName.trim().slice(0, 40);
        }
        record.updatedAt = new Date().toISOString();
        // Migrate any passkey keyed by oldUid just in case
        for (const pk of this.state.passkeys) {
          if (pk.uid === oldUid) pk.uid = uid;
        }
        this.persistState();
      }
    }

    if (!record || record.status !== 'active') {
      return null;
    }

    if (record.email !== cleanEmail) {
      record.email = cleanEmail;
      record.updatedAt = new Date().toISOString();
      this.persistState();
    }

    return record;
  }

  getModeratorByUid(uid: string): StoredModerator | null {
    return this.state.moderators.find((m) => m.uid === uid) ?? null;
  }

  getModeratorByEmail(email: string): StoredModerator | null {
    const clean = email.trim().toLowerCase();
    return this.state.moderators.find((m) => m.email.toLowerCase() === clean) ?? null;
  }

  listModeratorViews(includeFullEmails: boolean): ModeratorRecordView[] {
    this.pruneExpiredSessions();
    return [...this.state.moderators]
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return ROLE_DEFINITIONS[b.role].level - ROLE_DEFINITIONS[a.role].level;
      })
      .map((m) => {
        const passkeyCount = this.state.passkeys.filter((p) => p.uid === m.uid).length;
        let activeSessionCount = 0;
        for (const s of this.sessions.values()) {
          if (s.uid === m.uid) activeSessionCount++;
        }
        return {
          uid: m.uid,
          email: includeFullEmails ? m.email : '',
          emailMasked: maskEmail(m.email),
          displayLabel: m.displayLabel || m.email.split('@')[0] || 'moderator',
          role: m.role,
          status: m.status,
          isBootstrapOwner: m.isBootstrapOwner,
          passkeyCount,
          activeSessionCount,
          assignedByUid: m.assignedByUid,
          assignedAt: m.assignedAt,
          updatedAt: m.updatedAt,
          revokedAt: m.revokedAt,
          revokedByUid: m.revokedByUid,
          customClaimsSynced: m.customClaimsSynced,
        };
      });
  }

  upsertModerator(params: {
    uid: string | null;
    email: string;
    displayLabel?: string;
    role: ModeratorRole;
    assignedByUid: string;
    customClaimsSynced: boolean;
  }): { record: StoredModerator; previousRole: ModeratorRole | null; isNew: boolean } {
    const cleanEmail = params.email.trim().toLowerCase();
    const now = new Date().toISOString();

    let existing =
      (params.uid ? this.state.moderators.find((m) => m.uid === params.uid) : undefined) ??
      this.state.moderators.find((m) => m.email.toLowerCase() === cleanEmail);

    if (existing) {
      const previousRole = existing.status === 'active' ? existing.role : null;
      if (params.uid && existing.uid.startsWith('pending_')) {
        existing.uid = params.uid;
      }
      existing.email = cleanEmail;
      if (params.displayLabel && params.displayLabel.trim()) {
        existing.displayLabel = params.displayLabel.trim().slice(0, 40);
      }
      existing.role = params.role;
      existing.status = 'active';
      existing.assignedByUid = params.assignedByUid;
      existing.updatedAt = now;
      existing.customClaimsSynced = params.customClaimsSynced;
      delete existing.revokedAt;
      delete existing.revokedByUid;

      // Update role on any active sessions immediately (or drop if demoted!)
      if (previousRole && ROLE_DEFINITIONS[params.role].level < ROLE_DEFINITIONS[previousRole].level) {
        this.terminateSessionsForUser(existing.uid);
      } else {
        for (const s of this.sessions.values()) {
          if (s.uid === existing.uid) s.role = params.role;
        }
      }

      this.persistState();
      return { record: existing, previousRole, isNew: false };
    }

    const uid = params.uid || `pending_${sha256Hex(cleanEmail).slice(0, 16)}`;
    const created: StoredModerator = {
      uid,
      email: cleanEmail,
      displayLabel:
        (params.displayLabel && params.displayLabel.trim().slice(0, 40)) ||
        cleanEmail.split('@')[0] ||
        'moderator',
      role: params.role,
      status: 'active',
      isBootstrapOwner: false,
      assignedByUid: params.assignedByUid,
      assignedAt: now,
      updatedAt: now,
      customClaimsSynced: params.customClaimsSynced,
    };
    this.state.moderators.push(created);
    this.persistState();
    return { record: created, previousRole: null, isNew: true };
  }

  revokeModerator(targetUid: string, revokedByUid: string, customClaimsSynced: boolean): {
    record: StoredModerator | null;
    terminatedSessions: number;
  } {
    const existing = this.state.moderators.find((m) => m.uid === targetUid);
    if (!existing) return { record: null, terminatedSessions: 0 };

    const now = new Date().toISOString();
    existing.status = 'revoked';
    existing.revokedAt = now;
    existing.revokedByUid = revokedByUid;
    existing.updatedAt = now;
    existing.customClaimsSynced = customClaimsSynced;

    const terminatedSessions = this.terminateSessionsForUser(targetUid);
    this.persistState();
    return { record: existing, terminatedSessions };
  }

  setModeratorClaimsSynced(uid: string, synced: boolean): void {
    const rec = this.state.moderators.find((m) => m.uid === uid);
    if (rec && rec.customClaimsSynced !== synced) {
      rec.customClaimsSynced = synced;
      this.persistState();
    }
  }

  // ---------------------------------------------------------------------------
  // WebAuthn Public Credentials (server-side ONLY — zero private keys)
  // ---------------------------------------------------------------------------
  getPasskeysForUser(uid: string): StoredPasskey[] {
    return this.state.passkeys.filter((p) => p.uid === uid);
  }

  listPasskeySummaries(uid: string): ModPasskeySummary[] {
    return this.getPasskeysForUser(uid).map((p) => ({
      id: p.id,
      label: p.label,
      deviceType: p.deviceType,
      backedUp: p.backedUp,
      createdAt: p.createdAt,
      lastUsedAt: p.lastUsedAt,
    }));
  }

  getPasskeyById(uid: string, credentialId: string): StoredPasskey | null {
    return (
      this.state.passkeys.find((p) => p.uid === uid && p.id === credentialId) ?? null
    );
  }

  savePasskey(pk: StoredPasskey): void {
    const idx = this.state.passkeys.findIndex((p) => p.id === pk.id);
    if (idx >= 0) {
      this.state.passkeys[idx] = pk;
    } else {
      this.state.passkeys.push(pk);
    }
    this.persistState();
  }

  signPasskeyBlob(pk: StoredPasskey): string {
    return signTokenPayload('vpk', { v: 1, pk });
  }

  importPasskeyBlobs(uid: string, blobs: unknown): StoredPasskey[] {
    if (!Array.isArray(blobs) || blobs.length === 0) {
      return this.getPasskeysForUser(uid);
    }

    let changed = false;
    for (const raw of blobs.slice(0, 20)) {
      if (typeof raw !== 'string') continue;
      const parsed = verifyTokenPayload<{ v?: number; pk?: StoredPasskey }>(raw, 'vpk');
      if (!parsed || parsed.v !== 1 || !parsed.pk || parsed.pk.uid !== uid) continue;
      const incoming = parsed.pk;
      if (
        typeof incoming.id !== 'string' ||
        !incoming.id ||
        typeof incoming.publicKeyBase64 !== 'string' ||
        !incoming.publicKeyBase64
      ) {
        continue;
      }

      const normalized: StoredPasskey = {
        id: incoming.id,
        uid,
        label: typeof incoming.label === 'string' && incoming.label ? incoming.label.slice(0, 64) : 'Moderator Passkey',
        publicKeyBase64: incoming.publicKeyBase64,
        counter: typeof incoming.counter === 'number' && Number.isFinite(incoming.counter) ? incoming.counter : 0,
        deviceType: typeof incoming.deviceType === 'string' ? incoming.deviceType : 'singleDevice',
        backedUp: Boolean(incoming.backedUp),
        transports: Array.isArray(incoming.transports)
          ? incoming.transports.filter((t): t is string => typeof t === 'string')
          : [],
        createdAt: typeof incoming.createdAt === 'string' ? incoming.createdAt : new Date().toISOString(),
        lastUsedAt: typeof incoming.lastUsedAt === 'string' ? incoming.lastUsedAt : undefined,
      };

      const existingIdx = this.state.passkeys.findIndex(
        (p) => p.uid === uid && p.id === normalized.id,
      );
      if (existingIdx < 0) {
        this.state.passkeys.push(normalized);
        changed = true;
      } else {
        const existing = this.state.passkeys[existingIdx];
        if (normalized.counter > existing.counter) {
          existing.counter = normalized.counter;
          changed = true;
        }
        if (
          normalized.lastUsedAt &&
          (!existing.lastUsedAt || normalized.lastUsedAt > existing.lastUsedAt)
        ) {
          existing.lastUsedAt = normalized.lastUsedAt;
          changed = true;
        }
      }
    }

    if (changed) {
      this.persistState();
    }
    return this.getPasskeysForUser(uid);
  }

  updatePasskeyUsage(credentialId: string, newCounter: number): StoredPasskey | null {
    const pk = this.state.passkeys.find((p) => p.id === credentialId);
    if (!pk) return null;
    pk.counter = newCounter;
    pk.lastUsedAt = new Date().toISOString();
    this.persistState();
    return pk;
  }

  deletePasskey(uid: string, credentialId: string): boolean {
    const before = this.state.passkeys.length;
    this.state.passkeys = this.state.passkeys.filter(
      (p) => !(p.uid === uid && p.id === credentialId),
    );
    if (this.state.passkeys.length !== before) {
      this.persistState();
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Single-use WebAuthn Challenges (HMAC-signed for cross-instance Vercel support)
  // ---------------------------------------------------------------------------
  storeChallenge(entry: Omit<PendingChallenge, 'createdAt' | 'expiresAt'>): string {
    const now = Date.now();
    for (const [key, ch] of this.challenges.entries()) {
      if (ch.expiresAt <= now) this.challenges.delete(key);
    }
    for (const [jti, exp] of this.consumedChallengeJtis.entries()) {
      if (exp <= now) this.consumedChallengeJtis.delete(jti);
    }

    const expiresAt = now + CHALLENGE_TTL_MS;
    const jti = crypto.randomBytes(12).toString('base64url');
    const id = signTokenPayload('vch', {
      v: 1,
      jti,
      challenge: entry.challenge,
      uid: entry.uid,
      purpose: entry.purpose,
      action: entry.action,
      sessionHash: entry.sessionHash,
      label: entry.label,
      iat: now,
      exp: expiresAt,
    });

    this.challenges.set(id, {
      ...entry,
      createdAt: now,
      expiresAt,
    });
    return id;
  }

  consumeChallenge(
    challengeId: string,
    uid: string,
    purpose: PendingChallenge['purpose'],
  ): PendingChallenge | null {
    const now = Date.now();
    for (const [jti, exp] of this.consumedChallengeJtis.entries()) {
      if (exp <= now) this.consumedChallengeJtis.delete(jti);
    }

    const entry = this.challenges.get(challengeId);
    this.challenges.delete(challengeId);

    if (challengeId.startsWith('vch.')) {
      const payload = verifyTokenPayload<{
        v?: number;
        jti?: string;
        challenge?: string;
        uid?: string;
        purpose?: PendingChallenge['purpose'];
        action?: SensitiveActionId;
        sessionHash?: string;
        label?: string;
        iat?: number;
        exp?: number;
      }>(challengeId, 'vch');
      if (!payload || payload.v !== 1 || !payload.jti || !payload.challenge) return null;
      if (payload.uid !== uid || payload.purpose !== purpose) return null;
      if (typeof payload.exp !== 'number' || now > payload.exp) return null;
      if (this.consumedChallengeJtis.has(payload.jti)) return null;
      this.consumedChallengeJtis.set(payload.jti, payload.exp);
      return {
        challenge: payload.challenge,
        uid: payload.uid,
        purpose: payload.purpose,
        action: payload.action,
        sessionHash: payload.sessionHash,
        label: payload.label,
        createdAt: typeof payload.iat === 'number' ? payload.iat : now,
        expiresAt: payload.exp,
      };
    }

    if (!entry) return null;
    if (entry.uid !== uid || entry.purpose !== purpose) return null;
    if (now > entry.expiresAt) return null;
    return entry;
  }

  // ---------------------------------------------------------------------------
  // Server-Authoritative Moderator Sessions (stateless HMAC + warm idle tracking)
  // ---------------------------------------------------------------------------
  createSession(mod: StoredModerator): { token: string; session: ActiveModSession } {
    this.pruneExpiredSessions();
    const now = Date.now();
    const expiresAt = now + this.state.config.maxSessionDurationMinutes * 60_000;
    const rawToken = signTokenPayload('vms', {
      v: 1,
      sid: crypto.randomBytes(16).toString('base64url'),
      uid: mod.uid,
      email: mod.email,
      iat: now,
      exp: expiresAt,
    });
    const tokenHash = sha256Hex(rawToken);
    const session: ActiveModSession = {
      tokenHash,
      uid: mod.uid,
      email: mod.email,
      role: mod.role,
      createdAt: now,
      lastActivityAt: now,
      expiresAt,
      lastStepUpAt: now,
    };
    this.sessions.set(tokenHash, session);
    return { token: rawToken, session };
  }

  validateSession(
    rawToken: string,
    uid: string,
    touchActivity = true,
  ):
    | { ok: true; session: ActiveModSession; idleRemainingMs: number; sessionRemainingMs: number }
    | { ok: false; code: 'SESSION_MISSING' | 'SESSION_IDLE_EXPIRED' | 'SESSION_MAX_EXPIRED' | 'ROLE_REVOKED' } {
    if (!rawToken || rawToken.length < 20) {
      return { ok: false, code: 'SESSION_MISSING' };
    }

    // Immediate revocation check against authoritative moderator table
    const mod = this.state.moderators.find((m) => m.uid === uid);
    if (!mod || mod.status !== 'active') {
      const tokenHash = sha256Hex(rawToken);
      this.sessions.delete(tokenHash);
      return { ok: false, code: 'ROLE_REVOKED' };
    }

    const now = Date.now();
    for (const [hash, exp] of this.revokedTokenHashes.entries()) {
      if (exp <= now) this.revokedTokenHashes.delete(hash);
    }

    const tokenHash = sha256Hex(rawToken);
    if (this.revokedTokenHashes.has(tokenHash)) {
      this.sessions.delete(tokenHash);
      return { ok: false, code: 'SESSION_MISSING' };
    }

    let session = this.sessions.get(tokenHash);

    // Rehydrate HMAC-signed session token on cold/other serverless Lambda instances
    if (!session && rawToken.startsWith('vms.')) {
      const payload = verifyTokenPayload<{
        v?: number;
        sid?: string;
        uid?: string;
        email?: string;
        iat?: number;
        exp?: number;
      }>(rawToken, 'vms');
      if (
        !payload ||
        payload.v !== 1 ||
        payload.uid !== uid ||
        typeof payload.iat !== 'number' ||
        typeof payload.exp !== 'number'
      ) {
        return { ok: false, code: 'SESSION_MISSING' };
      }

      const revokedBefore = this.revokedBeforeByUid.get(uid) ?? 0;
      if (revokedBefore > payload.iat) {
        return { ok: false, code: 'SESSION_MISSING' };
      }
      if (
        this.revokedOtherBeforeByKeepUid &&
        this.revokedOtherBeforeByKeepUid.keepUid !== uid &&
        this.revokedOtherBeforeByKeepUid.cutoffMs > payload.iat
      ) {
        return { ok: false, code: 'SESSION_MISSING' };
      }

      if (now > payload.exp) {
        return { ok: false, code: 'SESSION_MAX_EXPIRED' };
      }

      session = {
        tokenHash,
        uid: mod.uid,
        email: mod.email,
        role: mod.role,
        createdAt: payload.iat,
        lastActivityAt: now,
        expiresAt: payload.exp,
        lastStepUpAt: payload.iat,
      };
      this.sessions.set(tokenHash, session);
    }

    if (!session || session.uid !== uid) {
      return { ok: false, code: 'SESSION_MISSING' };
    }

    const idleLimitMs = this.state.config.inactivityTimeoutSeconds * 1000;

    if (now > session.expiresAt) {
      this.sessions.delete(tokenHash);
      this.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'session:lifecycle',
        action: 'session_expired_max_duration',
        targetType: 'session',
        targetId: tokenHash.slice(0, 12),
        result: 'denied',
        summary: 'Moderator session expired after reaching maximum allowed duration.',
      });
      return { ok: false, code: 'SESSION_MAX_EXPIRED' };
    }

    if (now - session.lastActivityAt > idleLimitMs) {
      this.sessions.delete(tokenHash);
      this.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'session:lifecycle',
        action: 'session_locked_inactivity',
        targetType: 'session',
        targetId: tokenHash.slice(0, 12),
        result: 'denied',
        summary: `Moderator session automatically locked after ${this.state.config.inactivityTimeoutSeconds}s of inactivity.`,
      });
      return { ok: false, code: 'SESSION_IDLE_EXPIRED' };
    }

    session.role = mod.role;
    if (touchActivity) {
      session.lastActivityAt = now;
    }

    return {
      ok: true,
      session,
      idleRemainingMs: Math.max(0, idleLimitMs - (now - session.lastActivityAt)),
      sessionRemainingMs: Math.max(0, session.expiresAt - now),
    };
  }

  destroySession(rawToken: string): ActiveModSession | null {
    if (!rawToken) return null;
    const tokenHash = sha256Hex(rawToken);
    let existing = this.sessions.get(tokenHash) ?? null;
    this.sessions.delete(tokenHash);

    const payload = rawToken.startsWith('vms.')
      ? verifyTokenPayload<{ uid?: string; email?: string; iat?: number; exp?: number }>(rawToken, 'vms')
      : null;
    const revokeUntil =
      typeof payload?.exp === 'number' && payload.exp > Date.now()
        ? payload.exp
        : Date.now() + MAX_SESSION_MINUTES * 60_000;
    this.revokedTokenHashes.set(tokenHash, revokeUntil);

    if (!existing && payload?.uid) {
      const mod = this.state.moderators.find((m) => m.uid === payload.uid);
      existing = {
        tokenHash,
        uid: payload.uid,
        email: mod?.email || payload.email || '',
        role: mod?.role || 'junior_moderator',
        createdAt: typeof payload.iat === 'number' ? payload.iat : Date.now(),
        lastActivityAt: Date.now(),
        expiresAt: revokeUntil,
        lastStepUpAt: Date.now(),
      };
    }

    // Drop any step-up tickets tied to this session
    for (const [k, t] of this.stepUpTickets.entries()) {
      if (t.sessionHash === tokenHash) this.stepUpTickets.delete(k);
    }
    return existing;
  }

  terminateSessionsForUser(uid: string): number {
    this.revokedBeforeByUid.set(uid, Date.now());
    let count = 0;
    for (const [hash, s] of this.sessions.entries()) {
      if (s.uid === uid) {
        this.sessions.delete(hash);
        this.revokedTokenHashes.set(hash, Math.max(s.expiresAt, Date.now() + 60_000));
        count++;
      }
    }
    for (const [k, t] of this.stepUpTickets.entries()) {
      if (t.uid === uid) this.stepUpTickets.delete(k);
    }
    return count;
  }

  terminateAllOtherSessions(keepUid: string): number {
    this.revokedOtherBeforeByKeepUid = { keepUid, cutoffMs: Date.now() };
    let count = 0;
    for (const [hash, s] of this.sessions.entries()) {
      if (s.uid !== keepUid) {
        this.sessions.delete(hash);
        this.revokedTokenHashes.set(hash, Math.max(s.expiresAt, Date.now() + 60_000));
        count++;
      }
    }
    for (const [k, t] of this.stepUpTickets.entries()) {
      if (t.uid !== keepUid) this.stepUpTickets.delete(k);
    }
    return count;
  }

  private pruneExpiredSessions(): void {
    const now = Date.now();
    const idleLimitMs = this.state.config.inactivityTimeoutSeconds * 1000;
    for (const [hash, s] of this.sessions.entries()) {
      if (now > s.expiresAt || now - s.lastActivityAt > idleLimitMs) {
        this.sessions.delete(hash);
      }
    }
  }

  getActiveSessionCount(): number {
    this.pruneExpiredSessions();
    return this.sessions.size;
  }

  listActiveSessionViews(currentTokenHash?: string): ModActiveSessionView[] {
    this.pruneExpiredSessions();
    const views: ModActiveSessionView[] = [];
    for (const s of this.sessions.values()) {
      const mod = this.state.moderators.find((m) => m.uid === s.uid);
      views.push({
        id: s.tokenHash.slice(0, 12),
        uid: s.uid,
        displayLabel: mod?.displayLabel || s.email.split('@')[0] || 'Moderator',
        emailMasked: maskEmail(s.email),
        role: s.role,
        createdAt: new Date(s.createdAt).toISOString(),
        lastActivityAt: new Date(s.lastActivityAt).toISOString(),
        expiresAt: new Date(s.expiresAt).toISOString(),
        isCurrent: Boolean(currentTokenHash && s.tokenHash === currentTokenHash),
      });
    }
    return views.sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  }

  terminateSessionByPrefix(sessionId: string): ActiveModSession | null {
    this.pruneExpiredSessions();
    if (!sessionId || sessionId.length < 8) return null;
    for (const [hash, s] of this.sessions.entries()) {
      if (hash.startsWith(sessionId)) {
        this.sessions.delete(hash);
        this.revokedTokenHashes.set(hash, Math.max(s.expiresAt, Date.now() + 60_000));
        for (const [k, t] of this.stepUpTickets.entries()) {
          if (t.sessionHash === hash) this.stepUpTickets.delete(k);
        }
        return s;
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Single-use Fresh Step-Up Passkey Tickets for Sensitive Actions
  // ---------------------------------------------------------------------------
  issueStepUpTicket(
    sessionHash: string,
    uid: string,
    action: SensitiveActionId,
  ): { ticket: string; expiresAt: number } {
    const now = Date.now();
    for (const [k, t] of this.stepUpTickets.entries()) {
      if (t.expiresAt <= now) this.stepUpTickets.delete(k);
    }
    for (const [jti, exp] of this.consumedStepUpJtis.entries()) {
      if (exp <= now) this.consumedStepUpJtis.delete(jti);
    }
    const expiresAt = now + STEP_UP_TICKET_TTL_MS;
    const raw = signTokenPayload('vsu', {
      v: 1,
      jti: crypto.randomBytes(12).toString('base64url'),
      sessionHash,
      uid,
      action,
      exp: expiresAt,
    });
    const ticketHash = sha256Hex(raw);
    this.stepUpTickets.set(ticketHash, {
      ticketHash,
      sessionHash,
      uid,
      action,
      expiresAt,
    });
    const session = this.sessions.get(sessionHash);
    if (session) session.lastStepUpAt = now;
    return { ticket: raw, expiresAt };
  }

  consumeStepUpTicket(
    rawTicket: string | undefined,
    sessionHash: string,
    uid: string,
    action: SensitiveActionId,
  ): boolean {
    if (!rawTicket || rawTicket.length < 16) return false;
    const now = Date.now();
    for (const [jti, exp] of this.consumedStepUpJtis.entries()) {
      if (exp <= now) this.consumedStepUpJtis.delete(jti);
    }

    const ticketHash = sha256Hex(rawTicket);
    const entry = this.stepUpTickets.get(ticketHash);
    this.stepUpTickets.delete(ticketHash);

    if (rawTicket.startsWith('vsu.')) {
      const payload = verifyTokenPayload<{
        v?: number;
        jti?: string;
        sessionHash?: string;
        uid?: string;
        action?: SensitiveActionId;
        exp?: number;
      }>(rawTicket, 'vsu');
      if (!payload || payload.v !== 1 || !payload.jti) return false;
      if (payload.sessionHash !== sessionHash || payload.uid !== uid || payload.action !== action) {
        return false;
      }
      if (typeof payload.exp !== 'number' || now > payload.exp) return false;
      if (this.consumedStepUpJtis.has(payload.jti)) return false;
      this.consumedStepUpJtis.set(payload.jti, payload.exp);
      return true;
    }

    if (!entry) return false;
    if (entry.sessionHash !== sessionHash || entry.uid !== uid || entry.action !== action) {
      return false;
    }
    if (now > entry.expiresAt) return false;
    return true;
  }

  // ---------------------------------------------------------------------------
  // Immutable, Append-Only, Tamper-Evident Audit Log (NO edit/delete methods)
  // ---------------------------------------------------------------------------
  appendAudit(input: {
    actorUid: string;
    actorLabel: string;
    actorEmail?: string;
    actorRole: ModeratorRole | 'unauthorized';
    permissionUsed: string;
    action: string;
    targetType: AuditEntry['targetType'];
    targetId: string;
    result: AuditActionResult;
    summary: string;
    reason?: string;
  }): AuditEntry {
    const prevHash =
      this.state.auditLogs.length > 0
        ? this.state.auditLogs[this.state.auditLogs.length - 1].entryHash
        : 'GENESIS';

    const base: Omit<AuditEntry, 'entryHash'> = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      actorUid: input.actorUid,
      actorLabel: input.actorLabel.slice(0, 60),
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      permissionLevel:
        input.actorRole === 'unauthorized' ? 0 : ROLE_DEFINITIONS[input.actorRole].level,
      permissionUsed: input.permissionUsed,
      action: input.action,
      targetType: input.targetType,
      targetId: String(input.targetId).slice(0, 160),
      result: input.result,
      summary: input.summary.slice(0, 400),
      reason: input.reason ? input.reason.slice(0, 400) : undefined,
      prevHash,
    };

    const entry: AuditEntry = {
      ...base,
      entryHash: computeAuditHash(base),
    };

    this.state.auditLogs.push(entry);
    if (this.state.auditLogs.length > MAX_AUDIT_ENTRIES) {
      this.state.auditLogs = this.state.auditLogs.slice(-MAX_AUDIT_ENTRIES);
    }
    this.persistState();
    return entry;
  }

  queryAuditLogs(params: {
    includeEmails: boolean;
    limit?: number;
    result?: AuditActionResult;
    actionFilter?: string;
  }): { entries: AuditEntry[]; total: number; chainValid: boolean } {
    // Verify tamper-evident hash chain across all retained records
    let chainValid = true;
    for (let i = 0; i < this.state.auditLogs.length; i++) {
      const cur = this.state.auditLogs[i];
      const { entryHash, ...rest } = cur;
      if (computeAuditHash(rest) !== entryHash) {
        chainValid = false;
        break;
      }
      if (i > 0 && cur.prevHash !== this.state.auditLogs[i - 1].entryHash) {
        chainValid = false;
        break;
      }
    }

    let list = [...this.state.auditLogs].reverse();
    if (params.result) {
      list = list.filter((e) => e.result === params.result);
    }
    if (params.actionFilter && params.actionFilter.trim()) {
      const q = params.actionFilter.trim().toLowerCase();
      list = list.filter(
        (e) =>
          e.action.toLowerCase().includes(q) ||
          e.summary.toLowerCase().includes(q) ||
          e.targetId.toLowerCase().includes(q) ||
          e.actorLabel.toLowerCase().includes(q),
      );
    }

    const total = list.length;
    const max = Math.min(200, Math.max(1, params.limit ?? 100));
    const sliced = list.slice(0, max).map((e) => ({
      ...e,
      actorEmail: params.includeEmails ? e.actorEmail : undefined,
    }));

    return { entries: sliced, total, chainValid };
  }

  // ---------------------------------------------------------------------------
  // Report Overlays (notes, escalation, status) & Account Sanctions
  // ---------------------------------------------------------------------------
  getReportOverlay(reportId: string): ReportOverlay | null {
    return this.state.reportOverlays[reportId] ?? null;
  }

  applyReportOverlay(base: ModReportItem): ModReportItem {
    const overlay = this.state.reportOverlays[base.id];
    if (!overlay) return base;
    return {
      ...base,
      status: overlay.status,
      escalatedTo: overlay.escalatedTo,
      resolutionSummary: overlay.resolutionSummary,
      contentRemoved: overlay.contentRemoved,
      updatedAt: overlay.updatedAt,
      notes: overlay.notes,
    };
  }

  addReportNote(reportId: string, note: Omit<ModReportNote, 'id' | 'createdAt'>): ModReportNote {
    const now = new Date().toISOString();
    const current = this.state.reportOverlays[reportId] ?? {
      status: 'open' as ModReportStatus,
      updatedAt: now,
      notes: [],
    };
    const created: ModReportNote = {
      ...note,
      id: crypto.randomUUID(),
      createdAt: now,
    };
    current.notes = [...current.notes, created];
    current.updatedAt = now;
    this.state.reportOverlays[reportId] = current;
    this.persistState();
    return created;
  }

  escalateReport(
    reportId: string,
    escalatedTo: 'moderator' | 'senior_moderator' | 'owner',
    note: Omit<ModReportNote, 'id' | 'createdAt'>,
  ): ReportOverlay {
    const now = new Date().toISOString();
    const current = this.state.reportOverlays[reportId] ?? {
      status: 'open' as ModReportStatus,
      updatedAt: now,
      notes: [],
    };
    current.status = 'escalated';
    current.escalatedTo = escalatedTo;
    current.updatedAt = now;
    current.notes = [
      ...current.notes,
      { ...note, id: crypto.randomUUID(), createdAt: now },
    ];
    this.state.reportOverlays[reportId] = current;
    this.persistState();
    return current;
  }

  resolveReport(
    reportId: string,
    status: 'resolved_action_taken' | 'dismissed',
    resolutionSummary: string,
    contentRemoved?: boolean,
  ): ReportOverlay {
    const now = new Date().toISOString();
    const current = this.state.reportOverlays[reportId] ?? {
      status,
      updatedAt: now,
      notes: [],
    };
    current.status = status;
    current.resolutionSummary = resolutionSummary;
    if (contentRemoved !== undefined) current.contentRemoved = contentRemoved;
    current.updatedAt = now;
    this.state.reportOverlays[reportId] = current;
    this.persistState();
    return current;
  }

  addSanction(
    input: Omit<AccountSanctionItem, 'id' | 'issuedAt' | 'active'>,
  ): AccountSanctionItem {
    const now = new Date();
    const item: AccountSanctionItem = {
      ...input,
      id: crypto.randomUUID(),
      issuedAt: now.toISOString(),
      expiresAt:
        input.type === 'suspension' && input.durationHours
          ? new Date(now.getTime() + input.durationHours * 3_600_000).toISOString()
          : undefined,
      active: true,
    };
    this.state.sanctions.unshift(item);
    this.persistState();
    return item;
  }

  listSanctions(): AccountSanctionItem[] {
    const now = Date.now();
    return this.state.sanctions.slice(0, 200).map((s) => {
      if (s.active && s.expiresAt && new Date(s.expiresAt).getTime() <= now) {
        return { ...s, active: false };
      }
      return s;
    });
  }

  liftSanction(sanctionId: string, liftedByUid: string): AccountSanctionItem | null {
    const found = this.state.sanctions.find((s) => s.id === sanctionId);
    if (!found || !found.active) return null;
    found.active = false;
    found.liftedAt = new Date().toISOString();
    found.liftedByUid = liftedByUid;
    this.persistState();
    return { ...found };
  }

  private matchesUserSanction(
    sanction: AccountSanctionItem,
    uid: string,
    username?: string,
  ): boolean {
    if (uid && sanction.targetUid && sanction.targetUid === uid) return true;
    const cleanHandle = (username || '').trim().replace(/^@+/, '').toLowerCase();
    if (cleanHandle && sanction.targetUsername.trim().toLowerCase() === cleanHandle) return true;
    return false;
  }

  getUserEnforcementStatus(uid: string, username?: string): UserEnforcementStatus {
    const now = Date.now();
    const tracked = this.state.signedInAccounts[uid];
    const effectiveUsername = username?.trim() || tracked?.username;

    const matching = this.state.sanctions
      .filter((s) => this.matchesUserSanction(s, uid, effectiveUsername))
      .map((s) => {
        if (s.active && s.expiresAt && new Date(s.expiresAt).getTime() <= now) {
          return { ...s, active: false };
        }
        return { ...s };
      });

    const activeBan = matching.find((s) => s.type === 'permanent_ban' && s.active) ?? null;
    const activeSuspensions = matching.filter((s) => s.type === 'suspension' && s.active);
    // Pick the active suspension that expires latest
    const activeSuspension =
      activeSuspensions.sort((a, b) => {
        const aExp = a.expiresAt ? new Date(a.expiresAt).getTime() : Number.MAX_SAFE_INTEGER;
        const bExp = b.expiresAt ? new Date(b.expiresAt).getTime() : Number.MAX_SAFE_INTEGER;
        return bExp - aExp;
      })[0] ?? null;

    // Non-lifted suspensions (active or served/expired) count toward the 3+ ban risk threshold
    const totalSuspensionsCount = matching.filter(
      (s) => s.type === 'suspension' && !s.liftedAt,
    ).length;

    const activeWarnings = matching.filter((s) => s.type === 'warning' && s.active && !s.liftedAt);
    const unacknowledgedWarnings = activeWarnings.filter((s) => !s.acknowledgedAt);

    const status: UserEnforcementStatus['status'] = activeBan
      ? 'banned'
      : activeSuspension
        ? 'suspended'
        : unacknowledgedWarnings.length > 0
          ? 'warned'
          : 'clear';

    return {
      status,
      activeWarningsCount: activeWarnings.length,
      totalSuspensionsCount,
      activeSuspensionsCount: activeSuspensions.length,
      banRiskFlag: totalSuspensionsCount >= SUSPENSIONS_FOR_BAN_REVIEW,
      unacknowledgedWarnings,
      activeWarnings,
      activeSuspension,
      activeBan,
      warningsThresholdForSuspension: WARNINGS_FOR_AUTO_SUSPENSION,
      suspensionsThresholdForBanWarning: SUSPENSIONS_FOR_BAN_REVIEW,
    };
  }

  acknowledgeWarning(
    sanctionId: string,
    uid: string,
    username?: string,
  ): AccountSanctionItem | null {
    const tracked = this.state.signedInAccounts[uid];
    const effectiveUsername = username?.trim() || tracked?.username;
    const found = this.state.sanctions.find((s) => s.id === sanctionId);
    if (!found) return null;
    if (found.type !== 'warning') return null;
    if (!this.matchesUserSanction(found, uid, effectiveUsername)) return null;
    if (!found.acknowledgedAt) {
      found.acknowledgedAt = new Date().toISOString();
      this.persistState();
    }
    return { ...found };
  }

  findAccountByUsername(username: string): StoredSignedInAccount | null {
    const clean = username.trim().replace(/^@+/, '').toLowerCase();
    if (!clean) return null;
    for (const acc of Object.values(this.state.signedInAccounts)) {
      if (acc.username.trim().toLowerCase() === clean) return acc;
    }
    return null;
  }

  addManualReport(input: {
    targetType: 'post' | 'comment' | 'user';
    targetAuthorUsername: string;
    targetAuthorUid?: string;
    targetId?: string;
    postId?: string;
    reason: string;
    details: string;
    excerpt?: string;
    reporterUid: string;
  }): ModReportItem {
    const now = new Date().toISOString();
    const id = `manual_${crypto.randomUUID().slice(0, 12)}`;
    const item: ModReportItem = {
      id,
      source: 'local',
      targetType: input.targetType,
      targetId: input.targetId || id,
      postId: input.postId || '',
      targetAuthorUsername: input.targetAuthorUsername,
      targetAuthorUid: input.targetAuthorUid,
      reporterUidMasked: `staff:${maskUid(input.reporterUid)}`,
      reason: input.reason,
      details: input.details,
      excerpt: input.excerpt || '',
      status: 'open',
      createdAt: now,
      updatedAt: now,
      notes: [],
    };
    this.state.manualReports.unshift(item);
    if (this.state.manualReports.length > 300) {
      this.state.manualReports = this.state.manualReports.slice(0, 300);
    }
    this.persistState();
    return item;
  }

  createStudentReport(input: {
    id: string;
    targetType: 'post' | 'comment' | 'user';
    targetId: string;
    postId: string;
    targetAuthorUsername: string;
    targetAuthorUid?: string;
    reporterUid: string;
    reason: string;
    details: string;
    excerpt?: string;
  }): { report: ModReportItem; duplicate: boolean } {
    const existing = this.state.manualReports.find((r) => r.id === input.id);
    if (existing) {
      return { report: this.applyReportOverlay(existing), duplicate: true };
    }
    const now = new Date().toISOString();
    const item: ModReportItem = {
      id: input.id,
      source: 'student_intake',
      targetType: input.targetType,
      targetId: input.targetId,
      postId: input.postId,
      targetAuthorUsername: input.targetAuthorUsername || 'unknown',
      targetAuthorUid: input.targetAuthorUid,
      reporterUidMasked: maskUid(input.reporterUid),
      reason: input.reason,
      details: input.details,
      excerpt: input.excerpt || '',
      status: 'open',
      createdAt: now,
      updatedAt: now,
      notes: [],
    };
    this.state.manualReports.unshift(item);
    if (this.state.manualReports.length > 500) {
      this.state.manualReports = this.state.manualReports.slice(0, 500);
    }
    this.persistState();
    return { report: item, duplicate: false };
  }

  listManualReports(): ModReportItem[] {
    return this.state.manualReports.map((r) => this.applyReportOverlay(r));
  }

  getUserAnnotation(uid: string): ModUserAnnotation | null {
    return this.state.userAnnotations[uid] ?? null;
  }

  listUserAnnotations(): ModUserAnnotation[] {
    return Object.values(this.state.userAnnotations);
  }

  addUserNote(
    uid: string,
    username: string | undefined,
    note: Omit<ModUserNote, 'id' | 'createdAt'>,
  ): ModUserAnnotation {
    const now = new Date().toISOString();
    const current: ModUserAnnotation = this.state.userAnnotations[uid] ?? {
      uid,
      username,
      watchlisted: false,
      notes: [],
      updatedAt: now,
    };
    if (username) current.username = username;
    current.notes = [
      ...current.notes,
      { ...note, id: crypto.randomUUID(), createdAt: now },
    ].slice(-50);
    current.updatedAt = now;
    this.state.userAnnotations[uid] = current;
    this.persistState();
    return { ...current, notes: [...current.notes] };
  }

  setUserWatchlist(params: {
    uid: string;
    username?: string;
    watchlisted: boolean;
    reason?: string;
    actorLabel: string;
  }): ModUserAnnotation {
    const now = new Date().toISOString();
    const current: ModUserAnnotation = this.state.userAnnotations[params.uid] ?? {
      uid: params.uid,
      username: params.username,
      watchlisted: false,
      notes: [],
      updatedAt: now,
    };
    if (params.username) current.username = params.username;
    current.watchlisted = params.watchlisted;
    if (params.watchlisted) {
      current.watchlistReason = params.reason || 'Flagged for monitoring';
      current.watchlistedBy = params.actorLabel;
      current.watchlistedAt = now;
    } else {
      delete current.watchlistReason;
      delete current.watchlistedBy;
      delete current.watchlistedAt;
    }
    current.updatedAt = now;
    this.state.userAnnotations[params.uid] = current;
    this.persistState();
    return { ...current, notes: [...current.notes] };
  }

  recordAccountCheckin(input: {
    uid: string;
    email: string;
    emailVerified: boolean;
    displayName: string;
    username?: string;
    photoUrl?: string;
    avatarColor?: string;
    avatarPreset?: string;
    phoneNumber?: string;
    signInProvider: string;
    linkedProviders: string[];
    providerDetails?: Array<{
      providerId: string;
      email?: string;
      displayName?: string;
      photoUrl?: string;
    }>;
    authTime?: string;
    createdAt?: string;
    lastSignInAt?: string;
    onboardingCompleted?: boolean;
    gradeLevel?: string;
    bio?: string;
    followerCount?: number;
    followingCount?: number;
    timezone?: string;
    locale?: string;
    userAgentSummary?: string;
    ipMasked?: string;
  }): StoredSignedInAccount {
    const now = new Date().toISOString();
    const existing = this.state.signedInAccounts[input.uid];

    const isNewAuthSession =
      !existing ||
      (Boolean(input.authTime) && input.authTime !== existing.authTime) ||
      Date.now() - new Date(existing.lastSeenAt).getTime() > 30 * 60 * 1000;

    const mergedProviders = Array.from(
      new Set([
        ...(existing?.linkedProviders ?? []),
        ...(input.linkedProviders ?? []),
        input.signInProvider,
      ].filter(Boolean)),
    );

    const providerDetailMap = new Map<
      string,
      { providerId: string; email?: string; displayName?: string; photoUrl?: string }
    >();
    for (const p of existing?.providerDetails ?? []) {
      providerDetailMap.set(p.providerId, p);
    }
    for (const p of input.providerDetails ?? []) {
      if (p.providerId) providerDetailMap.set(p.providerId, p);
    }
    if (!providerDetailMap.has(input.signInProvider)) {
      providerDetailMap.set(input.signInProvider, {
        providerId: input.signInProvider,
        email: input.email || undefined,
        displayName: input.displayName || undefined,
        photoUrl: input.photoUrl,
      });
    }

    const next: StoredSignedInAccount = {
      uid: input.uid,
      email: input.email || existing?.email || '',
      emailVerified: input.emailVerified,
      displayName: input.displayName || existing?.displayName || input.username || input.email.split('@')[0] || 'Student',
      username: input.username || existing?.username || input.email.split('@')[0] || input.uid.slice(0, 8),
      photoUrl: input.photoUrl ?? existing?.photoUrl,
      avatarColor: input.avatarColor ?? existing?.avatarColor,
      avatarPreset: input.avatarPreset ?? existing?.avatarPreset,
      phoneNumber: input.phoneNumber ?? existing?.phoneNumber,
      signInProvider: input.signInProvider || existing?.signInProvider || 'password',
      linkedProviders: mergedProviders,
      providerDetails: Array.from(providerDetailMap.values()),
      authTime: input.authTime ?? existing?.authTime,
      createdAt: input.createdAt ?? existing?.createdAt ?? existing?.firstSeenAt ?? now,
      lastSignInAt: input.lastSignInAt ?? input.authTime ?? existing?.lastSignInAt ?? now,
      firstSeenAt: existing?.firstSeenAt ?? now,
      lastSeenAt: now,
      signInCount: existing ? existing.signInCount + (isNewAuthSession ? 1 : 0) : 1,
      onboardingCompleted:
        typeof input.onboardingCompleted === 'boolean'
          ? input.onboardingCompleted
          : existing?.onboardingCompleted,
      gradeLevel: input.gradeLevel !== undefined ? input.gradeLevel : existing?.gradeLevel,
      bio: input.bio !== undefined ? input.bio : existing?.bio,
      followerCount:
        typeof input.followerCount === 'number' ? input.followerCount : existing?.followerCount,
      followingCount:
        typeof input.followingCount === 'number' ? input.followingCount : existing?.followingCount,
      timezone: input.timezone ?? existing?.timezone,
      locale: input.locale ?? existing?.locale,
      userAgentSummary: input.userAgentSummary ?? existing?.userAgentSummary,
      ipMasked: input.ipMasked ?? existing?.ipMasked,
    };

    this.state.signedInAccounts[input.uid] = next;

    // Cap stored accounts cleanly to protect disk size
    const keys = Object.keys(this.state.signedInAccounts);
    if (keys.length > 2000) {
      const sorted = keys.sort((a, b) =>
        (this.state.signedInAccounts[a]?.lastSeenAt ?? '').localeCompare(
          this.state.signedInAccounts[b]?.lastSeenAt ?? '',
        ),
      );
      for (const oldKey of sorted.slice(0, keys.length - 2000)) {
        delete this.state.signedInAccounts[oldKey];
      }
    }

    this.persistState();
    return next;
  }

  listSignedInAccounts(): StoredSignedInAccount[] {
    return Object.values(this.state.signedInAccounts).sort((a, b) =>
      b.lastSeenAt.localeCompare(a.lastSeenAt),
    );
  }

  listPublicPlatformRoles(): Record<string, ModeratorRole> {
    const map: Record<string, ModeratorRole> = {};
    for (const m of this.state.moderators) {
      if (m.status !== 'active') continue;
      if (m.uid && !m.uid.startsWith('pending_')) {
        map[m.uid] = m.role;
      }
    }
    return map;
  }

  getLegalDocument(docId: 'privacy' | 'terms'): {
    id: 'privacy' | 'terms';
    title: string;
    content: string;
    updatedAt: string;
    updatedBy: string;
  } {
    const existing = this.state.legalDocuments?.[docId];
    if (existing && typeof existing.content === 'string') {
      return { id: docId, ...existing };
    }
    const fallback = createInitialState().legalDocuments[docId];
    this.state.legalDocuments = {
      ...this.state.legalDocuments,
      [docId]: fallback,
    };
    this.persistState();
    return { id: docId, ...fallback };
  }

  saveLegalDocument(
    docId: 'privacy' | 'terms',
    title: string,
    content: string,
    updatedBy: string,
  ): {
    id: 'privacy' | 'terms';
    title: string;
    content: string;
    updatedAt: string;
    updatedBy: string;
  } {
    const cleanTitle =
      title.trim().slice(0, 120) || (docId === 'terms' ? 'Terms & Conditions' : 'Privacy Policy');
    const cleanContent = content.trim().slice(0, 60000);
    const next = {
      title: cleanTitle,
      content: cleanContent,
      updatedAt: new Date().toISOString(),
      updatedBy: updatedBy.trim().slice(0, 120) || 'Vynlo Staff',
    };
    this.state.legalDocuments = {
      ...this.state.legalDocuments,
      [docId]: next,
    };
    this.persistState();
    return { id: docId, ...next };
  }

  addBetaFeedback(input: {
    id?: string;
    authorId: string;
    authorUsername?: string;
    authorDisplayName?: string;
    isGuest: boolean;
    category: BetaFeedbackCategory;
    rating?: number;
    summary: string;
    details: string;
    pagePath: string;
  }): BetaFeedbackItem {
    const now = new Date().toISOString();
    const id =
      input.id && /^[a-zA-Z0-9_-]{4,100}$/.test(input.id)
        ? input.id
        : `fb_${crypto.randomBytes(6).toString('hex')}`;
    const existing = (this.state.betaFeedback ?? []).find((f) => f.id === id);
    if (existing) return existing;

    const item: BetaFeedbackItem = {
      id,
      authorId: input.authorId.slice(0, 128),
      ...(input.authorUsername ? { authorUsername: input.authorUsername.slice(0, 40) } : {}),
      ...(input.authorDisplayName ? { authorDisplayName: input.authorDisplayName.slice(0, 60) } : {}),
      isGuest: input.isGuest,
      category: input.category,
      ...(typeof input.rating === 'number' && input.rating >= 1 && input.rating <= 5
        ? { rating: Math.round(input.rating) }
        : {}),
      summary: input.summary.trim().slice(0, 140),
      details: input.details.trim().slice(0, 1500),
      pagePath: (input.pagePath.trim() || '/').slice(0, 160),
      appRelease: 'beta',
      status: 'new',
      createdAt: now,
      updatedAt: now,
    };

    if (!Array.isArray(this.state.betaFeedback)) {
      this.state.betaFeedback = [];
    }
    this.state.betaFeedback.unshift(item);
    if (this.state.betaFeedback.length > 500) {
      this.state.betaFeedback.length = 500;
    }
    this.persistState();
    return item;
  }

  listBetaFeedback(): BetaFeedbackItem[] {
    return [...(this.state.betaFeedback ?? [])].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  listBetaFeedbackByAuthor(authorId: string): BetaFeedbackItem[] {
    return (this.state.betaFeedback ?? [])
      .filter((f) => !f.isGuest && f.authorId === authorId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 25);
  }

  updateBetaFeedbackStatus(params: {
    id: string;
    status: BetaFeedbackStatus;
    modNote?: string;
    reviewedByUid: string;
    reviewedByLabel: string;
    seedItem?: BetaFeedbackItem;
  }): BetaFeedbackItem | null {
    if (!Array.isArray(this.state.betaFeedback)) {
      this.state.betaFeedback = [];
    }
    let idx = this.state.betaFeedback.findIndex((f) => f.id === params.id);
    if (idx === -1 && params.seedItem) {
      this.state.betaFeedback.unshift({ ...params.seedItem });
      idx = 0;
    }
    if (idx === -1) return null;

    const now = new Date().toISOString();
    const cur = this.state.betaFeedback[idx];
    const next: BetaFeedbackItem = {
      ...cur,
      status: params.status,
      ...(params.modNote !== undefined
        ? { modNote: params.modNote.trim().slice(0, 500) || undefined }
        : {}),
      reviewedByUid: params.reviewedByUid,
      reviewedByLabel: params.reviewedByLabel.slice(0, 80),
      reviewedAt: now,
      updatedAt: now,
    };
    this.state.betaFeedback[idx] = next;
    this.persistState();
    return next;
  }
}

export const modStore = new ModeratorStore();
