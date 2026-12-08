import { doc, getDoc, setDoc } from 'firebase/firestore';
import type { AppThemeId } from './appThemes';
import { auth, db } from './firebase';
import { formatFirestoreError, isPermissionDeniedError, stripUndefined } from './firestoreHelpers';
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
  summarizeShowcasePrivacy,
  type ShowcaseImageItem,
  type ShowcasePrivacyConfig,
  type ShowcaseViewerResponse,
  type UserShowcaseRecord,
} from './showcaseTypes';

function sanitizePrivacy(raw?: Partial<ShowcasePrivacyConfig> | null): ShowcasePrivacyConfig {
  const mode =
    raw?.mode === 'private' || raw?.mode === 'selected' || raw?.mode === 'everyone'
      ? raw.mode
      : DEFAULT_SHOWCASE_PRIVACY.mode;
  const uniqueUsers = new Set<string>();
  for (const entry of Array.isArray(raw?.allowedUsernames) ? raw.allowedUsernames : []) {
    if (typeof entry !== 'string') continue;
    const normalized = normalizeAllowedUsername(entry);
    if (normalized) uniqueUsers.add(normalized);
    if (uniqueUsers.size >= SHOWCASE_MAX_ALLOWED_USERS) break;
  }
  return {
    mode,
    allowFollowers:
      typeof raw?.allowFollowers === 'boolean'
        ? raw.allowFollowers
        : DEFAULT_SHOWCASE_PRIVACY.allowFollowers,
    allowRecentStudyGroups:
      typeof raw?.allowRecentStudyGroups === 'boolean'
        ? raw.allowRecentStudyGroups
        : DEFAULT_SHOWCASE_PRIVACY.allowRecentStudyGroups,
    allowedUsernames: Array.from(uniqueUsers),
  };
}

function hydrateShowcase(uid: string, raw?: Partial<UserShowcaseRecord> | null): UserShowcaseRecord {
  const base = createDefaultShowcase(uid);
  if (!raw) return base;
  return {
    uid,
    enabled: Boolean(raw.enabled),
    headline: typeof raw.headline === 'string' ? raw.headline.slice(0, SHOWCASE_HEADLINE_MAX) : '',
    showImages: typeof raw.showImages === 'boolean' ? raw.showImages : base.showImages,
    images: Array.isArray(raw.images) ? raw.images.slice(0, SHOWCASE_MAX_IMAGES) : [],
    showBadges: typeof raw.showBadges === 'boolean' ? raw.showBadges : base.showBadges,
    badgeIds: Array.isArray(raw.badgeIds) ? raw.badgeIds.slice(0, SHOWCASE_MAX_BADGES) : [],
    showThemes: typeof raw.showThemes === 'boolean' ? raw.showThemes : base.showThemes,
    themeIds: Array.isArray(raw.themeIds) ? raw.themeIds.slice(0, SHOWCASE_MAX_THEMES) : [],
    showAchievements:
      typeof raw.showAchievements === 'boolean' ? raw.showAchievements : base.showAchievements,
    achievementIds: Array.isArray(raw.achievementIds)
      ? raw.achievementIds.slice(0, SHOWCASE_MAX_ACHIEVEMENTS)
      : [],
    privacy: sanitizePrivacy(raw.privacy),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
  };
}

async function fetchUnlockedThemesBestEffort(): Promise<AppThemeId[]> {
  try {
    const user = auth.currentUser;
    if (!user) return [];
    const token = await user.getIdToken();
    const res = await fetch('/api/themes/bootstrap', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const data = (await res.json().catch(() => ({}))) as { unlockedThemes?: AppThemeId[] };
    return Array.isArray(data.unlockedThemes) ? data.unlockedThemes : [];
  } catch {
    return [];
  }
}

export async function fetchMyShowcase(): Promise<{
  showcase: UserShowcaseRecord;
  unlockedThemes: AppThemeId[];
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in.');
  try {
    const [snap, unlockedThemes] = await Promise.all([
      getDoc(doc(db, 'userShowcases', user.uid)),
      fetchUnlockedThemesBestEffort(),
    ]);
    const showcase = snap.exists()
      ? hydrateShowcase(user.uid, snap.data() as Partial<UserShowcaseRecord>)
      : createDefaultShowcase(user.uid);
    return { showcase, unlockedThemes };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return {
        showcase: createDefaultShowcase(user.uid),
        unlockedThemes: await fetchUnlockedThemesBestEffort(),
      };
    }
    throw new Error(formatFirestoreError(err, 'Could not load your showcase.'));
  }
}

export async function saveMyShowcase(patch: {
  enabled?: boolean;
  headline?: string;
  showImages?: boolean;
  images?: ShowcaseImageItem[];
  showBadges?: boolean;
  badgeIds?: string[];
  showThemes?: boolean;
  themeIds?: AppThemeId[];
  showAchievements?: boolean;
  achievementIds?: string[];
  privacy?: ShowcasePrivacyConfig;
}): Promise<{
  showcase: UserShowcaseRecord;
  unlockedThemes: AppThemeId[];
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in.');

  try {
    const ref = doc(db, 'userShowcases', user.uid);
    const existingSnap = await getDoc(ref).catch(() => null);
    const current =
      existingSnap && existingSnap.exists()
        ? hydrateShowcase(user.uid, existingSnap.data() as Partial<UserShowcaseRecord>)
        : createDefaultShowcase(user.uid);

    const nextImages =
      patch.images !== undefined
        ? patch.images.slice(0, SHOWCASE_MAX_IMAGES).map((img) =>
            stripUndefined({
              id: img.id,
              url: img.url.trim(),
              caption: img.caption ? img.caption.trim().slice(0, SHOWCASE_CAPTION_MAX) : undefined,
              addedAt: img.addedAt || new Date().toISOString(),
            }),
          )
        : current.images;

    const next: UserShowcaseRecord = stripUndefined({
      uid: user.uid,
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled,
      headline:
        patch.headline !== undefined
          ? patch.headline.trim().slice(0, SHOWCASE_HEADLINE_MAX)
          : current.headline,
      showImages: patch.showImages !== undefined ? Boolean(patch.showImages) : current.showImages,
      images: nextImages,
      showBadges: patch.showBadges !== undefined ? Boolean(patch.showBadges) : current.showBadges,
      badgeIds:
        patch.badgeIds !== undefined
          ? Array.from(new Set(patch.badgeIds)).slice(0, SHOWCASE_MAX_BADGES)
          : current.badgeIds,
      showThemes: patch.showThemes !== undefined ? Boolean(patch.showThemes) : current.showThemes,
      themeIds:
        patch.themeIds !== undefined
          ? Array.from(new Set(patch.themeIds)).slice(0, SHOWCASE_MAX_THEMES)
          : current.themeIds,
      showAchievements:
        patch.showAchievements !== undefined
          ? Boolean(patch.showAchievements)
          : current.showAchievements,
      achievementIds:
        patch.achievementIds !== undefined
          ? Array.from(new Set(patch.achievementIds)).slice(0, SHOWCASE_MAX_ACHIEVEMENTS)
          : current.achievementIds,
      privacy: patch.privacy !== undefined ? sanitizePrivacy(patch.privacy) : current.privacy,
      updatedAt: new Date().toISOString(),
    });

    await setDoc(ref, next);
    const unlockedThemes = await fetchUnlockedThemesBestEffort();
    return { showcase: next, unlockedThemes };
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not save your showcase.'));
  }
}

export async function saveMyShowcasePrivacy(
  privacy: ShowcasePrivacyConfig,
): Promise<ShowcasePrivacyConfig> {
  const sanitized = sanitizePrivacy(privacy);
  const { showcase } = await saveMyShowcase({ privacy: sanitized });
  return showcase.privacy;
}

export async function fetchUserShowcase(
  targetUid: string,
  opts?: { isFollowing?: boolean; viewerUsername?: string },
): Promise<ShowcaseViewerResponse> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in.');

  const isOwner = user.uid === targetUid;
  try {
    const snap = await getDoc(doc(db, 'userShowcases', targetUid));
    const showcase = snap.exists()
      ? hydrateShowcase(targetUid, snap.data() as Partial<UserShowcaseRecord>)
      : createDefaultShowcase(targetUid);

    if (isOwner) {
      const unlockedThemes = await fetchUnlockedThemesBestEffort();
      return { canView: true, isOwner: true, showcase, unlockedThemes };
    }

    if (!showcase.enabled || showcase.privacy.mode === 'private') {
      return {
        canView: false,
        isOwner: false,
        reason: 'private',
        audienceSummary: summarizeShowcasePrivacy(showcase.privacy),
      };
    }

    if (showcase.privacy.mode === 'selected') {
      const normalizedViewer = opts?.viewerUsername
        ? normalizeAllowedUsername(opts.viewerUsername)
        : null;
      const explicitlyAllowed = Boolean(
        normalizedViewer && showcase.privacy.allowedUsernames.includes(normalizedViewer),
      );
      const followerAllowed = Boolean(showcase.privacy.allowFollowers && opts?.isFollowing);
      if (!explicitlyAllowed && !followerAllowed) {
        return {
          canView: false,
          isOwner: false,
          reason: 'restricted',
          audienceSummary: summarizeShowcasePrivacy(showcase.privacy),
        };
      }
    }

    return {
      canView: true,
      isOwner: false,
      showcase,
      unlockedThemes: [],
    };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return {
        canView: false,
        isOwner: false,
        reason: 'private',
        audienceSummary: 'Only you',
      };
    }
    throw new Error(formatFirestoreError(err, 'Could not load showcase.'));
  }
}
