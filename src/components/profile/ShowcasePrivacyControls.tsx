import { useEffect, useState, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Lock,
  Plus,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { fetchMyShowcase, saveMyShowcasePrivacy } from '../../lib/showcaseApi';
import {
  DEFAULT_SHOWCASE_PRIVACY,
  normalizeAllowedUsername,
  SHOWCASE_MAX_ALLOWED_USERS,
  summarizeShowcasePrivacy,
  type ShowcasePrivacyConfig,
  type ShowcaseVisibilityMode,
} from '../../lib/showcaseTypes';

type ShowcasePrivacyControlsProps = {
  /** Controlled mode: parent manages value & save */
  value?: ShowcasePrivacyConfig;
  onChange?: (next: ShowcasePrivacyConfig) => void;
  /** Standalone mode (e.g. inside SettingsView): fetches & saves automatically */
  standalone?: boolean;
};

const MODE_OPTIONS: {
  id: ShowcaseVisibilityMode;
  label: string;
  description: string;
  icon: typeof Globe;
}[] = [
  {
    id: 'everyone',
    label: 'All signed-in students',
    description: 'Any verified student on Vynlo can view your profile showcase.',
    icon: Globe,
  },
  {
    id: 'selected',
    label: 'Selected audiences',
    description: 'Limit to followers, recent study group partners, and/or specific @usernames.',
    icon: Users,
  },
  {
    id: 'private',
    label: 'Private — only me',
    description: 'Hide your profile showcase from everyone except yourself.',
    icon: Lock,
  },
];

export function ShowcasePrivacyControls({
  value,
  onChange,
  standalone = false,
}: ShowcasePrivacyControlsProps) {
  const [internal, setInternal] = useState<ShowcasePrivacyConfig>({
    ...DEFAULT_SHOWCASE_PRIVACY,
    allowedUsernames: [],
  });
  const [loading, setLoading] = useState(standalone);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [usernameDraft, setUsernameDraft] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);

  const privacy = value ?? internal;

  useEffect(() => {
    if (!standalone) return;
    let cancelled = false;
    setLoading(true);
    void fetchMyShowcase()
      .then((res) => {
        if (!cancelled) setInternal(res.showcase.privacy);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load showcase privacy.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [standalone]);

  const applyNext = (next: ShowcasePrivacyConfig) => {
    setSavedNotice(null);
    if (onChange) {
      onChange(next);
    } else {
      setInternal(next);
    }
  };

  const handleAddAllowedUser = () => {
    setInputError(null);
    const norm = normalizeAllowedUsername(usernameDraft);
    if (!norm) {
      setInputError('Enter a valid @username (2–32 letters, numbers, _, ., or -).');
      return;
    }
    if (privacy.allowedUsernames.includes(norm)) {
      setInputError(`@${norm} is already on your allowed list.`);
      return;
    }
    if (privacy.allowedUsernames.length >= SHOWCASE_MAX_ALLOWED_USERS) {
      setInputError(`You can add up to ${SHOWCASE_MAX_ALLOWED_USERS} allowed users.`);
      return;
    }
    applyNext({
      ...privacy,
      allowedUsernames: [...privacy.allowedUsernames, norm],
    });
    setUsernameDraft('');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddAllowedUser();
    }
  };

  const handleRemoveAllowedUser = (handle: string) => {
    applyNext({
      ...privacy,
      allowedUsernames: privacy.allowedUsernames.filter((u) => u !== handle),
    });
  };

  const handleSaveStandalone = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const saved = await saveMyShowcasePrivacy(privacy);
      setInternal(saved);
      setSavedNotice('Showcase audience saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save showcase privacy.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-4 text-xs text-slate-500 dark:text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin text-cobalt-600 dark:text-cobalt-400" />
        <span>Loading showcase audience settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Who can view your profile showcase
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Current access:{' '}
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {summarizeShowcasePrivacy(privacy)}
            </span>
          </p>
        </div>
        {savedNotice && (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {savedNotice}
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Primary visibility mode */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {MODE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = privacy.mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => applyNext({ ...privacy, mode: opt.id })}
              className={`flex flex-col rounded-xl border p-3 text-left transition-colors ${
                active
                  ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-400 dark:bg-cobalt-950/30'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-2">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active
                      ? 'text-cobalt-600 dark:text-cobalt-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {opt.label}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {opt.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Granular selected audiences */}
      {privacy.mode === 'selected' && (
        <div className="space-y-4 rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/40">
          <div className="space-y-3">
            <label className="flex cursor-pointer items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Followers
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Students who follow your account can view your showcase.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={privacy.allowFollowers}
                onChange={(e) =>
                  applyNext({ ...privacy, allowFollowers: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-cobalt-600"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Recently grouped up with
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Students who shared a live Study Group with you in the last 30 days.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={privacy.allowRecentStudyGroups}
                onChange={(e) =>
                  applyNext({ ...privacy, allowRecentStudyGroups: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-cobalt-600"
              />
            </label>
          </div>

          {/* Allowed users list */}
          <div className="border-t border-slate-200/80 pt-3.5 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Allowed users list
              </p>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                {privacy.allowedUsernames.length}/{SHOWCASE_MAX_ALLOWED_USERS}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Always allow specific accounts by @username. Your list is never shown to others.
            </p>

            <div className="mt-2.5 flex gap-2">
              <input
                type="text"
                value={usernameDraft}
                onChange={(e) => {
                  setUsernameDraft(e.target.value);
                  if (inputError) setInputError(null);
                }}
                onKeyDown={handleKeyDown}
                placeholder="@username"
                aria-label="Add allowed username"
                className="block h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={handleAddAllowedUser}
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>

            {inputError && (
              <p className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-400">
                {inputError}
              </p>
            )}

            {privacy.allowedUsernames.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {privacy.allowedUsernames.map((handle) => (
                  <span
                    key={handle}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200"
                  >
                    <span>@{handle}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveAllowedUser(handle)}
                      aria-label={`Remove @${handle}`}
                      className="inline-flex h-4 w-4 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {standalone && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveStandalone()}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{saving ? 'Saving...' : 'Save showcase audience'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
