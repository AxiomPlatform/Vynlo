import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { COMMUNITIES } from '../../data/mockData';
import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
} from '../../lib/notificationApi';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
} from '../../lib/notificationTypes';

type ToggleKey =
  | 'likesAndReactions'
  | 'commentsAndReplies'
  | 'mentions'
  | 'questionAnswers'
  | 'communityActivity'
  | 'studyGroupActivity'
  | 'achievements'
  | 'productAnnouncements';

const PREFERENCE_ROWS: {
  key: ToggleKey;
  label: string;
  description: string;
}[] = [
  {
    key: 'likesAndReactions',
    label: 'Likes and reactions',
    description: 'When students react to your posts.',
  },
  {
    key: 'commentsAndReplies',
    label: 'Comments and replies',
    description: 'When someone comments on your post or replies to your comment.',
  },
  {
    key: 'mentions',
    label: 'Mentions',
    description: 'When someone tags your @username in a post or comment.',
  },
  {
    key: 'questionAnswers',
    label: 'Answers to questions',
    description: 'New answers and accepted solution updates on Q&A posts.',
  },
  {
    key: 'communityActivity',
    label: 'Community activity',
    description: 'Join request updates, role changes, and community announcements.',
  },
  {
    key: 'studyGroupActivity',
    label: 'Study group activity',
    description: 'New participants, host updates, and 5-minute archive reminders.',
  },
  {
    key: 'achievements',
    label: 'Achievement notifications',
    description: 'Badge unlocks and verified learning milestones.',
  },
  {
    key: 'productAnnouncements',
    label: 'Product announcements',
    description: 'Theme grants and important Vynlo feature updates.',
  },
];

export function NotificationPreferencesSection() {
  const [prefs, setPrefs] = useState<NotificationPreferences>({
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    mutedCommunityIds: [],
    updatedAt: '',
  });
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchNotificationPreferences()
      .then((data) => {
        if (!cancelled) setPrefs(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load notification preferences.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const flashSaved = (text: string) => {
    setSavedNotice(text);
    window.setTimeout(() => {
      setSavedNotice((curr) => (curr === text ? null : curr));
    }, 2400);
  };

  const handleToggle = async (key: ToggleKey) => {
    if (savingKey) return;
    const nextValue = !prefs[key];
    setSavingKey(key);
    setError(null);
    setPrefs((prev) => ({ ...prev, [key]: nextValue }));
    try {
      const updated = await updateNotificationPreferences({ [key]: nextValue });
      setPrefs(updated);
      flashSaved('Notification preferences saved.');
    } catch (err) {
      setPrefs((prev) => ({ ...prev, [key]: !nextValue }));
      setError(err instanceof Error ? err.message : 'Could not update preference.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleToggleMuteCommunity = async (communityId: string) => {
    if (savingKey) return;
    const isMuted = prefs.mutedCommunityIds.includes(communityId);
    const nextMuted = isMuted
      ? prefs.mutedCommunityIds.filter((id) => id !== communityId)
      : [...prefs.mutedCommunityIds, communityId];

    setSavingKey(`community:${communityId}`);
    setError(null);
    setPrefs((prev) => ({ ...prev, mutedCommunityIds: nextMuted }));
    try {
      const updated = await updateNotificationPreferences({ mutedCommunityIds: nextMuted });
      setPrefs(updated);
      flashSaved(isMuted ? 'Community unmuted.' : 'Community muted.');
    } catch (err) {
      setPrefs((prev) => ({
        ...prev,
        mutedCommunityIds: isMuted
          ? [...prev.mutedCommunityIds, communityId]
          : prev.mutedCommunityIds.filter((id) => id !== communityId),
      }));
      setError(err instanceof Error ? err.message : 'Could not update muted communities.');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <Bell className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
            <h2 className="font-display text-base font-semibold text-slate-950 dark:text-slate-50">
              Notification preferences
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Choose which real-time activity updates appear in your Notification Centre.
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
          className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="mt-5 flex items-center gap-2 py-6 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-cobalt-600 dark:text-cobalt-400" />
          <span>Loading your preferences...</span>
        </div>
      ) : (
        <div className="mt-5 space-y-6">
          {/* In-app category toggles */}
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 dark:divide-slate-800/80 dark:border-slate-800">
            {PREFERENCE_ROWS.map((row) => {
              const enabled = prefs[row.key];
              const busy = savingKey === row.key;
              return (
                <div
                  key={row.key}
                  className="flex items-center justify-between gap-4 px-4 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {row.label}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {row.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={row.label}
                    disabled={Boolean(savingKey)}
                    onClick={() => void handleToggle(row.key)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:opacity-60 ${
                      enabled
                        ? 'bg-cobalt-600 dark:bg-cobalt-500'
                        : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform ${
                        enabled ? 'translate-x-5.5' : 'translate-x-1'
                      } ${busy ? 'opacity-70' : ''}`}
                    />
                  </button>
                </div>
              );
            })}

            {/* Mandatory locked security alerts */}
            <div className="flex items-center justify-between gap-4 bg-slate-50/80 px-4 py-3.5 dark:bg-slate-900/40">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Account &amp; security alerts
                  </p>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Verification notices, security warnings, and moderation actions cannot be turned
                  off.
                </p>
              </div>
              <span className="shrink-0 font-mono text-[11px] font-semibold text-cobalt-700 dark:text-cobalt-400">
                Always on
              </span>
            </div>
          </div>

          {/* Mute individual communities */}
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Muted communities
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Silence notifications from specific communities while keeping other alerts enabled.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {COMMUNITIES.map((community) => {
                const muted = prefs.mutedCommunityIds.includes(community.id);
                const busy = savingKey === `community:${community.id}`;
                return (
                  <button
                    key={community.id}
                    type="button"
                    disabled={Boolean(savingKey)}
                    aria-pressed={muted}
                    onClick={() => void handleToggleMuteCommunity(community.id)}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors disabled:opacity-60 ${
                      muted
                        ? 'border-slate-300 bg-slate-100/80 text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                        : 'border-slate-200/80 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <span className="truncate font-medium">{community.name}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : muted ? (
                        <>
                          <VolumeX className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                          <span>Muted</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-3.5 w-3.5 text-slate-400" />
                          <span>Active</span>
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Future delivery channels (explicitly non-active in V1) */}
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              External delivery channels
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Prepared for future releases. In-app Notification Centre delivery is active today.
            </p>
            <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-slate-50/60 dark:divide-slate-800/80 dark:border-slate-800 dark:bg-slate-900/30">
              <div className="flex items-center justify-between gap-4 px-4 py-3 opacity-75">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Mail className="h-4 w-4 shrink-0 text-slate-400" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      Email digest
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Summary emails for unread activity.
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                  Not configured in V1
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3 opacity-75">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Smartphone className="h-4 w-4 shrink-0 text-slate-400" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      Browser push notifications
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Desktop and mobile background alerts.
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                  Not configured in V1
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
