import { useState } from 'react';
import { Check, CheckCircle2, Loader2, Lock, Palette, Sparkles } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import {
  APP_THEMES,
  getAppThemeDefinition,
  getRequiredThemeForAnimation,
  PROFILE_ANIMATIONS,
  type AppThemeId,
  type ProfileAnimationId,
} from '../../lib/appThemes';
import {
  BIO_STYLES,
  getBioStyle,
  getRequiredThemeForBioStyle,
  getRequiredThemeForFrame,
  PROFILE_FRAMES,
  type BioStyleId,
  type ProfileFrameId,
} from '../../lib/profileCosmetics';
import { LockedMysteryOverlay } from '../LockedMysteryOverlay';
import { StudentAvatar } from '../StudentAvatar';
import { ThemeToggle } from '../ThemeToggle';
import { ProfileBanner } from '../profile/ProfileBanner';
import { ProfileBannerAnimation } from '../profile/ProfileBannerAnimation';

type ThemePreviewClasses = {
  canvas: string;
  sidebar: string;
  card: string;
  border: string;
  accent: string;
  ink: string;
  muted: string;
  radius: string;
  cardExtra?: string;
  canvasExtra?: string;
};

export const THEME_PREVIEW_CLASSES: Record<
  AppThemeId,
  { light: ThemePreviewClasses; dark: ThemePreviewClasses }
> = {
  default: {
    light: {
      canvas: 'bg-[#F8FAFC]',
      sidebar: 'bg-white',
      card: 'bg-white',
      border: 'border-slate-200',
      accent: 'bg-[#2563EB]',
      ink: 'bg-slate-900',
      muted: 'bg-slate-300',
      radius: 'rounded-md',
    },
    dark: {
      canvas: 'bg-[#090D16]',
      sidebar: 'bg-[#0D1321]',
      card: 'bg-[#0D1321]',
      border: 'border-slate-800',
      accent: 'bg-[#60A5FA]',
      ink: 'bg-slate-100',
      muted: 'bg-slate-700',
      radius: 'rounded-md',
    },
  },
  editorial: {
    light: {
      canvas: 'bg-[#F4EFE4]',
      sidebar: 'bg-[#FCF9F2]',
      card: 'bg-[#FCF9F2]',
      border: 'border-stone-300',
      accent: 'bg-[#9A3412]',
      ink: 'bg-stone-900',
      muted: 'bg-stone-300',
      radius: 'rounded-[2px]',
    },
    dark: {
      canvas: 'bg-[#141210]',
      sidebar: 'bg-[#1C1916]',
      card: 'bg-[#1C1916]',
      border: 'border-stone-700',
      accent: 'bg-[#EA580C]',
      ink: 'bg-[#F5F0E6]',
      muted: 'bg-stone-700',
      radius: 'rounded-[2px]',
    },
  },
  botanical: {
    light: {
      canvas: 'bg-[#ECF2ED]',
      sidebar: 'bg-[#F9FBF9]',
      card: 'bg-[#F9FBF9]',
      border: 'border-emerald-200/90',
      accent: 'bg-[#15803D]',
      ink: 'bg-[#102117]',
      muted: 'bg-emerald-200',
      radius: 'rounded-lg',
    },
    dark: {
      canvas: 'bg-[#0A130F]',
      sidebar: 'bg-[#112019]',
      card: 'bg-[#112019]',
      border: 'border-emerald-900',
      accent: 'bg-[#34D399]',
      ink: 'bg-[#E6F4EC]',
      muted: 'bg-emerald-900',
      radius: 'rounded-lg',
    },
  },
  blueprint: {
    light: {
      canvas: 'bg-[#EAF1F8]',
      sidebar: 'bg-[#F7FAFD]',
      card: 'bg-[#F7FAFD]',
      border: 'border-sky-300/80',
      accent: 'bg-[#0369A1]',
      ink: 'bg-[#0B1F3A]',
      muted: 'bg-sky-200',
      radius: 'rounded-none',
      canvasExtra:
        'bg-[linear-gradient(to_right,rgba(3,105,161,0.14)_1px,transparent_1px),linear-gradient(to_bottom,rgba(3,105,161,0.14)_1px,transparent_1px)] bg-[size:10px_10px]',
    },
    dark: {
      canvas: 'bg-[#061224]',
      sidebar: 'bg-[#0B1B33]',
      card: 'bg-[#0B1B33]',
      border: 'border-sky-800/80',
      accent: 'bg-[#38BDF8]',
      ink: 'bg-[#E0F2FE]',
      muted: 'bg-sky-900',
      radius: 'rounded-none',
      canvasExtra:
        'bg-[linear-gradient(to_right,rgba(56,189,248,0.14)_1px,transparent_1px),linear-gradient(to_bottom,rgba(56,189,248,0.14)_1px,transparent_1px)] bg-[size:10px_10px]',
    },
  },
  sketch: {
    light: {
      canvas: 'bg-[#FCF8EE]',
      sidebar: 'bg-[#FFFDF7]',
      card: 'bg-[#FFFDF7]',
      border: 'border-stone-900 border-[1.5px]',
      accent: 'bg-[#1D4ED8]',
      ink: 'bg-stone-900',
      muted: 'bg-stone-400',
      radius: 'rounded-[6px_3px_7px_4px]',
      cardExtra: 'shadow-[2px_2px_0px_0px_#1c1917]',
      canvasExtra:
        'bg-[radial-gradient(rgba(28,25,23,0.16)_0.8px,transparent_0.8px)] bg-[size:8px_8px]',
    },
    dark: {
      canvas: 'bg-[#17181C]',
      sidebar: 'bg-[#202228]',
      card: 'bg-[#202228]',
      border: 'border-stone-200 border-[1.5px]',
      accent: 'bg-[#93C5FD]',
      ink: 'bg-stone-100',
      muted: 'bg-stone-500',
      radius: 'rounded-[6px_3px_7px_4px]',
      cardExtra: 'shadow-[2px_2px_0px_0px_rgba(245,245,244,0.65)]',
      canvasExtra:
        'bg-[radial-gradient(rgba(245,245,244,0.16)_0.8px,transparent_0.8px)] bg-[size:8px_8px]',
    },
  },
  aurora: {
    light: {
      canvas: 'bg-gradient-to-br from-emerald-50 via-cyan-50 to-indigo-100',
      sidebar: 'bg-white/85',
      card: 'bg-white/85',
      border: 'border-teal-300/70',
      accent: 'bg-emerald-600',
      ink: 'bg-slate-900',
      muted: 'bg-teal-200',
      radius: 'rounded-lg',
    },
    dark: {
      canvas: 'bg-gradient-to-br from-[#061821] via-[#081529] to-[#131233]',
      sidebar: 'bg-[#0B1B2E]/85',
      card: 'bg-[#0B1B2E]/85',
      border: 'border-emerald-400/35',
      accent: 'bg-emerald-400',
      ink: 'bg-emerald-50',
      muted: 'bg-teal-800',
      radius: 'rounded-lg',
    },
  },
  terracotta: {
    light: {
      canvas: 'bg-[#F6EFE6]',
      sidebar: 'bg-[#FDF8F2]',
      card: 'bg-[#FDF8F2]',
      border: 'border-[#DCC8B4]',
      accent: 'bg-[#B91C1C]',
      ink: 'bg-[#291D16]',
      muted: 'bg-[#D6C3B0]',
      radius: 'rounded-md',
    },
    dark: {
      canvas: 'bg-[#16110E]',
      sidebar: 'bg-[#1F1713]',
      card: 'bg-[#1F1713]',
      border: 'border-[#443127]',
      accent: 'bg-[#EF4444]',
      ink: 'bg-[#F7EDE2]',
      muted: 'bg-[#573F33]',
      radius: 'rounded-md',
    },
  },
  synthwave: {
    light: {
      canvas: 'bg-[#F3EFE6]',
      sidebar: 'bg-[#FAF6EC]',
      card: 'bg-[#FAF6EC]',
      border: 'border-amber-400/60',
      accent: 'bg-amber-600',
      ink: 'bg-[#1E1912]',
      muted: 'bg-amber-200',
      radius: 'rounded-[3px]',
      canvasExtra:
        'bg-[repeating-linear-gradient(to_bottom,transparent_0px,transparent_2px,rgba(180,83,9,0.06)_2px,rgba(180,83,9,0.06)_3px)]',
    },
    dark: {
      canvas: 'bg-[#0B0A08]',
      sidebar: 'bg-[#14120D]',
      card: 'bg-[#14120D]',
      border: 'border-amber-500/45',
      accent: 'bg-amber-400',
      ink: 'bg-amber-100',
      muted: 'bg-amber-900/70',
      radius: 'rounded-[3px]',
      canvasExtra:
        'bg-[repeating-linear-gradient(to_bottom,transparent_0px,transparent_2px,rgba(251,191,36,0.08)_2px,rgba(251,191,36,0.08)_3px)]',
    },
  },
  noir: {
    light: {
      canvas: 'bg-[#F2F2F2]',
      sidebar: 'bg-white',
      card: 'bg-white',
      border: 'border-neutral-300',
      accent: 'bg-neutral-950',
      ink: 'bg-neutral-950',
      muted: 'bg-neutral-300',
      radius: 'rounded-none',
    },
    dark: {
      canvas: 'bg-[#080808]',
      sidebar: 'bg-[#121212]',
      card: 'bg-[#121212]',
      border: 'border-neutral-700',
      accent: 'bg-neutral-100',
      ink: 'bg-neutral-100',
      muted: 'bg-neutral-700',
      radius: 'rounded-none',
    },
  },
  oceanic: {
    light: {
      canvas: 'bg-[#E7F4F5]',
      sidebar: 'bg-[#F4FBFC]',
      card: 'bg-[#F4FBFC]',
      border: 'border-teal-300/70',
      accent: 'bg-teal-700',
      ink: 'bg-[#0B2529]',
      muted: 'bg-teal-200',
      radius: 'rounded-lg',
    },
    dark: {
      canvas: 'bg-[#051319]',
      sidebar: 'bg-[#091E26]',
      card: 'bg-[#091E26]',
      border: 'border-teal-800',
      accent: 'bg-teal-400',
      ink: 'bg-teal-50',
      muted: 'bg-teal-900',
      radius: 'rounded-lg',
    },
  },
};

export function MiniThemePreview({
  themeId,
  mode,
  compact = false,
}: {
  themeId: AppThemeId;
  mode: 'light' | 'dark';
  compact?: boolean;
}) {
  const palette = THEME_PREVIEW_CLASSES[themeId][mode];
  return (
    <div
      aria-hidden="true"
      className={`relative flex w-full overflow-hidden border p-1.5 ${compact ? 'h-16' : 'h-24 p-2'} ${palette.canvas} ${palette.border} ${palette.radius} ${palette.canvasExtra ?? ''}`}
    >
      <div
        className={`mr-1.5 flex shrink-0 flex-col gap-1 border p-1 ${compact ? 'w-6' : 'mr-2 w-9 gap-1.5 p-1.5'} ${palette.sidebar} ${palette.border} ${palette.radius} ${palette.cardExtra ?? ''}`}
      >
        <span className={`h-1.5 w-3.5 ${palette.accent} ${palette.radius}`} />
        <span className={`h-1 w-full opacity-70 ${palette.muted}`} />
        <span className={`h-1 w-4/5 opacity-55 ${palette.muted}`} />
      </div>

      <div className="flex flex-1 flex-col gap-1.5">
        <div
          className={`flex items-center justify-between border px-1.5 py-1 ${palette.card} ${palette.border} ${palette.radius} ${palette.cardExtra ?? ''}`}
        >
          <span className={`h-1.5 w-10 ${palette.ink}`} />
          <span className={`h-1.5 w-5 ${palette.accent} ${palette.radius}`} />
        </div>
        <div className="grid flex-1 grid-cols-2 gap-1">
          <div
            className={`flex flex-col justify-between border p-1 ${palette.card} ${palette.border} ${palette.radius} ${palette.cardExtra ?? ''}`}
          >
            <span className={`h-1.5 w-3/4 ${palette.ink}`} />
            <span className={`block h-1 w-full ${palette.muted}`} />
          </div>
          <div
            className={`flex flex-col justify-between border p-1 ${palette.card} ${palette.border} ${palette.radius} ${palette.cardExtra ?? ''}`}
          >
            <span className={`h-1.5 w-1/2 ${palette.accent}`} />
            <span className={`block h-1 w-4/5 ${palette.muted}`} />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Unified all-in-one Appearance & Customizations Studio.
 * - When `embedded` is false (default, used in Settings): shows Light/Dark toggle,
 *   live profile preview, Custom App Themes grid, AND inline Avatar Frame,
 *   Bio Font, and Profile Animation pickers synced globally to the server.
 * - When `embedded` is true (used inside EditProfileView → Customize): renders
 *   the Light/Dark toggle + Custom App Themes grid seamlessly above the form's pickers.
 */
export function ThemeStudioSection({
  embedded = false,
  onPackSelected,
}: {
  embedded?: boolean;
  onPackSelected?: (pack: {
    frameId?: ProfileFrameId;
    bioStyleId?: BioStyleId;
    animationId?: ProfileAnimationId;
  }) => void;
}) {
  const { profile } = useAuth();
  const {
    resolvedTheme,
    appTheme,
    setAppTheme,
    isOwner,
    grantedThemes,
    themeVisibility,
    canUseTheme,
    myCosmetics,
    saveUserCosmetics,
  } = useTheme();

  const [savingCosmetic, setSavingCosmetic] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rawFrame: ProfileFrameId =
    myCosmetics?.avatarFrame ?? profile?.avatarFrame ?? 'none';
  const rawBioStyle: BioStyleId =
    myCosmetics?.bioStyle ?? profile?.bioStyle ?? 'clean';
  const rawAnimation: ProfileAnimationId =
    myCosmetics?.profileAnimation ?? 'none';

  const frameReq = getRequiredThemeForFrame(rawFrame);
  const bioReq = getRequiredThemeForBioStyle(rawBioStyle);
  const animReq = getRequiredThemeForAnimation(rawAnimation);

  const currentFrame: ProfileFrameId =
    frameReq && !canUseTheme(frameReq) ? 'none' : rawFrame;
  const currentBioStyle: BioStyleId =
    bioReq && !canUseTheme(bioReq) ? 'clean' : rawBioStyle;
  const currentAnimation: ProfileAnimationId =
    animReq && !canUseTheme(animReq) ? 'none' : rawAnimation;

  // Filter themes: owner sees all 10; non-owners see public + granted + mystery teasers (Sketch)
  const visibleThemes = APP_THEMES.filter((item) => {
    if (isOwner) return true;
    if (canUseTheme(item.id)) return true;
    return Boolean(item.showMysteryTeaserWhenLocked);
  });

  const visibleFrames = PROFILE_FRAMES.filter((f) => {
    if (!f.requiredTheme || isOwner) return true;
    if (canUseTheme(f.requiredTheme)) return true;
    return Boolean(f.showMysteryTeaserWhenLocked);
  });

  const visibleBioStyles = BIO_STYLES.filter((b) => {
    if (!b.requiredTheme || isOwner) return true;
    if (canUseTheme(b.requiredTheme)) return true;
    return Boolean(b.showMysteryTeaserWhenLocked);
  });

  const visibleAnimations = PROFILE_ANIMATIONS.filter((a) => {
    if (!a.requiredTheme || isOwner) return true;
    if (canUseTheme(a.requiredTheme)) return true;
    return Boolean(a.showMysteryTeaserWhenLocked);
  });

  const activeThemeDef = getAppThemeDefinition(appTheme);
  const activePack = activeThemeDef.pack;

  const commitCosmeticPatch = async (
    patch: {
      avatarFrame?: ProfileFrameId;
      bioStyle?: BioStyleId;
      profileAnimation?: ProfileAnimationId;
    },
    successText: string,
  ) => {
    setError(null);
    setFeedback(null);
    setSavingCosmetic(true);
    try {
      const nextFrame = patch.avatarFrame ?? currentFrame;
      const nextBio = patch.bioStyle ?? currentBioStyle;
      const nextAnim = patch.profileAnimation ?? currentAnimation;

      const safeFrameReq = getRequiredThemeForFrame(nextFrame);
      const safeBioReq = getRequiredThemeForBioStyle(nextBio);
      const safeAnimReq = getRequiredThemeForAnimation(nextAnim);

      await saveUserCosmetics({
        username: profile?.username,
        avatarFrame: safeFrameReq && !canUseTheme(safeFrameReq) ? 'none' : nextFrame,
        bioStyle: safeBioReq && !canUseTheme(safeBioReq) ? 'clean' : nextBio,
        profileAnimation: safeAnimReq && !canUseTheme(safeAnimReq) ? 'none' : nextAnim,
      });
      setFeedback(successText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update customization.');
    } finally {
      setSavingCosmetic(false);
    }
  };

  const handleEquipFullPack = async (themeId: AppThemeId) => {
    const def = getAppThemeDefinition(themeId);
    if (!canUseTheme(themeId)) return;
    setAppTheme(themeId);
    if (!def.pack) return;
    const frameId = (def.pack.frameId as ProfileFrameId | undefined) ?? currentFrame;
    const bioStyleId = (def.pack.bioStyleId as BioStyleId | undefined) ?? currentBioStyle;
    const animationId = def.pack.animationId ?? currentAnimation;

    if (onPackSelected) {
      onPackSelected({ frameId, bioStyleId, animationId });
    }
    await commitCosmeticPatch(
      { avatarFrame: frameId, bioStyle: bioStyleId, profileAnimation: animationId },
      `Equipped the full ${def.name} pack across your profile and avatars.`,
    );
  };

  const previewBio = getBioStyle(currentBioStyle);

  const themeGrid = (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Color mode &amp; app theme
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Reskins your dashboard, profiles, and study rooms while keeping the homepage unchanged.
          </p>
        </div>
        <ThemeToggle variant="segmented" className="self-start sm:self-auto" />
      </div>

      {activePack && canUseTheme(appTheme) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
          <span className="text-slate-600 dark:text-slate-300">
            <strong className="font-semibold text-slate-900 dark:text-slate-100">
              {activeThemeDef.name}
            </strong>{' '}
            includes a matching animated frame, font, and banner animation.
          </span>
          <button
            type="button"
            disabled={savingCosmetic}
            onClick={() => void handleEquipFullPack(appTheme)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700 disabled:opacity-60"
          >
            {savingCosmetic ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Equip full {activeThemeDef.name} pack
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visibleThemes.map((item) => {
          const isUnlocked = canUseTheme(item.id);
          const isLocked = !isUnlocked;
          const isActive = isUnlocked && appTheme === item.id;
          const vis = themeVisibility[item.id] ?? item.defaultVisibility;
          const isGranted = !isOwner && vis === 'private' && grantedThemes.includes(item.id);

          return (
            <button
              key={item.id}
              type="button"
              disabled={isLocked}
              aria-disabled={isLocked}
              aria-pressed={isActive}
              aria-label={isLocked ? 'Locked mystery theme' : `Select ${item.name} theme`}
              onClick={() => {
                if (!isLocked) {
                  setError(null);
                  setAppTheme(item.id);
                }
              }}
              className={`group relative flex flex-col overflow-hidden rounded-xl border p-3 text-left transition-all ${
                isLocked
                  ? 'cursor-not-allowed border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40'
                  : isActive
                    ? 'border-cobalt-600 bg-cobalt-50/50 ring-1 ring-cobalt-600/20 dark:border-cobalt-400 dark:bg-cobalt-950/30 dark:ring-cobalt-400/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700 dark:hover:bg-slate-900'
              }`}
            >
              <div className={isLocked ? 'pointer-events-none select-none blur-[4px]' : ''}>
                <MiniThemePreview themeId={item.id} mode={resolvedTheme} compact={embedded} />

                <div className="mt-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-semibold text-slate-950 dark:text-slate-50 ${
                        item.id === 'sketch'
                          ? 'font-sketch-display text-base leading-tight'
                          : item.id === 'noir'
                            ? 'font-noir-display'
                            : ''
                      }`}
                    >
                      {isLocked ? '[???]' : item.name}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                      {isLocked ? 'Restricted appearance' : item.tagline}
                    </p>
                  </div>

                  {isActive && (
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cobalt-600 text-white dark:bg-cobalt-500">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>

                <p className="mt-2 border-t border-slate-100 pt-1.5 text-[11px] text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
                  {isLocked ? (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Lock className="h-3 w-3" /> [???]
                    </span>
                  ) : (
                    <>
                      {item.fontLabel}
                      {isOwner
                        ? vis === 'public'
                          ? ' · Public'
                          : ' · Private (only you)'
                        : isGranted
                          ? ' · Granted access'
                          : ''}
                    </>
                  )}
                </p>
              </div>

              {isLocked && <LockedMysteryOverlay />}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (embedded) {
    return (
      <div className="space-y-4 border-b border-slate-100 pb-6 dark:border-slate-800/80">
        {themeGrid}
        {feedback && (
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {feedback}
          </p>
        )}
        {error && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800/80">
        <div>
          <div className="flex items-center gap-2.5">
            <Palette className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
            <h2 className="font-display text-base font-semibold text-slate-950 dark:text-slate-50">
              Appearance &amp; customizations
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Everything in one place — app theme, animated avatar frame, bio typography, and live
            profile banner animation. Updates sync across your icons and are visible to other users.
          </p>
        </div>
        {savingCosmetic && (
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Saving...
          </span>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          {feedback}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Live Preview Strip */}
      {profile && (
        <div className="mt-5 overflow-hidden rounded-xl border border-slate-200/90 dark:border-slate-800">
          <div className="relative">
            <ProfileBanner
              bannerUrl={profile.bannerUrl}
              bannerTransform={profile.bannerTransform}
              accentColor={profile.accentColor}
              heightClass="h-28 sm:h-36"
              roundedClass=""
            />
            {currentAnimation !== 'none' && (
              <ProfileBannerAnimation animation={currentAnimation} />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3.5 bg-white px-4 py-3 dark:bg-[#0D1321]">
            <div className="-mt-10 rounded-full bg-white p-1 shadow-xs dark:bg-[#0D1321]">
              <StudentAvatar
                username={profile.username}
                color={profile.avatarColor}
                preset={profile.avatarPreset}
                imageUrl={profile.avatarUrl}
                imageTransform={profile.avatarTransform}
                frame={currentFrame}
                disableAutoCosmetics
                accentColor={profile.accentColor}
                size="lg"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-sm font-bold text-slate-950 dark:text-slate-50">
                {profile.displayName || `@${profile.username}`}
              </p>
              <div className={previewBio.wrapperClass ? `mt-1 ${previewBio.wrapperClass}` : 'mt-0.5'}>
                <p className={`truncate ${previewBio.textClass}`}>
                  {profile.bio || 'Preview how your bio font, frame, and animation appear to everyone.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="mt-6 space-y-7">
        {/* 1. Color mode + App themes */}
        {themeGrid}

        {/* 2. Avatar Frames */}
        <div className="border-t border-slate-100 pt-6 dark:border-slate-800/80">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Avatar frame</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Shows on your profile, navbar icon, posts, and comments for everyone.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {visibleFrames.map((frame) => {
              const isLocked = Boolean(frame.requiredTheme && !canUseTheme(frame.requiredTheme));
              const active = !isLocked && currentFrame === frame.id;
              return (
                <button
                  key={frame.id}
                  type="button"
                  disabled={isLocked || savingCosmetic}
                  aria-disabled={isLocked}
                  aria-pressed={active}
                  onClick={() => {
                    if (!isLocked) {
                      void commitCosmeticPatch(
                        { avatarFrame: frame.id },
                        `Avatar frame set to ${frame.label}.`,
                      );
                    }
                  }}
                  className={`relative flex flex-col items-center gap-2 overflow-hidden rounded-xl border p-3 text-center transition-colors ${
                    isLocked
                      ? 'cursor-not-allowed border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40'
                      : active
                        ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-400 dark:bg-cobalt-950/30'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <div
                    className={`flex flex-col items-center gap-2 ${
                      isLocked ? 'pointer-events-none select-none blur-[3px]' : ''
                    }`}
                  >
                    <StudentAvatar
                      username={profile?.username ?? 'student'}
                      color={profile?.avatarColor ?? 'cobalt'}
                      preset={profile?.avatarPreset ?? 'initials'}
                      imageUrl={profile?.avatarUrl}
                      imageTransform={profile?.avatarTransform}
                      frame={frame.id}
                      disableAutoCosmetics
                      accentColor={profile?.accentColor ?? 'cobalt'}
                      size="md"
                    />
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {isLocked ? '[???]' : frame.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isLocked ? 'Restricted frame' : frame.description}
                      </p>
                    </div>
                  </div>
                  {isLocked && <LockedMysteryOverlay compact />}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Bio Typography Font */}
        <div className="border-t border-slate-100 pt-6 dark:border-slate-800/80">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Bio typography style
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleBioStyles.map((styleOpt) => {
              const isLocked = Boolean(
                styleOpt.requiredTheme && !canUseTheme(styleOpt.requiredTheme),
              );
              const active = !isLocked && currentBioStyle === styleOpt.id;
              return (
                <button
                  key={styleOpt.id}
                  type="button"
                  disabled={isLocked || savingCosmetic}
                  aria-disabled={isLocked}
                  aria-pressed={active}
                  onClick={() => {
                    if (!isLocked) {
                      void commitCosmeticPatch(
                        { bioStyle: styleOpt.id },
                        `Bio font set to ${styleOpt.label}.`,
                      );
                    }
                  }}
                  className={`relative flex flex-col items-start overflow-hidden rounded-xl border p-3 text-left transition-colors ${
                    isLocked
                      ? 'cursor-not-allowed border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40'
                      : active
                        ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-400 dark:bg-cobalt-950/30'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <div className={isLocked ? 'pointer-events-none select-none blur-[3px]' : ''}>
                    <span
                      className={`block text-xs font-semibold text-slate-900 dark:text-slate-100 ${
                        !isLocked && styleOpt.id === 'sketch'
                          ? 'font-sketch-display text-base leading-tight'
                          : !isLocked && styleOpt.id === 'noir'
                            ? 'font-noir-display text-sm'
                            : !isLocked && styleOpt.id === 'terminal'
                              ? 'font-mono text-amber-700 dark:text-amber-300'
                              : ''
                      }`}
                    >
                      {isLocked ? '[???]' : styleOpt.label}
                    </span>
                    <span
                      className={`mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400 ${
                        !isLocked && styleOpt.id === 'sketch' ? 'font-sketch-body text-xs' : ''
                      }`}
                    >
                      {isLocked ? 'Restricted font' : styleOpt.description}
                    </span>
                  </div>
                  {isLocked && <LockedMysteryOverlay compact />}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Profile Banner Animations */}
        <div className="border-t border-slate-100 pt-6 dark:border-slate-800/80">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Profile banner animation
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Live animated scene overlaid across your profile header for you and visitors.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleAnimations.map((animOpt) => {
              const isLocked = Boolean(
                animOpt.requiredTheme && !canUseTheme(animOpt.requiredTheme),
              );
              const active = !isLocked && currentAnimation === animOpt.id;
              const previewBg =
                animOpt.id === 'aurora'
                  ? 'from-[#061821] via-[#0b2938] to-[#1e1b4b]'
                  : animOpt.id === 'kyoto'
                    ? 'from-[#7f1d1d] via-[#9a3412] to-[#451a03]'
                    : animOpt.id === 'terminal'
                      ? 'from-[#14120d] via-[#271e0c] to-[#0b0a08]'
                      : animOpt.id === 'noir'
                        ? 'from-neutral-900 via-neutral-800 to-black'
                        : animOpt.id === 'oceanic'
                          ? 'from-[#0c4a6e] via-[#0f766e] to-[#042f2e]'
                          : 'from-cobalt-600 via-blue-700 to-indigo-800';

              return (
                <button
                  key={animOpt.id}
                  type="button"
                  disabled={isLocked || savingCosmetic}
                  aria-disabled={isLocked}
                  aria-pressed={active}
                  onClick={() => {
                    if (!isLocked) {
                      void commitCosmeticPatch(
                        { profileAnimation: animOpt.id },
                        `Profile animation set to ${animOpt.label}.`,
                      );
                    }
                  }}
                  className={`relative flex flex-col items-start overflow-hidden rounded-xl border p-3 text-left transition-colors ${
                    isLocked
                      ? 'cursor-not-allowed border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40'
                      : active
                        ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-400 dark:bg-cobalt-950/30'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <div
                    className={`w-full ${
                      isLocked ? 'pointer-events-none select-none blur-[3px]' : ''
                    }`}
                  >
                    <div
                      className={`relative mb-2.5 h-16 w-full overflow-hidden rounded-lg border border-slate-200/70 bg-gradient-to-r dark:border-slate-700 ${previewBg}`}
                    >
                      {animOpt.id !== 'none' && (
                        <ProfileBannerAnimation animation={animOpt.id} compact />
                      )}
                    </div>
                    <span
                      className={`block text-xs font-semibold text-slate-900 dark:text-slate-100 ${
                        !isLocked && animOpt.id === 'sketch'
                          ? 'font-sketch-display text-base leading-tight'
                          : ''
                      }`}
                    >
                      {isLocked ? '[???]' : animOpt.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                      {isLocked ? 'Restricted animation' : animOpt.description}
                    </span>
                  </div>
                  {isLocked && <LockedMysteryOverlay compact />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
