import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  Globe,
  KeyRound,
  Mail,
  Monitor,
  Phone,
  Search,
  Shield,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { StudentAvatar } from '../StudentAvatar';
import {
  ROLE_DEFINITIONS,
  type ModAccountsSummary,
  type ModSignedInAccount,
} from '../../lib/modPermissions';
import type { AvatarColorId, AvatarPresetId } from '../../lib/validation';

type AccountsRegistryViewProps = {
  accounts: ModSignedInAccount[];
  summary: ModAccountsSummary | null;
  adminConfigured: boolean;
  canSeeEmails: boolean;
  loading: boolean;
  onInspectAccount: (account: ModSignedInAccount) => void;
};

type AccountStatusFilter =
  | 'all'
  | 'verified'
  | 'unverified'
  | 'staff'
  | 'sanctioned'
  | 'disabled'
  | 'watchlisted';

const PROVIDER_LABELS: Record<string, string> = {
  password: 'Email & Password',
  'google.com': 'Google',
  'apple.com': 'Apple',
  'github.com': 'GitHub',
  'microsoft.com': 'Microsoft',
  'facebook.com': 'Facebook',
  'twitter.com': 'X / Twitter',
  phone: 'Phone SMS',
  anonymous: 'Anonymous',
  custom: 'Custom Token',
  firestore: 'Verified Account',
};

export function formatProviderLabel(providerId: string): string {
  if (!providerId) return 'Unknown';
  return PROVIDER_LABELS[providerId] ?? providerId.replace(/\.com$/i, '');
}

function ProviderIcon({ providerId, className = 'h-3.5 w-3.5' }: { providerId: string; className?: string }) {
  if (providerId === 'password') return <Mail className={className} />;
  if (providerId === 'phone') return <Phone className={className} />;
  if (providerId === 'google.com' || providerId === 'apple.com' || providerId === 'github.com' || providerId === 'microsoft.com') {
    return <Globe className={className} />;
  }
  return <KeyRound className={className} />;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortRelative(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatSourceLabel(source: ModSignedInAccount['source']): string {
  switch (source) {
    case 'both':
      return 'Firebase Auth + Live Session';
    case 'firebase_admin':
      return 'Firebase Auth';
    case 'live_session':
      return 'Live Check-In';
    case 'firestore_profile':
      return 'Firestore Profile';
    default:
      return 'Staff Registry';
  }
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  // Guard against spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function AccountsRegistryView({
  accounts,
  summary,
  adminConfigured,
  canSeeEmails,
  loading,
  onInspectAccount,
}: AccountsRegistryViewProps) {
  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>('all');
  const [expandedUid, setExpandedUid] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);

  const availableProviders = useMemo(() => {
    const counts = new Map<string, number>();
    for (const acc of accounts) {
      const p = acc.signInProvider || 'password';
      counts.set(p, (counts.get(p) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (providerFilter !== 'all') {
        const matchesProvider =
          acc.signInProvider === providerFilter || acc.linkedProviders.includes(providerFilter);
        if (!matchesProvider) return false;
      }
      if (statusFilter === 'verified' && !acc.emailVerified) return false;
      if (statusFilter === 'unverified' && acc.emailVerified) return false;
      if (statusFilter === 'staff' && !acc.modRole) return false;
      if (statusFilter === 'sanctioned' && acc.activeSanctionCount === 0) return false;
      if (statusFilter === 'disabled' && !acc.disabled) return false;
      if (statusFilter === 'watchlisted' && !acc.watchlisted) return false;

      if (!q) return true;
      return (
        acc.uid.toLowerCase().includes(q) ||
        acc.username.toLowerCase().includes(q) ||
        acc.displayName.toLowerCase().includes(q) ||
        (acc.email && acc.email.toLowerCase().includes(q)) ||
        acc.emailMasked.toLowerCase().includes(q) ||
        formatProviderLabel(acc.signInProvider).toLowerCase().includes(q) ||
        (acc.userAgentSummary && acc.userAgentSummary.toLowerCase().includes(q)) ||
        (acc.timezone && acc.timezone.toLowerCase().includes(q)) ||
        (acc.gradeLevel && acc.gradeLevel.toLowerCase().includes(q))
      );
    });
  }, [accounts, providerFilter, search, statusFilter]);

  const handleCopyUid = async (uid: string) => {
    try {
      await navigator.clipboard.writeText(uid);
      setCopiedUid(uid);
      window.setTimeout(() => setCopiedUid((prev) => (prev === uid ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'UID',
      'Username',
      'Display Name',
      canSeeEmails ? 'Email' : 'Email (Masked)',
      'Email Verified',
      'Primary Sign-In Option',
      'Linked Providers',
      'Disabled',
      'Mod Role',
      'Sign-In Count',
      'Created At',
      'Last Sign-In',
      'Last Active',
      'Onboarding Completed',
      'Grade Level',
      'Device Summary',
      'Timezone',
      ...(canSeeEmails ? ['Masked IP Subnet'] : []),
      'Active Sanctions',
      'Watchlisted',
      'Source',
    ];
    const rows = filteredAccounts.map((a) => [
      a.uid,
      a.username,
      a.displayName,
      canSeeEmails ? (a.email ?? a.emailMasked) : a.emailMasked,
      a.emailVerified ? 'Yes' : 'No',
      formatProviderLabel(a.signInProvider),
      a.linkedProviders.map(formatProviderLabel).join('; '),
      a.disabled ? 'Yes' : 'No',
      a.modRole ? ROLE_DEFINITIONS[a.modRole].label : 'Student',
      a.signInCount,
      a.createdAt ?? '',
      a.lastSignInAt ?? '',
      a.lastSeenAt ?? '',
      a.onboardingCompleted === undefined ? '' : a.onboardingCompleted ? 'Yes' : 'No',
      a.gradeLevel ?? '',
      a.userAgentSummary ?? '',
      a.timezone ?? '',
      ...(canSeeEmails ? [a.ipMasked ?? ''] : []),
      a.activeSanctionCount,
      a.watchlisted ? 'Yes' : 'No',
      formatSourceLabel(a.source),
    ]);
    const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vynlo-signed-in-accounts-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const totalCount = summary?.total ?? accounts.length;
  const verifiedCount = summary?.verified ?? accounts.filter((a) => a.emailVerified).length;
  const active24hCount = summary?.activeLast24h ?? 0;
  const flaggedCount =
    (summary?.disabled ?? 0) + (summary?.sanctioned ?? 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
            Signed-In Accounts
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {totalCount} account{totalCount === 1 ? '' : 's'} ·{' '}
            {adminConfigured
              ? 'Full Firebase Auth + live sign-in telemetry'
              : 'Live verified sign-in registry active'}
            {!canSeeEmails && ' · Emails masked for your role'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredAccounts.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV ({filteredAccounts.length})
        </button>
      </div>

      {/* Summary Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total accounts</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-950 dark:text-slate-50">
            {totalCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {summary?.staff ?? 0} staff · {Math.max(0, totalCount - (summary?.staff ?? 0))} students
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Verified emails</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {verifiedCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {Math.max(0, totalCount - verifiedCount)} unverified
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active in 24h</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-cobalt-700 dark:text-cobalt-400">
            {active24hCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {flaggedCount > 0 ? `${flaggedCount} disabled or sanctioned` : 'No active restrictions'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Sign-in methods</p>
          {availableProviders.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">No sign-ins recorded yet</p>
          ) : (
            <ul className="mt-1.5 space-y-1">
              {availableProviders.slice(0, 3).map(([providerId, count]) => (
                <li
                  key={providerId}
                  className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200"
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                    <ProviderIcon providerId={providerId} className="h-3 w-3 shrink-0 text-slate-400" />
                    <span className="truncate">{formatProviderLabel(providerId)}</span>
                  </span>
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-900 dark:text-white">
                    {count}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, @username, email, UID, device, or timezone…"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Filter by sign-in option"
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">All sign-in options</option>
            {availableProviders.map(([pid, count]) => (
              <option key={pid} value={pid}>
                {formatProviderLabel(pid)} ({count})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit dark:bg-slate-800/80">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'verified', label: 'Verified' },
              { id: 'unverified', label: 'Unverified' },
              { id: 'staff', label: 'Staff' },
              { id: 'sanctioned', label: 'Sanctioned' },
              { id: 'disabled', label: 'Disabled' },
              { id: 'watchlisted', label: 'Watchlisted' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Accounts Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading && accounts.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
            Loading signed-in accounts…
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="p-12 text-center">
            <KeyRound className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-700" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              No matching accounts
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {accounts.length === 0
                ? 'Accounts appear here automatically as students sign in.'
                : 'Try clearing your search or filter selections.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Sign-in option</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Last active</th>
                  <th className="px-4 py-3">Device / Zone</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAccounts.map((acc) => {
                  const isExpanded = expandedUid === acc.uid;
                  const extraProviders = acc.linkedProviders.filter(
                    (p) => p !== acc.signInProvider,
                  );
                  return (
                    <tr
                      key={acc.uid}
                      className="group align-top transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td colSpan={7} className="p-0">
                        {/* Primary summary row */}
                        <div className="grid min-w-[760px] grid-cols-[minmax(190px,1.5fr)_minmax(135px,1fr)_minmax(165px,1.3fr)_minmax(105px,0.8fr)_minmax(140px,1fr)_minmax(95px,0.75fr)_84px] items-center">
                          <div className="flex min-w-0 items-center gap-2.5 px-4 py-3">
                            <StudentAvatar
                              username={acc.username}
                              color={(acc.avatarColor as AvatarColorId) || 'cobalt'}
                              preset={(acc.avatarPreset as AvatarPresetId) || 'initials'}
                              imageUrl={acc.photoUrl}
                              size="sm"
                              className="shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-950 dark:text-slate-50">
                                {acc.displayName}
                              </p>
                              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                @{acc.username}
                              </p>
                            </div>
                          </div>

                          <div className="px-4 py-3">
                            <div className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                              <ProviderIcon
                                providerId={acc.signInProvider}
                                className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400"
                              />
                              <span className="truncate">
                                {formatProviderLabel(acc.signInProvider)}
                              </span>
                            </div>
                            {extraProviders.length > 0 && (
                              <p className="mt-0.5 text-[10px] text-slate-400">
                                +{extraProviders.length} linked
                              </p>
                            )}
                          </div>

                          <div className="min-w-0 px-4 py-3">
                            <p className="truncate font-mono text-[11px] text-slate-700 dark:text-slate-200">
                              {canSeeEmails ? (acc.email ?? acc.emailMasked) : acc.emailMasked}
                            </p>
                            <p
                              className={`mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium ${
                                acc.emailVerified
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {acc.emailVerified ? (
                                <>
                                  <CheckCircle2 className="h-2.5 w-2.5" />
                                  Verified
                                </>
                              ) : (
                                <>
                                  <XCircle className="h-2.5 w-2.5" />
                                  Unverified
                                </>
                              )}
                            </p>
                          </div>

                          <div className="px-4 py-3 tabular-nums">
                            <p className="font-medium text-slate-800 dark:text-slate-200">
                              {formatShortRelative(acc.lastSeenAt || acc.lastSignInAt || acc.createdAt)}
                            </p>
                            <p className="mt-0.5 text-[10px] text-slate-400">
                              {acc.source === 'firestore_profile' && acc.signInCount === 0
                                ? 'Profile synced'
                                : `${acc.signInCount} sign-in${acc.signInCount === 1 ? '' : 's'}`}
                            </p>
                          </div>

                          <div className="min-w-0 px-4 py-3">
                            <p className="truncate text-[11px] text-slate-700 dark:text-slate-300">
                              {acc.userAgentSummary || '—'}
                            </p>
                            <p className="mt-0.5 truncate text-[10px] text-slate-400">
                              {acc.timezone || (acc.onboardingCompleted === false ? 'Onboarding pending' : '—')}
                            </p>
                          </div>

                          <div className="px-4 py-3">
                            {acc.disabled ? (
                              <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                Disabled
                              </span>
                            ) : acc.activeSanctionCount > 0 ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                <ShieldAlert className="h-3 w-3" />
                                Sanctioned
                              </span>
                            ) : acc.modRole ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cobalt-700 dark:text-cobalt-400">
                                <Shield className="h-3 w-3" />
                                {ROLE_DEFINITIONS[acc.modRole].shortLabel}
                              </span>
                            ) : acc.watchlisted ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                <Eye className="h-3 w-3" />
                                Watchlist
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                Active
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-end gap-1 px-4 py-3">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedUid((prev) => (prev === acc.uid ? null : acc.uid))
                              }
                              aria-expanded={isExpanded}
                              aria-label={isExpanded ? 'Collapse account info' : 'Expand account info'}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                              <span>Info</span>
                            </button>
                          </div>
                        </div>

                        {/* Expanded full account details panel */}
                        {isExpanded && (
                          <div className="border-t border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-slate-950/60">
                            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                              {/* 1. Identity & Sign-In Providers */}
                              <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                                <p className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                                  Identity &amp; Sign-In
                                </p>
                                <dl className="space-y-1.5 text-[11px]">
                                  <div>
                                    <dt className="text-slate-400">Firebase UID</dt>
                                    <dd className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] break-all text-slate-800 dark:text-slate-200">
                                      <span>{acc.uid}</span>
                                      <button
                                        type="button"
                                        onClick={() => void handleCopyUid(acc.uid)}
                                        title="Copy UID"
                                        className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                                      >
                                        {copiedUid === acc.uid ? (
                                          <Check className="h-3 w-3 text-emerald-600" />
                                        ) : (
                                          <Copy className="h-3 w-3" />
                                        )}
                                      </button>
                                    </dd>
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Primary method</dt>
                                    <dd className="font-medium text-slate-900 dark:text-slate-100">
                                      {formatProviderLabel(acc.signInProvider)}
                                    </dd>
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Linked providers</dt>
                                    <dd className="text-right font-medium text-slate-800 dark:text-slate-200">
                                      {acc.linkedProviders.map(formatProviderLabel).join(', ')}
                                    </dd>
                                  </div>
                                  {acc.phoneNumber && (
                                    <div className="flex justify-between gap-2">
                                      <dt className="text-slate-400">Phone</dt>
                                      <dd className="font-mono text-slate-800 dark:text-slate-200">
                                        {acc.phoneNumber}
                                      </dd>
                                    </div>
                                  )}
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Record source</dt>
                                    <dd className="text-slate-700 dark:text-slate-300">
                                      {formatSourceLabel(acc.source)}
                                    </dd>
                                  </div>
                                </dl>
                                {acc.providerDetails.length > 0 && (
                                  <div className="border-t border-slate-100 pt-2 dark:border-slate-800">
                                    <p className="text-[10px] font-medium text-slate-400">
                                      Provider profiles
                                    </p>
                                    <ul className="mt-1 space-y-1 text-[10px] text-slate-600 dark:text-slate-300">
                                      {acc.providerDetails.map((pd) => (
                                        <li key={pd.providerId} className="truncate">
                                          <span className="font-semibold">
                                            {formatProviderLabel(pd.providerId)}
                                          </span>
                                          {pd.email ? ` · ${pd.email}` : ''}
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>

                              {/* 2. Timestamps & Auth Tokens */}
                              <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                                <p className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                                  Timestamps &amp; Activity
                                </p>
                                <dl className="space-y-1.5 text-[11px] tabular-nums">
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Created</dt>
                                    <dd className="text-right text-slate-800 dark:text-slate-200">
                                      {formatDateTime(acc.createdAt)}
                                    </dd>
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Last sign-in</dt>
                                    <dd className="text-right text-slate-800 dark:text-slate-200">
                                      {formatDateTime(acc.lastSignInAt)}
                                    </dd>
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Last active</dt>
                                    <dd className="text-right text-slate-800 dark:text-slate-200">
                                      {formatDateTime(acc.lastSeenAt)}
                                    </dd>
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Last auth time</dt>
                                    <dd className="text-right text-slate-800 dark:text-slate-200">
                                      {formatDateTime(acc.authTime)}
                                    </dd>
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">First tracked</dt>
                                    <dd className="text-right text-slate-800 dark:text-slate-200">
                                      {formatDateTime(acc.firstSeenAt)}
                                    </dd>
                                  </div>
                                  {acc.lastRefreshAt && (
                                    <div className="flex justify-between gap-2">
                                      <dt className="text-slate-400">Token refresh</dt>
                                      <dd className="text-right text-slate-800 dark:text-slate-200">
                                        {formatDateTime(acc.lastRefreshAt)}
                                      </dd>
                                    </div>
                                  )}
                                  {acc.tokensValidAfterAt && (
                                    <div className="flex justify-between gap-2">
                                      <dt className="text-slate-400">Valid after</dt>
                                      <dd className="text-right text-slate-800 dark:text-slate-200">
                                        {formatDateTime(acc.tokensValidAfterAt)}
                                      </dd>
                                    </div>
                                  )}
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Recorded sign-ins</dt>
                                    <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                                      {acc.source === 'firestore_profile' && acc.signInCount === 0
                                        ? 'Profile synced'
                                        : acc.signInCount}
                                    </dd>
                                  </div>
                                </dl>
                              </div>

                              {/* 3. Device & Network */}
                              <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                                  <Monitor className="h-3.5 w-3.5 text-slate-400" />
                                  Device &amp; Environment
                                </p>
                                <dl className="space-y-1.5 text-[11px]">
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Client</dt>
                                    <dd className="text-right text-slate-800 dark:text-slate-200">
                                      {acc.userAgentSummary || '—'}
                                    </dd>
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Timezone</dt>
                                    <dd className="text-right text-slate-800 dark:text-slate-200">
                                      {acc.timezone || '—'}
                                    </dd>
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Locale</dt>
                                    <dd className="text-right font-mono text-slate-800 dark:text-slate-200">
                                      {acc.locale || '—'}
                                    </dd>
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <dt className="text-slate-400">Network subnet</dt>
                                    <dd className="text-right font-mono text-slate-800 dark:text-slate-200">
                                      {canSeeEmails ? (acc.ipMasked || '—') : 'Restricted'}
                                    </dd>
                                  </div>
                                </dl>
                                {acc.customClaims && Object.keys(acc.customClaims).length > 0 && (
                                  <div className="border-t border-slate-100 pt-2 dark:border-slate-800">
                                    <p className="text-[10px] font-medium text-slate-400">
                                      Auth custom claims
                                    </p>
                                    <pre className="mt-1 overflow-x-auto rounded bg-slate-100 p-1.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                      {JSON.stringify(acc.customClaims, null, 2)}
                                    </pre>
                                  </div>
                                )}
                              </div>

                              {/* 4. Profile & Moderation */}
                              <div className="flex flex-col justify-between space-y-2 rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                                <div className="space-y-2">
                                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                                    <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                                    Profile &amp; Trust
                                  </p>
                                  <dl className="space-y-1.5 text-[11px]">
                                    <div className="flex justify-between gap-2">
                                      <dt className="text-slate-400">Onboarding</dt>
                                      <dd className="text-slate-800 dark:text-slate-200">
                                        {acc.onboardingCompleted === undefined
                                          ? '—'
                                          : acc.onboardingCompleted
                                            ? 'Completed'
                                            : 'Incomplete'}
                                      </dd>
                                    </div>
                                    <div className="flex justify-between gap-2">
                                      <dt className="text-slate-400">Grade / level</dt>
                                      <dd className="text-slate-800 dark:text-slate-200">
                                        {acc.gradeLevel || '—'}
                                      </dd>
                                    </div>
                                    {(typeof acc.followerCount === 'number' ||
                                      typeof acc.followingCount === 'number') && (
                                      <div className="flex justify-between gap-2 tabular-nums">
                                        <dt className="text-slate-400">Social</dt>
                                        <dd className="text-slate-800 dark:text-slate-200">
                                          {acc.followerCount ?? 0} followers ·{' '}
                                          {acc.followingCount ?? 0} following
                                        </dd>
                                      </div>
                                    )}
                                    <div className="flex justify-between gap-2">
                                      <dt className="text-slate-400">Sanctions</dt>
                                      <dd className="tabular-nums text-slate-800 dark:text-slate-200">
                                        {acc.activeSanctionCount} active / {acc.totalSanctionCount}{' '}
                                        total
                                      </dd>
                                    </div>
                                    {acc.watchlisted && (
                                      <div>
                                        <dt className="text-amber-600 dark:text-amber-400">
                                          Watchlist note
                                        </dt>
                                        <dd className="mt-0.5 text-slate-700 dark:text-slate-300">
                                          {acc.watchlistReason || 'Flagged for monitoring'}
                                        </dd>
                                      </div>
                                    )}
                                    {acc.bio && (
                                      <div>
                                        <dt className="text-slate-400">Bio</dt>
                                        <dd className="mt-0.5 line-clamp-2 text-slate-700 dark:text-slate-300">
                                          {acc.bio}
                                        </dd>
                                      </div>
                                    )}
                                  </dl>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => onInspectAccount(acc)}
                                  className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
                                >
                                  Open Moderation Actions
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!adminConfigured && (
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Every account signing in is captured automatically with its verified sign-in provider, email status, device, and profile info. Optionally add{' '}
          <code className="font-mono">FIREBASE_SERVICE_ACCOUNT_JSON</code> in Settings → Secrets to also backfill older accounts that have not signed in since this registry started.
        </p>
      )}
    </div>
  );
}
