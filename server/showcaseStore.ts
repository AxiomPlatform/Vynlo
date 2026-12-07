import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir.ts';
import { isValidAppThemeId, type AppThemeId } from '../src/lib/appThemes.ts';
import { ALLOWED_ACHIEVEMENT_IDS } from '../src/lib/profileCosmetics.ts';
import {
  createDefaultShowcase,
  DEFAULT_SHOWCASE_PRIVACY,
  normalizeAllowedUsername,
  SHOWCASE_CAPTION_MAX,
  SHOWCASE_HEADLINE_MAX,
  SHOWCASE_MAX_ACHIEVEMENTS,
  SHOWCASE_MAX_ALLOWED_USERS,
  SHOWCASE_MAX_BADGES,
  SHOWCASE_MAX_IMAGES,
  SHOWCASE_MAX_THEMES,
  type ShowcaseImageItem,
  type ShowcasePrivacyConfig,
  type ShowcaseVisibilityMode,
  type UserShowcaseRecord,
} from '../src/lib/showcaseTypes.ts';

type PersistedShowcaseState = {
  version: 1;
  showcases: Record<string, UserShowcaseRecord>;
};

const DATA_DIR = resolveDataDir('.vynlo-data');
const STATE_FILE = path.join(DATA_DIR, 'showcases-state.json');

const VALID_ACHIEVEMENT_SET = new Set<string>(ALLOWED_ACHIEVEMENT_IDS as string[]);

const PRIVATE_OR_LOOPBACK_HOST_RE =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[?::1\]?$|172\.(1[6-9]|2\d|3[0-1])\.)/i;

export function sanitizeExternalImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
  if (PRIVATE_OR_LOOPBACK_HOST_RE.test(parsed.hostname)) return null;
  return parsed.toString();
}

function sanitizePrivacy(raw: unknown, fallback: ShowcasePrivacyConfig): ShowcasePrivacyConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback, allowedUsernames: [...fallback.allowedUsernames] };
  }
  const obj = raw as Record<string, unknown>;
  const mode: ShowcaseVisibilityMode =
    obj.mode === 'everyone' || obj.mode === 'selected' || obj.mode === 'private'
      ? obj.mode
      : fallback.mode;
  const allowFollowers =
    typeof obj.allowFollowers === 'boolean' ? obj.allowFollowers : fallback.allowFollowers;
  const allowRecentStudyGroups =
    typeof obj.allowRecentStudyGroups === 'boolean'
      ? obj.allowRecentStudyGroups
      : fallback.allowRecentStudyGroups;

  let allowedUsernames = [...fallback.allowedUsernames];
  if (Array.isArray(obj.allowedUsernames)) {
    const unique = new Set<string>();
    for (const entry of obj.allowedUsernames) {
      if (typeof entry !== 'string') continue;
      const norm = normalizeAllowedUsername(entry);
      if (norm) unique.add(norm);
      if (unique.size >= SHOWCASE_MAX_ALLOWED_USERS) break;
    }
    allowedUsernames = Array.from(unique);
  }

  return {
    mode,
    allowFollowers,
    allowRecentStudyGroups,
    allowedUsernames,
  };
}

function sanitizeImages(raw: unknown): ShowcaseImageItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ShowcaseImageItem[] = [];
  const seenUrls = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const url = sanitizeExternalImageUrl(obj.url);
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);
    const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
    const id = /^img_[a-zA-Z0-9_-]{4,40}$/.test(rawId)
      ? rawId
      : `img_${crypto.randomBytes(6).toString('hex')}`;
    const caption =
      typeof obj.caption === 'string'
        ? obj.caption.trim().replace(/\s+/g, ' ').slice(0, SHOWCASE_CAPTION_MAX)
        : '';
    const addedAt =
      typeof obj.addedAt === 'string' && !Number.isNaN(Date.parse(obj.addedAt))
        ? obj.addedAt
        : new Date().toISOString();
    out.push({
      id,
      url,
      caption: caption || undefined,
      addedAt,
    });
    if (out.length >= SHOWCASE_MAX_IMAGES) break;
  }
  return out;
}

function sanitizeBadgeIds(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const id = entry.trim();
    if (!id || seen.has(id)) continue;
    if (!VALID_ACHIEVEMENT_SET.has(id) && !/^[a-z0-9_-]{2,48}$/i.test(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

class ShowcaseStore {
  private state: PersistedShowcaseState;

  constructor() {
    this.state = this.load();
  }

  private load(): PersistedShowcaseState {
    try {
      if (!fs.existsSync(STATE_FILE)) return { version: 1, showcases: {} };
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedShowcaseState>;
      const showcases: Record<string, UserShowcaseRecord> = {};
      if (parsed.showcases && typeof parsed.showcases === 'object') {
        for (const [uid, rec] of Object.entries(parsed.showcases)) {
          if (!uid || !rec || typeof rec !== 'object') continue;
          const base = createDefaultShowcase(uid);
          showcases[uid] = {
            uid,
            enabled: Boolean(rec.enabled),
            headline:
              typeof rec.headline === 'string'
                ? rec.headline.trim().slice(0, SHOWCASE_HEADLINE_MAX)
                : '',
            showImages: typeof rec.showImages === 'boolean' ? rec.showImages : true,
            images: sanitizeImages(rec.images),
            showBadges: typeof rec.showBadges === 'boolean' ? rec.showBadges : true,
            badgeIds: sanitizeBadgeIds(rec.badgeIds, SHOWCASE_MAX_BADGES),
            showThemes: typeof rec.showThemes === 'boolean' ? rec.showThemes : true,
            themeIds: Array.isArray(rec.themeIds)
              ? Array.from(new Set(rec.themeIds.filter(isValidAppThemeId))).slice(
                  0,
                  SHOWCASE_MAX_THEMES,
                )
              : [],
            showAchievements:
              typeof rec.showAchievements === 'boolean' ? rec.showAchievements : true,
            achievementIds: sanitizeBadgeIds(rec.achievementIds, SHOWCASE_MAX_ACHIEVEMENTS),
            privacy: sanitizePrivacy(rec.privacy, base.privacy),
            updatedAt:
              typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
          };
        }
      }
      return { version: 1, showcases };
    } catch {
      return { version: 1, showcases: {} };
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${STATE_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, STATE_FILE);
    } catch (err) {
      console.error('[vynlo/showcase] Failed to persist showcase state:', err);
    }
  }

  getShowcase(uid: string): UserShowcaseRecord {
    const existing = this.state.showcases[uid];
    if (!existing) return createDefaultShowcase(uid);
    return {
      ...existing,
      images: existing.images.map((i) => ({ ...i })),
      badgeIds: [...existing.badgeIds],
      themeIds: [...existing.themeIds],
      achievementIds: [...existing.achievementIds],
      privacy: {
        ...existing.privacy,
        allowedUsernames: [...existing.privacy.allowedUsernames],
      },
    };
  }

  updateShowcase(
    uid: string,
    body: Record<string, unknown>,
    unlockedThemes: AppThemeId[],
  ): { record: UserShowcaseRecord; invalidImageCount: number } {
    const prev = this.getShowcase(uid);
    const unlockedSet = new Set<AppThemeId>(unlockedThemes);

    let images = prev.images;
    let invalidImageCount = 0;
    if (body.images !== undefined) {
      if (Array.isArray(body.images)) {
        const cleaned = sanitizeImages(body.images);
        invalidImageCount = Math.max(0, Math.min(body.images.length, SHOWCASE_MAX_IMAGES) - cleaned.length);
        images = cleaned;
      }
    }

    let themeIds = prev.themeIds.filter((id) => unlockedSet.has(id));
    if (Array.isArray(body.themeIds)) {
      themeIds = Array.from(
        new Set(
          body.themeIds.filter(
            (id): id is AppThemeId => isValidAppThemeId(id) && unlockedSet.has(id),
          ),
        ),
      ).slice(0, SHOWCASE_MAX_THEMES);
    }

    const next: UserShowcaseRecord = {
      uid,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : prev.enabled,
      headline:
        typeof body.headline === 'string'
          ? body.headline.trim().replace(/\s+/g, ' ').slice(0, SHOWCASE_HEADLINE_MAX)
          : prev.headline,
      showImages: typeof body.showImages === 'boolean' ? body.showImages : prev.showImages,
      images,
      showBadges: typeof body.showBadges === 'boolean' ? body.showBadges : prev.showBadges,
      badgeIds:
        body.badgeIds !== undefined
          ? sanitizeBadgeIds(body.badgeIds, SHOWCASE_MAX_BADGES)
          : prev.badgeIds,
      showThemes: typeof body.showThemes === 'boolean' ? body.showThemes : prev.showThemes,
      themeIds,
      showAchievements:
        typeof body.showAchievements === 'boolean'
          ? body.showAchievements
          : prev.showAchievements,
      achievementIds:
        body.achievementIds !== undefined
          ? sanitizeBadgeIds(body.achievementIds, SHOWCASE_MAX_ACHIEVEMENTS)
          : prev.achievementIds,
      privacy:
        body.privacy !== undefined
          ? sanitizePrivacy(body.privacy, prev.privacy)
          : prev.privacy,
      updatedAt: new Date().toISOString(),
    };

    this.state.showcases[uid] = next;
    this.save();
    return { record: this.getShowcase(uid), invalidImageCount };
  }

  updatePrivacy(uid: string, rawPrivacy: unknown): ShowcasePrivacyConfig {
    const prev = this.getShowcase(uid);
    const nextPrivacy = sanitizePrivacy(rawPrivacy, prev.privacy ?? DEFAULT_SHOWCASE_PRIVACY);
    this.state.showcases[uid] = {
      ...prev,
      privacy: nextPrivacy,
      updatedAt: new Date().toISOString(),
    };
    this.save();
    return { ...nextPrivacy, allowedUsernames: [...nextPrivacy.allowedUsernames] };
  }
}

export const showcaseStore = new ShowcaseStore();
