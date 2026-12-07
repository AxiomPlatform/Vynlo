import { useEffect, useState } from 'react';
import { Loader2, Plus, Save, X } from 'lucide-react';
import {
  COMMUNITY_SLOW_MODE_OPTIONS,
  type CommunityCustomRole,
  type CommunityPostSort,
  type CommunitySettings,
} from '../../lib/communityTypes';

export function CommunitySettingsEditor({
  initialSettings,
  customRoles,
  isPublic,
  saving,
  onSave,
}: {
  initialSettings: CommunitySettings;
  customRoles: CommunityCustomRole[];
  isPublic: boolean;
  saving: boolean;
  onSave: (settings: CommunitySettings) => Promise<void>;
}) {
  const [settings, setSettings] = useState<CommunitySettings>(initialSettings);
  const [keywordDraft, setKeywordDraft] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setSettings(initialSettings);
  }, [initialSettings]);

  const toggle = (key: keyof CommunitySettings) => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
    setLocalError(null);
  };

  const addKeyword = () => {
    const clean = keywordDraft.trim().toLowerCase().slice(0, 40);
    if (clean.length < 2) return;
    if (settings.blockedKeywords.length >= 30) return;
    if (settings.blockedKeywords.includes(clean)) {
      setKeywordDraft('');
      return;
    }
    setSettings((prev) => ({
      ...prev,
      blockedKeywords: [...prev.blockedKeywords, clean],
    }));
    setKeywordDraft('');
  };

  const handleSave = async () => {
    setLocalError(null);
    if (
      !settings.allowGeneralPosts &&
      !settings.allowQuestions &&
      !settings.allowPolls &&
      !settings.allowResources
    ) {
      setLocalError('Keep at least one post type enabled so members can contribute.');
      return;
    }
    await onSave(settings);
  };

  return (
    <div className="space-y-5">
      {localError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
          {localError}
        </div>
      )}

      {/* Content & Post Types */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1321]">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
          Post types &amp; attachments
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Control what regular members can publish. Staff and custom roles with override permissions can still post restricted items.
        </p>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {(
            [
              ['allowGeneralPosts', 'General posts', 'Allow casual discussions and everyday updates.'],
              ['allowQuestions', 'Question posts', 'Allow Q&A threads with accepted answers.'],
              ['allowPolls', 'Polls', 'Allow regular members to create polls.'],
              ['allowResources', 'Resource posts', 'Allow curated study links and resource cards.'],
              ['allowImages', 'External image URLs', 'Allow members to attach HTTPS images to posts.'],
              ['allowExternalLinks', 'External links', 'Allow members to attach external links.'],
              ['allowComments', 'Comments & replies', 'Allow members to comment on community posts.'],
              ['readOnlyMode', 'Read-only mode', 'Lock posting and commenting to staff & authorized roles only.'],
            ] as const
          ).map(([key, label, desc]) => (
            <label
              key={key}
              className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-slate-700"
            >
              <input
                type="checkbox"
                checked={Boolean(settings[key])}
                onChange={() => toggle(key)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-cobalt-600 accent-cobalt-600"
              />
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {label}
                </span>
                <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                  {desc}
                </span>
              </span>
            </label>
          ))}
        </div>
      </section>

      {/* Pacing, Banner & Experience */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1321]">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
          Community experience &amp; pacing
        </h2>

        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Pinned announcement banner (optional)
            </label>
            <input
              type="text"
              maxLength={200}
              value={settings.announcementBanner}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, announcementBanner: e.target.value }))
              }
              placeholder="e.g. Finals study sprint starts Friday at 6 PM — drop your revision guides in #resources!"
              className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Shown as a compact notice strip above the feed when set ({settings.announcementBanner.length}/200).
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Slow-mode cooldown
              </label>
              <select
                value={settings.slowModeSeconds}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, slowModeSeconds: Number(e.target.value) }))
                }
                className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {COMMUNITY_SLOW_MODE_OPTIONS.map((opt) => (
                  <option key={opt.seconds} value={opt.seconds}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Default feed sort
              </label>
              <select
                value={settings.defaultPostSort}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    defaultPostSort: e.target.value as CommunityPostSort,
                  }))
                }
                className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="latest">Latest</option>
                <option value="top">Top liked</option>
                <option value="discussed">Most discussed</option>
                <option value="unanswered">Unanswered questions</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Minimum post length
              </label>
              <input
                type="number"
                min={0}
                max={200}
                value={settings.minPostLength}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    minPostLength: Math.max(0, Math.min(200, Math.floor(Number(e.target.value) || 0))),
                  }))
                }
                className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Auto-assign custom role to new members
              </label>
              <select
                value={settings.autoAssignCustomRoleId ?? ''}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    autoAssignCustomRoleId: e.target.value || null,
                  }))
                }
                className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">None (regular member)</option>
                {customRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={settings.showInsightsWidget}
                  onChange={() => toggle('showInsightsWidget')}
                  className="h-4 w-4 rounded border-slate-300 text-cobalt-600 accent-cobalt-600"
                />
                Show community insights &amp; top contributors sidebar
              </label>
              {isPublic && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={settings.showMemberListToGuests}
                    onChange={() => toggle('showMemberListToGuests')}
                    className="h-4 w-4 rounded border-slate-300 text-cobalt-600 accent-cobalt-600"
                  />
                  Allow non-members to browse the member directory
                </label>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Auto-filter blocked keywords */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1321]">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
          Keyword filter ({settings.blockedKeywords.length}/30)
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Automatically block regular member posts and comments containing any of these words or phrases.
        </p>

        <div className="mt-3 flex gap-2">
          <input
            type="text"
            maxLength={40}
            value={keywordDraft}
            onChange={(e) => setKeywordDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addKeyword();
              }
            }}
            placeholder="Add word or phrase..."
            className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            disabled={settings.blockedKeywords.length >= 30 || keywordDraft.trim().length < 2}
            onClick={addKeyword}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>

        {settings.blockedKeywords.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {settings.blockedKeywords.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    blockedKeywords: prev.blockedKeywords.filter((x) => x !== kw),
                  }))
                }
                title="Click to remove keyword"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700 hover:border-rose-300 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                {kw}
                <X className="h-3 w-3" />
              </button>
            ))}
          </div>
        )}

        <div className="mt-5 flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save advanced settings
          </button>
        </div>
      </section>
    </div>
  );
}
