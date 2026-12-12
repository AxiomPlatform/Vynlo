import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  FileText,
  Fingerprint,
  Flag,
  KeyRound,
  LayoutDashboard,
  Lock,
  Menu,
  MessageSquarePlus,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Star,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { BetaTag } from '../components/BetaTag';
import { ThemeToggle } from '../components/ThemeToggle';
import { UserInspectorDrawer } from '../components/mod/UserInspectorDrawer';
import { AccountsRegistryView } from '../components/mod/AccountsRegistryView';
import { ThemeAccessModView } from '../components/mod/ThemeAccessModView';
import { useAuth } from '../contexts/AuthContext';
import {
  addModReportNote,
  addModUserNote,
  assignModeratorRole,
  checkModEligibility,
  clearCachedModSession,
  createManualModReport,
  deleteMyPasskey,
  discoverFirestoreAccounts,
  emergencyRevokeAllModSessions,
  escalateModReport,
  fetchAccountSanctions,
  fetchModAccounts,
  fetchModAuditLogs,
  fetchModBetaFeedback,
  fetchModeratorsList,
  fetchModOverview,
  fetchModReports,
  fetchModSessions,
  fetchMyPasskeys,
  formatWebAuthnError,
  getCachedModSession,
  isRunningInsideIframe,
  issueAccountSanction,
  isWebAuthnSupported,
  liftAccountSanction,
  lockModSession,
  ModApiError,
  pingModSession,
  registerModeratorPasskey,
  removeFlaggedContent,
  resolveModReport,
  revokeModeratorAccess,
  setCachedModSession,
  terminateModSession,
  toggleModUserWatchlist,
  touchCachedModSession,
  unlockWithPasskey,
  updateModBetaFeedback,
  updateModSecurityConfig,
  verifyStepUpWithPasskey,
  fetchLegalDocument,
  updateLegalDocument,
  type ModEligibilityResponse,
  type ModOverviewResponse,
} from '../lib/modApi';
import {
  canActorManageTargetRole,
  DEFAULT_INACTIVITY_SECONDS,
  DEFAULT_MAX_SESSION_MINUTES,
  hasModPermission,
  HIGH_RISK_ACTIONS,
  MAX_INACTIVITY_SECONDS,
  MAX_SESSION_MINUTES,
  MIN_INACTIVITY_SECONDS,
  MIN_SESSION_MINUTES,
  MODERATOR_ROLES,
  ROLE_DEFINITIONS,
  SENSITIVE_ACTION_LABELS,
  type AccountSanctionItem,
  type AuditActionResult,
  type AuditEntry,
  type BetaFeedbackCategory,
  type BetaFeedbackItem,
  type BetaFeedbackStatus,
  type ModAccountsSummary,
  type ModActiveSessionView,
  type ModeratorRecordView,
  type ModeratorRole,
  type ModPasskeySummary,
  type ModReportItem,
  type ModReportStatus,
  type ModSignedInAccount,
  type ModUserDirectoryItem,
  type SensitiveActionId,
} from '../lib/modPermissions';

type ModTab =
  | 'overview'
  | 'accounts'
  | 'reports'
  | 'feedback'
  | 'sanctions'
  | 'themes'
  | 'team'
  | 'sessions'
  | 'audit'
  | 'security'
  | 'legal';

type StepUpPromptState = {
  action: SensitiveActionId;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onVerified: (stepUpTicket: string) => Promise<void>;
};

const SESSION_LOCK_CODES = new Set([
  'SESSION_IDLE_EXPIRED',
  'SESSION_MAX_EXPIRED',
  'SESSION_MISSING',
  'SESSION_INVALID',
  'SESSION_EXPIRED',
  'ROLE_REVOKED',
  'NOT_MODERATOR',
]);

const IDLE_PRESETS = [
  { label: '60s strict', seconds: 60 },
  { label: '5 min', seconds: 300 },
  { label: '15 min', seconds: 900 },
  { label: '30 min', seconds: 1800 },
  { label: '60 min', seconds: 3600 },
];

const MAX_SESSION_PRESETS = [
  { label: '30 min', minutes: 30 },
  { label: '1 hr', minutes: 60 },
  { label: '2 hr', minutes: 120 },
  { label: '4 hr', minutes: 240 },
  { label: '8 hr', minutes: 480 },
];

const SLOW_MODE_OPTIONS = [
  { label: 'Off', seconds: 0 },
  { label: '15 seconds', seconds: 15 },
  { label: '30 seconds', seconds: 30 },
  { label: '1 minute', seconds: 60 },
  { label: '5 minutes', seconds: 300 },
  { label: '15 minutes', seconds: 900 },
];

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m`;
  }
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}

function formatDurationLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.round(seconds / 60);
  if (mins >= 60) {
    const hrs = mins / 60;
    return Number.isInteger(hrs) ? `${hrs} hr` : `${mins} min`;
  }
  return `${mins} min`;
}

function formatTimestamp(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function CopyDirectUrlBox({
  label = 'Open direct HTTPS URL in a standalone browser tab',
}: {
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  const directUrl = typeof window !== 'undefined' ? window.location.href : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(directUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-left dark:border-amber-500/30 dark:bg-amber-950/30">
      <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">{label}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-amber-800/90 dark:text-amber-300/90">
        Browsers can block WebAuthn passkeys inside embedded preview frames. Copy this address and open it in its own tab.
      </p>
      <div className="mt-2.5 flex items-center gap-2">
        <input
          type="text"
          readOnly
          value={directUrl}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Direct Moderator Control Centre URL"
          className="min-w-0 flex-1 rounded-lg border border-amber-300/80 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:border-amber-700/60 dark:bg-slate-950 dark:text-slate-200"
        />
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-amber-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}

export function ModeratorPage() {
  const { user: fbUser, profile: myStudentProfile } = useAuth();

  // Eligibility & auth gate state
  const [checkingEligibility, setCheckingEligibility] = useState(true);
  const [eligibility, setEligibility] = useState<ModEligibilityResponse | null>(null);

  // Restore active in-memory session when hopping /mod -> /app -> /mod within the same tab
  const initialCached = useMemo(() => getCachedModSession(fbUser?.uid), [fbUser?.uid]);
  const [sessionToken, setSessionToken] = useState<string | null>(
    () => initialCached?.sessionToken ?? null,
  );
  const sessionTokenRef = useRef<string | null>(initialCached?.sessionToken ?? null);
  const [role, setRole] = useState<ModeratorRole | null>(() => initialCached?.role ?? null);
  const [lockBanner, setLockBanner] = useState<{
    tone: 'info' | 'warning' | 'success' | 'error';
    message: string;
  } | null>(null);

  // Inactivity & max session tracking
  const [idleTimeoutMs, setIdleTimeoutMs] = useState(
    () => initialCached?.idleTimeoutMs ?? DEFAULT_INACTIVITY_SECONDS * 1000,
  );
  const [idleRemainingMs, setIdleRemainingMs] = useState(() =>
    initialCached
      ? Math.max(0, initialCached.idleTimeoutMs - (Date.now() - initialCached.lastActivityAt))
      : DEFAULT_INACTIVITY_SECONDS * 1000,
  );
  const [sessionRemainingMs, setSessionRemainingMs] = useState(() =>
    initialCached
      ? Math.max(0, initialCached.expiresAt - Date.now())
      : DEFAULT_MAX_SESSION_MINUTES * 60_000,
  );
  const lastActivityRef = useRef<number>(initialCached?.lastActivityAt ?? Date.now());
  const lastPingRef = useRef<number>(Date.now());
  const sessionExpiresAtRef = useRef<number>(initialCached?.expiresAt ?? 0);

  // Gate form states
  const [passkeyLabel, setPasskeyLabel] = useState('Primary device passkey');
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [showIframeHint, setShowIframeHint] = useState(false);

  // Layout & navigation
  const [activeTab, setActiveTab] = useState<ModTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [loadingTab, setLoadingTab] = useState(false);

  // Core data stores
  const [overview, setOverview] = useState<ModOverviewResponse | null>(null);
  const [reports, setReports] = useState<ModReportItem[]>([]);
  const [reportsAdminConfigured, setReportsAdminConfigured] = useState(false);
  const [reportFilter, setReportFilter] = useState<'all' | ModReportStatus>('all');
  const [betaFeedback, setBetaFeedback] = useState<BetaFeedbackItem[]>([]);
  const [feedbackFilter, setFeedbackFilter] = useState<'all' | BetaFeedbackStatus>('all');
  const [feedbackCategoryFilter, setFeedbackCategoryFilter] = useState<'all' | BetaFeedbackCategory>('all');
  const [feedbackNoteDrafts, setFeedbackNoteDrafts] = useState<Record<string, string>>({});
  const [feedbackBusyId, setFeedbackBusyId] = useState<string | null>(null);
  const [sanctions, setSanctions] = useState<AccountSanctionItem[]>([]);
  const [sanctionFilter, setSanctionFilter] = useState<'active' | 'lifted' | 'all'>('active');
  const [moderators, setModerators] = useState<ModeratorRecordView[]>([]);
  const [canSeeEmails, setCanSeeEmails] = useState(false);
  const [sessions, setSessions] = useState<ModActiveSessionView[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditChainValid, setAuditChainValid] = useState(true);
  const [auditQuery, setAuditQuery] = useState('');
  const [auditResultFilter, setAuditResultFilter] = useState<'' | AuditActionResult>('');
  const [passkeys, setPasskeys] = useState<ModPasskeySummary[]>([]);

  // Legal documentation state
  const [legalDocId, setLegalDocId] = useState<'terms' | 'privacy'>('terms');
  const [legalTitle, setLegalTitle] = useState('');
  const [legalContent, setLegalContent] = useState('');
  const [savingLegal, setSavingLegal] = useState(false);
  const [legalUpdatedAt, setLegalUpdatedAt] = useState<string | null>(null);
  const [legalUpdatedBy, setLegalUpdatedBy] = useState<string | null>(null);

  // Account inspector state
  const [directoryUsers, setDirectoryUsers] = useState<ModUserDirectoryItem[]>([]);
  const [selectedUserUid, setSelectedUserUid] = useState<string | null>(null);

  // Signed-in accounts registry state
  const [signedInAccounts, setSignedInAccounts] = useState<ModSignedInAccount[]>([]);
  const [accountsSummary, setAccountsSummary] = useState<ModAccountsSummary | null>(null);
  const [accountsAdminConfigured, setAccountsAdminConfigured] = useState(false);

  // Manual report modal
  const [showNewReportModal, setShowNewReportModal] = useState(false);
  const [newReportType, setNewReportType] = useState<'user' | 'post' | 'comment'>('user');
  const [newReportUsername, setNewReportUsername] = useState('');
  const [newReportUid, setNewReportUid] = useState('');
  const [newReportReason, setNewReportReason] = useState('');
  const [newReportDetails, setNewReportDetails] = useState('');
  const [newReportBusy, setNewReportBusy] = useState(false);

  // Report inline actions
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [resolveDrafts, setResolveDrafts] = useState<Record<string, string>>({});
  const [escalateTargets, setEscalateTargets] = useState<
    Record<string, 'moderator' | 'senior_moderator' | 'owner'>
  >({});
  const [busyReportId, setBusyReportId] = useState<string | null>(null);

  // Sanction form
  const [sanctionType, setSanctionType] = useState<'warning' | 'suspension' | 'permanent_ban'>(
    'warning',
  );
  const [sanctionUsername, setSanctionUsername] = useState('');
  const [sanctionUid, setSanctionUid] = useState('');
  const [sanctionDuration, setSanctionDuration] = useState('24');
  const [sanctionReason, setSanctionReason] = useState('');
  const [sanctionBusy, setSanctionBusy] = useState(false);
  const [liftingSanctionId, setLiftingSanctionId] = useState<string | null>(null);

  // Team assign form
  const [assignEmail, setAssignEmail] = useState('');
  const [assignDisplayLabel, setAssignDisplayLabel] = useState('');
  const [assignRole, setAssignRole] = useState<ModeratorRole>('junior_moderator');
  const [assignReason, setAssignReason] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);
  const [emergencyReason, setEmergencyReason] = useState('');

  // Security / passkey / advanced policy forms
  const [backupPasskeyLabel, setBackupPasskeyLabel] = useState('');
  const [addingPasskey, setAddingPasskey] = useState(false);
  const [deletingPasskeyId, setDeletingPasskeyId] = useState<string | null>(null);
  const [cfgIdleSeconds, setCfgIdleSeconds] = useState(String(DEFAULT_INACTIVITY_SECONDS));
  const [cfgMaxMinutes, setCfgMaxMinutes] = useState(String(DEFAULT_MAX_SESSION_MINUTES));
  const [cfgSlowMode, setCfgSlowMode] = useState(0);
  const [cfgBanner, setCfgBanner] = useState('');
  const [cfgWatchwords, setCfgWatchwords] = useState<string[]>([]);
  const [watchwordDraft, setWatchwordDraft] = useState('');
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Step-up modal state (strictly for the 3 high-risk actions)
  const [stepUpPrompt, setStepUpPrompt] = useState<StepUpPromptState | null>(null);
  const [stepUpBusy, setStepUpBusy] = useState(false);
  const [stepUpError, setStepUpError] = useState<string | null>(null);
  const [stepUpIframeHint, setStepUpIframeHint] = useState(false);

  const webAuthnSupported = useMemo(() => isWebAuthnSupported(), []);
  const inIframe = useMemo(() => isRunningInsideIframe(), []);

  const showToast = useCallback((tone: 'success' | 'error', message: string) => {
    setToast({ tone, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const activateSession = useCallback(
    (payload: {
      uid: string;
      sessionToken: string;
      role: ModeratorRole;
      idleTimeoutMs: number;
      idleRemainingMs: number;
      sessionRemainingMs: number;
    }) => {
      const now = Date.now();
      const expiresAt = now + payload.sessionRemainingMs;
      sessionTokenRef.current = payload.sessionToken;
      lastActivityRef.current = now;
      lastPingRef.current = now;
      sessionExpiresAtRef.current = expiresAt;
      setCachedModSession({
        uid: payload.uid,
        sessionToken: payload.sessionToken,
        role: payload.role,
        idleTimeoutMs: payload.idleTimeoutMs,
        expiresAt,
        lastActivityAt: now,
      });
      setIdleTimeoutMs(payload.idleTimeoutMs);
      setIdleRemainingMs(payload.idleRemainingMs);
      setSessionRemainingMs(payload.sessionRemainingMs);
      setRole(payload.role);
      setLockBanner(null);
      setSessionToken(payload.sessionToken);
    },
    [],
  );

  const forceLock = useCallback(
    async (
      message: string,
      tone: 'info' | 'warning' | 'error' = 'warning',
      notifyServer = false,
      recheckEligibility = false,
    ) => {
      const current = sessionTokenRef.current;
      sessionTokenRef.current = null;
      clearCachedModSession();
      setSessionToken(null);
      setStepUpPrompt(null);
      setSelectedUserUid(null);
      setLockBanner({ tone, message });
      if (notifyServer && current) {
        await lockModSession(current);
      }
      if (recheckEligibility) {
        const fresh = await checkModEligibility();
        setEligibility(fresh);
      }
    },
    [],
  );

  const handleApiError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ModApiError) {
        if (SESSION_LOCK_CODES.has(err.code)) {
          if (err.code === 'SESSION_IDLE_EXPIRED') {
            void forceLock(
              'Console locked after inactivity. Verify your passkey to resume.',
              'warning',
              false,
            );
            return;
          }
          if (err.code === 'SESSION_MAX_EXPIRED') {
            void forceLock(
              'Maximum session duration reached. Verify your passkey to start a new session.',
              'warning',
              false,
            );
            return;
          }
          if (err.code === 'ROLE_REVOKED' || err.code === 'NOT_MODERATOR') {
            void forceLock(
              'Your moderator access has been revoked or changed.',
              'error',
              false,
              true,
            );
            return;
          }
          void forceLock(
            err.message || 'Your moderator session expired. Verify your passkey to unlock.',
            'warning',
            false,
          );
          return;
        }
        showToast('error', err.message);
        return;
      }
      showToast('error', err instanceof Error ? err.message : fallback);
    },
    [forceLock, showToast],
  );

  const syncPolicyFields = useCallback(
    (cfg: {
      inactivityTimeoutSeconds: number;
      maxSessionDurationMinutes: number;
      watchwords?: string[];
      slowModeSeconds?: number;
      modBannerMessage?: string;
    }) => {
      setCfgIdleSeconds(String(cfg.inactivityTimeoutSeconds));
      setCfgMaxMinutes(String(cfg.maxSessionDurationMinutes));
      setCfgWatchwords(cfg.watchwords ?? []);
      setCfgSlowMode(cfg.slowModeSeconds ?? 0);
      setCfgBanner(cfg.modBannerMessage ?? '');
    },
    [],
  );

  // Initial eligibility check
  const loadEligibility = useCallback(async () => {
    setCheckingEligibility(true);
    try {
      const res = await checkModEligibility();
      setEligibility(res);
      if (res.eligible) {
        setRole(res.role);
        setIdleTimeoutMs(res.config.inactivityTimeoutSeconds * 1000);
        syncPolicyFields(res.config);

        // Verify cached in-memory session against server silently if present
        const cached = getCachedModSession(res.uid);
        if (cached) {
          try {
            const ping = await pingModSession(cached.sessionToken);
            activateSession({
              uid: res.uid,
              sessionToken: cached.sessionToken,
              role: ping.role,
              idleTimeoutMs: ping.idleTimeoutMs,
              idleRemainingMs: ping.idleRemainingMs,
              sessionRemainingMs: ping.sessionRemainingMs,
            });
          } catch {
            clearCachedModSession();
            sessionTokenRef.current = null;
            setSessionToken(null);
          }
        }
      } else {
        clearCachedModSession();
        sessionTokenRef.current = null;
        setSessionToken(null);
      }
    } finally {
      setCheckingEligibility(false);
    }
  }, [activateSession, syncPolicyFields]);

  useEffect(() => {
    void loadEligibility();
  }, [loadEligibility]);

  // Inactivity & max-session enforcement loop (synced with server, keeps in-memory cache warm)
  useEffect(() => {
    if (!sessionToken) return;

    const onActivity = () => {
      lastActivityRef.current = Date.now();
      touchCachedModSession();
    };

    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'mousemove',
      'scroll',
      'touchstart',
    ];
    for (const ev of events) {
      window.addEventListener(ev, onActivity, { passive: true });
    }

    const interval = window.setInterval(() => {
      const now = Date.now();
      const elapsedIdle = now - lastActivityRef.current;
      const nextIdleRem = Math.max(0, idleTimeoutMs - elapsedIdle);
      const nextSessRem = Math.max(0, sessionExpiresAtRef.current - now);

      setIdleRemainingMs(nextIdleRem);
      setSessionRemainingMs(nextSessRem);

      if (nextSessRem <= 0) {
        void forceLock(
          'Maximum session duration reached. Verify your passkey to start a new session.',
          'warning',
          true,
        );
        return;
      }

      if (nextIdleRem <= 0) {
        void forceLock(
          `Console locked after ${formatDurationLabel(Math.round(idleTimeoutMs / 1000))} of inactivity.`,
          'warning',
          true,
        );
        return;
      }

      // Heartbeat ping every 30s while genuinely active
      if (now - lastPingRef.current >= 30_000 && elapsedIdle < 30_000) {
        lastPingRef.current = now;
        const tok = sessionTokenRef.current;
        if (!tok) return;
        pingModSession(tok)
          .then((res) => {
            setRole(res.role);
            setIdleTimeoutMs(res.idleTimeoutMs);
            const nextExp = Date.now() + res.sessionRemainingMs;
            sessionExpiresAtRef.current = nextExp;
            touchCachedModSession({
              role: res.role,
              idleTimeoutMs: res.idleTimeoutMs,
              expiresAt: nextExp,
            });
          })
          .catch((err) => {
            handleApiError(err, 'Session verification failed.');
          });
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
      for (const ev of events) {
        window.removeEventListener(ev, onActivity);
      }
    };
  }, [sessionToken, idleTimeoutMs, forceLock, handleApiError]);

  // Load data for active tab
  const loadTabData = useCallback(
    async (tab: ModTab, tokenOverride?: string) => {
      const tok = tokenOverride ?? sessionTokenRef.current;
      if (!tok) return;
      setLoadingTab(true);
      try {
        if (tab === 'overview') {
          const data = await fetchModOverview(tok);
          setOverview(data);
          setRole(data.me.role);
          setIdleTimeoutMs(data.session.idleTimeoutMs);
          sessionExpiresAtRef.current = Date.now() + data.session.sessionRemainingMs;
          syncPolicyFields(data.config);
        } else if (tab === 'accounts' || (tab === 'themes' && signedInAccounts.length === 0)) {
          const canFetchSanctions =
            hasModPermission(role, 'accounts:warn') ||
            hasModPermission(role, 'accounts:suspend') ||
            hasModPermission(role, 'accounts:ban_permanent');
          const [data, sancRes, discovered] = await Promise.all([
            fetchModAccounts(tok),
            canFetchSanctions
              ? fetchAccountSanctions(tok).catch(() => ({ sanctions: [] as AccountSanctionItem[] }))
              : Promise.resolve({ sanctions: [] as AccountSanctionItem[] }),
            discoverFirestoreAccounts().catch(() => []),
          ]);

          const byUid = new Map<string, ModSignedInAccount>();
          for (const acc of data.accounts) {
            byUid.set(acc.uid, { ...acc });
          }

          const sanctionsList =
            canFetchSanctions && sancRes.sanctions.length > 0 ? sancRes.sanctions : sanctions;

          for (const disc of discovered) {
            const existing = byUid.get(disc.uid);
            if (existing) {
              const latestSeen =
                !existing.lastSeenAt || (disc.lastSeenAt && disc.lastSeenAt > existing.lastSeenAt)
                  ? disc.lastSeenAt
                  : existing.lastSeenAt;
              byUid.set(disc.uid, {
                ...existing,
                username:
                  existing.source === 'mod_store' && disc.username
                    ? disc.username
                    : existing.username || disc.username,
                displayName:
                  existing.source === 'mod_store' && disc.displayName
                    ? disc.displayName
                    : existing.displayName || disc.displayName,
                photoUrl: existing.photoUrl || disc.avatarUrl,
                avatarColor: existing.avatarColor ?? disc.avatarColor,
                avatarPreset: existing.avatarPreset ?? disc.avatarPreset,
                bio: existing.bio ?? disc.bio,
                gradeLevel: existing.gradeLevel ?? disc.gradeLevel,
                followerCount: existing.followerCount ?? disc.followerCount,
                followingCount: existing.followingCount ?? disc.followingCount,
                onboardingCompleted: existing.onboardingCompleted ?? disc.onboardingCompleted,
                createdAt: existing.createdAt ?? disc.createdAt,
                lastSeenAt: latestSeen,
              });
              continue;
            }

            const cleanHandle = disc.username.toLowerCase();
            const matchingSanctions = sanctionsList.filter(
              (s) =>
                s.targetUid === disc.uid ||
                (cleanHandle && s.targetUsername.toLowerCase() === cleanHandle),
            );
            const activeSanctions = matchingSanctions.filter((s) => s.active);
            const hasActiveBan = activeSanctions.some((s) => s.type === 'permanent_ban');

            byUid.set(disc.uid, {
              uid: disc.uid,
              emailMasked: '—',
              emailVerified: true,
              displayName: disc.displayName || disc.username,
              username: disc.username,
              photoUrl: disc.avatarUrl,
              avatarColor: disc.avatarColor,
              avatarPreset: disc.avatarPreset,
              disabled: hasActiveBan,
              signInProvider: 'firestore',
              linkedProviders: ['firestore'],
              providerDetails: [],
              createdAt: disc.createdAt,
              lastSignInAt: disc.lastSeenAt ?? disc.createdAt,
              lastSeenAt: disc.lastSeenAt ?? disc.createdAt,
              signInCount: 0,
              onboardingCompleted: disc.onboardingCompleted,
              gradeLevel: disc.gradeLevel,
              bio: disc.bio,
              followerCount: disc.followerCount,
              followingCount: disc.followingCount,
              modRole: null,
              activeSanctionCount: activeSanctions.length,
              totalSanctionCount: matchingSanctions.length,
              latestSanctionType:
                activeSanctions[0]?.type ?? matchingSanctions[0]?.type ?? null,
              watchlisted: false,
              source: 'firestore_profile',
            });
          }

          const mergedAccounts = Array.from(byUid.values()).sort((a, b) => {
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
          for (const a of mergedAccounts) {
            if (a.emailVerified) verified++;
            if (a.disabled) disabled++;
            if (a.activeSanctionCount > 0) sanctioned++;
            if (a.modRole) staff++;
            const p = a.signInProvider || 'password';
            byProvider[p] = (byProvider[p] ?? 0) + 1;
            const lastMs = Date.parse(a.lastSeenAt || a.lastSignInAt || '');
            if (Number.isFinite(lastMs) && lastMs >= dayAgoMs) activeLast24h++;
          }

          const mergedSummary: ModAccountsSummary = {
            total: mergedAccounts.length,
            verified,
            unverified: mergedAccounts.length - verified,
            activeLast24h,
            disabled,
            sanctioned,
            staff,
            byProvider,
          };

          setSignedInAccounts(mergedAccounts);
          setAccountsSummary(mergedSummary);
          setAccountsAdminConfigured(data.firebaseAdminConfigured);
          setCanSeeEmails(data.canSeeEmails);
          if (canFetchSanctions) {
            setSanctions(sancRes.sanctions);
          }
          setDirectoryUsers((prev) => {
            const notesByUid = new Map(prev.map((u) => [u.uid, u.notes]));
            return mergedAccounts.map((acc) => ({
              uid: acc.uid,
              username: acc.username,
              displayName: acc.displayName,
              email: acc.email,
              emailMasked: acc.emailMasked,
              emailVerified: acc.emailVerified,
              disabled: acc.disabled,
              avatarUrl: acc.photoUrl,
              avatarColor: acc.avatarColor,
              avatarPreset: acc.avatarPreset,
              bio: acc.bio,
              gradeLevel: acc.gradeLevel,
              followerCount: acc.followerCount,
              followingCount: acc.followingCount,
              createdAt: acc.createdAt,
              lastSignInAt: acc.lastSignInAt ?? acc.lastSeenAt,
              modRole: acc.modRole,
              activeSanctionCount: acc.activeSanctionCount,
              totalSanctionCount: acc.totalSanctionCount,
              latestSanctionType: acc.latestSanctionType,
              watchlisted: acc.watchlisted,
              watchlistReason: acc.watchlistReason,
              notes: notesByUid.get(acc.uid) ?? [],
              source:
                acc.source === 'firebase_admin' || acc.source === 'both'
                  ? 'admin_sdk'
                  : acc.source === 'firestore_profile'
                    ? 'firestore_profile'
                    : 'mod_store',
            }));
          });
        } else if (tab === 'reports') {
          const data = await fetchModReports(tok);
          setReports(data.reports);
          setReportsAdminConfigured(data.firebaseAdminConfigured);
        } else if (tab === 'feedback') {
          const data = await fetchModBetaFeedback(tok);
          setBetaFeedback(data.feedback);
        } else if (tab === 'sanctions') {
          const data = await fetchAccountSanctions(tok);
          setSanctions(data.sanctions);
        } else if (tab === 'team') {
          const data = await fetchModeratorsList(tok);
          setModerators(data.moderators);
          setCanSeeEmails(data.canSeeEmails);
        } else if (tab === 'sessions') {
          const data = await fetchModSessions(tok);
          setSessions(data.sessions);
        } else if (tab === 'audit') {
          const data = await fetchModAuditLogs(tok, {
            q: auditQuery.trim() || undefined,
            result: auditResultFilter || undefined,
            limit: 150,
          });
          setAuditEntries(data.entries);
          setAuditTotal(data.total);
          setAuditChainValid(data.chainValid);
        } else if (tab === 'security') {
          const [pkRes, ovRes] = await Promise.all([
            fetchMyPasskeys(tok),
            fetchModOverview(tok),
          ]);
          setPasskeys(pkRes.passkeys);
          setOverview(ovRes);
          syncPolicyFields(ovRes.config);
        } else if (tab === 'legal') {
          const doc = await fetchLegalDocument(legalDocId);
          setLegalTitle(doc.title);
          setLegalContent(doc.content);
          setLegalUpdatedAt(doc.updatedAt);
          setLegalUpdatedBy(doc.updatedBy);
        }
      } catch (err) {
        handleApiError(err, 'Could not load moderator data.');
      } finally {
        setLoadingTab(false);
      }
    },
    [auditQuery, auditResultFilter, handleApiError, role, sanctions, signedInAccounts.length, syncPolicyFields],
  );

  useEffect(() => {
    if (!sessionToken) return;
    void loadTabData(activeTab);
  }, [sessionToken, activeTab, loadTabData]);

  // First-time passkey registration — AUTO-UNLOCKS immediately!
  const handleRegisterFirstPasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (gateBusy || !eligibility?.eligible) return;
    setGateBusy(true);
    setGateError(null);
    setShowIframeHint(false);
    try {
      const res = await registerModeratorPasskey(passkeyLabel.trim() || 'Primary passkey');
      if (res.registered && res.autoUnlocked) {
        setEligibility((prev) =>
          prev && prev.eligible
            ? {
                ...prev,
                hasPasskey: true,
                passkeyCount: Math.max(1, prev.passkeyCount + 1),
              }
            : prev,
        );
        activateSession({
          uid: eligibility.uid,
          sessionToken: res.sessionToken,
          role: res.role,
          idleTimeoutMs: res.idleTimeoutMs,
          idleRemainingMs: res.idleRemainingMs,
          sessionRemainingMs: res.sessionRemainingMs,
        });
        setActiveTab('overview');
        showToast('success', `Passkey "${res.passkey.label}" registered and console unlocked.`);
      } else if (res.registered) {
        const fresh = await checkModEligibility();
        setEligibility(fresh);
        setLockBanner({
          tone: 'success',
          message: `Passkey "${res.passkey.label}" registered. Verify to unlock.`,
        });
      }
    } catch (err) {
      const formatted = formatWebAuthnError(err);
      setGateError(formatted.message);
      setShowIframeHint(formatted.iframeHint);
    } finally {
      setGateBusy(false);
    }
  };

  // Unlock console with WebAuthn passkey (login gate)
  const handleUnlock = async () => {
    if (gateBusy || !eligibility?.eligible) return;
    setGateBusy(true);
    setGateError(null);
    setShowIframeHint(false);
    try {
      const res = await unlockWithPasskey();
      setEligibility((prev) =>
        prev && prev.eligible
          ? { ...prev, hasPasskey: true, passkeyCount: Math.max(1, prev.passkeyCount) }
          : prev,
      );
      activateSession({
        uid: eligibility.uid,
        sessionToken: res.sessionToken,
        role: res.role,
        idleTimeoutMs: res.idleTimeoutMs,
        idleRemainingMs: res.idleRemainingMs,
        sessionRemainingMs: res.sessionRemainingMs,
      });
      setActiveTab('overview');
    } catch (err) {
      const formatted = formatWebAuthnError(err);
      setGateError(formatted.message);
      setShowIframeHint(formatted.iframeHint);
    } finally {
      setGateBusy(false);
    }
  };

  // Fresh step-up passkey prompt (ONLY for high-risk actions)
  const openStepUp = (prompt: StepUpPromptState) => {
    setStepUpError(null);
    setStepUpIframeHint(false);
    setStepUpPrompt(prompt);
  };

  const handleConfirmStepUp = async () => {
    if (!stepUpPrompt || !sessionTokenRef.current || stepUpBusy) return;
    setStepUpBusy(true);
    setStepUpError(null);
    setStepUpIframeHint(false);
    try {
      const { stepUpTicket } = await verifyStepUpWithPasskey(
        sessionTokenRef.current,
        stepUpPrompt.action,
      );
      lastActivityRef.current = Date.now();
      touchCachedModSession();
      await stepUpPrompt.onVerified(stepUpTicket);
      setStepUpPrompt(null);
    } catch (err) {
      if (err instanceof ModApiError && SESSION_LOCK_CODES.has(err.code)) {
        handleApiError(err, 'Session expired.');
        return;
      }
      const formatted = formatWebAuthnError(err);
      setStepUpError(formatted.message);
      setStepUpIframeHint(formatted.iframeHint);
    } finally {
      setStepUpBusy(false);
    }
  };

  // Account inspector handlers
  const handleAddUserNote = async (uid: string, username: string, text: string) => {
    const tok = sessionTokenRef.current;
    if (!tok) return;
    try {
      const { annotation } = await addModUserNote(tok, uid, text, username);
      setDirectoryUsers((prev) =>
        prev.map((u) => (u.uid === uid ? { ...u, notes: annotation.notes } : u)),
      );
      showToast('success', 'Internal note saved.');
    } catch (err) {
      handleApiError(err, 'Could not save user note.');
    }
  };

  const handleToggleUserWatchlist = async (
    uid: string,
    username: string,
    nextWatchlisted: boolean,
    reason: string,
  ) => {
    const tok = sessionTokenRef.current;
    if (!tok) return;
    try {
      const { annotation } = await toggleModUserWatchlist(tok, uid, {
        watchlisted: nextWatchlisted,
        reason,
        username,
      });
      setDirectoryUsers((prev) =>
        prev.map((u) =>
          u.uid === uid
            ? {
                ...u,
                watchlisted: annotation.watchlisted,
                watchlistReason: annotation.watchlistReason,
              }
            : u,
        ),
      );
      setSignedInAccounts((prev) =>
        prev.map((a) =>
          a.uid === uid
            ? {
                ...a,
                watchlisted: annotation.watchlisted,
                watchlistReason: annotation.watchlistReason,
              }
            : a,
        ),
      );
      showToast(
        'success',
        nextWatchlisted ? `@${username} added to watchlist.` : `@${username} removed from watchlist.`,
      );
    } catch (err) {
      handleApiError(err, 'Could not update watchlist.');
    }
  };

  const handleQuickUserSanction = async (
    target: ModUserDirectoryItem,
    type: 'warning' | 'suspension' | 'permanent_ban',
    reason: string,
    durationHours?: number,
  ) => {
    const tok = sessionTokenRef.current;
    if (!tok) return;

    const run = async (stepUpTicket?: string) => {
      const res = await issueAccountSanction(
        tok,
        {
          type,
          targetUsername: target.username,
          targetUid: target.uid,
          reason,
          durationHours,
        },
        stepUpTicket,
      );
      const baseMsg = `${type.replace('_', ' ')} applied to @${target.username}${
        res.authDisabled ? ' (Auth disabled)' : ''
      }`;
      const extraParts: string[] = [];
      if (type === 'warning') {
        extraParts.push(`${res.activeWarningsCount}/3 unlifted warnings`);
      }
      if (res.autoEscalatedSuspension) {
        extraParts.push(
          `auto-suspended for ${res.autoEscalatedSuspension.durationHours ?? 24}h`,
        );
      }
      if (res.banRecommended) {
        extraParts.push(
          `${res.totalSuspensionsCount} suspensions total — review for permanent ban`,
        );
      }
      showToast(
        'success',
        extraParts.length > 0 ? `${baseMsg} · ${extraParts.join(' · ')}.` : `${baseMsg}.`,
      );
      await loadTabData('accounts');
    };

    if (type === 'permanent_ban') {
      openStepUp({
        action: 'ban_permanent',
        title: `Permanently ban @${target.username}?`,
        description:
          'High-risk action. Confirm with your passkey to permanently ban this account and log the decision.',
        confirmLabel: 'Verify passkey & ban',
        danger: true,
        onVerified: async (ticket) => {
          await run(ticket);
        },
      });
      return;
    }

    try {
      await run();
    } catch (err) {
      handleApiError(err, 'Could not issue sanction.');
    }
  };

  const handleLiftSanction = async (sanctionId: string) => {
    const tok = sessionTokenRef.current;
    if (!tok) return;
    setLiftingSanctionId(sanctionId);
    try {
      const res = await liftAccountSanction(tok, sanctionId, 'Lifted via Moderator Control Centre.');
      showToast(
        'success',
        `Sanction lifted for @${res.sanction.targetUsername}${
          res.authReenabled ? ' (Auth re-enabled).' : '.'
        }`,
      );
      if (activeTab === 'accounts') {
        await loadTabData('accounts');
      } else {
        await loadTabData('sanctions');
      }
    } catch (err) {
      handleApiError(err, 'Could not lift sanction.');
    } finally {
      setLiftingSanctionId(null);
    }
  };

  // Manual report creation
  const handleCreateManualReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const tok = sessionTokenRef.current;
    const handle = newReportUsername.trim().replace(/^@/, '');
    const reason = newReportReason.trim();
    if (!tok || !handle || !reason || newReportBusy) return;
    setNewReportBusy(true);
    try {
      await createManualModReport(tok, {
        targetType: newReportType,
        targetAuthorUsername: handle,
        targetAuthorUid: newReportUid.trim() || undefined,
        reason,
        details: newReportDetails.trim() || undefined,
      });
      setShowNewReportModal(false);
      setNewReportUsername('');
      setNewReportUid('');
      setNewReportReason('');
      setNewReportDetails('');
      showToast('success', `Internal safety ticket opened for @${handle}.`);
      setActiveTab('reports');
      await loadTabData('reports');
    } catch (err) {
      handleApiError(err, 'Could not create safety ticket.');
    } finally {
      setNewReportBusy(false);
    }
  };

  // Report inline handlers
  const handleAddNote = async (reportId: string) => {
    const tok = sessionTokenRef.current;
    const text = (noteDrafts[reportId] ?? '').trim();
    if (!tok || !text) return;
    setBusyReportId(reportId);
    try {
      await addModReportNote(tok, reportId, text);
      setNoteDrafts((prev) => ({ ...prev, [reportId]: '' }));
      showToast('success', 'Internal note added.');
      await loadTabData('reports');
    } catch (err) {
      handleApiError(err, 'Failed to add note.');
    } finally {
      setBusyReportId(null);
    }
  };

  const handleEscalateReport = async (reportId: string) => {
    const tok = sessionTokenRef.current;
    if (!tok) return;
    const target = escalateTargets[reportId] ?? 'senior_moderator';
    const reason = (resolveDrafts[reportId] ?? '').trim() || 'Escalated for senior review.';
    setBusyReportId(reportId);
    try {
      await escalateModReport(tok, reportId, target, reason);
      setResolveDrafts((prev) => ({ ...prev, [reportId]: '' }));
      showToast('success', `Escalated to ${ROLE_DEFINITIONS[target].label}.`);
      await loadTabData('reports');
    } catch (err) {
      handleApiError(err, 'Failed to escalate report.');
    } finally {
      setBusyReportId(null);
    }
  };

  const handleResolveReport = async (
    reportId: string,
    status: 'resolved_action_taken' | 'dismissed',
  ) => {
    const tok = sessionTokenRef.current;
    if (!tok) return;
    const summary =
      (resolveDrafts[reportId] ?? '').trim() ||
      (status === 'dismissed' ? 'No policy violation found.' : 'Reviewed and action taken.');
    setBusyReportId(reportId);
    try {
      await resolveModReport(tok, reportId, status, summary);
      setResolveDrafts((prev) => ({ ...prev, [reportId]: '' }));
      showToast('success', status === 'dismissed' ? 'Report dismissed.' : 'Report resolved.');
      await loadTabData('reports');
    } catch (err) {
      handleApiError(err, 'Failed to resolve report.');
    } finally {
      setBusyReportId(null);
    }
  };

  const handleRemoveContent = async (report: ModReportItem) => {
    const tok = sessionTokenRef.current;
    if (!tok || report.targetType === 'user') return;
    const reason = (resolveDrafts[report.id] ?? '').trim() || `Removed via report: ${report.reason}`;
    setBusyReportId(report.id);
    try {
      await removeFlaggedContent(tok, {
        targetType: report.targetType,
        postId: report.postId,
        targetId: report.targetId,
        reportId: report.id,
        reason,
      });
      showToast('success', 'Flagged content removed and logged.');
      await loadTabData('reports');
    } catch (err) {
      handleApiError(err, 'Could not remove content.');
    } finally {
      setBusyReportId(null);
    }
  };

  // Sanction form handler
  const handleIssueSanction = async (e: React.FormEvent) => {
    e.preventDefault();
    const tok = sessionTokenRef.current;
    if (!tok) return;
    const username = sanctionUsername.trim().replace(/^@/, '');
    const reason = sanctionReason.trim();
    if (!username || !reason) {
      showToast('error', 'Enter a target username and reason.');
      return;
    }

    const execute = async (stepUpTicket?: string) => {
      setSanctionBusy(true);
      try {
        const res = await issueAccountSanction(
          tok,
          {
            type: sanctionType,
            targetUsername: username,
            targetUid: sanctionUid.trim() || undefined,
            reason,
            durationHours:
              sanctionType === 'suspension'
                ? Math.max(1, Math.min(8760, Number(sanctionDuration) || 24))
                : undefined,
          },
          stepUpTicket,
        );
        setSanctionUsername('');
        setSanctionUid('');
        setSanctionReason('');
        const baseMsg = `${sanctionType.replace('_', ' ')} recorded for @${username}${
          res.authDisabled ? ' (Auth disabled)' : ''
        }`;
        const extraParts: string[] = [];
        if (sanctionType === 'warning') {
          extraParts.push(`${res.activeWarningsCount}/3 unlifted warnings`);
        }
        if (res.autoEscalatedSuspension) {
          extraParts.push(
            `auto-suspended for ${res.autoEscalatedSuspension.durationHours ?? 24}h`,
          );
        }
        if (res.banRecommended) {
          extraParts.push(
            `${res.totalSuspensionsCount} suspensions total — review for permanent ban`,
          );
        }
        showToast(
          'success',
          extraParts.length > 0 ? `${baseMsg} · ${extraParts.join(' · ')}.` : `${baseMsg}.`,
        );
        await loadTabData('sanctions');
      } finally {
        setSanctionBusy(false);
      }
    };

    if (sanctionType === 'permanent_ban') {
      openStepUp({
        action: 'ban_permanent',
        title: `Permanently ban @${username}?`,
        description:
          'High-risk action. Verify your passkey to permanently ban this account.',
        confirmLabel: 'Verify passkey & ban',
        danger: true,
        onVerified: async (ticket) => {
          await execute(ticket);
        },
      });
      return;
    }

    try {
      await execute();
    } catch (err) {
      handleApiError(err, 'Failed to issue sanction.');
    }
  };

  // Assign / update moderator role (no extra passkey nag — already inside verified session + RBAC enforced)
  const handleAssignModerator = async (e: React.FormEvent) => {
    e.preventDefault();
    const tok = sessionTokenRef.current;
    const email = assignEmail.trim().toLowerCase();
    if (!tok || !email || assignBusy) return;
    setAssignBusy(true);
    try {
      const res = await assignModeratorRole(tok, {
        email,
        displayLabel: assignDisplayLabel.trim() || undefined,
        role: assignRole,
        reason: assignReason.trim() || undefined,
      });
      setModerators(res.moderators);
      setAssignEmail('');
      setAssignDisplayLabel('');
      setAssignReason('');
      showToast(
        'success',
        `Assigned ${ROLE_DEFINITIONS[assignRole].label}${
          res.customClaimsSynced ? ' (custom claims synced).' : '.'
        }`,
      );
    } catch (err) {
      handleApiError(err, 'Could not update moderator role.');
    } finally {
      setAssignBusy(false);
    }
  };

  // Revoke moderator (HIGH-RISK -> passkey required)
  const handleRevokeModerator = (target: ModeratorRecordView) => {
    const tok = sessionTokenRef.current;
    if (!tok) return;
    openStepUp({
      action: 'role_revoke',
      title: `Revoke access for ${target.displayLabel}?`,
      description:
        'High-risk action. Immediately removes moderator permissions and ends all active sessions for this account.',
      confirmLabel: 'Verify passkey & revoke',
      danger: true,
      onVerified: async (ticket) => {
        const res = await revokeModeratorAccess(
          tok,
          target.uid,
          'Access revoked via Moderator Control Centre.',
          ticket,
        );
        setModerators(res.moderators);
        showToast(
          'success',
          `Revoked ${target.displayLabel} (${res.terminatedSessions} session${
            res.terminatedSessions === 1 ? '' : 's'
          } ended).`,
        );
      },
    });
  };

  // Emergency revoke all (HIGH-RISK -> passkey required)
  const handleEmergencyRevokeAll = () => {
    const tok = sessionTokenRef.current;
    if (!tok) return;
    const reason =
      emergencyReason.trim() || 'Emergency revocation triggered by Owner from Mod Console.';
    openStepUp({
      action: 'emergency_revoke_all',
      title: 'Terminate all other moderator sessions?',
      description:
        'High-risk action. Every other active moderator will be locked out immediately and required to verify their passkey again.',
      confirmLabel: 'Verify passkey & terminate all',
      danger: true,
      onVerified: async (ticket) => {
        const res = await emergencyRevokeAllModSessions(tok, reason, ticket);
        setEmergencyReason('');
        showToast(
          'success',
          `Terminated ${res.terminated} active session${res.terminated === 1 ? '' : 's'}.`,
        );
        await loadTabData(activeTab);
      },
    });
  };

  const handleTerminateSingleSession = async (sessionId: string) => {
    const tok = sessionTokenRef.current;
    if (!tok) return;
    try {
      const res = await terminateModSession(tok, sessionId);
      setSessions(res.sessions);
      showToast('success', 'Moderator session terminated.');
    } catch (err) {
      handleApiError(err, 'Could not terminate session.');
    }
  };

  // Add / delete backup passkey (no extra step-up nag)
  const handleAddBackupPasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    const tok = sessionTokenRef.current;
    if (!tok || addingPasskey) return;
    setAddingPasskey(true);
    try {
      const res = await registerModeratorPasskey(
        backupPasskeyLabel.trim() || `Backup passkey ${passkeys.length + 1}`,
        tok,
      );
      setBackupPasskeyLabel('');
      showToast('success', `Backup passkey "${res.passkey.label}" added.`);
      await loadTabData('security');
    } catch (err) {
      const formatted = formatWebAuthnError(err);
      showToast('error', formatted.message);
    } finally {
      setAddingPasskey(false);
    }
  };

  const handleDeletePasskey = async (pk: ModPasskeySummary) => {
    const tok = sessionTokenRef.current;
    if (!tok || deletingPasskeyId) return;
    setDeletingPasskeyId(pk.id);
    try {
      const res = await deleteMyPasskey(tok, pk.id);
      setPasskeys(res.passkeys);
      showToast('success', `Removed passkey "${pk.label}".`);
    } catch (err) {
      handleApiError(err, 'Could not remove passkey.');
    } finally {
      setDeletingPasskeyId(null);
    }
  };

  // Save security & community policy (no extra passkey nag — Owner only)
  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const tok = sessionTokenRef.current;
    if (!tok || savingPolicy) return;
    const idleSec = Math.max(
      MIN_INACTIVITY_SECONDS,
      Math.min(MAX_INACTIVITY_SECONDS, Math.round(Number(cfgIdleSeconds) || DEFAULT_INACTIVITY_SECONDS)),
    );
    const maxMin = Math.max(
      MIN_SESSION_MINUTES,
      Math.min(MAX_SESSION_MINUTES, Math.round(Number(cfgMaxMinutes) || DEFAULT_MAX_SESSION_MINUTES)),
    );
    setSavingPolicy(true);
    try {
      const res = await updateModSecurityConfig(tok, {
        inactivityTimeoutSeconds: idleSec,
        maxSessionDurationMinutes: maxMin,
        watchwords: cfgWatchwords,
        slowModeSeconds: cfgSlowMode,
        modBannerMessage: cfgBanner,
      });
      setIdleTimeoutMs(res.config.inactivityTimeoutSeconds * 1000);
      touchCachedModSession({ idleTimeoutMs: res.config.inactivityTimeoutSeconds * 1000 });
      syncPolicyFields(res.config);
      showToast('success', 'Security and moderation policy saved.');
    } catch (err) {
      handleApiError(err, 'Could not save policy.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSaveLegal = async (e: React.FormEvent) => {
    e.preventDefault();
    const tok = sessionTokenRef.current;
    if (!tok || savingLegal) return;
    setSavingLegal(true);
    try {
      const updated = await updateLegalDocument(tok, legalDocId, legalTitle, legalContent);
      setLegalTitle(updated.title);
      setLegalContent(updated.content);
      setLegalUpdatedAt(updated.updatedAt);
      setLegalUpdatedBy(updated.updatedBy);
      showToast('success', `Updated ${legalDocId === 'terms' ? 'Terms of Service' : 'Privacy Policy'}.`);
    } catch (err) {
      handleApiError(err, 'Could not save legal document.');
    } finally {
      setSavingLegal(false);
    }
  };

  const handleTriageFeedback = async (
    item: BetaFeedbackItem,
    nextStatus: BetaFeedbackStatus,
  ) => {
    const tok = sessionTokenRef.current;
    if (!tok || feedbackBusyId) return;
    setFeedbackBusyId(item.id);
    try {
      const note =
        feedbackNoteDrafts[item.id] !== undefined
          ? feedbackNoteDrafts[item.id]
          : item.modNote ?? '';
      const res = await updateModBetaFeedback(tok, item.id, {
        status: nextStatus,
        modNote: note,
        seedItem: item,
      });
      setBetaFeedback((prev) =>
        prev.map((entry) => (entry.id === item.id ? res.feedback ?? { ...entry, status: nextStatus, modNote: note } : entry)),
      );
      showToast('success', `Marked feedback as "${nextStatus}".`);
    } catch (err) {
      handleApiError(err, 'Could not update feedback status.');
    } finally {
      setFeedbackBusyId(null);
    }
  };

  const handleAddWatchword = () => {
    const clean = watchwordDraft.trim().toLowerCase().slice(0, 40);
    if (clean.length < 2) return;
    if (!cfgWatchwords.includes(clean)) {
      setCfgWatchwords((prev) => [...prev, clean].slice(0, 50));
    }
    setWatchwordDraft('');
  };

  // Audit exports
  const handleExportAuditJson = () => {
    downloadFile(
      `vynlo-audit-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ exportedAt: new Date().toISOString(), chainValid: auditChainValid, entries: auditEntries }, null, 2),
      'application/json',
    );
  };

  const handleExportAuditCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['timestamp', 'actorLabel', 'actorRole', 'level', 'action', 'targetType', 'targetId', 'result', 'summary', 'reason'];
    const rows = auditEntries.map((e) =>
      [e.timestamp, e.actorLabel, e.actorRole, e.permissionLevel, e.action, e.targetType, e.targetId, e.result, e.summary, e.reason ?? '']
        .map(esc)
        .join(','),
    );
    downloadFile(
      `vynlo-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      [header.join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8',
    );
  };

  const assignableRoles = useMemo(() => {
    if (!role) return [] as ModeratorRole[];
    return MODERATOR_ROLES.filter((candidate) =>
      candidate === 'owner'
        ? false
        : canActorManageTargetRole({
            actorRole: role,
            actorUid: overview?.me.uid ?? 'actor',
            targetUid: 'new-target',
            currentTargetRole: null,
            nextTargetRole: candidate,
          }).allowed,
    );
  }, [role, overview?.me.uid]);

  useEffect(() => {
    if (assignableRoles.length > 0 && !assignableRoles.includes(assignRole)) {
      setAssignRole(assignableRoles[assignableRoles.length - 1]);
    }
  }, [assignableRoles, assignRole]);

  const filteredReports = useMemo(() => {
    if (reportFilter === 'all') return reports;
    return reports.filter((r) => r.status === reportFilter);
  }, [reports, reportFilter]);

  const filteredBetaFeedback = useMemo(() => {
    return betaFeedback.filter((item) => {
      if (feedbackFilter !== 'all' && item.status !== feedbackFilter) return false;
      if (feedbackCategoryFilter !== 'all' && item.category !== feedbackCategoryFilter) return false;
      return true;
    });
  }, [betaFeedback, feedbackFilter, feedbackCategoryFilter]);

  const newFeedbackCount = useMemo(
    () => betaFeedback.filter((item) => item.status === 'new').length,
    [betaFeedback],
  );

  const filteredSanctions = useMemo(() => {
    if (sanctionFilter === 'active') return sanctions.filter((s) => s.active);
    if (sanctionFilter === 'lifted') return sanctions.filter((s) => !s.active);
    return sanctions;
  }, [sanctions, sanctionFilter]);

  const selectedUser = useMemo(
    () => (selectedUserUid ? directoryUsers.find((u) => u.uid === selectedUserUid) ?? null : null),
    [directoryUsers, selectedUserUid],
  );

  const selectedUserSanctions = useMemo(() => {
    if (!selectedUser) return [];
    const handle = selectedUser.username.toLowerCase();
    return sanctions.filter(
      (s) => s.targetUid === selectedUser.uid || s.targetUsername.toLowerCase() === handle,
    );
  }, [sanctions, selectedUser]);

  const navGroups = useMemo(() => {
    const canViewReports = hasModPermission(role, 'reports:view');
    const canSanction =
      hasModPermission(role, 'accounts:warn') ||
      hasModPermission(role, 'accounts:suspend') ||
      hasModPermission(role, 'accounts:ban_permanent');
    const canViewMods = hasModPermission(role, 'moderators:view');
    const canViewAudit = hasModPermission(role, 'audit:view');

    type NavItem = {
      id: ModTab;
      label: string;
      icon: typeof LayoutDashboard;
      visible: boolean;
      count?: number;
    };
    const groups: { heading: string; items: NavItem[] }[] = [
      {
        heading: 'Monitor',
        items: (
          [
            { id: 'overview', label: 'Overview', icon: LayoutDashboard, visible: true },
            {
              id: 'accounts',
              label: 'Accounts',
              icon: Users,
              visible: canViewReports,
              count: accountsSummary ? accountsSummary.total : undefined,
            },
            {
              id: 'reports',
              label: 'Reports',
              icon: Flag,
              visible: canViewReports,
              count: overview
                ? overview.stats.openReports + overview.stats.escalatedReports
                : undefined,
            },
            {
              id: 'feedback',
              label: 'Beta Feedback',
              icon: MessageSquarePlus,
              visible: canViewReports,
              count: newFeedbackCount > 0 ? newFeedbackCount : undefined,
            },
          ] as NavItem[]
        ).filter((i) => i.visible),
      },
      {
        heading: 'Enforcement',
        items: (
          [
            { id: 'sanctions', label: 'Sanctions', icon: ShieldAlert, visible: canSanction },
            { id: 'themes', label: 'Themes', icon: Palette, visible: true },
            { id: 'team', label: 'Team & Roles', icon: UserCheck, visible: canViewMods },
          ] as NavItem[]
        ).filter((i) => i.visible),
      },
      {
        heading: 'Security',
        items: (
          [
            { id: 'sessions', label: 'Active Sessions', icon: Activity, visible: canViewMods },
            { id: 'audit', label: 'Audit Log', icon: FileText, visible: canViewAudit },
            { id: 'security', label: 'Passkeys & Policy', icon: SlidersHorizontal, visible: true },
            { id: 'legal', label: 'Terms & Privacy', icon: FileText, visible: true },
          ] as NavItem[]
        ).filter((i) => i.visible),
      },
    ];
    return groups.filter((g) => g.items.length > 0);
  }, [role, overview, accountsSummary, newFeedbackCount]);

  // ---------------------------------------------------------------------------
  // STATE 1: Checking eligibility
  // ---------------------------------------------------------------------------
  if (checkingEligibility) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-cobalt-600 dark:border-slate-700 dark:border-t-cobalt-400" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            Checking access...
          </p>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // STATE 2: Unauthorized (neutral screen)
  // ---------------------------------------------------------------------------
  if (!eligibility || !eligibility.eligible) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-lg font-semibold text-slate-950 dark:text-slate-50">
            Access restricted
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Your account does not have permission to open this area. Return to the student feed to continue using Vynlo.
          </p>
          <div className="mt-6 flex justify-center">
            <Link
              to="/app"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Return to feed
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // STATE 3: Passkey Setup or Login Unlock Gate
  // ---------------------------------------------------------------------------
  if (!sessionToken) {
    const roleDef = ROLE_DEFINITIONS[eligibility.role];
    return (
      <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm">
            <Shield className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
            <span className="font-semibold tracking-tight text-slate-950 dark:text-slate-50">
              vynlo.
            </span>
            <BetaTag size="xs" />
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <span className="text-slate-600 dark:text-slate-300">Moderator Console</span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle variant="icon" />
            <Link
              to="/app"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to app
            </Link>
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-cobalt-700 dark:text-cobalt-400">
              {roleDef.label} · Passkey Sign-In
            </p>

            {lockBanner && (
              <div
                className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                  lockBanner.tone === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200'
                    : lockBanner.tone === 'error'
                      ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200'
                      : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200'
                }`}
              >
                {lockBanner.message}
              </div>
            )}

            {!eligibility.hasPasskey ? (
              <form onSubmit={(e) => void handleRegisterFirstPasskey(e)} className="mt-3">
                <h1 className="text-xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                  Register your passkey
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Set up a device passkey once. You will only be asked for it when signing in to the console and confirming high-risk actions.
                </p>

                <div className="mt-5">
                  <label
                    htmlFor="mod-passkey-label"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Device label
                  </label>
                  <input
                    id="mod-passkey-label"
                    type="text"
                    maxLength={48}
                    value={passkeyLabel}
                    onChange={(e) => setPasskeyLabel(e.target.value)}
                    placeholder="e.g. MacBook Touch ID"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-cobalt-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                {!webAuthnSupported ? (
                  <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
                    WebAuthn passkeys are not available in this browser or context.
                  </p>
                ) : (
                  <button
                    type="submit"
                    disabled={gateBusy}
                    className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cobalt-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-cobalt-700 disabled:opacity-60"
                  >
                    <KeyRound className="h-4 w-4" />
                    {gateBusy ? 'Waiting for passkey...' : 'Register & unlock'}
                  </button>
                )}

                {inIframe && !showIframeHint && (
                  <CopyDirectUrlBox label="Viewing inside a preview frame?" />
                )}
              </form>
            ) : (
              <div className="mt-3">
                <h1 className="text-xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                  Unlock Moderator Console
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Verify once with your passkey to start a session. Stays unlocked for{' '}
                  {formatDurationLabel(eligibility.config.inactivityTimeoutSeconds)} of inactivity
                  (up to {formatDurationLabel(eligibility.config.maxSessionDurationMinutes * 60)}).
                </p>

                {!webAuthnSupported ? (
                  <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
                    WebAuthn passkeys are not supported in this browser context.
                  </p>
                ) : (
                  <button
                    type="button"
                    disabled={gateBusy}
                    onClick={() => void handleUnlock()}
                    className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cobalt-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-cobalt-700 disabled:opacity-60"
                  >
                    <Fingerprint className="h-4 w-4" />
                    {gateBusy ? 'Verifying...' : 'Unlock with passkey'}
                  </button>
                )}

                <p className="mt-3 text-center text-xs text-slate-500 dark:text-slate-400">
                  {eligibility.passkeyCount} passkey{eligibility.passkeyCount === 1 ? '' : 's'} registered
                </p>

                {inIframe && !showIframeHint && (
                  <CopyDirectUrlBox label="Passkey prompt blocked in preview?" />
                )}
              </div>
            )}

            {gateError && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
                {gateError}
              </div>
            )}
            {showIframeHint && <CopyDirectUrlBox />}
          </div>
        </main>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // STATE 4: Unlocked Command-Center Layout
  // ---------------------------------------------------------------------------
  const currentRole: ModeratorRole = role ?? eligibility.role;
  const roleDef = ROLE_DEFINITIONS[currentRole];
  const idleWarning = idleRemainingMs <= 30_000;

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-cobalt-600 text-white">
            <Shield className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold tracking-tight text-slate-950 dark:text-slate-50">
              <span>vynlo. mod</span>
              <BetaTag size="xs" />
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {roleDef.shortLabel} · Level {roleDef.level}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close menu"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5" aria-label="Moderator sections">
        {navGroups.map((group) => (
          <div key={group.heading}>
            <p className="px-2.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              {group.heading}
            </p>
            <div className="mt-1.5 space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span className="text-xs font-semibold tabular-nums text-cobalt-700 dark:text-cobalt-300">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Sidebar Footer */}
      <div className="space-y-2 border-t border-slate-200 p-4 dark:border-slate-800">
        <div
          className={`flex items-center justify-between text-xs tabular-nums ${
            idleWarning
              ? 'font-semibold text-amber-700 dark:text-amber-300'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            Auto-lock
          </span>
          <span>{formatCountdown(idleRemainingMs)}</span>
        </div>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() =>
              void forceLock('Console locked. Verify your passkey to resume.', 'info', true)
            }
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock
          </button>
          <Link
            to="/app"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            App
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-slate-950/45 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="h-full w-64 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate text-sm font-semibold capitalize text-slate-950 dark:text-slate-50">
              {activeTab === 'security'
                ? 'Passkeys & Policy'
                : activeTab === 'accounts'
                  ? 'Signed-In Accounts'
                  : activeTab === 'feedback'
                    ? 'Beta Feedback'
                    : activeTab === 'themes'
                      ? 'Themes & Access'
                      : activeTab === 'team'
                        ? 'Team & Roles'
                        : activeTab === 'sessions'
                          ? 'Active Sessions'
                          : activeTab === 'audit'
                            ? 'Audit Log'
                            : activeTab === 'legal'
                              ? 'Terms & Privacy'
                              : activeTab}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs tabular-nums text-slate-500 sm:inline dark:text-slate-400">
              Session left: {formatCountdown(sessionRemainingMs)}
            </span>
            <button
              type="button"
              disabled={loadingTab}
              onClick={() => void loadTabData(activeTab)}
              title="Refresh current view"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingTab ? 'animate-spin' : ''}`} />
            </button>
            <ThemeToggle variant="icon" />
          </div>
        </header>

        {/* Workspace Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {toast && (
            <div
              role="status"
              className={`mb-6 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
                toast.tone === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200'
              }`}
            >
              <span className="flex items-center gap-2">
                {toast.tone === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                )}
                {toast.message}
              </span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
                className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                  Trust &amp; Safety Overview
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Signed in as {overview?.me.displayLabel || myStudentProfile?.displayName || 'Moderator'} ·{' '}
                  {roleDef.label} · Passkey asked on login and high-risk actions only
                </p>
              </div>

              {/* Metrics Strip */}
              <div className="grid divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setActiveTab('reports')}
                  className="p-5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Open &amp; Escalated
                  </p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-950 dark:text-slate-50">
                    {overview
                      ? `${overview.stats.openReports} / ${overview.stats.escalatedReports}`
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-cobalt-700 dark:text-cobalt-400">
                    Open queue →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('team')}
                  className="p-5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Staff / Active Sessions
                  </p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-950 dark:text-slate-50">
                    {overview
                      ? `${overview.stats.activeModerators} / ${overview.stats.activeSessions}`
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Manage team →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('sanctions')}
                  className="p-5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Total Sanctions
                  </p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-950 dark:text-slate-50">
                    {overview ? overview.stats.totalSanctions : '—'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    View history →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('audit')}
                  className="p-5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Audit Chain
                  </p>
                  <p className="mt-2 flex items-center gap-2 text-xl font-semibold text-slate-950 dark:text-slate-50">
                    {overview?.stats.auditChainValid === null ? (
                      <span className="text-sm font-medium text-slate-500">Restricted</span>
                    ) : overview?.stats.auditChainValid ? (
                      <>
                        <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                        <span className="tabular-nums">{overview.stats.auditCount}</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                        <span>Check</span>
                      </>
                    )}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {overview?.stats.auditChainValid ? 'Verified integrity →' : 'View logs →'}
                  </p>
                </button>
              </div>

              {/* Quick Actions + Backend Status */}
              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                    Quick Actions
                  </h2>
                  <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    <button
                      type="button"
                      onClick={() => setActiveTab('accounts')}
                      className="flex w-full items-center justify-between py-3 text-left text-sm hover:text-cobalt-700 dark:hover:text-cobalt-300"
                    >
                      <span>Browse &amp; inspect student accounts</span>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </button>
                    {hasModPermission(currentRole, 'reports:note') && (
                      <button
                        type="button"
                        onClick={() => {
                          setNewReportUsername('');
                          setNewReportUid('');
                          setShowNewReportModal(true);
                        }}
                        className="flex w-full items-center justify-between py-3 text-left text-sm hover:text-cobalt-700 dark:hover:text-cobalt-300"
                      >
                        <span>Open an internal safety ticket</span>
                        <ChevronRight className="h-4 w-4 text-slate-400" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('security')}
                      className="flex w-full items-center justify-between py-3 text-left text-sm hover:text-cobalt-700 dark:hover:text-cobalt-300"
                    >
                      <span>Configure auto-lock timeout &amp; watchwords</span>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </button>
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                    Connection &amp; Passkey Policy
                  </h2>
                  <dl className="mt-4 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Firebase Admin SDK</dt>
                      <dd
                        className={`text-right font-medium ${
                          overview?.config.firebaseAdminConfigured
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {overview?.config.firebaseAdminConfigured
                          ? 'Connected'
                          : 'Optional (not configured)'}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Idle auto-lock</dt>
                      <dd className="font-medium text-slate-900 dark:text-slate-100">
                        {formatDurationLabel(overview?.config.inactivityTimeoutSeconds ?? DEFAULT_INACTIVITY_SECONDS)}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Posting slow-mode</dt>
                      <dd className="font-medium text-slate-900 dark:text-slate-100">
                        {overview?.config.slowModeSeconds
                          ? `${overview.config.slowModeSeconds}s cooldown`
                          : 'Off'}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Watchwords active</dt>
                      <dd className="font-medium tabular-nums text-slate-900 dark:text-slate-100">
                        {overview?.config.watchwords?.length ?? 0}
                      </dd>
                    </div>
                  </dl>
                  {!overview?.config.firebaseAdminConfigured && (
                    <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      Live student reports and signed-in account check-ins are active automatically. Optionally add{' '}
                      <code className="font-mono">FIREBASE_SERVICE_ACCOUNT_JSON</code> in Settings → Secrets for historical Firebase Auth backfill and direct Firestore content deletion.
                    </p>
                  )}
                </section>
              </div>

              {/* Role Hierarchy */}
              <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                  Role Hierarchy
                </h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {MODERATOR_ROLES.map((r) => {
                    const def = ROLE_DEFINITIONS[r];
                    const isMine = r === currentRole;
                    return (
                      <div
                        key={r}
                        className={`rounded-lg border p-4 ${
                          isMine
                            ? 'border-cobalt-400 bg-cobalt-50/40 dark:border-cobalt-500/50 dark:bg-cobalt-950/20'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <p className="text-xs font-semibold text-slate-950 dark:text-slate-50">
                          {def.label}
                          <span className="ml-1.5 font-normal text-slate-400">
                            · L{def.level}
                          </span>
                        </p>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {def.description}
                        </p>
                        <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {def.permissions.length} permissions{isMine ? ' · Current role' : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* SIGNED-IN ACCOUNTS TAB */}
          {activeTab === 'accounts' && (
            <AccountsRegistryView
              accounts={signedInAccounts}
              summary={accountsSummary}
              adminConfigured={accountsAdminConfigured}
              canSeeEmails={canSeeEmails}
              loading={loadingTab}
              onInspectAccount={(acc) => {
                setDirectoryUsers((prev) => {
                  if (prev.some((u) => u.uid === acc.uid)) return prev;
                  const injected: ModUserDirectoryItem = {
                    uid: acc.uid,
                    username: acc.username,
                    displayName: acc.displayName,
                    email: acc.email,
                    emailMasked: acc.emailMasked,
                    emailVerified: acc.emailVerified,
                    disabled: acc.disabled,
                    avatarUrl: acc.photoUrl,
                    avatarColor: acc.avatarColor,
                    avatarPreset: acc.avatarPreset,
                    bio: acc.bio,
                    gradeLevel: acc.gradeLevel,
                    followerCount: acc.followerCount,
                    followingCount: acc.followingCount,
                    createdAt: acc.createdAt,
                    lastSignInAt: acc.lastSignInAt ?? acc.lastSeenAt,
                    modRole: acc.modRole,
                    activeSanctionCount: acc.activeSanctionCount,
                    totalSanctionCount: acc.totalSanctionCount,
                    latestSanctionType: acc.latestSanctionType,
                    watchlisted: acc.watchlisted,
                    watchlistReason: acc.watchlistReason,
                    notes: [],
                    source:
                      acc.source === 'firebase_admin' || acc.source === 'both'
                        ? 'admin_sdk'
                        : acc.source === 'firestore_profile'
                          ? 'firestore_profile'
                          : 'mod_store',
                  };
                  return [injected, ...prev];
                });
                setSelectedUserUid(acc.uid);
              }}
            />
          )}

          {/* REPORTS TAB */}
          {activeTab === 'reports' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                    Report Queue
                  </h1>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {reports.length} total ·{' '}
                    {reportsAdminConfigured
                      ? 'Live Firestore + student intake + staff tickets'
                      : 'Live student report intake + staff tickets active'}
                  </p>
                </div>
                {hasModPermission(currentRole, 'reports:note') && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewReportUsername('');
                      setNewReportUid('');
                      setShowNewReportModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700"
                  >
                    <Plus className="h-4 w-4" />
                    New ticket
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 w-fit dark:bg-slate-800">
                {(['all', 'open', 'escalated', 'resolved_action_taken', 'dismissed'] as const).map(
                  (status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setReportFilter(status)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        reportFilter === status
                          ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                          : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      {status === 'all'
                        ? 'All'
                        : status === 'resolved_action_taken'
                          ? 'Resolved'
                          : status.charAt(0).toUpperCase() + status.slice(1)}
                    </button>
                  ),
                )}
              </div>

              {filteredReports.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
                  <Flag className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-700" />
                  <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                    Queue is clear
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {reports.length > 0
                      ? 'No reports match the current filter.'
                      : 'New student reports will appear here automatically. You can also create an internal staff ticket above.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredReports.map((report) => {
                    const busy = busyReportId === report.id;
                    const sourceLabel =
                      report.source === 'firestore'
                        ? 'Firestore'
                        : report.source === 'student_intake'
                          ? 'Student report'
                          : 'Staff ticket';
                    return (
                      <article
                        key={report.id}
                        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                              {report.reason}
                            </h2>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                              <span className="capitalize">{report.targetType}</span> · @{report.targetAuthorUsername || 'unknown'} ·{' '}
                              {sourceLabel} · {formatTimestamp(report.createdAt)} · Reporter {report.reporterUidMasked}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-semibold capitalize ${
                              report.status === 'escalated'
                                ? 'text-amber-700 dark:text-amber-400'
                                : report.status === 'open'
                                  ? 'text-cobalt-700 dark:text-cobalt-400'
                                  : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {report.status.replace(/_/g, ' ')}
                            {report.escalatedTo ? ` → ${ROLE_DEFINITIONS[report.escalatedTo].shortLabel}` : ''}
                          </span>
                        </div>

                        {report.excerpt && (
                          <blockquote className="mt-3 border-l-2 border-slate-300 pl-3 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300">
                            {report.excerpt}
                          </blockquote>
                        )}
                        {report.details && (
                          <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                            {report.details}
                          </p>
                        )}

                        {report.notes.length > 0 && (
                          <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                            {report.notes.map((n) => (
                              <p key={n.id} className="text-xs text-slate-600 dark:text-slate-300">
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  {n.authorLabel}
                                </span>{' '}
                                <span className="text-slate-400">
                                  ({ROLE_DEFINITIONS[n.authorRole].shortLabel} · {formatTimestamp(n.createdAt)}):
                                </span>{' '}
                                {n.text}
                              </p>
                            ))}
                          </div>
                        )}

                        <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 md:grid-cols-2 dark:border-slate-800">
                          {hasModPermission(currentRole, 'reports:note') && (
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={noteDrafts[report.id] ?? ''}
                                onChange={(e) =>
                                  setNoteDrafts((prev) => ({ ...prev, [report.id]: e.target.value }))
                                }
                                placeholder="Add internal staff note..."
                                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-cobalt-500 dark:border-slate-700 dark:bg-slate-950"
                              />
                              <button
                                type="button"
                                disabled={busy || !(noteDrafts[report.id] ?? '').trim()}
                                onClick={() => void handleAddNote(report.id)}
                                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-950"
                              >
                                Note
                              </button>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={resolveDrafts[report.id] ?? ''}
                              onChange={(e) =>
                                setResolveDrafts((prev) => ({ ...prev, [report.id]: e.target.value }))
                              }
                              placeholder="Resolution or escalation reason..."
                              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-cobalt-500 dark:border-slate-700 dark:bg-slate-950"
                            />
                            {hasModPermission(currentRole, 'reports:escalate') && (
                              <>
                                <select
                                  value={escalateTargets[report.id] ?? 'senior_moderator'}
                                  onChange={(e) =>
                                    setEscalateTargets((prev) => ({
                                      ...prev,
                                      [report.id]: e.target.value as
                                        | 'moderator'
                                        | 'senior_moderator'
                                        | 'owner',
                                    }))
                                  }
                                  aria-label="Escalation tier"
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                                >
                                  <option value="moderator">Mod</option>
                                  <option value="senior_moderator">Senior Mod</option>
                                  <option value="owner">Owner</option>
                                </select>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleEscalateReport(report.id)}
                                  className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-600/40 dark:bg-amber-950/40 dark:text-amber-200"
                                >
                                  Escalate
                                </button>
                              </>
                            )}
                            {hasModPermission(currentRole, 'reports:resolve') && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleResolveReport(report.id, 'resolved_action_taken')
                                  }
                                  className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Resolve
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleResolveReport(report.id, 'dismissed')}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                  Dismiss
                                </button>
                              </>
                            )}
                            {hasModPermission(currentRole, 'content:remove') &&
                              report.targetType !== 'user' &&
                              report.source === 'firestore' &&
                              !report.contentRemoved && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRemoveContent(report)}
                                  className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                                >
                                  Remove content
                                </button>
                              )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SANCTIONS TAB */}
          {activeTab === 'sanctions' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                  Account Sanctions
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Warnings and temporary suspensions apply immediately; permanent bans require a fresh passkey check.
                </p>
              </div>

              <div className="grid gap-6 lg:grid-cols-3">
                <form
                  onSubmit={(e) => void handleIssueSanction(e)}
                  className="h-fit rounded-xl border border-slate-200 bg-white p-5 lg:col-span-1 dark:border-slate-800 dark:bg-slate-900"
                >
                  <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                    Issue Sanction
                  </h2>
                  <div className="mt-4 space-y-3.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Action type
                      </label>
                      <select
                        value={sanctionType}
                        onChange={(e) =>
                          setSanctionType(
                            e.target.value as 'warning' | 'suspension' | 'permanent_ban',
                          )
                        }
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      >
                        {hasModPermission(currentRole, 'accounts:warn') && (
                          <option value="warning">Warning</option>
                        )}
                        {hasModPermission(currentRole, 'accounts:suspend') && (
                          <option value="suspension">Temporary suspension</option>
                        )}
                        {hasModPermission(currentRole, 'accounts:ban_permanent') && (
                          <option value="permanent_ban">Permanent ban (passkey required)</option>
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Target username
                      </label>
                      <input
                        type="text"
                        required
                        value={sanctionUsername}
                        onChange={(e) => setSanctionUsername(e.target.value)}
                        placeholder="@student_handle"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Target UID (optional)
                      </label>
                      <input
                        type="text"
                        value={sanctionUid}
                        onChange={(e) => setSanctionUid(e.target.value)}
                        placeholder="Firebase UID"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    {sanctionType === 'suspension' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Duration (hours)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={8760}
                          value={sanctionDuration}
                          onChange={(e) => setSanctionDuration(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Reason
                      </label>
                      <textarea
                        required
                        rows={3}
                        maxLength={500}
                        value={sanctionReason}
                        onChange={(e) => setSanctionReason(e.target.value)}
                        placeholder="Cite policy violation..."
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={sanctionBusy}
                      className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
                        sanctionType === 'permanent_ban'
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-cobalt-600 hover:bg-cobalt-700'
                      }`}
                    >
                      {sanctionType === 'permanent_ban' && <Fingerprint className="h-4 w-4" />}
                      {sanctionBusy
                        ? 'Saving...'
                        : sanctionType === 'permanent_ban'
                          ? 'Verify passkey & ban'
                          : 'Record sanction'}
                    </button>
                  </div>
                </form>

                <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                      Sanction Records ({filteredSanctions.length})
                    </h2>
                    <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                      {(['active', 'lifted', 'all'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setSanctionFilter(f)}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                            sanctionFilter === f
                              ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                              : 'text-slate-600 hover:text-slate-950 dark:text-slate-400'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredSanctions.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                      No {sanctionFilter === 'all' ? '' : sanctionFilter} sanctions found.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredSanctions.map((s) => {
                        const canLift =
                          s.active &&
                          (s.type === 'permanent_ban'
                            ? hasModPermission(currentRole, 'accounts:ban_permanent')
                            : hasModPermission(currentRole, 'accounts:suspend'));
                        return (
                          <div
                            key={s.id}
                            className="flex flex-wrap items-start justify-between gap-3 py-3.5"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                                @{s.targetUsername}
                                <span
                                  className={`ml-2 text-xs font-medium ${
                                    s.type === 'permanent_ban'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : s.type === 'suspension'
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-slate-500'
                                  }`}
                                >
                                  · {s.type.replace('_', ' ')}
                                  {s.durationHours ? ` (${s.durationHours}h)` : ''}
                                  {s.autoEscalated ? ' · Auto (3 warnings)' : ''}
                                </span>
                              </p>
                              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                                {s.reason}
                              </p>
                              <p className="mt-1 text-[11px] text-slate-400">
                                {formatTimestamp(s.issuedAt)} · {ROLE_DEFINITIONS[s.issuedByRole].shortLabel}
                                {s.type === 'warning' && s.active
                                  ? s.acknowledgedAt
                                    ? ` · Seen by user ${formatTimestamp(s.acknowledgedAt)}`
                                    : ' · Pending user pop-up'
                                  : ''}
                                {!s.active && s.liftedAt
                                  ? ` · Lifted ${formatTimestamp(s.liftedAt)}`
                                  : !s.active
                                    ? ' · Expired'
                                    : ''}
                              </p>
                            </div>
                            {canLift && (
                              <button
                                type="button"
                                disabled={liftingSanctionId === s.id}
                                onClick={() => void handleLiftSanction(s.id)}
                                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                {liftingSanctionId === s.id ? 'Lifting...' : 'Lift'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TEAM & ROLES TAB */}
          {activeTab === 'team' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                  Team &amp; Roles
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {canSeeEmails
                    ? 'Full staff emails visible to Owner only.'
                    : 'Email addresses are masked for your permission level.'}{' '}
                  Revoking a moderator requires a fresh passkey check.
                </p>
              </div>

              <div className="grid gap-6 lg:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {moderators.map((m) => {
                      const mDef = ROLE_DEFINITIONS[m.role];
                      const canRevoke =
                        m.status === 'active' &&
                        !m.isBootstrapOwner &&
                        canActorManageTargetRole({
                          actorRole: currentRole,
                          actorUid: overview?.me.uid ?? '',
                          targetUid: m.uid,
                          currentTargetRole: m.role,
                          nextTargetRole: null,
                        }).allowed;

                      return (
                        <div
                          key={m.uid || m.emailMasked}
                          className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-950 dark:text-slate-50">
                              {m.displayLabel}
                              <span className="ml-2 text-xs font-medium text-cobalt-700 dark:text-cobalt-400">
                                · {mDef.label}
                              </span>
                              {m.status === 'revoked' && (
                                <span className="ml-2 text-xs font-medium text-rose-600 dark:text-rose-400">
                                  · Revoked
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {canSeeEmails ? m.email : m.emailMasked} · {m.passkeyCount} passkey
                              {m.passkeyCount === 1 ? '' : 's'} · {m.activeSessionCount} active session
                              {m.activeSessionCount === 1 ? '' : 's'}
                            </p>
                          </div>

                          {canRevoke && (
                            <button
                              type="button"
                              onClick={() => handleRevokeModerator(m)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                              Revoke
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-5 lg:col-span-1">
                  {assignableRoles.length > 0 ? (
                    <form
                      onSubmit={(e) => void handleAssignModerator(e)}
                      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                        Assign or Change Role
                      </h2>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Invited staff register their own passkey on first login.
                      </p>
                      <div className="mt-4 space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Account email
                          </label>
                          <input
                            type="email"
                            required
                            value={assignEmail}
                            onChange={(e) => setAssignEmail(e.target.value)}
                            placeholder="moderator@example.com"
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Display label (optional)
                          </label>
                          <input
                            type="text"
                            maxLength={48}
                            value={assignDisplayLabel}
                            onChange={(e) => setAssignDisplayLabel(e.target.value)}
                            placeholder="e.g. Alex"
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Role
                          </label>
                          <select
                            value={assignRole}
                            onChange={(e) => setAssignRole(e.target.value as ModeratorRole)}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                          >
                            {assignableRoles.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_DEFINITIONS[r].label} (L{ROLE_DEFINITIONS[r].level})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Note (optional)
                          </label>
                          <input
                            type="text"
                            maxLength={200}
                            value={assignReason}
                            onChange={(e) => setAssignReason(e.target.value)}
                            placeholder="Audit note"
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={assignBusy}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cobalt-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-60"
                        >
                          {assignBusy ? 'Saving...' : 'Save role'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                      Read-only directory view. Role changes require Senior Moderator or Owner clearance.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ACTIVE SESSIONS TAB */}
          {activeTab === 'sessions' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                  Active Moderator Sessions
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {sessions.length} live session{sessions.length === 1 ? '' : 's'} currently unlocked in server memory.
                </p>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                          {s.displayLabel}
                          <span className="ml-2 text-xs font-medium text-cobalt-700 dark:text-cobalt-400">
                            · {ROLE_DEFINITIONS[s.role].shortLabel}
                          </span>
                          {s.isCurrent && (
                            <span className="ml-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                              · Current session
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {s.emailMasked} · Last active {formatTimestamp(s.lastActivityAt)} · Expires{' '}
                          {formatTimestamp(s.expiresAt)}
                        </p>
                      </div>

                      {!s.isCurrent && hasModPermission(currentRole, 'moderators:manage_all') && (
                        <button
                          type="button"
                          onClick={() => void handleTerminateSingleSession(s.id)}
                          className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-950/30"
                        >
                          End session
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {hasModPermission(currentRole, 'moderators:emergency_revoke') && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-5 dark:border-rose-500/30 dark:bg-rose-950/20">
                  <h2 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                    Emergency Kill-Switch
                  </h2>
                  <p className="mt-1 text-xs text-rose-800/90 dark:text-rose-300/90">
                    Immediately lock out every other active moderator session. High-risk action requiring a fresh passkey check.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <input
                      type="text"
                      maxLength={200}
                      value={emergencyReason}
                      onChange={(e) => setEmergencyReason(e.target.value)}
                      placeholder="Incident reason (recorded in audit log)..."
                      className="min-w-[220px] flex-1 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-rose-700/50 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={handleEmergencyRevokeAll}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      <Fingerprint className="h-3.5 w-3.5" />
                      Revoke all other sessions
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* AUDIT LOG TAB */}
          {activeTab === 'audit' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                    Immutable Audit Log
                  </h1>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {auditTotal} entries · Append-only ·{' '}
                    <span
                      className={
                        auditChainValid
                          ? 'font-medium text-emerald-700 dark:text-emerald-400'
                          : 'font-medium text-rose-600 dark:text-rose-400'
                      }
                    >
                      {auditChainValid ? 'Hash chain verified' : 'Chain mismatch detected'}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportAuditCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAuditJson}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    JSON
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={auditQuery}
                    onChange={(e) => setAuditQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void loadTabData('audit');
                    }}
                    placeholder="Search action, actor, target, or summary..."
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-cobalt-500 dark:border-slate-800 dark:bg-slate-900"
                  />
                </div>
                <select
                  value={auditResultFilter}
                  onChange={(e) =>
                    setAuditResultFilter(e.target.value as '' | AuditActionResult)
                  }
                  aria-label="Filter by result"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <option value="">All results</option>
                  <option value="success">Success</option>
                  <option value="denied">Denied</option>
                  <option value="failed">Failed</option>
                </select>
                <button
                  type="button"
                  onClick={() => void loadTabData('audit')}
                  className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950"
                >
                  Apply
                </button>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Time</th>
                        <th className="px-4 py-3">Actor</th>
                        <th className="px-4 py-3">Action</th>
                        <th className="px-4 py-3">Result</th>
                        <th className="px-4 py-3">Summary</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {auditEntries.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                            No audit entries match your search.
                          </td>
                        </tr>
                      ) : (
                        auditEntries.map((entry) => (
                          <tr
                            key={entry.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-500">
                              {formatTimestamp(entry.timestamp)}
                            </td>
                            <td className="px-4 py-3">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {entry.actorLabel}
                              </span>
                              <span className="block text-[11px] text-slate-500">
                                {entry.actorRole === 'unauthorized'
                                  ? 'Unauthorized'
                                  : ROLE_DEFINITIONS[entry.actorRole].shortLabel}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                              {entry.action}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-semibold capitalize">
                              <span
                                className={
                                  entry.result === 'success'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : entry.result === 'denied'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                }
                              >
                                {entry.result}
                              </span>
                            </td>
                            <td className="max-w-sm px-4 py-3 text-slate-600 dark:text-slate-300">
                              {entry.summary}
                              {entry.reason && (
                                <span className="block text-[11px] text-slate-400">
                                  Reason: {entry.reason}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* THEMES & ACCESS CONTROL TAB */}
          {activeTab === 'themes' && sessionToken && (
            <ThemeAccessModView
              sessionToken={sessionToken}
              accounts={signedInAccounts}
              onRefreshAccounts={() => {
                void loadTabData('accounts');
              }}
            />
          )}

          {/* PASSKEYS & POLICY TAB */}
          {activeTab === 'security' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                  Passkeys &amp; Policy
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Passkeys are required when unlocking the console and for high-risk actions only.
                </p>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                {/* Passkeys Card */}
                <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                      Registered Passkeys
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Only public keys are stored on the server. Add a backup device anytime.
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {passkeys.map((pk) => (
                      <div
                        key={pk.id}
                        className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-950 dark:text-slate-50">
                            {pk.label}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Added {formatTimestamp(pk.createdAt)}
                            {pk.lastUsedAt ? ` · Last used ${formatTimestamp(pk.lastUsedAt)}` : ''}
                          </p>
                        </div>
                        {passkeys.length > 1 && (
                          <button
                            type="button"
                            disabled={deletingPasskeyId === pk.id}
                            onClick={() => void handleDeletePasskey(pk)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/30 dark:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <form onSubmit={(e) => void handleAddBackupPasskey(e)} className="flex gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={48}
                      value={backupPasskeyLabel}
                      onChange={(e) => setBackupPasskeyLabel(e.target.value)}
                      placeholder="Backup device label (e.g. Phone)"
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-cobalt-500 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={addingPasskey || !webAuthnSupported}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-cobalt-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-60"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {addingPasskey ? 'Waiting...' : 'Add'}
                    </button>
                  </form>

                  <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Actions requiring a fresh passkey check
                    </p>
                    <ul className="mt-2 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <li>· Signing in to the Moderator Console</li>
                      {HIGH_RISK_ACTIONS.map((a) => (
                        <li key={a}>· {SENSITIVE_ACTION_LABELS[a]}</li>
                      ))}
                    </ul>
                  </div>
                </section>

                {/* Session & Community Policy Card */}
                <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                    Session &amp; Platform Controls
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Adjust how long sessions stay unlocked plus safety watchwords and slow-mode settings.
                  </p>

                  {hasModPermission(currentRole, 'config:manage') ? (
                    <form onSubmit={(e) => void handleSavePolicy(e)} className="mt-5 space-y-5">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Inactivity auto-lock
                        </label>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {IDLE_PRESETS.map((p) => (
                            <button
                              key={p.seconds}
                              type="button"
                              onClick={() => setCfgIdleSeconds(String(p.seconds))}
                              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                                Number(cfgIdleSeconds) === p.seconds
                                  ? 'border-cobalt-600 bg-cobalt-600 text-white'
                                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="number"
                          min={MIN_INACTIVITY_SECONDS}
                          max={MAX_INACTIVITY_SECONDS}
                          value={cfgIdleSeconds}
                          onChange={(e) => setCfgIdleSeconds(e.target.value)}
                          aria-label="Custom inactivity timeout in seconds"
                          className="mt-2 w-36 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <span className="ml-2 text-[11px] text-slate-400">seconds (60–7200)</span>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Maximum session duration
                        </label>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {MAX_SESSION_PRESETS.map((p) => (
                            <button
                              key={p.minutes}
                              type="button"
                              onClick={() => setCfgMaxMinutes(String(p.minutes))}
                              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                                Number(cfgMaxMinutes) === p.minutes
                                  ? 'border-cobalt-600 bg-cobalt-600 text-white'
                                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Posting slow-mode cooldown
                        </label>
                        <select
                          value={cfgSlowMode}
                          onChange={(e) => setCfgSlowMode(Number(e.target.value))}
                          className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          {SLOW_MODE_OPTIONS.map((opt) => (
                            <option key={opt.seconds} value={opt.seconds}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Auto-flag watchwords ({cfgWatchwords.length}/50)
                        </label>
                        <div className="mt-1.5 flex gap-2">
                          <input
                            type="text"
                            maxLength={40}
                            value={watchwordDraft}
                            onChange={(e) => setWatchwordDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddWatchword();
                              }
                            }}
                            placeholder="Add keyword to flag..."
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                          <button
                            type="button"
                            onClick={handleAddWatchword}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            Add
                          </button>
                        </div>
                        {cfgWatchwords.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2 text-xs">
                            {cfgWatchwords.map((word) => (
                              <button
                                key={word}
                                type="button"
                                onClick={() =>
                                  setCfgWatchwords((prev) => prev.filter((w) => w !== word))
                                }
                                title="Click to remove watchword"
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700 hover:border-rose-300 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                              >
                                {word}
                                <X className="h-3 w-3" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Internal staff notice banner (optional)
                        </label>
                        <input
                          type="text"
                          maxLength={240}
                          value={cfgBanner}
                          onChange={(e) => setCfgBanner(e.target.value)}
                          placeholder="e.g. Exam week: escalate academic dishonesty reports to Senior Mod."
                          className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={savingPolicy}
                        className="inline-flex items-center gap-2 rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-60"
                      >
                        {savingPolicy ? 'Saving...' : 'Save policy'}
                      </button>
                    </form>
                  ) : (
                    <dl className="mt-4 space-y-2.5 text-xs">
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Inactivity lock</dt>
                        <dd className="font-medium">
                          {formatDurationLabel(overview?.config.inactivityTimeoutSeconds ?? DEFAULT_INACTIVITY_SECONDS)}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Max session</dt>
                        <dd className="font-medium">
                          {formatDurationLabel((overview?.config.maxSessionDurationMinutes ?? DEFAULT_MAX_SESSION_MINUTES) * 60)}
                        </dd>
                      </div>
                      <p className="pt-2 text-slate-400">
                        Only the Owner can modify platform security policy.
                      </p>
                    </dl>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* TERMS & PRIVACY LEGAL TAB */}
          {activeTab === 'legal' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                  Platform Legal Documents
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Update the Terms &amp; Conditions and Privacy Policy displayed across Vynlo. Owners and senior moderators have write access.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLegalDocId('terms');
                      void fetchLegalDocument('terms').then((doc) => {
                        setLegalTitle(doc.title);
                        setLegalContent(doc.content);
                        setLegalUpdatedAt(doc.updatedAt);
                        setLegalUpdatedBy(doc.updatedBy);
                      });
                    }}
                    className={`rounded-lg border px-4 py-2 text-xs font-medium transition-colors ${
                      legalDocId === 'terms'
                        ? 'border-cobalt-600 bg-cobalt-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Terms &amp; Conditions
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLegalDocId('privacy');
                      void fetchLegalDocument('privacy').then((doc) => {
                        setLegalTitle(doc.title);
                        setLegalContent(doc.content);
                        setLegalUpdatedAt(doc.updatedAt);
                        setLegalUpdatedBy(doc.updatedBy);
                      });
                    }}
                    className={`rounded-lg border px-4 py-2 text-xs font-medium transition-colors ${
                      legalDocId === 'privacy'
                        ? 'border-cobalt-600 bg-cobalt-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Privacy Policy
                  </button>
                </div>
                <Link
                  to={legalDocId === 'terms' ? '/terms' : '/privacy'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Eye className="h-3.5 w-3.5" />
                  View live page
                </Link>
              </div>

              <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <form onSubmit={(e) => void handleSaveLegal(e)} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
                        Editing: {legalDocId === 'terms' ? 'Terms & Conditions' : 'Privacy Policy'}
                      </h2>
                      {legalUpdatedAt && (
                        <p className="mt-0.5 text-xs text-slate-400">
                          Last updated {formatTimestamp(legalUpdatedAt)} by {legalUpdatedBy || 'Staff'}
                        </p>
                      )}
                    </div>
                    {role === 'owner' || role === 'senior_moderator' ? (
                      <button
                        type="submit"
                        disabled={savingLegal}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-60"
                      >
                        {savingLegal ? 'Saving...' : 'Save changes'}
                      </button>
                    ) : (
                      <span className="text-xs text-amber-600 dark:text-amber-400">
                        Read-only (requires Owner or Senior Moderator role)
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Document Title
                    </label>
                    <input
                      type="text"
                      required
                      value={legalTitle}
                      onChange={(e) => setLegalTitle(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Document Content (Markdown / Text)
                    </label>
                    <textarea
                      rows={16}
                      required
                      value={legalContent}
                      onChange={(e) => setLegalContent(e.target.value)}
                      className="mt-1.5 w-full font-mono rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </form>
              </section>
            </div>
          )}

          {/* BETA FEEDBACK TAB */}
          {activeTab === 'feedback' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                    Beta Tester Feedback
                  </h1>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {betaFeedback.length} total · {newFeedbackCount} awaiting review
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
                  {(['all', 'new', 'reviewed', 'planned', 'resolved', 'dismissed'] as const).map(
                    (status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setFeedbackFilter(status)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                          feedbackFilter === status
                            ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                            : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        {status === 'all'
                          ? 'All'
                          : status === 'dismissed'
                            ? 'Closed'
                            : status.charAt(0).toUpperCase() + status.slice(1)}
                      </button>
                    ),
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
                  {(['all', 'bug', 'feature', 'ux', 'other'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFeedbackCategoryFilter(cat)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        feedbackCategoryFilter === cat
                          ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                          : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      {cat === 'all'
                        ? 'All types'
                        : cat === 'ux'
                          ? 'UX'
                          : cat.charAt(0).toUpperCase() + cat.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              {filteredBetaFeedback.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
                  <MessageSquarePlus className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-700" />
                  <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                    No beta feedback matches the current filter
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Submissions from the Beta feedback form appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredBetaFeedback.map((item) => {
                    const busy = feedbackBusyId === item.id;
                    const noteValue =
                      feedbackNoteDrafts[item.id] !== undefined
                        ? feedbackNoteDrafts[item.id]
                        : item.modNote ?? '';
                    return (
                      <article
                        key={item.id}
                        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 uppercase dark:bg-slate-800 dark:text-slate-300">
                                {item.category}
                              </span>
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                  item.status === 'new'
                                    ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-500/20 dark:text-cobalt-300'
                                    : item.status === 'planned'
                                      ? 'bg-violet-50 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300'
                                      : item.status === 'resolved'
                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {item.status}
                              </span>
                              {typeof item.rating === 'number' && item.rating >= 1 && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                                  {item.rating}/5
                                </span>
                              )}
                            </div>
                            <h2 className="mt-2 text-base font-semibold text-slate-950 dark:text-slate-50">
                              {item.summary}
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              From{' '}
                              <span className="font-medium text-slate-700 dark:text-slate-200">
                                {item.isGuest
                                  ? 'Guest visitor'
                                  : item.authorUsername
                                    ? `@${item.authorUsername}`
                                    : item.authorId}
                              </span>{' '}
                              · Page <span className="font-mono">{item.pagePath}</span> ·{' '}
                              {formatTimestamp(item.createdAt)}
                            </p>
                          </div>
                        </div>

                        <p className="mt-3 whitespace-pre-wrap rounded-lg border border-slate-100 bg-slate-50/70 p-3 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
                          {item.details}
                        </p>

                        {hasModPermission(currentRole, 'reports:note') && (
                          <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                            <input
                              type="text"
                              maxLength={500}
                              value={noteValue}
                              onChange={(e) =>
                                setFeedbackNoteDrafts((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              placeholder="Optional note (visible to submitter in My submissions)..."
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              {(
                                [
                                  { status: 'reviewed', label: 'Mark reviewed' },
                                  { status: 'planned', label: 'Planned' },
                                  { status: 'resolved', label: 'Resolved' },
                                  { status: 'dismissed', label: 'Close' },
                                ] as const
                              ).map((btn) => (
                                <button
                                  key={btn.status}
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleTriageFeedback(item, btn.status)}
                                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                                    item.status === btn.status
                                      ? 'border-cobalt-600 bg-cobalt-600 text-white'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {btn.label}
                                </button>
                              ))}
                              {item.reviewedByLabel && item.reviewedAt && (
                                <span className="ml-auto text-[11px] text-slate-400">
                                  Updated {formatTimestamp(item.reviewedAt)} by {item.reviewedByLabel}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* User Inspector Slide-Over Drawer */}
      {selectedUser && (
        <UserInspectorDrawer
          user={selectedUser}
          currentRole={currentRole}
          canSeeEmails={canSeeEmails}
          userSanctions={selectedUserSanctions}
          onClose={() => setSelectedUserUid(null)}
          onAddNote={handleAddUserNote}
          onToggleWatchlist={handleToggleUserWatchlist}
          onQuickSanction={handleQuickUserSanction}
          onLiftSanction={handleLiftSanction}
          onOpenReportForUser={(u) => {
            setSelectedUserUid(null);
            setNewReportType('user');
            setNewReportUsername(u.username);
            setNewReportUid(u.uid);
            setShowNewReportModal(true);
          }}
        />
      )}

      {/* New Internal Safety Ticket Modal */}
      {showNewReportModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          onClick={() => setShowNewReportModal(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleCreateManualReport(e)}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-950 dark:text-slate-50">
                Open Safety Ticket
              </h2>
              <button
                type="button"
                onClick={() => setShowNewReportModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Target type
                </label>
                <select
                  value={newReportType}
                  onChange={(e) =>
                    setNewReportType(e.target.value as 'user' | 'post' | 'comment')
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="user">User account</option>
                  <option value="post">Post</option>
                  <option value="comment">Comment</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Target username
                </label>
                <input
                  type="text"
                  required
                  value={newReportUsername}
                  onChange={(e) => setNewReportUsername(e.target.value)}
                  placeholder="@student_handle"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Summary / reason
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={newReportReason}
                  onChange={(e) => setNewReportReason(e.target.value)}
                  placeholder="e.g. Repeated spam links in Mathematics"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Details (optional)
                </label>
                <textarea
                  rows={3}
                  maxLength={600}
                  value={newReportDetails}
                  onChange={(e) => setNewReportDetails(e.target.value)}
                  placeholder="Context for review..."
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewReportModal(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={newReportBusy}
                className="rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-60"
              >
                {newReportBusy ? 'Creating...' : 'Create ticket'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* High-Risk Passkey Verification Modal */}
      {stepUpPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="step-up-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                High-risk action · Passkey required
              </p>
              <button
                type="button"
                disabled={stepUpBusy}
                onClick={() => setStepUpPrompt(null)}
                aria-label="Cancel verification"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <h2
              id="step-up-title"
              className="mt-1.5 text-lg font-semibold text-slate-950 dark:text-slate-50"
            >
              {stepUpPrompt.title}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {stepUpPrompt.description}
            </p>

            {stepUpError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
                {stepUpError}
              </div>
            )}
            {stepUpIframeHint && <CopyDirectUrlBox />}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={stepUpBusy}
                onClick={() => setStepUpPrompt(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={stepUpBusy}
                onClick={() => void handleConfirmStepUp()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                <Fingerprint className="h-3.5 w-3.5" />
                {stepUpBusy ? 'Verifying...' : stepUpPrompt.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
