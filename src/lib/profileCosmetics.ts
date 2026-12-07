import type { AvatarColorId } from './validation.ts';
import type { AppThemeId } from './appThemes.ts';

/**
 * Extensible cosmetic catalog schema.
 * Currently only 'free' items are implemented and displayed.
 * The `tier`, `coinCost`, and `supportsAnimation` fields prepare the data model
 * for future Vynlo coins and optional subscriber cosmetics without rebuilding profiles.
 */
export type CosmeticTier = 'free' | 'coins' | 'subscription';

export type ProfileFrameId =
  | 'none'
  | 'classic'
  | 'double'
  | 'halo'
  | 'dashed'
  | 'badge'
  | 'sketch'
  | 'aurora'
  | 'kyoto'
  | 'terminal'
  | 'noir'
  | 'oceanic';

export type BioStyleId =
  | 'clean'
  | 'editorial'
  | 'quote'
  | 'mono'
  | 'sketch'
  | 'noir'
  | 'terminal';

export type ProfileLayoutId = 'standard';

export type ProfileAccentOption = {
  id: AvatarColorId;
  label: string;
  tier: CosmeticTier;
  swatchClass: string;
  bannerGradient: string;
  bannerPatternColor: string;
  textClass: string;
  borderClass: string;
  softBgClass: string;
  tabIndicatorClass: string;
  buttonClass: string;
  ringClass: string;
};

export const PROFILE_ACCENTS: ProfileAccentOption[] = [
  {
    id: 'cobalt',
    label: 'Cobalt',
    tier: 'free',
    swatchClass: 'bg-cobalt-600',
    bannerGradient: 'from-cobalt-600 via-blue-600 to-indigo-700',
    bannerPatternColor: 'rgba(255,255,255,0.12)',
    textClass: 'text-cobalt-700 dark:text-cobalt-400',
    borderClass: 'border-cobalt-300 dark:border-cobalt-500/40',
    softBgClass: 'bg-cobalt-50/80 dark:bg-cobalt-600/15',
    tabIndicatorClass: 'border-cobalt-600 text-cobalt-700 dark:border-cobalt-400 dark:text-cobalt-300',
    buttonClass: 'bg-cobalt-600 hover:bg-cobalt-700 text-white',
    ringClass: 'ring-cobalt-600 dark:ring-cobalt-400',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    tier: 'free',
    swatchClass: 'bg-indigo-600',
    bannerGradient: 'from-indigo-600 via-indigo-700 to-slate-900',
    bannerPatternColor: 'rgba(255,255,255,0.12)',
    textClass: 'text-indigo-700 dark:text-indigo-400',
    borderClass: 'border-indigo-300 dark:border-indigo-500/40',
    softBgClass: 'bg-indigo-50/80 dark:bg-indigo-600/15',
    tabIndicatorClass: 'border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300',
    buttonClass: 'bg-indigo-600 hover:bg-indigo-700 text-white',
    ringClass: 'ring-indigo-600 dark:ring-indigo-400',
  },
  {
    id: 'sky',
    label: 'Sky',
    tier: 'free',
    swatchClass: 'bg-sky-600',
    bannerGradient: 'from-sky-500 via-sky-600 to-cobalt-700',
    bannerPatternColor: 'rgba(255,255,255,0.14)',
    textClass: 'text-sky-700 dark:text-sky-400',
    borderClass: 'border-sky-300 dark:border-sky-500/40',
    softBgClass: 'bg-sky-50/80 dark:bg-sky-600/15',
    tabIndicatorClass: 'border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300',
    buttonClass: 'bg-sky-600 hover:bg-sky-700 text-white',
    ringClass: 'ring-sky-500 dark:ring-sky-400',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    tier: 'free',
    swatchClass: 'bg-emerald-600',
    bannerGradient: 'from-emerald-600 via-teal-600 to-slate-800',
    bannerPatternColor: 'rgba(255,255,255,0.12)',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    borderClass: 'border-emerald-300 dark:border-emerald-500/40',
    softBgClass: 'bg-emerald-50/80 dark:bg-emerald-600/15',
    tabIndicatorClass: 'border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    ringClass: 'ring-emerald-600 dark:ring-emerald-400',
  },
  {
    id: 'amber',
    label: 'Amber',
    tier: 'free',
    swatchClass: 'bg-amber-600',
    bannerGradient: 'from-amber-500 via-orange-600 to-slate-800',
    bannerPatternColor: 'rgba(255,255,255,0.14)',
    textClass: 'text-amber-700 dark:text-amber-400',
    borderClass: 'border-amber-300 dark:border-amber-500/40',
    softBgClass: 'bg-amber-50/80 dark:bg-amber-600/15',
    tabIndicatorClass: 'border-amber-600 text-amber-700 dark:border-amber-400 dark:text-amber-300',
    buttonClass: 'bg-amber-600 hover:bg-amber-700 text-white',
    ringClass: 'ring-amber-500 dark:ring-amber-400',
  },
  {
    id: 'rose',
    label: 'Rose',
    tier: 'free',
    swatchClass: 'bg-rose-600',
    bannerGradient: 'from-rose-500 via-rose-600 to-slate-900',
    bannerPatternColor: 'rgba(255,255,255,0.12)',
    textClass: 'text-rose-700 dark:text-rose-400',
    borderClass: 'border-rose-300 dark:border-rose-500/40',
    softBgClass: 'bg-rose-50/80 dark:bg-rose-600/15',
    tabIndicatorClass: 'border-rose-600 text-rose-700 dark:border-rose-400 dark:text-rose-300',
    buttonClass: 'bg-rose-600 hover:bg-rose-700 text-white',
    ringClass: 'ring-rose-500 dark:ring-rose-400',
  },
  {
    id: 'violet',
    label: 'Violet',
    tier: 'free',
    swatchClass: 'bg-violet-600',
    bannerGradient: 'from-violet-600 via-indigo-700 to-slate-900',
    bannerPatternColor: 'rgba(255,255,255,0.12)',
    textClass: 'text-violet-700 dark:text-violet-400',
    borderClass: 'border-violet-300 dark:border-violet-500/40',
    softBgClass: 'bg-violet-50/80 dark:bg-violet-600/15',
    tabIndicatorClass: 'border-violet-600 text-violet-700 dark:border-violet-400 dark:text-violet-300',
    buttonClass: 'bg-violet-600 hover:bg-violet-700 text-white',
    ringClass: 'ring-violet-600 dark:ring-violet-400',
  },
  {
    id: 'slate',
    label: 'Slate',
    tier: 'free',
    swatchClass: 'bg-slate-800',
    bannerGradient: 'from-slate-700 via-slate-800 to-slate-950',
    bannerPatternColor: 'rgba(255,255,255,0.1)',
    textClass: 'text-slate-800 dark:text-slate-200',
    borderClass: 'border-slate-300 dark:border-slate-600',
    softBgClass: 'bg-slate-100/90 dark:bg-slate-800/80',
    tabIndicatorClass: 'border-slate-900 text-slate-950 dark:border-slate-200 dark:text-slate-50',
    buttonClass: 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white',
    ringClass: 'ring-slate-700 dark:ring-slate-300',
  },
];

export function getProfileAccent(colorId?: AvatarColorId | string): ProfileAccentOption {
  return PROFILE_ACCENTS.find((c) => c.id === colorId) ?? PROFILE_ACCENTS[0];
}

export type ProfileFrameOption = {
  id: ProfileFrameId;
  label: string;
  description: string;
  tier: CosmeticTier;
  supportsAnimation?: boolean;
  /** If set, stored via server cosmetics API and requires access to this theme */
  requiredTheme?: AppThemeId;
  showMysteryTeaserWhenLocked?: boolean;
  exclusiveOwnerOnly?: boolean;
};

export const PROFILE_FRAMES: ProfileFrameOption[] = [
  {
    id: 'none',
    label: 'None',
    description: 'Clean avatar border',
    tier: 'free',
  },
  {
    id: 'classic',
    label: 'Classic ring',
    description: 'Crisp accent outline',
    tier: 'free',
  },
  {
    id: 'double',
    label: 'Double halo',
    description: 'Layered twin ring',
    tier: 'free',
  },
  {
    id: 'halo',
    label: 'Soft glow',
    description: 'Subtle tonal outer ring',
    tier: 'free',
  },
  {
    id: 'dashed',
    label: 'Notebook orbit',
    description: 'Dashed geometric ring',
    tier: 'free',
  },
  {
    id: 'badge',
    label: 'Scholar crest',
    description: 'Contrast ring with corner dot',
    tier: 'free',
  },
  {
    id: 'sketch',
    label: 'Sketch',
    description: 'Hand-drawn pencil loop with orbiting spark',
    tier: 'free',
    supportsAnimation: true,
    requiredTheme: 'sketch',
    showMysteryTeaserWhenLocked: true,
    exclusiveOwnerOnly: true,
  },
  {
    id: 'aurora',
    label: 'Aurora Halo',
    description: 'Rotating Nordic emerald & indigo light ring',
    tier: 'free',
    supportsAnimation: true,
    requiredTheme: 'aurora',
    exclusiveOwnerOnly: true,
  },
  {
    id: 'kyoto',
    label: 'Kintsugi Gold',
    description: 'Warm lacquer ring with orbiting blossom',
    tier: 'free',
    supportsAnimation: true,
    requiredTheme: 'terracotta',
    exclusiveOwnerOnly: true,
  },
  {
    id: 'terminal',
    label: 'Radar Sweep',
    description: 'Amber phosphor scanner arc with tick marks',
    tier: 'free',
    supportsAnimation: true,
    requiredTheme: 'synthwave',
    exclusiveOwnerOnly: true,
  },
  {
    id: 'noir',
    label: 'Gallery Chrome',
    description: 'Spinning metallic sheen bevel frame',
    tier: 'free',
    supportsAnimation: true,
    requiredTheme: 'noir',
    exclusiveOwnerOnly: true,
  },
  {
    id: 'oceanic',
    label: 'Tidal Ripple',
    description: 'Expanding sea-glass wave rings',
    tier: 'free',
    supportsAnimation: true,
    requiredTheme: 'oceanic',
    exclusiveOwnerOnly: true,
  },
];

// Keep Firestore allowlist synced with currently deployed firestore.rules
export const ALLOWED_PROFILE_FRAMES: ProfileFrameId[] = PROFILE_FRAMES.filter(
  (f) => !f.requiredTheme,
).map((f) => f.id);

export const ALL_PROFILE_FRAME_IDS: ProfileFrameId[] = PROFILE_FRAMES.map((f) => f.id);

export function isValidProfileFrameId(raw: unknown): raw is ProfileFrameId {
  return typeof raw === 'string' && (ALL_PROFILE_FRAME_IDS as string[]).includes(raw);
}

export function getRequiredThemeForFrame(id: ProfileFrameId): AppThemeId | null {
  return PROFILE_FRAMES.find((f) => f.id === id)?.requiredTheme ?? null;
}

export type BioStyleOption = {
  id: BioStyleId;
  label: string;
  description: string;
  tier: CosmeticTier;
  textClass: string;
  wrapperClass: string;
  requiredTheme?: AppThemeId;
  showMysteryTeaserWhenLocked?: boolean;
  exclusiveOwnerOnly?: boolean;
};

export const BIO_STYLES: BioStyleOption[] = [
  {
    id: 'clean',
    label: 'Clean',
    description: 'Standard readable body text',
    tier: 'free',
    textClass: 'text-sm leading-relaxed text-slate-700 dark:text-slate-300',
    wrapperClass: '',
  },
  {
    id: 'editorial',
    label: 'Editorial',
    description: 'Refined serif-feel italic tone',
    tier: 'free',
    textClass: 'text-[15px] italic leading-relaxed text-slate-700 dark:text-slate-200',
    wrapperClass: '',
  },
  {
    id: 'quote',
    label: 'Pull quote',
    description: 'Subtle inset callout style',
    tier: 'free',
    textClass: 'text-sm leading-relaxed text-slate-700 dark:text-slate-200',
    wrapperClass: 'rounded-xl bg-slate-50/90 px-3.5 py-2.5 dark:bg-slate-900/70',
  },
  {
    id: 'mono',
    label: 'Notebook mono',
    description: 'Crisp monospace note style',
    tier: 'free',
    textClass: 'font-mono text-[13px] leading-relaxed text-slate-700 dark:text-slate-300',
    wrapperClass: '',
  },
  {
    id: 'sketch',
    label: 'Sketch',
    description: 'Hand-lettered notebook ink script',
    tier: 'free',
    textClass:
      'font-sketch-body text-[17px] leading-snug text-stone-900 dark:text-stone-100',
    wrapperClass:
      'border border-dashed border-stone-400/70 bg-amber-50/45 px-3.5 py-2 rounded-lg dark:border-stone-500/60 dark:bg-stone-800/40',
    requiredTheme: 'sketch',
    showMysteryTeaserWhenLocked: true,
    exclusiveOwnerOnly: true,
  },
  {
    id: 'noir',
    label: 'Gallery Serif',
    description: 'High-contrast Playfair editorial voice',
    tier: 'free',
    textClass:
      'font-noir-display italic text-[16px] leading-relaxed text-neutral-900 dark:text-neutral-100',
    wrapperClass:
      'border-y border-neutral-300/80 py-2 dark:border-neutral-700',
    requiredTheme: 'noir',
    exclusiveOwnerOnly: true,
  },
  {
    id: 'terminal',
    label: 'Phosphor Code',
    description: 'Amber-tinted retro terminal monospace',
    tier: 'free',
    textClass:
      'font-mono text-[13px] leading-relaxed text-amber-900 dark:text-amber-300',
    wrapperClass:
      'rounded-md border border-amber-500/35 bg-amber-950/5 px-3.5 py-2 dark:bg-amber-950/35',
    requiredTheme: 'synthwave',
    exclusiveOwnerOnly: true,
  },
];

// Keep Firestore allowlist synced with currently deployed firestore.rules
export const ALLOWED_BIO_STYLES: BioStyleId[] = BIO_STYLES.filter(
  (b) => !b.requiredTheme,
).map((b) => b.id);

export const ALL_BIO_STYLE_IDS: BioStyleId[] = BIO_STYLES.map((b) => b.id);

export function isValidBioStyleId(raw: unknown): raw is BioStyleId {
  return typeof raw === 'string' && (ALL_BIO_STYLE_IDS as string[]).includes(raw);
}

export function getRequiredThemeForBioStyle(id: BioStyleId): AppThemeId | null {
  return BIO_STYLES.find((b) => b.id === id)?.requiredTheme ?? null;
}

export function getBioStyle(id?: BioStyleId | string): BioStyleOption {
  return BIO_STYLES.find((b) => b.id === id) ?? BIO_STYLES[0];
}

// ---------------------------------------------------------------------------
// Earnable Achievements & Badges (separated into src/lib/badgeCatalog.ts)
// ---------------------------------------------------------------------------
export {
  ACHIEVEMENT_CATALOG,
  ALLOWED_ACHIEVEMENT_IDS,
  BADGE_CATEGORIES,
  BADGE_RARITY_ORDER,
  CATEGORY_PALETTES,
  evaluateAchievements,
  getAchievementById,
  RARITY_SPECS,
  resolveArtworkIdFromLegacyIcon,
  type AchievementDefinition,
  type AchievementIconId,
  type BadgeArtworkId,
  type BadgeCategory,
  type BadgeCheckResult,
  type BadgeRarity,
  type BadgeSilhouette,
  type BadgeState,
  type CategoryPalette,
  type EvaluatedAchievement,
  type ProfileActivityStats,
  type RaritySpec,
} from './badgeCatalog.ts';

/**
 * Future-ready customization config container.
 * Enables seamless expansion to coin-unlockable / subscriber themes & layouts later.
 */
export type ProfileCustomizationConfig = {
  accentColor: AvatarColorId;
  avatarFrame: ProfileFrameId;
  bioStyle: BioStyleId;
  featuredAchievementId: string;
  layout: ProfileLayoutId;
  themeId: 'default';
};
