import { useEffect, useState } from 'react';
import {
  Award,
  Flag,
  Image as ImageIcon,
  Lock,
  Maximize2,
  Palette,
  Pencil,
  Sparkles,
  X,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { getAppThemeDefinition, type AppThemeId } from '../../lib/appThemes';
import type { EvaluatedAchievement } from '../../lib/profileCosmetics';
import { getSafeHttpsHref } from '../../lib/richText';
import { fetchUserShowcase } from '../../lib/showcaseApi';
import {
  createDefaultShowcase,
  summarizeShowcasePrivacy,
  type ShowcaseImageItem,
  type ShowcaseViewerResponse,
  type UserShowcaseRecord,
} from '../../lib/showcaseTypes';
import { AchievementBadge } from '../badges/AchievementBadge';
import { RarityIndicator } from '../badges/RarityPips';
import { THEME_PREVIEW_CLASSES } from '../dashboard/ThemeStudioSection';
import { ShowcaseEditorModal } from './ShowcaseEditorModal';

type ProfileShowcaseSectionProps = {
  targetUid: string;
  targetUsername: string;
  viewerUsername: string;
  isOwner: boolean;
  isFollowing: boolean;
  achievements: EvaluatedAchievement[];
  onReportImage: (image: ShowcaseImageItem) => void;
};

export function ProfileShowcaseSection({
  targetUid,
  targetUsername,
  viewerUsername,
  isOwner,
  isFollowing,
  achievements,
  onReportImage,
}: ProfileShowcaseSectionProps) {
  const { resolvedTheme } = useTheme();
  const [state, setState] = useState<ShowcaseViewerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<ShowcaseImageItem | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchUserShowcase(targetUid, { isFollowing, viewerUsername })
      .then((res) => {
        if (!cancelled) setState(res);
      })
      .catch(() => {
        if (!cancelled) setState(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [targetUid, isFollowing, viewerUsername]);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxImage]);

  const unlockedAchievements = achievements.filter((a) => a.unlocked);
  const unlockedById = new Map<string, EvaluatedAchievement>(
    unlockedAchievements.map((a) => [a.id, a]),
  );

  if (loading) {
    return null;
  }

  if (!state) {
    return null;
  }

  // Restricted or private showcase notice for non-owners
  if (!state.canView) {
    return (
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321] sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <Lock className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-slate-950 dark:text-slate-50">
              Showcase restricted
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {state.audienceSummary}
            </p>
          </div>
        </div>
      </section>
    );
  }

  const { showcase, unlockedThemes } = state;
  const visibleImages = showcase.showImages
    ? showcase.images.filter((img) => Boolean(getSafeHttpsHref(img.url)))
    : [];
  const visibleBadges = showcase.showBadges
    ? showcase.badgeIds
        .map((id) => unlockedById.get(id))
        .filter((b): b is EvaluatedAchievement => Boolean(b))
    : [];
  const visibleThemes: AppThemeId[] = showcase.showThemes
    ? showcase.themeIds.filter((id) => unlockedThemes.includes(id))
    : [];
  const visibleAchievements = showcase.showAchievements
    ? showcase.achievementIds
        .map((id) => unlockedById.get(id))
        .filter((a): a is EvaluatedAchievement => Boolean(a))
    : [];

  const hasAnyContent =
    visibleImages.length > 0 ||
    visibleBadges.length > 0 ||
    visibleThemes.length > 0 ||
    visibleAchievements.length > 0;

  // Hide empty / disabled showcase for visitors
  if (!isOwner && (!showcase.enabled || !hasAnyContent)) {
    return null;
  }

  const handleSaved = (next: UserShowcaseRecord, nextUnlocked: AppThemeId[]) => {
    setState({
      canView: true,
      isOwner: true,
      showcase: next,
      unlockedThemes: nextUnlocked,
    });
  };

  // Compact setup callout for owner when disabled or empty
  if (isOwner && (!showcase.enabled || !hasAnyContent)) {
    return (
      <>
        <section className="rounded-2xl border border-dashed border-slate-300/90 bg-white/80 p-5 dark:border-slate-700 dark:bg-[#0D1321]/70 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
                <h2 className="font-display text-sm font-bold text-slate-950 dark:text-slate-50">
                  Profile showcase
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {showcase.enabled
                  ? 'Your showcase is enabled, but nothing is pinned yet. Add images, badges, custom themes, or achievements.'
                  : 'Pin HTTPS images, favorite badges, unlocked custom themes, and verified achievements with custom audience privacy.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditorOpen(true)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-cobalt-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>{showcase.enabled ? 'Add items' : 'Set up showcase'}</span>
            </button>
          </div>
        </section>

        <ShowcaseEditorModal
          open={editorOpen}
          initialShowcase={showcase ?? createDefaultShowcase(targetUid)}
          unlockedThemes={unlockedThemes}
          unlockedAchievements={unlockedAchievements}
          onClose={() => setEditorOpen(false)}
          onSaved={handleSaved}
        />
      </>
    );
  }

  return (
    <>
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
              <h2 className="font-display text-sm font-bold text-slate-950 dark:text-slate-50">
                {showcase.headline || 'Showcase'}
              </h2>
            </div>
            {isOwner && (
              <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                {summarizeShowcasePrivacy(showcase.privacy)}
              </p>
            )}
          </div>
          {isOwner && (
            <button
              type="button"
              onClick={() => setEditorOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Pencil className="h-3 w-3" />
              <span>Edit showcase</span>
            </button>
          )}
        </div>

        <div className="mt-5 space-y-6">
          {/* 1. URL-based Gallery Images (reportable) */}
          {visibleImages.length > 0 && (
            <div>
              <p className="mb-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Gallery</span>
              </p>
              <div
                className={`grid gap-3 ${
                  visibleImages.length === 1
                    ? 'grid-cols-1'
                    : visibleImages.length === 2
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3'
                }`}
              >
                {visibleImages.map((img) => {
                  const safeUrl = getSafeHttpsHref(img.url);
                  if (!safeUrl) return null;
                  return (
                    <figure
                      key={img.id}
                      className="group relative overflow-hidden rounded-xl border border-slate-200/90 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50"
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                        <img
                          src={safeUrl}
                          alt={img.caption || `@${targetUsername}'s showcase image`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => setLightboxImage(img)}
                            aria-label="Expand image"
                            title="Expand image"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950/70 text-white backdrop-blur-xs hover:bg-slate-950"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                          </button>
                          {!isOwner && (
                            <button
                              type="button"
                              onClick={() => onReportImage(img)}
                              aria-label="Report showcase image"
                              title="Report image"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950/70 text-white backdrop-blur-xs hover:bg-rose-600"
                            >
                              <Flag className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      {img.caption && (
                        <figcaption className="truncate px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                          {img.caption}
                        </figcaption>
                      )}
                    </figure>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. Collectible Badges */}
          {visibleBadges.length > 0 && (
            <div>
              <p className="mb-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Badges</span>
              </p>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                {visibleBadges.map((badge) => (
                  <div
                    key={badge.id}
                    title={`${badge.title} — ${badge.criteria}`}
                    className="flex flex-col items-center rounded-xl border border-slate-100 bg-slate-50/70 px-2 py-3 text-center dark:border-slate-800/80 dark:bg-slate-900/40"
                  >
                    <AchievementBadge
                      id={badge.id}
                      category={badge.category}
                      rarity={badge.rarity}
                      state="unlocked"
                      size="md"
                      label={badge.title}
                    />
                    <p className="mt-1.5 line-clamp-1 text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                      {badge.title}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Unlocked Custom Themes */}
          {visibleThemes.length > 0 && (
            <div>
              <p className="mb-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Palette className="h-3.5 w-3.5" />
                <span>Custom themes</span>
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                {visibleThemes.map((id) => {
                  const def = getAppThemeDefinition(id);
                  const palette = THEME_PREVIEW_CLASSES[id][resolvedTheme];
                  return (
                    <div
                      key={id}
                      className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900/40"
                    >
                      <div
                        aria-hidden="true"
                        className={`flex h-9 w-12 shrink-0 items-center justify-between border p-1 ${palette.canvas} ${palette.border} ${palette.radius} ${palette.canvasExtra ?? ''}`}
                      >
                        <span className={`h-full w-2 ${palette.sidebar} ${palette.radius}`} />
                        <span className={`h-2.5 w-2.5 rounded-full ${palette.accent}`} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {def.name}
                        </p>
                        <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                          {def.fontLabel}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Verified Achievements */}
          {visibleAchievements.length > 0 && (
            <div>
              <p className="mb-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Award className="h-3.5 w-3.5" />
                <span>Achievements</span>
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {visibleAchievements.map((ach) => (
                  <div
                    key={ach.id}
                    className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/40"
                  >
                    <AchievementBadge
                      id={ach.id}
                      category={ach.category}
                      rarity={ach.rarity}
                      state="unlocked"
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {ach.title}
                        </p>
                        <RarityIndicator rarity={ach.rarity} />
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {ach.criteria}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Fullscreen image lightbox with Report button */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Showcase image viewer"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl border border-white/10 bg-[#0D1321] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxImage.url}
              alt={lightboxImage.caption || `@${targetUsername}'s showcase image`}
              referrerPolicy="no-referrer"
              className="max-h-[78vh] w-auto max-w-full object-contain"
            />
            <div className="flex items-center justify-between gap-4 border-t border-white/10 px-4 py-3 text-xs text-slate-200">
              <p className="truncate">
                {lightboxImage.caption || `Shared by @${targetUsername}`}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                {!isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      const img = lightboxImage;
                      setLightboxImage(null);
                      onReportImage(img);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>Report image</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  aria-label="Close viewer"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isOwner && (
        <ShowcaseEditorModal
          open={editorOpen}
          initialShowcase={showcase}
          unlockedThemes={unlockedThemes}
          unlockedAchievements={unlockedAchievements}
          onClose={() => setEditorOpen(false)}
          onSaved={handleSaved}
        />
      )}
    </>
  );
}
