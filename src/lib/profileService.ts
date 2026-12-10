import {
  collection,
  deleteDoc,
  doc,
  type DocumentData,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { emitNotificationEvent } from './notificationApi';
import {
  DEFAULT_IMAGE_TRANSFORM,
  sanitizeImageTransform,
  type ImageTransform,
} from './imageTransform';
import {
  ALLOWED_ACHIEVEMENT_IDS,
  ALLOWED_BIO_STYLES,
  ALLOWED_PROFILE_FRAMES,
  type BioStyleId,
  type ProfileFrameId,
} from './profileCosmetics';
import { getSafeHttpsHref, validateExternalImageUrl } from './richText';
import {
  ALLOWED_INTERESTS,
  AVATAR_COLORS,
  AVATAR_PRESETS,
  BIO_MAX,
  EDUCATION_MAX,
  normalizeUsername,
  validateUsername,
  type AvatarColorId,
  type AvatarPresetId,
  type InterestOption,
} from './validation';

export const DISPLAY_NAME_MAX = 40;
export const FOLLOW_LIST_LIMIT = 40;
export const BLOCKED_USERS_LIMIT = 50;
export const MAX_JOINED_COMMUNITIES = 20;

export type StudentProfile = {
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  avatarColor: AvatarColorId;
  avatarPreset: AvatarPresetId;
  avatarUrl: string;
  avatarTransform: ImageTransform;
  bannerUrl: string;
  bannerTransform: ImageTransform;
  accentColor: AvatarColorId;
  avatarFrame: ProfileFrameId;
  bioStyle: BioStyleId;
  featuredAchievementId: string;
  pinnedPostId: string;
  bio: string;
  interests: InterestOption[];
  profileVisibility: 'students' | 'private';
  showInterests: boolean;
  /** Strictly empty unless the owner explicitly opted in via showEducationOnProfile */
  publicGradeLevel: string;
  joinedCommunityIds: string[];
  followerCount: number;
  followingCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
};

export type PrivateAccountSettings = {
  uid: string;
  onboardingCompleted: boolean;
  educationLevel: string;
  profileVisibility: 'students' | 'private';
  showInterestsOnProfile: boolean;
  showEducationOnProfile: boolean;
  allowStudyGroupInvites: boolean;
  termsAccepted: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
};

export type FollowEdge = {
  uid: string;
  username: string;
  displayName: string;
  avatarColor: AvatarColorId;
  avatarPreset: AvatarPresetId;
  avatarUrl: string;
  createdAt: Timestamp | null;
};

export type BlockedUserEntry = {
  uid: string;
  blockedUid: string;
  blockedUsername: string;
  createdAt: Timestamp | null;
};

export type OnboardingPayload = {
  username: string;
  displayName?: string;
  avatarColor: AvatarColorId;
  avatarPreset: AvatarPresetId;
  avatarUrl?: string;
  avatarTransform?: ImageTransform;
  bannerUrl?: string;
  bannerTransform?: ImageTransform;
  accentColor?: AvatarColorId;
  avatarFrame?: ProfileFrameId;
  bioStyle?: BioStyleId;
  bio: string;
  interests: InterestOption[];
  educationLevel: string;
  showEducationOnProfile?: boolean;
};

export type ProfileUpdatePayload = {
  displayName?: string;
  username: string;
  avatarColor: AvatarColorId;
  avatarPreset: AvatarPresetId;
  avatarUrl?: string;
  avatarTransform?: ImageTransform;
  bannerUrl?: string;
  bannerTransform?: ImageTransform;
  accentColor?: AvatarColorId;
  avatarFrame?: ProfileFrameId;
  bioStyle?: BioStyleId;
  featuredAchievementId?: string;
  pinnedPostId?: string;
  bio: string;
  interests: InterestOption[];
  educationLevel: string;
  showEducationOnProfile?: boolean;
};

export type PrivacySettingsUpdate = {
  profileVisibility: 'students' | 'private';
  showInterestsOnProfile: boolean;
  showEducationOnProfile: boolean;
  allowStudyGroupInvites: boolean;
  educationLevel?: string;
};

export class UsernameTakenError extends Error {
  constructor() {
    super('That username is already taken. Please try another.');
    this.name = 'UsernameTakenError';
  }
}

export class ProfileInteractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProfileInteractionError';
  }
}

const VALID_COLORS = new Set<string>(AVATAR_COLORS.map((c) => c.id));
const VALID_PRESETS = new Set<string>(AVATAR_PRESETS.map((p) => p.id));
const VALID_FRAMES = new Set<string>(ALLOWED_PROFILE_FRAMES);
const VALID_BIO_STYLES = new Set<string>(ALLOWED_BIO_STYLES);
const VALID_ACHIEVEMENTS = new Set<string>(ALLOWED_ACHIEVEMENT_IDS);

function sanitizeColor(raw: unknown, fallback: AvatarColorId = 'cobalt'): AvatarColorId {
  return typeof raw === 'string' && VALID_COLORS.has(raw) ? (raw as AvatarColorId) : fallback;
}

function sanitizePreset(raw: unknown): AvatarPresetId {
  return typeof raw === 'string' && VALID_PRESETS.has(raw) ? (raw as AvatarPresetId) : 'initials';
}

function sanitizeFrame(raw: unknown): ProfileFrameId {
  return typeof raw === 'string' && VALID_FRAMES.has(raw) ? (raw as ProfileFrameId) : 'none';
}

function sanitizeBioStyle(raw: unknown): BioStyleId {
  return typeof raw === 'string' && VALID_BIO_STYLES.has(raw) ? (raw as BioStyleId) : 'clean';
}

function sanitizeInterests(interests: unknown): InterestOption[] {
  if (!Array.isArray(interests)) return [];
  const allowedSet = new Set<string>(ALLOWED_INTERESTS);
  const unique = Array.from(
    new Set(interests.filter((item): item is string => typeof item === 'string' && allowedSet.has(item))),
  );
  return unique.slice(0, ALLOWED_INTERESTS.length) as InterestOption[];
}

function sanitizeCommunityIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .filter((id): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(id.trim()))
        .map((id) => id.trim()),
    ),
  ).slice(0, MAX_JOINED_COMMUNITIES);
}

/**
 * Maps a raw Firestore /profiles/{uid} document to a safe StudentProfile.
 * Backwards-compatible with Stage 1 profiles missing newer optional fields.
 */
export function mapProfileDoc(uid: string, raw: DocumentData): StudentProfile {
  const avatarColor = sanitizeColor(raw.avatarColor, 'cobalt');
  const username = typeof raw.username === 'string' && raw.username ? raw.username : 'student';
  const usernameLower =
    typeof raw.usernameLower === 'string' && raw.usernameLower
      ? raw.usernameLower
      : normalizeUsername(username);
  const displayName =
    typeof raw.displayName === 'string' ? raw.displayName.trim().slice(0, DISPLAY_NAME_MAX) : '';
  const avatarUrl =
    typeof raw.avatarUrl === 'string' && raw.avatarUrl.trim()
      ? getSafeHttpsHref(raw.avatarUrl) ?? ''
      : '';
  const bannerUrl =
    typeof raw.bannerUrl === 'string' && raw.bannerUrl.trim()
      ? getSafeHttpsHref(raw.bannerUrl) ?? ''
      : '';
  const featuredAchievementId =
    typeof raw.featuredAchievementId === 'string' && VALID_ACHIEVEMENTS.has(raw.featuredAchievementId)
      ? raw.featuredAchievementId
      : '';
  const pinnedPostId =
    typeof raw.pinnedPostId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(raw.pinnedPostId)
      ? raw.pinnedPostId
      : '';

  return {
    uid: typeof raw.uid === 'string' && raw.uid ? raw.uid : uid,
    username,
    usernameLower,
    displayName,
    avatarColor,
    avatarPreset: sanitizePreset(raw.avatarPreset),
    avatarUrl,
    avatarTransform: avatarUrl
      ? sanitizeImageTransform(raw.avatarTransform)
      : { ...DEFAULT_IMAGE_TRANSFORM },
    bannerUrl,
    bannerTransform: bannerUrl
      ? sanitizeImageTransform(raw.bannerTransform)
      : { ...DEFAULT_IMAGE_TRANSFORM },
    accentColor: sanitizeColor(raw.accentColor, avatarColor),
    avatarFrame: sanitizeFrame(raw.avatarFrame),
    bioStyle: sanitizeBioStyle(raw.bioStyle),
    featuredAchievementId,
    pinnedPostId,
    bio: typeof raw.bio === 'string' ? raw.bio.slice(0, BIO_MAX) : '',
    interests: sanitizeInterests(raw.interests),
    profileVisibility: raw.profileVisibility === 'private' ? 'private' : 'students',
    showInterests: raw.showInterests !== false,
    publicGradeLevel:
      typeof raw.publicGradeLevel === 'string' ? raw.publicGradeLevel.slice(0, EDUCATION_MAX) : '',
    joinedCommunityIds: sanitizeCommunityIds(raw.joinedCommunityIds),
    followerCount:
      typeof raw.followerCount === 'number' && Number.isFinite(raw.followerCount)
        ? Math.max(0, Math.floor(raw.followerCount))
        : 0,
    followingCount:
      typeof raw.followingCount === 'number' && Number.isFinite(raw.followingCount)
        ? Math.max(0, Math.floor(raw.followingCount))
        : 0,
    createdAt: raw.createdAt instanceof Timestamp ? raw.createdAt : undefined,
    updatedAt: raw.updatedAt instanceof Timestamp ? raw.updatedAt : undefined,
  };
}

export function getDisplayTitle(profile: Pick<StudentProfile, 'displayName' | 'username'>): string {
  return profile.displayName.trim() || `@${profile.username}`;
}

export function formatJoinDate(timestamp?: Timestamp | null): string {
  if (!timestamp) return 'Recently joined';
  return `Joined ${timestamp.toDate().toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })}`;
}

export async function loadUserRecords(uid: string): Promise<{
  profile: StudentProfile | null;
  privateAccount: PrivateAccountSettings | null;
}> {
  const profilePath = `profiles/${uid}`;
  const privatePath = `users/${uid}/private/account`;

  let profile: StudentProfile | null = null;
  let privateAccount: PrivateAccountSettings | null = null;

  try {
    const profileSnap = await getDoc(doc(db, 'profiles', uid));
    if (profileSnap.exists()) {
      profile = mapProfileDoc(uid, profileSnap.data());
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  try {
    const privateSnap = await getDoc(doc(db, 'users', uid, 'private', 'account'));
    if (privateSnap.exists()) {
      privateAccount = privateSnap.data() as PrivateAccountSettings;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, privatePath);
  }

  if (profile) {
    const exact = await fetchExactFollowCounts(uid);
    if (exact.followerCount !== null || exact.followingCount !== null) {
      profile = {
        ...profile,
        followerCount: exact.followerCount ?? profile.followerCount,
        followingCount: exact.followingCount ?? profile.followingCount,
      };
    }
  }

  return { profile, privateAccount };
}

export async function checkUsernameAvailability(
  rawUsername: string,
  currentUid?: string,
): Promise<{ available: boolean; error?: string }> {
  const validationError = validateUsername(rawUsername);
  if (validationError) {
    return { available: false, error: validationError };
  }

  const normalized = normalizeUsername(rawUsername);
  const path = `usernames/${normalized}`;

  try {
    const snap = await getDoc(doc(db, 'usernames', normalized));
    if (!snap.exists()) {
      return { available: true };
    }
    const data = snap.data() as { uid?: string };
    if (currentUid && data.uid === currentUid) {
      return { available: true };
    }
    return { available: false, error: 'That username is already taken.' };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export type ResolvedProfileResult =
  | { status: 'ok'; profile: StudentProfile; blockedByViewer: boolean }
  | { status: 'not_found' }
  | { status: 'private'; username: string }
  | { status: 'blocked'; username: string };

/**
 * Resolves a clean /u/:username URL to a verified student's safe profile.
 * Never accesses /users/{uid}/private/account of another user.
 */
export async function resolveProfileByUsername(
  rawUsername: string,
  viewerUid: string,
): Promise<ResolvedProfileResult> {
  const clean = normalizeUsername(rawUsername.replace(/^@+/, ''));
  if (!/^[a-z0-9_]{3,20}$/.test(clean)) {
    return { status: 'not_found' };
  }

  try {
    const usernameSnap = await getDoc(doc(db, 'usernames', clean));
    if (!usernameSnap.exists()) {
      return { status: 'not_found' };
    }

    const reservation = usernameSnap.data() as { uid?: string; username?: string };
    const targetUid = reservation.uid;
    const displayUsername = reservation.username ?? clean;
    if (!targetUid) {
      return { status: 'not_found' };
    }

    let blockedByViewer = false;
    if (targetUid !== viewerUid) {
      blockedByViewer = await checkIsBlocked(viewerUid, targetUid);
    }

    try {
      const profileSnap = await getDoc(doc(db, 'profiles', targetUid));
      if (!profileSnap.exists()) {
        return { status: 'not_found' };
      }
      const mapped = mapProfileDoc(targetUid, profileSnap.data());
      if (mapped.uid !== viewerUid && mapped.profileVisibility === 'private') {
        return { status: 'private', username: mapped.username };
      }
      return { status: 'ok', profile: mapped, blockedByViewer };
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'permission-denied') {
        // Either the profile is set to private or the owner has blocked the viewer
        return { status: 'private', username: displayUsername };
      }
      throw err;
    }
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (code === 'permission-denied') {
      return { status: 'private', username: clean };
    }
    handleFirestoreError(error, OperationType.GET, `usernames/${clean}`);
  }
}

export async function completeOnboardingTransaction(
  uid: string,
  payload: OnboardingPayload,
): Promise<void> {
  const username = payload.username.trim();
  const validationError = validateUsername(username);
  if (validationError) {
    throw new Error(validationError);
  }

  const cleanInterests = sanitizeInterests(payload.interests);
  if (cleanInterests.length < 1) {
    throw new Error('Please choose at least one interest.');
  }

  const usernameLower = normalizeUsername(username);
  const cleanDisplayName = (payload.displayName ?? '').trim().slice(0, DISPLAY_NAME_MAX);
  const cleanBio = payload.bio.trim().slice(0, BIO_MAX);
  const cleanEducation = payload.educationLevel.trim().slice(0, EDUCATION_MAX);
  const showEdu = Boolean(payload.showEducationOnProfile && cleanEducation);

  let cleanAvatarUrl = '';
  if (payload.avatarUrl && payload.avatarUrl.trim()) {
    const check = validateExternalImageUrl(payload.avatarUrl);
    if (!check.valid) throw new Error(`Profile picture: ${check.error}`);
    cleanAvatarUrl = check.url;
  }

  let cleanBannerUrl = '';
  if (payload.bannerUrl && payload.bannerUrl.trim()) {
    const check = validateExternalImageUrl(payload.bannerUrl);
    if (!check.valid) throw new Error(`Profile banner: ${check.error}`);
    cleanBannerUrl = check.url;
  }

  const cleanAccent = sanitizeColor(payload.accentColor ?? payload.avatarColor, payload.avatarColor);
  const cleanFrame = sanitizeFrame(payload.avatarFrame);
  const cleanBioStyle = sanitizeBioStyle(payload.bioStyle);

  const usernameRef = doc(db, 'usernames', usernameLower);
  const profileRef = doc(db, 'profiles', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'account');

  try {
    await runTransaction(db, async (transaction) => {
      const existingUsername = await transaction.get(usernameRef);
      if (existingUsername.exists() && existingUsername.data().uid !== uid) {
        throw new UsernameTakenError();
      }

      const now = serverTimestamp();

      transaction.set(usernameRef, {
        uid,
        username,
        createdAt: now,
      });

      const newProfile: Record<string, unknown> = {
        uid,
        username,
        usernameLower,
        avatarColor: payload.avatarColor,
        avatarPreset: payload.avatarPreset,
        bio: cleanBio,
        interests: cleanInterests,
        accentColor: cleanAccent,
        avatarFrame: cleanFrame,
        bioStyle: cleanBioStyle,
        createdAt: now,
        updatedAt: now,
      };
      if (cleanDisplayName) newProfile.displayName = cleanDisplayName;
      if (cleanAvatarUrl) {
        newProfile.avatarUrl = cleanAvatarUrl;
        newProfile.avatarTransform = sanitizeImageTransform(payload.avatarTransform);
      }
      if (cleanBannerUrl) {
        newProfile.bannerUrl = cleanBannerUrl;
        newProfile.bannerTransform = sanitizeImageTransform(payload.bannerTransform);
      }
      if (showEdu) {
        newProfile.publicGradeLevel = cleanEducation;
      }

      transaction.set(profileRef, newProfile);

      // Grade level is strictly private by default for minor safety
      transaction.set(privateRef, {
        uid,
        onboardingCompleted: true,
        educationLevel: cleanEducation,
        profileVisibility: 'students',
        showInterestsOnProfile: true,
        showEducationOnProfile: showEdu,
        allowStudyGroupInvites: true,
        termsAccepted: true,
        createdAt: now,
        updatedAt: now,
      });
    });
  } catch (error) {
    if (error instanceof UsernameTakenError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `profiles/${uid}`);
  }
}

export async function updateStudentProfile(
  uid: string,
  currentProfile: StudentProfile,
  payload: ProfileUpdatePayload,
): Promise<void> {
  const username = payload.username.trim();
  const validationError = validateUsername(username);
  if (validationError) {
    throw new Error(validationError);
  }

  const cleanInterests = sanitizeInterests(payload.interests);
  if (cleanInterests.length < 1) {
    throw new Error('Please choose at least one interest.');
  }

  const cleanDisplayName = (payload.displayName ?? currentProfile.displayName)
    .trim()
    .slice(0, DISPLAY_NAME_MAX);

  let cleanAvatarUrl = '';
  if (payload.avatarUrl && payload.avatarUrl.trim()) {
    const check = validateExternalImageUrl(payload.avatarUrl);
    if (!check.valid) throw new Error(`Profile picture: ${check.error}`);
    cleanAvatarUrl = check.url;
  }

  let cleanBannerUrl = '';
  if (payload.bannerUrl && payload.bannerUrl.trim()) {
    const check = validateExternalImageUrl(payload.bannerUrl);
    if (!check.valid) throw new Error(`Profile banner: ${check.error}`);
    cleanBannerUrl = check.url;
  }

  const cleanAccent = sanitizeColor(payload.accentColor ?? currentProfile.accentColor, payload.avatarColor);
  const cleanFrame = sanitizeFrame(payload.avatarFrame ?? currentProfile.avatarFrame);
  const cleanBioStyle = sanitizeBioStyle(payload.bioStyle ?? currentProfile.bioStyle);
  const cleanFeaturedAchievement =
    payload.featuredAchievementId !== undefined
      ? VALID_ACHIEVEMENTS.has(payload.featuredAchievementId)
        ? payload.featuredAchievementId
        : ''
      : currentProfile.featuredAchievementId;
  const cleanPinnedPostId =
    payload.pinnedPostId !== undefined
      ? /^[a-zA-Z0-9_-]{1,128}$/.test(payload.pinnedPostId)
        ? payload.pinnedPostId
        : ''
      : currentProfile.pinnedPostId;

  const nextLower = normalizeUsername(username);
  const prevLower = currentProfile.usernameLower;
  const cleanBio = payload.bio.trim().slice(0, BIO_MAX);
  const cleanEducation = payload.educationLevel.trim().slice(0, EDUCATION_MAX);

  const profileRef = doc(db, 'profiles', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'account');
  const prevUsernameRef = doc(db, 'usernames', prevLower);
  const nextUsernameRef = doc(db, 'usernames', nextLower);

  try {
    await runTransaction(db, async (transaction) => {
      if (nextLower !== prevLower) {
        const nextSnap = await transaction.get(nextUsernameRef);
        if (nextSnap.exists() && nextSnap.data().uid !== uid) {
          throw new UsernameTakenError();
        }
      }

      const now = serverTimestamp();

      if (nextLower !== prevLower) {
        transaction.set(nextUsernameRef, {
          uid,
          username,
          createdAt: now,
        });
        transaction.delete(prevUsernameRef);
      }

      const showEdu = Boolean(payload.showEducationOnProfile);
      const profileUpdate: Record<string, unknown> = {
        username,
        usernameLower: nextLower,
        displayName: cleanDisplayName,
        avatarColor: payload.avatarColor,
        avatarPreset: payload.avatarPreset,
        avatarUrl: cleanAvatarUrl,
        avatarTransform: cleanAvatarUrl
          ? sanitizeImageTransform(payload.avatarTransform ?? currentProfile.avatarTransform)
          : { ...DEFAULT_IMAGE_TRANSFORM },
        bannerUrl: cleanBannerUrl,
        bannerTransform: cleanBannerUrl
          ? sanitizeImageTransform(payload.bannerTransform ?? currentProfile.bannerTransform)
          : { ...DEFAULT_IMAGE_TRANSFORM },
        accentColor: cleanAccent,
        avatarFrame: cleanFrame,
        bioStyle: cleanBioStyle,
        featuredAchievementId: cleanFeaturedAchievement,
        pinnedPostId: cleanPinnedPostId,
        bio: cleanBio,
        interests: cleanInterests,
        publicGradeLevel: showEdu ? cleanEducation : '',
        updatedAt: now,
      };

      transaction.update(profileRef, profileUpdate);

      const privateUpdate: Record<string, unknown> = {
        educationLevel: cleanEducation,
        updatedAt: now,
      };
      if (payload.showEducationOnProfile !== undefined) {
        privateUpdate.showEducationOnProfile = showEdu;
      }
      transaction.update(privateRef, privateUpdate);
    });
  } catch (error) {
    if (error instanceof UsernameTakenError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function updatePrivateSettings(
  uid: string,
  settings: PrivacySettingsUpdate,
): Promise<void> {
  const privatePath = `users/${uid}/private/account`;
  const cleanEdu = (settings.educationLevel ?? '').trim().slice(0, EDUCATION_MAX);

  try {
    const now = serverTimestamp();
    await updateDoc(doc(db, 'users', uid, 'private', 'account'), {
      profileVisibility: settings.profileVisibility,
      showInterestsOnProfile: settings.showInterestsOnProfile,
      showEducationOnProfile: settings.showEducationOnProfile,
      allowStudyGroupInvites: settings.allowStudyGroupInvites,
      updatedAt: now,
    });

    // Mirror only safe display flags onto /profiles/{uid} so Firestore rules
    // can enforce profileVisibility without exposing /users/{uid}/private/account.
    try {
      await updateDoc(doc(db, 'profiles', uid), {
        profileVisibility: settings.profileVisibility,
        showInterests: settings.showInterestsOnProfile,
        publicGradeLevel: settings.showEducationOnProfile ? cleanEdu : '',
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal if updated firestore.rules aren't published yet
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, privatePath);
  }
}

export async function pinPostToProfile(uid: string, postId: string): Promise<void> {
  const cleanId = postId.trim();
  if (cleanId && !/^[a-zA-Z0-9_-]{1,128}$/.test(cleanId)) {
    throw new Error('Invalid post ID.');
  }
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      pinnedPostId: cleanId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function setFeaturedAchievement(uid: string, achievementId: string): Promise<void> {
  const cleanId = VALID_ACHIEVEMENTS.has(achievementId) ? achievementId : '';
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      featuredAchievementId: cleanId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function syncJoinedCommunities(uid: string, communityIds: string[]): Promise<void> {
  const clean = sanitizeCommunityIds(communityIds);
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      joinedCommunityIds: clean,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if updated rules are not published yet; local state still persists
  }
}

// ---------------------------------------------------------------------------
// Following System (atomic transactions, prevents self-follow & duplicates)
// ---------------------------------------------------------------------------

function mapFollowEdge(snapId: string, d: DocumentData): FollowEdge {
  return {
    uid: typeof d.uid === 'string' && d.uid ? d.uid : snapId,
    username: typeof d.username === 'string' && d.username ? d.username : 'student',
    displayName: typeof d.displayName === 'string' ? d.displayName : '',
    avatarColor: sanitizeColor(d.avatarColor, 'cobalt'),
    avatarPreset: sanitizePreset(d.avatarPreset),
    avatarUrl:
      typeof d.avatarUrl === 'string' && d.avatarUrl ? getSafeHttpsHref(d.avatarUrl) ?? '' : '',
    createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
  };
}

export async function checkIsFollowing(myUid: string, targetUid: string): Promise<boolean> {
  if (!myUid || !targetUid || myUid === targetUid) return false;
  try {
    const snap = await getDoc(doc(db, 'profiles', myUid, 'following', targetUid));
    return snap.exists();
  } catch {
    return false;
  }
}

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code).toLowerCase() : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'permission-denied' ||
    code.endsWith('/permission-denied') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission-denied')
  );
}

/**
 * Reads exact follower & following counts from the ground-truth subcollections
 * within the Firestore rule query bound (`limit(50)`). Returns `null` for a side
 * if the user has 50+ edges (or if private/blocked), preserving the stored field.
 */
export async function fetchExactFollowCounts(
  uid: string,
): Promise<{ followerCount: number | null; followingCount: number | null }> {
  if (!uid) return { followerCount: null, followingCount: null };

  const [followersRes, followingRes] = await Promise.all([
    getDocs(query(collection(db, 'profiles', uid, 'followers'), limit(50)))
      .then((snap) => (snap.size < 50 ? snap.size : null))
      .catch(() => null),
    getDocs(query(collection(db, 'profiles', uid, 'following'), limit(50)))
      .then((snap) => (snap.size < 50 ? snap.size : null))
      .catch(() => null),
  ]);

  return {
    followerCount: followersRes,
    followingCount: followingRes,
  };
}

export async function followUser(
  me: StudentProfile,
  target: StudentProfile,
): Promise<{ followerCount: number; followingCount: number }> {
  if (me.uid === target.uid) {
    throw new ProfileInteractionError('You cannot follow your own account.');
  }

  const myProfileRef = doc(db, 'profiles', me.uid);
  const targetProfileRef = doc(db, 'profiles', target.uid);
  const followerEdgeRef = doc(db, 'profiles', target.uid, 'followers', me.uid);
  const followingEdgeRef = doc(db, 'profiles', me.uid, 'following', target.uid);

  let createdNewEdge = false;

  try {
    const result = await runTransaction(db, async (transaction) => {
      const [mySnap, targetSnap, existingEdge] = await Promise.all([
        transaction.get(myProfileRef),
        transaction.get(targetProfileRef),
        transaction.get(followerEdgeRef),
      ]);

      if (!targetSnap.exists()) {
        throw new ProfileInteractionError('This account is no longer available.');
      }

      const currentFollowers = Math.max(
        0,
        typeof targetSnap.data().followerCount === 'number'
          ? Math.floor(targetSnap.data().followerCount)
          : 0,
      );
      const currentFollowing = Math.max(
        0,
        mySnap.exists() && typeof mySnap.data().followingCount === 'number'
          ? Math.floor(mySnap.data().followingCount)
          : 0,
      );

      if (existingEdge.exists()) {
        createdNewEdge = false;
        return { followerCount: currentFollowers, followingCount: currentFollowing };
      }

      createdNewEdge = true;
      const now = serverTimestamp();

      transaction.set(followerEdgeRef, {
        uid: me.uid,
        username: me.username,
        displayName: (me.displayName || '').slice(0, DISPLAY_NAME_MAX),
        avatarColor: me.avatarColor,
        avatarPreset: me.avatarPreset,
        avatarUrl: me.avatarUrl || '',
        createdAt: now,
      });

      transaction.set(followingEdgeRef, {
        uid: target.uid,
        username: target.username,
        displayName: (target.displayName || '').slice(0, DISPLAY_NAME_MAX),
        avatarColor: target.avatarColor,
        avatarPreset: target.avatarPreset,
        avatarUrl: target.avatarUrl || '',
        createdAt: now,
      });

      transaction.update(targetProfileRef, { followerCount: currentFollowers + 1 });
      transaction.update(myProfileRef, { followingCount: currentFollowing + 1 });

      return {
        followerCount: currentFollowers + 1,
        followingCount: currentFollowing + 1,
      };
    });

    if (createdNewEdge) {
      const label = me.displayName || `@${me.username}`;
      void emitNotificationEvent({
        recipientId: target.uid,
        actorUsername: me.username,
        actorDisplayName: me.displayName,
        actorAvatarColor: me.avatarColor,
        actorAvatarPreset: me.avatarPreset,
        actorAvatarUrl: me.avatarUrl,
        type: 'new_follower',
        title: 'New follower',
        message: `${label} started following you`,
        targetType: 'profile',
        targetId: me.uid,
        targetUrl: `/u/${encodeURIComponent(me.username)}`,
        groupKey: `follow:${target.uid}`,
        idempotencyKey: `follow:${me.uid}:${target.uid}`,
      });
    }

    const [exactTarget, exactMe] = await Promise.all([
      fetchExactFollowCounts(target.uid),
      fetchExactFollowCounts(me.uid),
    ]);

    return {
      followerCount:
        exactTarget.followerCount !== null
          ? Math.max(1, exactTarget.followerCount)
          : result.followerCount,
      followingCount:
        exactMe.followingCount !== null
          ? Math.max(1, exactMe.followingCount)
          : result.followingCount,
    };
  } catch (error) {
    if (error instanceof ProfileInteractionError) throw error;
    handleFirestoreError(error, OperationType.WRITE, `profiles/${target.uid}/followers/${me.uid}`);
  }
}

export async function unfollowUser(
  myUid: string,
  targetUid: string,
): Promise<{ followerCount: number | null; followingCount: number }> {
  if (myUid === targetUid) {
    throw new ProfileInteractionError('You cannot unfollow your own account.');
  }

  const myProfileRef = doc(db, 'profiles', myUid);
  const targetProfileRef = doc(db, 'profiles', targetUid);
  const followerEdgeRef = doc(db, 'profiles', targetUid, 'followers', myUid);
  const followingEdgeRef = doc(db, 'profiles', myUid, 'following', targetUid);

  try {
    const txResult = await runTransaction(db, async (transaction) => {
      const [mySnap, targetSnap, followerSnap, followingSnap] = await Promise.all([
        transaction.get(myProfileRef),
        transaction.get(targetProfileRef),
        transaction.get(followerEdgeRef),
        transaction.get(followingEdgeRef),
      ]);

      const currentFollowers = Math.max(
        0,
        targetSnap.exists() && typeof targetSnap.data().followerCount === 'number'
          ? Math.floor(targetSnap.data().followerCount)
          : 0,
      );
      const currentFollowing = Math.max(
        0,
        mySnap.exists() && typeof mySnap.data().followingCount === 'number'
          ? Math.floor(mySnap.data().followingCount)
          : 0,
      );

      if (!followerSnap.exists() && !followingSnap.exists()) {
        return {
          followerCount: targetSnap.exists() ? currentFollowers : null,
          followingCount: currentFollowing,
        };
      }

      const nextFollowers =
        followerSnap.exists() && currentFollowers > 0 ? currentFollowers - 1 : currentFollowers;
      const nextFollowing =
        followingSnap.exists() && currentFollowing > 0 ? currentFollowing - 1 : currentFollowing;

      if (followerSnap.exists()) {
        transaction.delete(followerEdgeRef);
        if (targetSnap.exists() && currentFollowers > 0) {
          transaction.update(targetProfileRef, { followerCount: nextFollowers });
        }
      }
      if (followingSnap.exists()) {
        transaction.delete(followingEdgeRef);
        if (mySnap.exists() && currentFollowing > 0) {
          transaction.update(myProfileRef, { followingCount: nextFollowing });
        }
      }

      return {
        followerCount: targetSnap.exists() ? nextFollowers : null,
        followingCount: nextFollowing,
      };
    });

    const [exactTarget, exactMe] = await Promise.all([
      fetchExactFollowCounts(targetUid),
      fetchExactFollowCounts(myUid),
    ]);

    return {
      followerCount: exactTarget.followerCount ?? txResult.followerCount,
      followingCount: exactMe.followingCount ?? txResult.followingCount,
    };
  } catch (error) {
    if (error instanceof ProfileInteractionError) throw error;

    // Fallback when combined transaction hits permission-denied (for example if myProfileRef
    // counter was out of sync or target profile became private): first try the 2-doc target
    // transaction so target's followerCount still decrements atomically when allowed, then
    // fall back to direct edge deletion.
    if (isPermissionDeniedError(error)) {
      let targetTxSucceeded = false;
      try {
        await runTransaction(db, async (transaction) => {
          const [targetSnap, followerSnap] = await Promise.all([
            transaction.get(targetProfileRef),
            transaction.get(followerEdgeRef),
          ]);
          if (!followerSnap.exists()) return;
          transaction.delete(followerEdgeRef);
          const currentFollowers = Math.max(
            0,
            targetSnap.exists() && typeof targetSnap.data().followerCount === 'number'
              ? Math.floor(targetSnap.data().followerCount)
              : 0,
          );
          if (targetSnap.exists() && currentFollowers > 0) {
            transaction.update(targetProfileRef, { followerCount: currentFollowers - 1 });
          }
        });
        targetTxSucceeded = true;
      } catch {
        targetTxSucceeded = false;
      }

      if (!targetTxSucceeded) {
        await deleteDoc(followerEdgeRef).catch(() => undefined);
      }

      let followingCount = 0;
      try {
        followingCount = await runTransaction(db, async (transaction) => {
          const [mySnap, followingSnap] = await Promise.all([
            transaction.get(myProfileRef),
            transaction.get(followingEdgeRef),
          ]);
          const currentFollowing = Math.max(
            0,
            mySnap.exists() && typeof mySnap.data().followingCount === 'number'
              ? Math.floor(mySnap.data().followingCount)
              : 0,
          );
          const nextFollowing =
            followingSnap.exists() && currentFollowing > 0
              ? currentFollowing - 1
              : currentFollowing;
          if (followingSnap.exists()) {
            transaction.delete(followingEdgeRef);
            if (mySnap.exists() && currentFollowing > 0) {
              transaction.update(myProfileRef, { followingCount: nextFollowing });
            }
          }
          return nextFollowing;
        });
      } catch (ownerError) {
        try {
          await deleteDoc(followingEdgeRef);
          const mySnap = await getDoc(myProfileRef).catch(() => null);
          followingCount =
            mySnap && mySnap.exists() && typeof mySnap.data().followingCount === 'number'
              ? Math.max(0, Math.floor(mySnap.data().followingCount) - 1)
              : 0;
        } catch {
          handleFirestoreError(ownerError, OperationType.DELETE, `profiles/${myUid}/following/${targetUid}`);
        }
      }

      const [exactTarget, exactMe] = await Promise.all([
        fetchExactFollowCounts(targetUid),
        fetchExactFollowCounts(myUid),
      ]);

      let followerCount: number | null = exactTarget.followerCount;
      if (followerCount === null) {
        try {
          const targetSnap = await getDoc(targetProfileRef);
          if (targetSnap.exists() && typeof targetSnap.data().followerCount === 'number') {
            followerCount = Math.max(0, Math.floor(targetSnap.data().followerCount));
          }
        } catch {
          followerCount = null;
        }
      }

      return {
        followerCount,
        followingCount: exactMe.followingCount ?? followingCount,
      };
    }

    handleFirestoreError(error, OperationType.DELETE, `profiles/${targetUid}/followers/${myUid}`);
  }
}

export async function fetchFollowers(uid: string, maxLimit = FOLLOW_LIST_LIMIT): Promise<FollowEdge[]> {
  try {
    const q = query(
      collection(db, 'profiles', uid, 'followers'),
      orderBy('createdAt', 'desc'),
      limit(maxLimit),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapFollowEdge(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `profiles/${uid}/followers`);
  }
}

export async function fetchFollowing(uid: string, maxLimit = FOLLOW_LIST_LIMIT): Promise<FollowEdge[]> {
  try {
    const q = query(
      collection(db, 'profiles', uid, 'following'),
      orderBy('createdAt', 'desc'),
      limit(maxLimit),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapFollowEdge(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `profiles/${uid}/following`);
  }
}

// ---------------------------------------------------------------------------
// Blocking System (strictly owner-only /users/{uid}/blockedUsers/{blockedUid})
// ---------------------------------------------------------------------------

export async function checkIsBlocked(myUid: string, targetUid: string): Promise<boolean> {
  if (!myUid || !targetUid || myUid === targetUid) return false;
  try {
    const snap = await getDoc(doc(db, 'users', myUid, 'blockedUsers', targetUid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchBlockedUsers(myUid: string): Promise<BlockedUserEntry[]> {
  try {
    const q = query(
      collection(db, 'users', myUid, 'blockedUsers'),
      orderBy('createdAt', 'desc'),
      limit(BLOCKED_USERS_LIMIT),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid ?? myUid),
        blockedUid: String(data.blockedUid ?? d.id),
        blockedUsername: String(data.blockedUsername ?? 'student'),
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
      };
    });
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (code === 'permission-denied') return [];
    handleFirestoreError(error, OperationType.LIST, `users/${myUid}/blockedUsers`);
  }
}

export async function blockUser(
  myUid: string,
  targetUid: string,
  targetUsername: string,
): Promise<void> {
  if (myUid === targetUid) {
    throw new ProfileInteractionError('You cannot block your own account.');
  }

  try {
    // First remove any outgoing follow if present
    try {
      await unfollowUser(myUid, targetUid);
    } catch {
      // Non-fatal if already unfollowed or rules restrict
    }

    await setDoc(doc(db, 'users', myUid, 'blockedUsers', targetUid), {
      uid: myUid,
      blockedUid: targetUid,
      blockedUsername: targetUsername.slice(0, 20),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof ProfileInteractionError) throw error;
    handleFirestoreError(error, OperationType.CREATE, `users/${myUid}/blockedUsers/${targetUid}`);
  }
}

export async function unblockUser(myUid: string, targetUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', myUid, 'blockedUsers', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${myUid}/blockedUsers/${targetUid}`);
  }
}
