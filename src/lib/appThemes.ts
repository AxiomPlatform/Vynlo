// Custom app theme catalog, profile animation catalog, and owner/mod access helpers.
// Themes transform the authenticated app (dashboard, profiles, study rooms,
// settings, moderator console) while leaving the public homepage (/) untouched.

export type AppThemeId =
  | 'default'
  | 'editorial'
  | 'botanical'
  | 'blueprint'
  | 'sketch'
  | 'aurora'
  | 'terracotta'
  | 'synthwave'
  | 'noir'
  | 'oceanic';

export type ProfileAnimationId =
  | 'none'
  | 'sketch'
  | 'aurora'
  | 'kyoto'
  | 'terminal'
  | 'noir'
  | 'oceanic';

export type ThemeVisibility = 'public' | 'private';

export const SKETCH_OWNER_EMAIL = 'abdirahmanxprog@gmail.com';

export function isThemeOwner(
  email: string | null | undefined,
  emailVerified?: boolean,
): boolean {
  if (!email) return false;
  if (emailVerified === false) return false;
  return email.trim().toLowerCase() === SKETCH_OWNER_EMAIL;
}

/** Backwards-compatible helper for Sketch owner check */
export function hasSketchAccess(
  email: string | null | undefined,
  emailVerified?: boolean,
): boolean {
  return isThemeOwner(email, emailVerified);
}

export type AppThemeDefinition = {
  id: AppThemeId;
  name: string;
  tagline: string;
  fontLabel: string;
  surfaceLabel: string;
  /** Default visibility before any moderator override */
  defaultVisibility: ThemeVisibility;
  /**
   * When true and locked for a non-owner, display a blurred [???] lock teaser card
   * instead of completely hiding the theme from the list.
   */
  showMysteryTeaserWhenLocked?: boolean;
  /** Optional bundled cosmetics when equipping the full theme pack */
  pack?: {
    frameId?: string;
    bioStyleId?: string;
    animationId?: ProfileAnimationId;
  };
  /** Legacy flag kept for convenience checks */
  exclusiveOwnerOnly?: boolean;
};

export const APP_THEMES: AppThemeDefinition[] = [
  {
    id: 'default',
    name: 'Vynlo Classic',
    tagline: 'Clean cobalt workspace with crisp slate hairlines.',
    fontLabel: 'Plus Jakarta + DM Sans',
    surfaceLabel: 'Rounded flat cards',
    defaultVisibility: 'public',
  },
  {
    id: 'editorial',
    name: 'Oxford Paper',
    tagline: 'Warm archival stationery with scholarly serif headings.',
    fontLabel: 'Fraunces + DM Sans',
    surfaceLabel: 'Warm linen · crisp borders',
    defaultVisibility: 'public',
  },
  {
    id: 'botanical',
    name: 'Conservatory',
    tagline: 'Quiet sage canvas inspired by campus libraries and glasshouses.',
    fontLabel: 'Plus Jakarta + DM Sans',
    surfaceLabel: 'Soft pine · calm contrast',
    defaultVisibility: 'public',
  },
  {
    id: 'blueprint',
    name: 'Drafting Grid',
    tagline: 'Precision architectural grid with technical monospace headers.',
    fontLabel: 'JetBrains Mono + DM Sans',
    surfaceLabel: '24px grid · squared corners',
    defaultVisibility: 'public',
  },
  {
    id: 'sketch',
    name: 'Sketch',
    tagline: 'Hand-drawn notebook ink borders, offset pencil shadows, and custom lettering.',
    fontLabel: 'Caveat + Patrick Hand',
    surfaceLabel: 'Ink strokes · graph paper',
    defaultVisibility: 'private',
    showMysteryTeaserWhenLocked: true,
    exclusiveOwnerOnly: true,
    pack: {
      frameId: 'sketch',
      bioStyleId: 'sketch',
      animationId: 'sketch',
    },
  },
  {
    id: 'aurora',
    name: 'Aurora Observatory',
    tagline: 'Nordic twilight frosted surfaces with glacial emerald and indigo glow.',
    fontLabel: 'Plus Jakarta + DM Sans',
    surfaceLabel: 'Twilight glass · orbital rings',
    defaultVisibility: 'private',
    exclusiveOwnerOnly: true,
    pack: {
      frameId: 'aurora',
      bioStyleId: 'clean',
      animationId: 'aurora',
    },
  },
  {
    id: 'terracotta',
    name: 'Kyoto Studio',
    tagline: 'Sun-baked washi paper grain with vermilion ink seals and warm serif headings.',
    fontLabel: 'Fraunces + DM Sans',
    surfaceLabel: 'Washi texture · soft stone',
    defaultVisibility: 'private',
    exclusiveOwnerOnly: true,
    pack: {
      frameId: 'kyoto',
      bioStyleId: 'editorial',
      animationId: 'kyoto',
    },
  },
  {
    id: 'synthwave',
    name: 'Retro Terminal',
    tagline: 'Amber-phosphor workstation on smoked graphite with fine CRT scanlines.',
    fontLabel: 'JetBrains Mono + DM Sans',
    surfaceLabel: 'CRT scanlines · crisp bevels',
    defaultVisibility: 'private',
    exclusiveOwnerOnly: true,
    pack: {
      frameId: 'terminal',
      bioStyleId: 'terminal',
      animationId: 'terminal',
    },
  },
  {
    id: 'noir',
    name: 'Monochrome Noir',
    tagline: 'High-contrast gallery typography with hairline silver rules and sharp edges.',
    fontLabel: 'Playfair Display + DM Sans',
    surfaceLabel: 'Gallery ink · hairline rules',
    defaultVisibility: 'private',
    exclusiveOwnerOnly: true,
    pack: {
      frameId: 'noir',
      bioStyleId: 'noir',
      animationId: 'noir',
    },
  },
  {
    id: 'oceanic',
    name: 'Deep Pelagic',
    tagline: 'Calm bioluminescent marine teal and sea-glass surfaces with fluid waves.',
    fontLabel: 'Plus Jakarta + DM Sans',
    surfaceLabel: 'Sea-glass · calm depth',
    defaultVisibility: 'private',
    exclusiveOwnerOnly: true,
    pack: {
      frameId: 'oceanic',
      bioStyleId: 'clean',
      animationId: 'oceanic',
    },
  },
];

export const DEFAULT_THEME_VISIBILITY: Record<AppThemeId, ThemeVisibility> = {
  default: 'public',
  editorial: 'public',
  botanical: 'public',
  blueprint: 'public',
  sketch: 'private',
  aurora: 'private',
  terracotta: 'private',
  synthwave: 'private',
  noir: 'private',
  oceanic: 'private',
};

export const ALL_APP_THEME_IDS: AppThemeId[] = APP_THEMES.map((t) => t.id);

export type ProfileAnimationOption = {
  id: ProfileAnimationId;
  label: string;
  description: string;
  /** If set, user must have access to this theme to equip the animation */
  requiredTheme?: AppThemeId;
  showMysteryTeaserWhenLocked?: boolean;
  exclusiveOwnerOnly?: boolean;
};

export const PROFILE_ANIMATIONS: ProfileAnimationOption[] = [
  {
    id: 'none',
    label: 'None',
    description: 'Clean static profile header',
  },
  {
    id: 'sketch',
    label: 'Sketchbook',
    description: 'Live drawing pencil nib, flying paper glider, and popping ink stars',
    requiredTheme: 'sketch',
    showMysteryTeaserWhenLocked: true,
    exclusiveOwnerOnly: true,
  },
  {
    id: 'aurora',
    label: 'Northern Lights',
    description: 'Flowing aurora ribbons, twinkling stars, and a shooting star streak',
    requiredTheme: 'aurora',
    exclusiveOwnerOnly: true,
  },
  {
    id: 'kyoto',
    label: 'Ink Blossoms',
    description: 'Drifting sakura petals with a warm gliding diagonal sunbeam',
    requiredTheme: 'terracotta',
    exclusiveOwnerOnly: true,
  },
  {
    id: 'terminal',
    label: 'Oscilloscope',
    description: 'Live phosphor waveform, radar sweep beam, and CRT scanline',
    requiredTheme: 'synthwave',
    exclusiveOwnerOnly: true,
  },
  {
    id: 'noir',
    label: 'Cinema Spotlight',
    description: 'Dual sweeping gallery spotlights with rising dust motes',
    requiredTheme: 'noir',
    exclusiveOwnerOnly: true,
  },
  {
    id: 'oceanic',
    label: 'Pelagic Waves',
    description: 'Layered parallax ocean crests with rising bioluminescent bubbles',
    requiredTheme: 'oceanic',
    exclusiveOwnerOnly: true,
  },
];

export const ALL_PROFILE_ANIMATION_IDS: ProfileAnimationId[] = PROFILE_ANIMATIONS.map((a) => a.id);

export function isValidAppThemeId(raw: unknown): raw is AppThemeId {
  return typeof raw === 'string' && (ALL_APP_THEME_IDS as string[]).includes(raw);
}

export function isValidProfileAnimationId(raw: unknown): raw is ProfileAnimationId {
  return typeof raw === 'string' && (ALL_PROFILE_ANIMATION_IDS as string[]).includes(raw);
}

export function getAppThemeDefinition(id: AppThemeId): AppThemeDefinition {
  return APP_THEMES.find((t) => t.id === id) ?? APP_THEMES[0];
}

export function getRequiredThemeForAnimation(id: ProfileAnimationId): AppThemeId | null {
  const found = PROFILE_ANIMATIONS.find((a) => a.id === id);
  return found?.requiredTheme ?? null;
}
