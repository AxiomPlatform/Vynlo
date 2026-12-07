import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import {
  APP_THEMES,
  DEFAULT_THEME_VISIBILITY,
  getAppThemeDefinition,
  type AppThemeId,
  type ThemeVisibility,
} from '../../lib/appThemes';
import type { ModSignedInAccount } from '../../lib/modPermissions';
import {
  fetchModThemeAdminState,
  updateModThemeGrant,
  updateModThemeVisibility,
  type ThemeGrantRecord,
} from '../../lib/themeCosmeticsApi';
import { MiniThemePreview } from '../dashboard/ThemeStudioSection';

type ThemeAccessModViewProps = {
  sessionToken: string;
  accounts: ModSignedInAccount[];
  onRefreshAccounts?: () => void;
};

/**
 * Moderator console tab for managing Custom App Theme visibility (Public vs Private)
 * and granting/revoking specific private themes to individual user accounts.
 */
export function ThemeAccessModView({
  sessionToken,
  accounts,
  onRefreshAccounts,
}: ThemeAccessModViewProps) {
  const { resolvedTheme, appTheme, setAppTheme, refreshThemeBootstrap } = useTheme();

  const [visibility, setVisibility] = useState<Record<AppThemeId, ThemeVisibility>>(
    DEFAULT_THEME_VISIBILITY,
  );
  const [grants, setGrants] = useState<ThemeGrantRecord[]>([]);
  const [canManageVisibility, setCanManageVisibility] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Grant form state (select signed-in account OR enter email/UID manually)
  const [accountSearch, setAccountSearch] = useState('');
  const [manualIdentifier, setManualIdentifier] = useState('');
  const [selectedThemesForGrant, setSelectedThemesForGrant] = useState<AppThemeId[]>(['sketch']);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchModThemeAdminState(sessionToken);
      setVisibility(data.visibility);
      setGrants(data.grants);
      setCanManageVisibility(data.canManageVisibility);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load theme access state.');
    } finally {
      setLoading(false);
    }
  }, [sessionToken]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const privateThemes = useMemo(
    () => APP_THEMES.filter((t) => t.id !== 'default' && visibility[t.id] === 'private'),
    [visibility],
  );

  const toggleVisibility = async (themeId: AppThemeId) => {
    if (themeId === 'default' || !canManageVisibility) return;
    const next: ThemeVisibility = visibility[themeId] === 'public' ? 'private' : 'public';
    setBusyKey(`vis:${themeId}`);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateModThemeVisibility(sessionToken, themeId, next);
      setVisibility(updated);
      await refreshThemeBootstrap();
      const def = getAppThemeDefinition(themeId);
      setNotice(
        next === 'public'
          ? `${def.name} is now Public — all students can see and use it.`
          : `${def.name} is now Private — only you and explicitly granted users can access it.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update visibility.');
    } finally {
      setBusyKey(null);
    }
  };

  const getThemesGrantedToAccount = useCallback(
    (uid?: string, email?: string): AppThemeId[] => {
      const cleanEmail = email?.trim().toLowerCase();
      const found = grants.find(
        (g) => (uid && g.uid === uid) || (cleanEmail && g.email === cleanEmail),
      );
      return found ? found.themes : [];
    },
    [grants],
  );

  const handleToggleAccountTheme = async (
    target: { uid?: string; email?: string; username?: string },
    themeId: AppThemeId,
  ) => {
    const current = getThemesGrantedToAccount(target.uid, target.email);
    const exists = current.includes(themeId);
    const next = exists ? current.filter((t) => t !== themeId) : [...current, themeId];
    const key = `grant:${target.uid || target.email}:${themeId}`;
    setBusyKey(key);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateModThemeGrant(sessionToken, {
        uid: target.uid,
        email: target.email,
        username: target.username,
        themes: next,
      });
      setGrants(updated);
      await refreshThemeBootstrap();
      const def = getAppThemeDefinition(themeId);
      const label = target.username ? `@${target.username}` : target.email || target.uid;
      setNotice(
        exists
          ? `Revoked ${def.name} access from ${label}.`
          : `Granted ${def.name} access to ${label}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update user grant.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRevokeAllForGrant = async (record: ThemeGrantRecord) => {
    setBusyKey(`revoke:${record.key}`);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateModThemeGrant(sessionToken, {
        uid: record.uid,
        email: record.email,
        username: record.username,
        themes: [],
      });
      setGrants(updated);
      await refreshThemeBootstrap();
      setNotice(`Cleared special theme grants for ${record.email || record.uid}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear grant.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleManualGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = manualIdentifier.trim();
    if (!raw || selectedThemesForGrant.length === 0) return;

    const isEmail = raw.includes('@');
    setBusyKey('manual');
    setError(null);
    setNotice(null);
    try {
      const existing = getThemesGrantedToAccount(isEmail ? undefined : raw, isEmail ? raw : undefined);
      const merged = Array.from(new Set([...existing, ...selectedThemesForGrant]));
      const updated = await updateModThemeGrant(sessionToken, {
        uid: isEmail ? undefined : raw,
        email: isEmail ? raw.toLowerCase() : undefined,
        themes: merged,
      });
      setGrants(updated);
      await refreshThemeBootstrap();
      setManualIdentifier('');
      setNotice(`Updated theme access for ${raw}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not grant theme access.');
    } finally {
      setBusyKey(null);
    }
  };

  const filteredAccounts = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    if (!q) return accounts.slice(0, 12);
    return accounts
      .filter((a) => {
        const email = (a.email || a.emailMasked || '').toLowerCase();
        const username = (a.username || '').toLowerCase();
        const uid = (a.uid || '').toLowerCase();
        const name = (a.displayName || '').toLowerCase();
        return email.includes(q) || username.includes(q) || uid.includes(q) || name.includes(q);
      })
      .slice(0, 20);
  }, [accounts, accountSearch]);

  const publicCount = APP_THEMES.filter((t) => visibility[t.id] === 'public').length;
  const privateCount = APP_THEMES.length - publicCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-50">
            Themes &amp; Access Control
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Preview unreleased themes, promote them to public, or grant private access to specific
            accounts.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
          <span>{publicCount} public</span>
          <span aria-hidden="true">·</span>
          <span>{privateCount} private</span>
          <span aria-hidden="true">·</span>
          <span>{grants.length} user grants</span>
          <button
            type="button"
            onClick={() => {
              void loadState();
              onRefreshAccounts?.();
            }}
            disabled={loading}
            className="ml-2 inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          {error}
        </div>
      )}

      {/* 1. Theme Catalog & Public/Private Visibility */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
              All App Themes
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Click Preview to test a theme live right now. Toggle Public to release it to all
              students.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading theme catalog...
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {APP_THEMES.map((item) => {
              const isPublic = visibility[item.id] === 'public';
              const isPreviewing = appTheme === item.id;
              const isBusy = busyKey === `vis:${item.id}`;
              const grantedCount = grants.filter((g) => g.themes.includes(item.id)).length;

              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                    isPreviewing
                      ? 'border-cobalt-500 bg-cobalt-50/35 dark:border-cobalt-400 dark:bg-cobalt-950/20'
                      : 'border-slate-200 bg-slate-50/40 dark:border-slate-800 dark:bg-slate-950/40'
                  }`}
                >
                  <div>
                    <MiniThemePreview themeId={item.id} mode={resolvedTheme} compact />
                    <div className="mt-3 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-950 dark:text-slate-50">
                          {item.name}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.tagline}
                        </p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-medium ${
                          isPublic
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {isPublic ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                        {isPublic ? 'Public' : 'Private'}
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                      {item.fontLabel}
                      {!isPublic && grantedCount > 0 ? ` · ${grantedCount} granted` : ''}
                      {item.showMysteryTeaserWhenLocked && !isPublic ? ' · [???] teaser' : ''}
                    </p>
                  </div>

                  <div className="mt-3.5 flex items-center gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setAppTheme(item.id)}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        isPreviewing
                          ? 'border-cobalt-600 bg-cobalt-600 text-white dark:border-cobalt-500 dark:bg-cobalt-500'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isPreviewing ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Active
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Preview
                        </>
                      )}
                    </button>

                    {item.id !== 'default' && canManageVisibility && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void toggleVisibility(item.id)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : isPublic ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Globe className="h-3.5 w-3.5" />
                        )}
                        {isPublic ? 'Make private' : 'Make public'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Grant Specific Themes by Email or UID */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
          <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
            Grant Theme Access to a User
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Pick one or more private themes and enter a user&apos;s verified email or Firebase UID, or
          toggle access directly on any signed-in account below.
        </p>

        <form onSubmit={(e) => void handleManualGrant(e)} className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {APP_THEMES.filter((t) => t.id !== 'default').map((t) => {
              const selected = selectedThemesForGrant.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    setSelectedThemesForGrant((prev) =>
                      prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id],
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-cobalt-600 bg-cobalt-600 text-white dark:border-cobalt-500 dark:bg-cobalt-500'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {selected && <Check className="h-3 w-3" />}
                  {t.name}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={manualIdentifier}
              onChange={(e) => setManualIdentifier(e.target.value)}
              placeholder="student@example.com or Firebase UID"
              className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={
                !manualIdentifier.trim() ||
                selectedThemesForGrant.length === 0 ||
                busyKey === 'manual'
              }
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-cobalt-600 px-4 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-50"
            >
              {busyKey === 'manual' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Grant selected ({selectedThemesForGrant.length})
            </button>
          </div>
        </form>

        {/* Active Grants Table */}
        {grants.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Active Special Grants ({grants.length})
            </h3>
            <div className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800">
              {grants.map((rec) => (
                <div
                  key={rec.key}
                  className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {rec.username ? `@${rec.username} · ` : ''}
                      {rec.email || rec.uid}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {rec.themes.map((id) => getAppThemeDefinition(id).name).join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyKey === `revoke:${rec.key}`}
                    onClick={() => void handleRevokeAllForGrant(rec)}
                    className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/60 dark:text-rose-300 dark:hover:bg-rose-950/40 sm:self-auto"
                  >
                    <Trash2 className="h-3 w-3" />
                    Revoke all
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 3. Quick-Toggle Per Signed-In Account */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">
              Signed-In Accounts Quick Access
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Toggle private themes directly for any student account.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={accountSearch}
              onChange={(e) => setAccountSearch(e.target.value)}
              placeholder="Search email, @username..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 focus:border-cobalt-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        {privateThemes.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            All themes are currently public. Set any theme to Private above to grant selective
            access.
          </p>
        ) : filteredAccounts.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            No matching signed-in accounts loaded yet. Use the email/UID form above or visit the
            Accounts tab to refresh.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {filteredAccounts.map((acc) => {
              const userGranted = getThemesGrantedToAccount(acc.uid, acc.email ?? undefined);
              return (
                <div
                  key={acc.uid}
                  className="flex flex-col justify-between gap-2.5 py-3 lg:flex-row lg:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {acc.displayName || (acc.username ? `@${acc.username}` : acc.email || acc.emailMasked || acc.uid)}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {acc.email || acc.emailMasked || 'No email'}
                      {acc.username ? ` · @${acc.username}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {privateThemes.map((t) => {
                      const has = userGranted.includes(t.id);
                      const isBusy =
                        busyKey === `grant:${acc.uid || acc.email}:${t.id}`;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleToggleAccountTheme(
                              {
                                uid: acc.uid,
                                email: acc.email ?? undefined,
                                username: acc.username || undefined,
                              },
                              t.id,
                            )
                          }
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                            has
                              ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-slate-600'
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : has ? (
                            <Check className="h-2.5 w-2.5" />
                          ) : (
                            <Plus className="h-2.5 w-2.5" />
                          )}
                          {t.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
