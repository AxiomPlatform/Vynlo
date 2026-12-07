import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  Check,
  Image as ImageIcon,
  Loader2,
  Palette,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { getAppThemeDefinition, type AppThemeId } from '../../lib/appThemes';
import type { EvaluatedAchievement } from '../../lib/profileCosmetics';
import { validateExternalImageUrl } from '../../lib/richText';
import { saveMyShowcase } from '../../lib/showcaseApi';
import {
  SHOWCASE_CAPTION_MAX,
  SHOWCASE_HEADLINE_MAX,
  SHOWCASE_MAX_ACHIEVEMENTS,
  SHOWCASE_MAX_BADGES,
  SHOWCASE_MAX_IMAGES,
  SHOWCASE_MAX_THEMES,
  type ShowcaseImageItem,
  type ShowcasePrivacyConfig,
  type UserShowcaseRecord,
} from '../../lib/showcaseTypes';
import { AchievementBadge } from '../badges/AchievementBadge';
import { THEME_PREVIEW_CLASSES } from '../dashboard/ThemeStudioSection';
import { ShowcasePrivacyControls } from './ShowcasePrivacyControls';

type EditorTab = 'images' | 'badges' | 'themes' | 'achievements' | 'privacy';

type ShowcaseEditorModalProps = {
  open: boolean;
  initialShowcase: UserShowcaseRecord;
  unlockedThemes: AppThemeId[];
  unlockedAchievements: EvaluatedAchievement[];
  onClose: () => void;
  onSaved: (next: UserShowcaseRecord, unlockedThemes: AppThemeId[]) => void;
};

export function ShowcaseEditorModal({
  open,
  initialShowcase,
  unlockedThemes,
  unlockedAchievements,
  onClose,
  onSaved,
}: ShowcaseEditorModalProps) {
  const { resolvedTheme } = useTheme();
  const [tab, setTab] = useState<EditorTab>('images');

  const [enabled, setEnabled] = useState(initialShowcase.enabled);
  const [headline, setHeadline] = useState(initialShowcase.headline);
  const [showImages, setShowImages] = useState(initialShowcase.showImages);
  const [images, setImages] = useState<ShowcaseImageItem[]>(initialShowcase.images);
  const [showBadges, setShowBadges] = useState(initialShowcase.showBadges);
  const [badgeIds, setBadgeIds] = useState<string[]>(initialShowcase.badgeIds);
  const [showThemes, setShowThemes] = useState(initialShowcase.showThemes);
  const [themeIds, setThemeIds] = useState<AppThemeId[]>(initialShowcase.themeIds);
  const [showAchievements, setShowAchievements] = useState(initialShowcase.showAchievements);
  const [achievementIds, setAchievementIds] = useState<string[]>(
    initialShowcase.achievementIds,
  );
  const [privacy, setPrivacy] = useState<ShowcasePrivacyConfig>(initialShowcase.privacy);

  const [imageUrlDraft, setImageUrlDraft] = useState('');
  const [imageCaptionDraft, setImageCaptionDraft] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEnabled(true); // Turning on modal defaults to enabling showcase (user can toggle off)
    if (initialShowcase.updatedAt !== new Date(0).toISOString()) {
      setEnabled(initialShowcase.enabled);
    }
    setHeadline(initialShowcase.headline);
    setShowImages(initialShowcase.showImages);
    setImages(initialShowcase.images);
    setShowBadges(initialShowcase.showBadges);
    setBadgeIds(initialShowcase.badgeIds);
    setShowThemes(initialShowcase.showThemes);
    setThemeIds(initialShowcase.themeIds);
    setShowAchievements(initialShowcase.showAchievements);
    setAchievementIds(initialShowcase.achievementIds);
    setPrivacy(initialShowcase.privacy);
    setImageUrlDraft('');
    setImageCaptionDraft('');
    setImageError(null);
    setError(null);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, initialShowcase, onClose, saving]);

  if (!open) return null;

  const handleAddImage = () => {
    setImageError(null);
    if (images.length >= SHOWCASE_MAX_IMAGES) {
      setImageError(`You can showcase up to ${SHOWCASE_MAX_IMAGES} images.`);
      return;
    }
    const check = validateExternalImageUrl(imageUrlDraft);
    if (!check.valid) {
      setImageError(check.error);
      return;
    }
    if (images.some((i) => i.url === check.url)) {
      setImageError('This image URL is already in your showcase.');
      return;
    }
    const nextItem: ShowcaseImageItem = {
      id: `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      url: check.url,
      caption: imageCaptionDraft.trim().slice(0, SHOWCASE_CAPTION_MAX) || undefined,
      addedAt: new Date().toISOString(),
    };
    setImages((prev) => [...prev, nextItem]);
    setImageUrlDraft('');
    setImageCaptionDraft('');
  };

  const toggleId = (list: string[], id: string, max: number, setter: (next: string[]) => void) => {
    if (list.includes(id)) {
      setter(list.filter((item) => item !== id));
    } else if (list.length < max) {
      setter([...list, id]);
    }
  };

  const toggleThemeId = (id: AppThemeId) => {
    if (themeIds.includes(id)) {
      setThemeIds(themeIds.filter((t) => t !== id));
    } else if (themeIds.length < SHOWCASE_MAX_THEMES) {
      setThemeIds([...themeIds, id]);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await saveMyShowcase({
        enabled,
        headline: headline.trim().slice(0, SHOWCASE_HEADLINE_MAX),
        showImages,
        images,
        showBadges,
        badgeIds,
        showThemes,
        themeIds,
        showAchievements,
        achievementIds,
        privacy,
      });
      onSaved(res.showcase, res.unlockedThemes);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your showcase.');
    } finally {
      setSaving(false);
    }
  };

  const EDITOR_TABS: { id: EditorTab; label: string; icon: typeof ImageIcon; count?: number }[] = [
    { id: 'images', label: 'Images', icon: ImageIcon, count: images.length },
    { id: 'badges', label: 'Badges', icon: Sparkles, count: badgeIds.length },
    { id: 'themes', label: 'Themes', icon: Palette, count: themeIds.length },
    { id: 'achievements', label: 'Achievements', icon: Award, count: achievementIds.length },
    { id: 'privacy', label: 'Audience', icon: Shield },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="showcase-editor-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={() => !saving && onClose()}
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
      />
      <div className="relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0D1321]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800 sm:px-6">
          <div>
            <h2
              id="showcase-editor-title"
              className="font-display text-base font-bold text-slate-950 dark:text-slate-50"
            >
              Customize profile showcase
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Curate HTTPS images, collectible badges, unlocked custom themes, and verified
              achievements.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close showcase editor"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Enable toggle + optional headline */}
        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800/80 dark:bg-slate-900/40 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-cobalt-600"
              />
              <span>Show showcase on my profile</span>
            </label>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value.slice(0, SHOWCASE_HEADLINE_MAX))}
              placeholder="Optional headline (e.g., Study setup & notes)"
              aria-label="Showcase headline"
              className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100 sm:w-64"
            />
          </div>
        </div>

        {/* Tab strip */}
        <div
          role="tablist"
          className="flex items-center gap-1 overflow-x-auto border-b border-slate-200/80 px-5 dark:border-slate-800 sm:px-6"
        >
          {EDITOR_TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`relative inline-flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'text-cobalt-700 dark:text-cobalt-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
                {typeof t.count === 'number' && t.count > 0 && (
                  <span className="font-mono text-[10px] opacity-75 tabular-nums">{t.count}</span>
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 bottom-0 left-1.5 h-0.5 rounded-full bg-cobalt-600 dark:bg-cobalt-400"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {tab === 'images' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <input
                    type="checkbox"
                    checked={showImages}
                    onChange={(e) => setShowImages(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-cobalt-600"
                  />
                  <span>Display image gallery</span>
                </label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {images.length}/{SHOWCASE_MAX_IMAGES}
                </span>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
                <input
                  type="url"
                  value={imageUrlDraft}
                  onChange={(e) => {
                    setImageUrlDraft(e.target.value);
                    if (imageError) setImageError(null);
                  }}
                  placeholder="https://example.com/study-notes.png"
                  aria-label="External HTTPS image URL"
                  className="block h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100"
                />
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={imageCaptionDraft}
                    onChange={(e) =>
                      setImageCaptionDraft(e.target.value.slice(0, SHOWCASE_CAPTION_MAX))
                    }
                    placeholder="Optional caption"
                    aria-label="Image caption"
                    className="block h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAddImage}
                    disabled={images.length >= SHOWCASE_MAX_IMAGES}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-cobalt-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add image</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  External HTTPS URLs only. All showcase images can be reported to moderators by
                  other students.
                </p>
                {imageError && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">{imageError}</p>
                )}
              </div>

              {images.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No showcase images added yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {images.map((img) => (
                    <div
                      key={img.id}
                      className="group overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/50"
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                        <img
                          src={img.url}
                          alt={img.caption || 'Showcase image preview'}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setImages((prev) => prev.filter((i) => i.id !== img.id))}
                          aria-label="Remove image"
                          className="absolute top-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950/70 text-white transition-colors hover:bg-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {img.caption && (
                        <p className="truncate px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                          {img.caption}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'badges' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <input
                    type="checkbox"
                    checked={showBadges}
                    onChange={(e) => setShowBadges(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-cobalt-600"
                  />
                  <span>Display badge emblems</span>
                </label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {badgeIds.length}/{SHOWCASE_MAX_BADGES}
                </span>
              </div>

              {unlockedAchievements.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Unlock your first badge by completing profile or study milestones to display it
                  here.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {unlockedAchievements.map((badge) => {
                    const selected = badgeIds.includes(badge.id);
                    const disabled = !selected && badgeIds.length >= SHOWCASE_MAX_BADGES;
                    return (
                      <button
                        key={badge.id}
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          toggleId(badgeIds, badge.id, SHOWCASE_MAX_BADGES, setBadgeIds)
                        }
                        className={`relative flex flex-col items-center rounded-xl border p-3 text-center transition-colors disabled:opacity-45 ${
                          selected
                            ? 'border-cobalt-600 bg-cobalt-50/50 dark:border-cobalt-400 dark:bg-cobalt-950/30'
                            : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/40'
                        }`}
                      >
                        {selected && (
                          <span className="absolute top-2 right-2 inline-flex h-4.5 w-4.5 items-center justify-center rounded-full bg-cobalt-600 text-white dark:bg-cobalt-500">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                        <AchievementBadge
                          id={badge.id}
                          category={badge.category}
                          rarity={badge.rarity}
                          state="unlocked"
                          size="md"
                        />
                        <p className="mt-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {badge.title}
                        </p>
                        <p className="text-[10px] capitalize text-slate-500 dark:text-slate-400">
                          {badge.rarity}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'themes' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <input
                    type="checkbox"
                    checked={showThemes}
                    onChange={(e) => setShowThemes(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-cobalt-600"
                  />
                  <span>Display unlocked custom themes</span>
                </label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {themeIds.length}/{SHOWCASE_MAX_THEMES}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Only themes you currently have access to can be showcased. Revoked private themes
                are automatically hidden.
              </p>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {unlockedThemes.map((id) => {
                  const def = getAppThemeDefinition(id);
                  const palette = THEME_PREVIEW_CLASSES[id][resolvedTheme];
                  const selected = themeIds.includes(id);
                  const disabled = !selected && themeIds.length >= SHOWCASE_MAX_THEMES;
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleThemeId(id)}
                      className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors disabled:opacity-45 ${
                        selected
                          ? 'border-cobalt-600 bg-cobalt-50/50 dark:border-cobalt-400 dark:bg-cobalt-950/30'
                          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/40'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className={`flex h-10 w-14 shrink-0 items-center justify-between border p-1.5 ${palette.canvas} ${palette.border} ${palette.radius} ${palette.canvasExtra ?? ''}`}
                      >
                        <span className={`h-full w-2.5 ${palette.sidebar} ${palette.radius}`} />
                        <span className={`h-3 w-3 rounded-full ${palette.accent}`} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {def.name}
                        </p>
                        <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                          {def.fontLabel}
                        </p>
                      </div>
                      {selected && (
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cobalt-600 text-white dark:bg-cobalt-500">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'achievements' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <input
                    type="checkbox"
                    checked={showAchievements}
                    onChange={(e) => setShowAchievements(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-cobalt-600"
                  />
                  <span>Display achievement milestones</span>
                </label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {achievementIds.length}/{SHOWCASE_MAX_ACHIEVEMENTS}
                </span>
              </div>

              {unlockedAchievements.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No unlocked achievements yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {unlockedAchievements.map((ach) => {
                    const selected = achievementIds.includes(ach.id);
                    const disabled =
                      !selected && achievementIds.length >= SHOWCASE_MAX_ACHIEVEMENTS;
                    return (
                      <button
                        key={ach.id}
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          toggleId(
                            achievementIds,
                            ach.id,
                            SHOWCASE_MAX_ACHIEVEMENTS,
                            setAchievementIds,
                          )
                        }
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors disabled:opacity-45 ${
                          selected
                            ? 'border-cobalt-600 bg-cobalt-50/50 dark:border-cobalt-400 dark:bg-cobalt-950/30'
                            : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {ach.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {ach.criteria}
                          </p>
                        </div>
                        {selected && (
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cobalt-600 text-white dark:bg-cobalt-500">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'privacy' && (
            <ShowcasePrivacyControls value={privacy} onChange={setPrivacy} />
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200/80 px-5 py-3.5 dark:border-slate-800 sm:px-6">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{saving ? 'Saving...' : 'Save showcase'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
