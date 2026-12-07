import type { AppThemeId } from './appThemes.ts';

export const SHOWCASE_MAX_IMAGES = 6;
export const SHOWCASE_MAX_BADGES = 6;
export const SHOWCASE_MAX_THEMES = 6;
export const SHOWCASE_MAX_ACHIEVEMENTS = 6;
export const SHOWCASE_MAX_ALLOWED_USERS = 40;
export const SHOWCASE_HEADLINE_MAX = 80;
export const SHOWCASE_CAPTION_MAX = 120;

export type ShowcaseImageItem = {
  id: string;
  url: string;
  caption?: string;
  addedAt: string;
};

export type ShowcaseVisibilityMode = 'everyone' | 'selected' | 'private';

export type ShowcasePrivacyConfig = {
  mode: ShowcaseVisibilityMode;
  /** Used when mode === 'selected' */
  allowFollowers: boolean;
  /** Used when mode === 'selected' (shared a study group within the last 30 days) */
  allowRecentStudyGroups: boolean;
  /** Lowercase normalized usernames without leading @ (used when mode === 'selected') */
  allowedUsernames: string[];
};

export type UserShowcaseRecord = {
  uid: string;
  enabled: boolean;
  headline: string;
  showImages: boolean;
  images: ShowcaseImageItem[];
  showBadges: boolean;
  badgeIds: string[];
  showThemes: boolean;
  themeIds: AppThemeId[];
  showAchievements: boolean;
  achievementIds: string[];
  privacy: ShowcasePrivacyConfig;
  updatedAt: string;
};

export type ShowcaseViewerResponse =
  | {
      canView: true;
      isOwner: boolean;
      showcase: UserShowcaseRecord;
      unlockedThemes: AppThemeId[];
    }
  | {
      canView: false;
      isOwner: false;
      reason: 'private' | 'restricted';
      audienceSummary: string;
    };

export const DEFAULT_SHOWCASE_PRIVACY: ShowcasePrivacyConfig = {
  mode: 'everyone',
  allowFollowers: true,
  allowRecentStudyGroups: true,
  allowedUsernames: [],
};

export function createDefaultShowcase(uid: string): UserShowcaseRecord {
  return {
    uid,
    enabled: false,
    headline: '',
    showImages: true,
    images: [],
    showBadges: true,
    badgeIds: [],
    showThemes: true,
    themeIds: [],
    showAchievements: true,
    achievementIds: [],
    privacy: {
      ...DEFAULT_SHOWCASE_PRIVACY,
      allowedUsernames: [],
    },
    updatedAt: new Date(0).toISOString(),
  };
}

export function normalizeAllowedUsername(raw: string): string | null {
  const cleaned = raw.trim().replace(/^@+/, '').toLowerCase();
  if (!/^[a-z0-9_.-]{2,32}$/.test(cleaned)) return null;
  return cleaned;
}

export function summarizeShowcasePrivacy(privacy: ShowcasePrivacyConfig): string {
  if (privacy.mode === 'everyone') return 'All signed-in students';
  if (privacy.mode === 'private') return 'Only you';
  const parts: string[] = [];
  if (privacy.allowFollowers) parts.push('followers');
  if (privacy.allowRecentStudyGroups) parts.push('recent study group partners');
  if (privacy.allowedUsernames.length > 0) {
    parts.push(
      `${privacy.allowedUsernames.length} allowed user${privacy.allowedUsernames.length === 1 ? '' : 's'}`,
    );
  }
  if (parts.length === 0) return 'Only you';
  if (parts.length === 1) return `Visible to ${parts[0]}`;
  if (parts.length === 2) return `Visible to ${parts[0]} & ${parts[1]}`;
  return `Visible to ${parts[0]}, ${parts[1]}, & ${parts[2]}`;
}
