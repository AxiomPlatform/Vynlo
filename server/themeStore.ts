import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir.ts';
import {
  ALL_APP_THEME_IDS,
  DEFAULT_THEME_VISIBILITY,
  getRequiredThemeForAnimation,
  isThemeOwner,
  isValidAppThemeId,
  isValidProfileAnimationId,
  type AppThemeId,
  type ProfileAnimationId,
  type ThemeVisibility,
} from '../src/lib/appThemes.ts';
import {
  getRequiredThemeForBioStyle,
  getRequiredThemeForFrame,
  isValidBioStyleId,
  isValidProfileFrameId,
  type BioStyleId,
  type ProfileFrameId,
} from '../src/lib/profileCosmetics.ts';

export type PublicUserCosmetics = {
  uid: string;
  usernameLower?: string;
  avatarFrame?: ProfileFrameId;
  bioStyle?: BioStyleId;
  profileAnimation?: ProfileAnimationId;
  updatedAt: string;
};

type StoredUserCosmetics = PublicUserCosmetics & {
  /** Internal only — stripped from public responses; used for owner/email-grant checks on revoke */
  emailLower?: string;
};

export type ThemeGrantRecord = {
  /** Keyed by `uid:<uid>` or `email:<lowercaseEmail>` */
  key: string;
  uid?: string;
  email?: string;
  username?: string;
  themes: AppThemeId[];
  updatedAt: string;
  updatedBy: string;
};

type PersistedThemeState = {
  version: 1;
  visibility: Record<AppThemeId, ThemeVisibility>;
  grants: Record<string, ThemeGrantRecord>;
  cosmetics: Record<string, StoredUserCosmetics>;
};

const DATA_DIR = resolveDataDir('.vynlo-data');
const STATE_FILE = path.join(DATA_DIR, 'themes-state.json');

function createDefaultState(): PersistedThemeState {
  return {
    version: 1,
    visibility: { ...DEFAULT_THEME_VISIBILITY },
    grants: {},
    cosmetics: {},
  };
}

class ThemeStore {
  private state: PersistedThemeState;

  constructor() {
    this.state = this.load();
    this.pruneAllRevokedCosmetics(false);
  }

  private load(): PersistedThemeState {
    try {
      if (!fs.existsSync(STATE_FILE)) return createDefaultState();
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedThemeState>;
      const visibility: Record<AppThemeId, ThemeVisibility> = { ...DEFAULT_THEME_VISIBILITY };
      if (parsed.visibility && typeof parsed.visibility === 'object') {
        for (const id of ALL_APP_THEME_IDS) {
          const val = (parsed.visibility as Record<string, unknown>)[id];
          if (val === 'public' || val === 'private') {
            visibility[id] = id === 'default' ? 'public' : val;
          }
        }
      }

      const grants: Record<string, ThemeGrantRecord> = {};
      if (parsed.grants && typeof parsed.grants === 'object') {
        for (const [k, rec] of Object.entries(parsed.grants)) {
          if (!rec || typeof rec !== 'object') continue;
          const cleanThemes = Array.isArray(rec.themes)
            ? Array.from(new Set(rec.themes.filter(isValidAppThemeId)))
            : [];
          if (cleanThemes.length === 0) continue;
          grants[k] = {
            key: k,
            uid: typeof rec.uid === 'string' && rec.uid ? rec.uid : undefined,
            email: typeof rec.email === 'string' && rec.email ? rec.email.toLowerCase() : undefined,
            username: typeof rec.username === 'string' && rec.username ? rec.username : undefined,
            themes: cleanThemes,
            updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
            updatedBy: typeof rec.updatedBy === 'string' ? rec.updatedBy : 'system',
          };
        }
      }

      const cosmetics: Record<string, StoredUserCosmetics> = {};
      if (parsed.cosmetics && typeof parsed.cosmetics === 'object') {
        for (const [uid, c] of Object.entries(parsed.cosmetics)) {
          if (!c || typeof c !== 'object' || !uid) continue;
          const raw = c as StoredUserCosmetics;
          cosmetics[uid] = {
            uid,
            usernameLower:
              typeof raw.usernameLower === 'string' && raw.usernameLower
                ? raw.usernameLower.toLowerCase().slice(0, 40)
                : undefined,
            emailLower:
              typeof raw.emailLower === 'string' && raw.emailLower
                ? raw.emailLower.toLowerCase().slice(0, 120)
                : undefined,
            avatarFrame: isValidProfileFrameId(raw.avatarFrame) ? raw.avatarFrame : undefined,
            bioStyle: isValidBioStyleId(raw.bioStyle) ? raw.bioStyle : undefined,
            profileAnimation: isValidProfileAnimationId(raw.profileAnimation)
              ? raw.profileAnimation
              : undefined,
            updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
          };
        }
      }

      return { version: 1, visibility, grants, cosmetics };
    } catch {
      return createDefaultState();
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${STATE_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, STATE_FILE);
    } catch (err) {
      console.error('[vynlo/themes] Failed to persist theme state:', err);
    }
  }

  getVisibility(): Record<AppThemeId, ThemeVisibility> {
    return { ...this.state.visibility };
  }

  setThemeVisibility(themeId: AppThemeId, visibility: ThemeVisibility): Record<AppThemeId, ThemeVisibility> {
    if (themeId === 'default') {
      this.state.visibility.default = 'public';
    } else {
      this.state.visibility[themeId] = visibility;
    }
    if (visibility === 'private') {
      this.pruneAllRevokedCosmetics(false);
    }
    this.save();
    return this.getVisibility();
  }

  getGrantedThemesForUser(uid?: string | null, email?: string | null): AppThemeId[] {
    const out = new Set<AppThemeId>();
    const cleanUid = uid?.trim();
    const cleanEmail = email?.trim().toLowerCase();

    for (const rec of Object.values(this.state.grants)) {
      if ((cleanUid && rec.uid === cleanUid) || (cleanEmail && rec.email === cleanEmail)) {
        for (const t of rec.themes) out.add(t);
      }
    }
    return Array.from(out);
  }

  getUnlockedThemesForUser(
    uid?: string | null,
    email?: string | null,
    emailVerified?: boolean,
  ): AppThemeId[] {
    if (isThemeOwner(email, emailVerified)) {
      return [...ALL_APP_THEME_IDS];
    }
    const unlocked = new Set<AppThemeId>();
    for (const id of ALL_APP_THEME_IDS) {
      if (this.state.visibility[id] === 'public') {
        unlocked.add(id);
      }
    }
    if (emailVerified !== false) {
      for (const granted of this.getGrantedThemesForUser(uid, email)) {
        unlocked.add(granted);
      }
    }
    return Array.from(unlocked);
  }

  listGrants(): ThemeGrantRecord[] {
    return Object.values(this.state.grants).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  }

  setUserGrant(params: {
    uid?: string;
    email?: string;
    username?: string;
    themes: AppThemeId[];
    updatedBy: string;
  }): ThemeGrantRecord[] {
    const cleanUid = params.uid?.trim() || undefined;
    const cleanEmail = params.email?.trim().toLowerCase() || undefined;
    const key = cleanUid ? `uid:${cleanUid}` : cleanEmail ? `email:${cleanEmail}` : '';
    if (!key) return this.listGrants();

    const cleanThemes = Array.from(
      new Set(params.themes.filter((t) => isValidAppThemeId(t) && t !== 'default')),
    );

    // If a record previously existed under email: and we now have uid:, merge cleanly
    if (cleanUid && cleanEmail && this.state.grants[`email:${cleanEmail}`]) {
      delete this.state.grants[`email:${cleanEmail}`];
    }

    if (cleanThemes.length === 0) {
      delete this.state.grants[key];
    } else {
      const prev = this.state.grants[key];
      this.state.grants[key] = {
        key,
        uid: cleanUid ?? prev?.uid,
        email: cleanEmail ?? prev?.email,
        username: params.username?.trim() || prev?.username,
        themes: cleanThemes,
        updatedAt: new Date().toISOString(),
        updatedBy: params.updatedBy,
      };
    }

    this.pruneAllRevokedCosmetics(false);
    this.save();
    return this.listGrants();
  }

  private toPublicCosmetic(rec: StoredUserCosmetics): PublicUserCosmetics {
    return {
      uid: rec.uid,
      usernameLower: rec.usernameLower,
      avatarFrame: rec.avatarFrame,
      bioStyle: rec.bioStyle,
      profileAnimation: rec.profileAnimation,
      updatedAt: rec.updatedAt,
    };
  }

  private sanitizeCosmeticInPlace(
    rec: StoredUserCosmetics,
    unlocked: Set<AppThemeId>,
  ): { changed: boolean; isEmpty: boolean } {
    let changed = false;

    if (rec.avatarFrame && rec.avatarFrame !== 'none') {
      const req = getRequiredThemeForFrame(rec.avatarFrame);
      if (req && !unlocked.has(req)) {
        rec.avatarFrame = 'none';
        changed = true;
      }
    }

    if (rec.bioStyle && rec.bioStyle !== 'clean') {
      const req = getRequiredThemeForBioStyle(rec.bioStyle);
      if (req && !unlocked.has(req)) {
        rec.bioStyle = 'clean';
        changed = true;
      }
    }

    if (rec.profileAnimation && rec.profileAnimation !== 'none') {
      const req = getRequiredThemeForAnimation(rec.profileAnimation);
      if (req && !unlocked.has(req)) {
        rec.profileAnimation = 'none';
        changed = true;
      }
    }

    if (changed) {
      rec.updatedAt = new Date().toISOString();
    }

    const isEmpty =
      (!rec.avatarFrame || rec.avatarFrame === 'none') &&
      (!rec.bioStyle || rec.bioStyle === 'clean') &&
      (!rec.profileAnimation || rec.profileAnimation === 'none');

    return { changed, isEmpty };
  }

  pruneAllRevokedCosmetics(persist = true): void {
    let anyChanged = false;
    for (const [uid, rec] of Object.entries(this.state.cosmetics)) {
      const unlocked = new Set(
        this.getUnlockedThemesForUser(uid, rec.emailLower ?? null, true),
      );
      const { changed, isEmpty } = this.sanitizeCosmeticInPlace(rec, unlocked);
      if (isEmpty) {
        delete this.state.cosmetics[uid];
        anyChanged = true;
      } else if (changed) {
        anyChanged = true;
      }
    }
    if (anyChanged && persist) {
      this.save();
    }
  }

  syncUserIdentityAndSanitize(
    uid: string,
    email?: string | null,
    emailVerified?: boolean,
  ): void {
    const rec = this.state.cosmetics[uid];
    if (!rec) return;
    let changed = false;
    const cleanEmail = email?.trim().toLowerCase() || undefined;
    if (cleanEmail && rec.emailLower !== cleanEmail) {
      rec.emailLower = cleanEmail;
      changed = true;
    }
    const unlocked = new Set(this.getUnlockedThemesForUser(uid, cleanEmail ?? rec.emailLower ?? null, emailVerified));
    const res = this.sanitizeCosmeticInPlace(rec, unlocked);
    if (res.isEmpty) {
      delete this.state.cosmetics[uid];
      changed = true;
    } else if (res.changed) {
      changed = true;
    }
    if (changed) this.save();
  }

  getUnlockedThemesForTargetUid(uid: string, knownEmail?: string | null): AppThemeId[] {
    const storedEmail = this.state.cosmetics[uid]?.emailLower ?? null;
    const email = knownEmail?.trim().toLowerCase() || storedEmail;
    return this.getUnlockedThemesForUser(uid, email, true);
  }

  getAllPublicCosmetics(): Record<string, PublicUserCosmetics> {
    const out: Record<string, PublicUserCosmetics> = {};
    for (const [uid, rec] of Object.entries(this.state.cosmetics)) {
      const unlocked = new Set(
        this.getUnlockedThemesForUser(uid, rec.emailLower ?? null, true),
      );
      const copy: StoredUserCosmetics = { ...rec };
      const { isEmpty } = this.sanitizeCosmeticInPlace(copy, unlocked);
      if (!isEmpty) {
        out[uid] = this.toPublicCosmetic(copy);
      }
    }
    return out;
  }

  setUserCosmetics(
    uid: string,
    patch: {
      usernameLower?: string;
      emailLower?: string;
      avatarFrame?: ProfileFrameId;
      bioStyle?: BioStyleId;
      profileAnimation?: ProfileAnimationId;
    },
  ): PublicUserCosmetics {
    const prev = this.state.cosmetics[uid];
    const next: StoredUserCosmetics = {
      uid,
      usernameLower:
        patch.usernameLower !== undefined
          ? patch.usernameLower.trim().toLowerCase().slice(0, 40) || undefined
          : prev?.usernameLower,
      emailLower:
        patch.emailLower !== undefined
          ? patch.emailLower.trim().toLowerCase().slice(0, 120) || undefined
          : prev?.emailLower,
      avatarFrame: patch.avatarFrame !== undefined ? patch.avatarFrame : prev?.avatarFrame,
      bioStyle: patch.bioStyle !== undefined ? patch.bioStyle : prev?.bioStyle,
      profileAnimation:
        patch.profileAnimation !== undefined ? patch.profileAnimation : prev?.profileAnimation,
      updatedAt: new Date().toISOString(),
    };

    const unlocked = new Set(
      this.getUnlockedThemesForUser(uid, next.emailLower ?? null, true),
    );
    const { isEmpty } = this.sanitizeCosmeticInPlace(next, unlocked);

    if (isEmpty) {
      delete this.state.cosmetics[uid];
    } else {
      this.state.cosmetics[uid] = next;
    }

    this.save();
    return this.toPublicCosmetic(next);
  }
}

export const themeStore = new ThemeStore();
