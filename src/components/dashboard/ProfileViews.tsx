import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Crop,
  Image as ImageIcon,
  Loader2,
  Palette,
  Pin,
  ShieldCheck,
  Sparkles,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { fetchUserPostsPage, type FeedPost } from '../../lib/feedService';
import {
  areImageTransformsEqual,
  DEFAULT_IMAGE_TRANSFORM,
  describeImageTransform,
  IMAGE_RECOMMENDED_SIZES,
  type ImageTransform,
} from '../../lib/imageTransform';
import {
  ACHIEVEMENT_CATALOG,
  ALLOWED_BIO_STYLES,
  ALLOWED_PROFILE_FRAMES,
  BIO_STYLES,
  getBioStyle,
  getProfileAccent,
  getRequiredThemeForBioStyle,
  getRequiredThemeForFrame,
  PROFILE_ACCENTS,
  PROFILE_FRAMES,
  type BioStyleId,
  type ProfileFrameId,
} from '../../lib/profileCosmetics';
import {
  checkUsernameAvailability,
  DISPLAY_NAME_MAX,
  formatJoinDate,
  updateStudentProfile,
  UsernameTakenError,
  type PrivateAccountSettings,
  type StudentProfile,
} from '../../lib/profileService';
import { validateExternalImageUrl } from '../../lib/richText';
import {
  ALLOWED_INTERESTS,
  AVATAR_COLORS,
  AVATAR_PRESETS,
  BIO_MAX,
  EDUCATION_LEVELS,
  normalizeUsername,
  USERNAME_MAX,
  validateUsername,
  type AvatarColorId,
  type AvatarPresetId,
  type InterestOption,
} from '../../lib/validation';
import { useTheme } from '../../contexts/ThemeContext';
import {
  getRequiredThemeForAnimation,
  PROFILE_ANIMATIONS,
  type ProfileAnimationId,
} from '../../lib/appThemes';
import { LockedMysteryOverlay } from '../LockedMysteryOverlay';
import { StudentAvatar } from '../StudentAvatar';
import { AchievementIcon } from '../profile/AchievementIcon';
import { ImageEditorModal } from '../profile/ImageEditorModal';
import { ProfileBanner } from '../profile/ProfileBanner';
import { ProfileBannerAnimation } from '../profile/ProfileBannerAnimation';
import { StudentProfileView } from '../profile/StudentProfileView';
import { ThemeStudioSection } from './ThemeStudioSection';

type ProfileViewProps = {
  profile: StudentProfile;
  privateAccount: PrivateAccountSettings;
  ownerJoinedCommunityIds?: string[];
  onToggleJoinCommunity?: (communityId: string) => void;
  onBrowseCommunities?: () => void;
  onEditClick: () => void;
  onProfileMutated?: () => Promise<void> | void;
};

/**
 * Owner's profile view inside /app dashboard (delegates to the full reusable StudentProfileView).
 */
export function ProfileView({
  profile,
  privateAccount,
  ownerJoinedCommunityIds,
  onToggleJoinCommunity,
  onBrowseCommunities,
  onEditClick,
  onProfileMutated,
}: ProfileViewProps) {
  return (
    <StudentProfileView
      profile={profile}
      viewerProfile={profile}
      privateAccount={privateAccount}
      ownerJoinedCommunityIds={ownerJoinedCommunityIds}
      onToggleJoinCommunity={onToggleJoinCommunity}
      onBrowseCommunities={onBrowseCommunities}
      onEditClick={onEditClick}
      onProfileMutated={onProfileMutated}
    />
  );
}

type EditSection = 'identity' | 'media' | 'customize';

type EditProfileViewProps = {
  uid: string;
  profile: StudentProfile;
  privateAccount: PrivateAccountSettings;
  onSaved: () => Promise<void>;
  onCancel: () => void;
};

export function EditProfileView({
  uid,
  profile,
  privateAccount,
  onSaved,
  onCancel,
}: EditProfileViewProps) {
  const [section, setSection] = useState<EditSection>('identity');

  // Identity fields
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio);
  const [interests, setInterests] = useState<InterestOption[]>(profile.interests);
  const [educationLevel, setEducationLevel] = useState(privateAccount.educationLevel);
  const [showEducation, setShowEducation] = useState(privateAccount.showEducationOnProfile);

  // Media fields (HTTPS external URLs + non-destructive crop/flip transforms + fallback)
  const [avatarUrlInput, setAvatarUrlInput] = useState(profile.avatarUrl);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [avatarTransform, setAvatarTransform] = useState<ImageTransform>(profile.avatarTransform);
  const [avatarUrlError, setAvatarUrlError] = useState<string | null>(null);
  const [avatarColor, setAvatarColor] = useState<AvatarColorId>(profile.avatarColor);
  const [avatarPreset, setAvatarPreset] = useState<AvatarPresetId>(profile.avatarPreset);

  const [bannerUrlInput, setBannerUrlInput] = useState(profile.bannerUrl);
  const [bannerUrl, setBannerUrl] = useState(profile.bannerUrl);
  const [bannerTransform, setBannerTransform] = useState<ImageTransform>(profile.bannerTransform);
  const [bannerUrlError, setBannerUrlError] = useState<string | null>(null);
  const [bannerLoadStatus, setBannerLoadStatus] = useState<
    'empty' | 'loading' | 'loaded' | 'error'
  >(profile.bannerUrl ? 'loading' : 'empty');

  const [imageEditor, setImageEditor] = useState<{
    mode: 'avatar' | 'banner';
    url: string;
    initialTransform: ImageTransform;
    isExisting: boolean;
  } | null>(null);

  const { isOwner, canUseTheme, myCosmetics, saveUserCosmetics } = useTheme();
  const initialAvatarFrame: ProfileFrameId = myCosmetics?.avatarFrame ?? profile.avatarFrame;
  const initialBioStyle: BioStyleId = myCosmetics?.bioStyle ?? profile.bioStyle;
  const initialProfileAnimation: ProfileAnimationId = myCosmetics?.profileAnimation ?? 'none';

  // Free customization fields
  const [accentColor, setAccentColor] = useState<AvatarColorId>(profile.accentColor);
  const [avatarFrame, setAvatarFrame] = useState<ProfileFrameId>(initialAvatarFrame);
  const [bioStyle, setBioStyle] = useState<BioStyleId>(initialBioStyle);
  const [profileAnimation, setProfileAnimation] =
    useState<ProfileAnimationId>(initialProfileAnimation);
  const [featuredAchievementId, setFeaturedAchievementId] = useState(
    profile.featuredAchievementId,
  );
  const [pinnedPostId, setPinnedPostId] = useState(profile.pinnedPostId);
  const [userPosts, setUserPosts] = useState<FeedPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);

  // Username availability
  const [usernameStatus, setUsernameStatus] = useState<
    'same' | 'checking' | 'available' | 'taken' | 'invalid'
  >('same');
  const [usernameFeedback, setUsernameFeedback] = useState<string | null>(null);

  // Form submission & unsaved guard
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  // Load owner's recent posts for the Pinned Post selector
  useEffect(() => {
    let cancelled = false;
    setLoadingPosts(true);
    void fetchUserPostsPage({ authorUid: uid, currentUid: uid, pageSize: 15 })
      .then((res) => {
        if (!cancelled) setUserPosts(res.posts);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingPosts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  // Track unsaved changes
  const isDirty = useMemo(() => {
    const initialInterests = [...profile.interests].sort().join(',');
    const currentInterests = [...interests].sort().join(',');
    return (
      displayName.trim() !== profile.displayName.trim() ||
      username.trim() !== profile.username.trim() ||
      bio.trim() !== profile.bio.trim() ||
      currentInterests !== initialInterests ||
      educationLevel !== privateAccount.educationLevel ||
      showEducation !== privateAccount.showEducationOnProfile ||
      avatarUrl !== profile.avatarUrl ||
      avatarUrlInput.trim() !== profile.avatarUrl ||
      !areImageTransformsEqual(avatarTransform, profile.avatarTransform) ||
      avatarColor !== profile.avatarColor ||
      avatarPreset !== profile.avatarPreset ||
      bannerUrl !== profile.bannerUrl ||
      bannerUrlInput.trim() !== profile.bannerUrl ||
      !areImageTransformsEqual(bannerTransform, profile.bannerTransform) ||
      accentColor !== profile.accentColor ||
      avatarFrame !== initialAvatarFrame ||
      bioStyle !== initialBioStyle ||
      profileAnimation !== initialProfileAnimation ||
      featuredAchievementId !== profile.featuredAchievementId ||
      pinnedPostId !== profile.pinnedPostId
    );
  }, [
    displayName,
    username,
    bio,
    interests,
    educationLevel,
    showEducation,
    avatarUrl,
    avatarUrlInput,
    avatarTransform,
    avatarColor,
    avatarPreset,
    bannerUrl,
    bannerUrlInput,
    bannerTransform,
    accentColor,
    avatarFrame,
    bioStyle,
    profileAnimation,
    initialAvatarFrame,
    initialBioStyle,
    initialProfileAnimation,
    featuredAchievementId,
    pinnedPostId,
    profile,
    privateAccount,
  ]);

  // Browser tab unload guard when dirty
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  // Debounced username uniqueness check
  useEffect(() => {
    const trimmed = username.trim();
    const err = validateUsername(trimmed);
    if (err) {
      setUsernameStatus('invalid');
      setUsernameFeedback(err);
      return;
    }

    if (normalizeUsername(trimmed) === profile.usernameLower) {
      setUsernameStatus('same');
      setUsernameFeedback(null);
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    setUsernameFeedback('Checking availability...');

    const timer = window.setTimeout(async () => {
      try {
        const res = await checkUsernameAvailability(trimmed, uid);
        if (cancelled) return;
        if (res.available) {
          setUsernameStatus('available');
          setUsernameFeedback('New username is available');
        } else {
          setUsernameStatus('taken');
          setUsernameFeedback(res.error ?? 'That username is already taken.');
        }
      } catch {
        if (cancelled) return;
        setUsernameStatus('same');
        setUsernameFeedback('Availability will be verified when saving.');
      }
    }, 380);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, profile.usernameLower, uid]);

  const openAvatarEditor = (raw = avatarUrlInput) => {
    setAvatarUrlError(null);
    const trimmed = raw.trim();
    if (!trimmed) {
      setAvatarUrl('');
      setAvatarTransform({ ...DEFAULT_IMAGE_TRANSFORM });
      return true;
    }
    const checked = validateExternalImageUrl(trimmed);
    if (!checked.valid) {
      setAvatarUrlError(checked.error);
      return false;
    }
    const isSame = checked.url === avatarUrl;
    setImageEditor({
      mode: 'avatar',
      url: checked.url,
      initialTransform: isSame ? avatarTransform : { ...DEFAULT_IMAGE_TRANSFORM },
      isExisting: isSame && Boolean(avatarUrl),
    });
    return true;
  };

  const openBannerEditor = (raw = bannerUrlInput) => {
    setBannerUrlError(null);
    const trimmed = raw.trim();
    if (!trimmed) {
      setBannerUrl('');
      setBannerTransform({ ...DEFAULT_IMAGE_TRANSFORM });
      return true;
    }
    const checked = validateExternalImageUrl(trimmed);
    if (!checked.valid) {
      setBannerUrlError(checked.error);
      return false;
    }
    const isSame = checked.url === bannerUrl;
    setImageEditor({
      mode: 'banner',
      url: checked.url,
      initialTransform: isSame ? bannerTransform : { ...DEFAULT_IMAGE_TRANSFORM },
      isExisting: isSame && Boolean(bannerUrl),
    });
    return true;
  };

  const toggleInterest = (item: InterestOption) => {
    setInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
    setError(null);
  };

  const handleRequestCancel = () => {
    if (isDirty && !saving) {
      setConfirmLeaveOpen(true);
    } else {
      onCancel();
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setSavedBanner(false);

    const err = validateUsername(username);
    if (err) {
      setUsernameStatus('invalid');
      setUsernameFeedback(err);
      setSection('identity');
      return;
    }
    if (usernameStatus === 'taken') {
      setSection('identity');
      return;
    }
    if (interests.length === 0) {
      setError('Select at least one interest.');
      setSection('identity');
      return;
    }

    // Auto-validate any typed image/banner URLs
    let resolvedAvatar = avatarUrl;
    let resolvedAvatarTransform = avatarTransform;
    if (avatarUrlInput.trim() !== avatarUrl) {
      const trimmed = avatarUrlInput.trim();
      if (!trimmed) {
        resolvedAvatar = '';
        resolvedAvatarTransform = { ...DEFAULT_IMAGE_TRANSFORM };
      } else {
        const checked = validateExternalImageUrl(trimmed);
        if (!checked.valid) {
          setAvatarUrlError(checked.error);
          setError(`Profile picture: ${checked.error}`);
          setSection('media');
          return;
        }
        resolvedAvatar = checked.url;
        resolvedAvatarTransform = { ...DEFAULT_IMAGE_TRANSFORM };
        setAvatarUrl(checked.url);
        setAvatarUrlInput(checked.url);
        setAvatarTransform(resolvedAvatarTransform);
      }
    }

    let resolvedBanner = bannerUrl;
    let resolvedBannerTransform = bannerTransform;
    if (bannerUrlInput.trim() !== bannerUrl) {
      const trimmed = bannerUrlInput.trim();
      if (!trimmed) {
        resolvedBanner = '';
        resolvedBannerTransform = { ...DEFAULT_IMAGE_TRANSFORM };
      } else {
        const checked = validateExternalImageUrl(trimmed);
        if (!checked.valid) {
          setBannerUrlError(checked.error);
          setError(`Profile banner: ${checked.error}`);
          setSection('media');
          return;
        }
        resolvedBanner = checked.url;
        resolvedBannerTransform = { ...DEFAULT_IMAGE_TRANSFORM };
        setBannerUrl(checked.url);
        setBannerUrlInput(checked.url);
        setBannerTransform(resolvedBannerTransform);
      }
    }

    setSaving(true);
    try {
      // Keep Firestore writes strictly compliant with deployed security rules by
      // storing extended frames/fonts/animations via the authenticated server cosmetics API
      // (so they sync globally across all avatars and are visible to other viewers).
      const frameReq = getRequiredThemeForFrame(avatarFrame);
      const bioReq = getRequiredThemeForBioStyle(bioStyle);
      const animReq = getRequiredThemeForAnimation(profileAnimation);
      const entitledFrame: ProfileFrameId = frameReq && !canUseTheme(frameReq) ? 'none' : avatarFrame;
      const entitledBio: BioStyleId = bioReq && !canUseTheme(bioReq) ? 'clean' : bioStyle;
      const entitledAnim: ProfileAnimationId = animReq && !canUseTheme(animReq) ? 'none' : profileAnimation;

      const isFirestoreFrame = (ALLOWED_PROFILE_FRAMES as string[]).includes(entitledFrame);
      const isFirestoreBio = (ALLOWED_BIO_STYLES as string[]).includes(entitledBio);
      const safeAvatarFrame: ProfileFrameId = isFirestoreFrame ? entitledFrame : 'none';
      const safeBioStyle: BioStyleId = isFirestoreBio ? entitledBio : 'clean';

      await saveUserCosmetics({
        username: username.trim(),
        avatarFrame: entitledFrame,
        bioStyle: entitledBio,
        profileAnimation: entitledAnim,
      });

      await updateStudentProfile(uid, profile, {
        displayName: displayName.trim(),
        username: username.trim(),
        avatarColor,
        avatarPreset,
        avatarUrl: resolvedAvatar,
        avatarTransform: resolvedAvatar ? resolvedAvatarTransform : { ...DEFAULT_IMAGE_TRANSFORM },
        bannerUrl: resolvedBanner,
        bannerTransform: resolvedBanner ? resolvedBannerTransform : { ...DEFAULT_IMAGE_TRANSFORM },
        accentColor,
        avatarFrame: safeAvatarFrame,
        bioStyle: safeBioStyle,
        featuredAchievementId,
        pinnedPostId,
        bio: bio.trim(),
        interests,
        educationLevel,
        showEducationOnProfile: showEducation,
      });
      await onSaved();
      setSavedBanner(true);
    } catch (errObj) {
      if (errObj instanceof UsernameTakenError) {
        setUsernameStatus('taken');
        setUsernameFeedback(errObj.message);
        setSection('identity');
      } else {
        const msg = errObj instanceof Error ? errObj.message : '';
        if (msg.includes('Missing or insufficient permissions')) {
          setError(
            'Permission denied while saving. Please publish the updated firestore.rules in your Firebase Console.',
          );
        } else {
          setError(msg || 'Could not save profile changes. Please try again.');
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const previewAccent = getProfileAccent(accentColor);
  const previewBioStyle = getBioStyle(bioStyle);
  const previewTitle = displayName.trim() || `@${username.trim() || profile.username}`;

  return (
    <div className="space-y-5">
      {/* LIVE PROFILE HEADER PREVIEW */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-2.5 text-[11px] font-medium text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
          <span>Live profile preview</span>
          {isDirty && (
            <span className="font-semibold text-amber-700 dark:text-amber-400">
              Unsaved changes
            </span>
          )}
        </div>
        <div className="relative">
          <ProfileBanner
            bannerUrl={bannerUrl}
            bannerTransform={bannerTransform}
            accentColor={accentColor}
            heightClass="h-28 sm:h-36"
            roundedClass=""
            onLoadStatusChange={setBannerLoadStatus}
          />
          {profileAnimation !== 'none' && (
            <ProfileBannerAnimation animation={profileAnimation} />
          )}
        </div>
        <div className="px-5 pb-5">
          <div className="-mt-10 flex items-end justify-between gap-3">
            <div className="inline-flex rounded-full bg-white p-1 shadow-sm dark:bg-[#0D1321]">
              <StudentAvatar
                username={username || profile.username}
                color={avatarColor}
                preset={avatarPreset}
                imageUrl={avatarUrl}
                imageTransform={avatarTransform}
                frame={avatarFrame}
                disableAutoCosmetics
                accentColor={accentColor}
                size="xl"
              />
            </div>
            <span
              className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold ${previewAccent.buttonClass}`}
            >
              Follow preview
            </span>
          </div>
          <div className="mt-3">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <p className="font-display text-lg font-bold text-slate-950 dark:text-slate-50">
                {previewTitle}
              </p>
              {displayName.trim() && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  @{username.trim() || profile.username}
                </span>
              )}
            </div>
            {bio.trim() && (
              <div className={`mt-1.5 max-w-[60ch] ${previewBioStyle.wrapperClass}`}>
                <p className={previewBioStyle.textClass}>{bio.trim()}</p>
              </div>
            )}
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              {formatJoinDate(profile.createdAt)}
              {showEducation && educationLevel ? ` · ${educationLevel}` : ''}
              {interests.length > 0 ? ` · ${interests.slice(0, 4).join(' · ')}` : ''}
            </p>
          </div>
        </div>
      </div>

      {/* EDIT FORM CARD */}
      <div className="rounded-2xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 pt-5 pb-4 dark:border-slate-800/80 sm:px-7">
          <div>
            <h1 className="font-display text-xl font-bold tracking-[-0.02em] text-slate-950 dark:text-slate-50">
              Edit &amp; customize profile
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Preview your identity, external media, and free cosmetics before saving.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            {[
              { id: 'identity' as const, label: 'Identity', icon: UserIcon },
              { id: 'media' as const, label: 'Picture & Banner', icon: ImageIcon },
              { id: 'customize' as const, label: 'Customize', icon: Palette },
            ].map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-800 dark:text-slate-50'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-7">
          {savedBanner && (
            <div
              role="status"
              className="mb-5 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              Profile updated successfully.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <p>{error}</p>
            </div>
          )}

          {/* SECTION 1: IDENTITY */}
          {section === 'identity' && (
            <div className="space-y-6">
              {/* Display name */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="edit-display-name"
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    Display name{' '}
                    <span className="font-normal text-slate-400 dark:text-slate-500">
                      (optional)
                    </span>
                  </label>
                  <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                    {displayName.length}/{DISPLAY_NAME_MAX}
                  </span>
                </div>
                <input
                  id="edit-display-name"
                  type="text"
                  maxLength={DISPLAY_NAME_MAX}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="A nickname or first name (no personal info required)"
                  className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-300 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600"
                />
              </div>

              {/* Username */}
              <div>
                <label
                  htmlFor="edit-username"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Unique username
                </label>
                <div className="relative mt-1.5">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-slate-400 dark:text-slate-500"
                  >
                    @
                  </span>
                  <input
                    id="edit-username"
                    type="text"
                    maxLength={USERNAME_MAX}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className={`block w-full rounded-lg border bg-white py-2.5 pr-10 pl-8 text-sm text-slate-900 transition-colors focus:border-cobalt-600 focus:outline-none dark:bg-slate-900 dark:text-slate-100 ${
                      usernameStatus === 'taken' || usernameStatus === 'invalid'
                        ? 'border-rose-400 dark:border-rose-500'
                        : usernameStatus === 'available'
                          ? 'border-emerald-400 dark:border-emerald-500'
                          : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
                    }`}
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
                    {usernameStatus === 'checking' && (
                      <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                    )}
                    {usernameStatus === 'available' && (
                      <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    )}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Your shareable link: <span className="font-mono">/u/{username.trim() || profile.username}</span>
                </p>
                {usernameFeedback && (
                  <p
                    className={`mt-1 text-xs ${
                      usernameStatus === 'available'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : usernameStatus === 'taken' || usernameStatus === 'invalid'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {usernameFeedback}
                  </p>
                )}
              </div>

              {/* Bio */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="edit-bio"
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    Short bio
                  </label>
                  <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                    {bio.length}/{BIO_MAX}
                  </span>
                </div>
                <textarea
                  id="edit-bio"
                  rows={3}
                  maxLength={BIO_MAX}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Share what you are learning, building, or into..."
                  className="mt-1.5 block w-full resize-none rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-300 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600"
                />
              </div>

              {/* Interests */}
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Interest tags
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {ALLOWED_INTERESTS.map((interest) => {
                    const selected = interests.includes(interest);
                    return (
                      <button
                        key={interest}
                        type="button"
                        onClick={() => toggleInterest(interest)}
                        aria-pressed={selected}
                        className={`flex min-h-[42px] items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                          selected
                            ? 'border-cobalt-600 bg-cobalt-50 text-cobalt-800 dark:border-cobalt-500 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>{interest}</span>
                        {selected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional grade level (private by default) */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                <label
                  htmlFor="edit-education"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Grade level / year of study{' '}
                  <span className="font-normal text-slate-400 dark:text-slate-500">(optional)</span>
                </label>
                <select
                  id="edit-education"
                  value={educationLevel}
                  onChange={(e) => setEducationLevel(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 hover:border-slate-300 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100"
                >
                  <option value="">Prefer not to specify</option>
                  {EDUCATION_LEVELS.map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
                <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
                  <span>
                    Show grade level on my public student profile (private by default; school names
                    are never collected)
                  </span>
                  <input
                    type="checkbox"
                    checked={showEducation}
                    onChange={(e) => setShowEducation(e.target.checked)}
                    className="h-4 w-4 shrink-0 rounded accent-cobalt-600"
                  />
                </label>
              </div>
            </div>
          )}

          {/* SECTION 2: PROFILE PICTURE & BANNER */}
          {section === 'media' && (
            <div className="space-y-7">
              {/* External Profile Picture URL */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/50 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Profile picture URL
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Paste a direct HTTPS image link to trim, zoom, flip, or rotate before saving.
                      Falls back to your avatar preset if empty or unavailable.
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-cobalt-700 dark:text-cobalt-400">
                      {IMAGE_RECOMMENDED_SIZES.avatar.summary}
                    </p>
                  </div>
                  {avatarUrl && (
                    <div className="flex shrink-0 items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openAvatarEditor(avatarUrl)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
                      >
                        <Crop className="h-3.5 w-3.5" />
                        Adjust
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAvatarUrl('');
                          setAvatarUrlInput('');
                          setAvatarTransform({ ...DEFAULT_IMAGE_TRANSFORM });
                          setAvatarUrlError(null);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 dark:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="url"
                    value={avatarUrlInput}
                    onChange={(e) => {
                      setAvatarUrlInput(e.target.value);
                      if (avatarUrlError) setAvatarUrlError(null);
                      if (!e.target.value.trim()) {
                        setAvatarUrl('');
                        setAvatarTransform({ ...DEFAULT_IMAGE_TRANSFORM });
                      }
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text').trim();
                      const check = validateExternalImageUrl(pasted);
                      if (check.valid) {
                        e.preventDefault();
                        setAvatarUrlError(null);
                        setAvatarUrlInput(check.url);
                        setImageEditor({
                          mode: 'avatar',
                          url: check.url,
                          initialTransform:
                            check.url === avatarUrl
                              ? avatarTransform
                              : { ...DEFAULT_IMAGE_TRANSFORM },
                          isExisting: check.url === avatarUrl && Boolean(avatarUrl),
                        });
                      }
                    }}
                    placeholder="https://images.example.org/avatar.png"
                    aria-label="Profile picture HTTPS URL"
                    className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => openAvatarEditor()}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
                  >
                    <Crop className="h-3.5 w-3.5" />
                    Edit &amp; trim
                  </button>
                </div>
                {avatarUrlError && (
                  <p className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                    {avatarUrlError}
                  </p>
                )}
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  HTTPS only · Max 500 characters · SVG images blocked · Never uploaded to storage.
                  {avatarUrl && describeImageTransform(avatarTransform) && (
                    <span className="ml-1.5 font-medium text-slate-700 dark:text-slate-300">
                      ({describeImageTransform(avatarTransform)})
                    </span>
                  )}
                </p>
              </div>

              {/* Default Avatar Fallback Colour & Preset */}
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Default avatar colour
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2.5">
                    {AVATAR_COLORS.map((color) => {
                      const active = avatarColor === color.id;
                      return (
                        <button
                          key={color.id}
                          type="button"
                          onClick={() => setAvatarColor(color.id)}
                          aria-label={`${color.label} avatar colour`}
                          aria-pressed={active}
                          className={`flex h-9 w-9 items-center justify-center rounded-full ${color.bg} transition-transform ${
                            active
                              ? 'scale-105 ring-2 ring-cobalt-600 ring-offset-2 dark:ring-cobalt-400 dark:ring-offset-[#0D1321]'
                              : 'hover:scale-105'
                          }`}
                        >
                          {active && <Check className="h-4 w-4 text-white" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Default avatar icon
                  </p>
                  <div className="mt-2.5 grid grid-cols-4 gap-2">
                    {AVATAR_PRESETS.map((preset) => {
                      const active = avatarPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setAvatarPreset(preset.id)}
                          aria-pressed={active}
                          className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-cobalt-600 bg-cobalt-50/70 text-cobalt-800 dark:border-cobalt-500 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800'
                          }`}
                        >
                          <StudentAvatar
                            username={username || profile.username}
                            color={avatarColor}
                            preset={preset.id}
                            size="xs"
                          />
                          <span className="truncate">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* External Profile Banner URL */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/50 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Profile banner URL
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Paste a direct HTTPS image link to trim, zoom, flip, or rotate before saving.
                      Uses an accent-tinted default banner when empty.
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-cobalt-700 dark:text-cobalt-400">
                      {IMAGE_RECOMMENDED_SIZES.banner.summary}
                    </p>
                  </div>
                  {bannerUrl && (
                    <div className="flex shrink-0 items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openBannerEditor(bannerUrl)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
                      >
                        <Crop className="h-3.5 w-3.5" />
                        Adjust
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBannerUrl('');
                          setBannerUrlInput('');
                          setBannerTransform({ ...DEFAULT_IMAGE_TRANSFORM });
                          setBannerUrlError(null);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 dark:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="url"
                    value={bannerUrlInput}
                    onChange={(e) => {
                      setBannerUrlInput(e.target.value);
                      if (bannerUrlError) setBannerUrlError(null);
                      if (!e.target.value.trim()) {
                        setBannerUrl('');
                        setBannerTransform({ ...DEFAULT_IMAGE_TRANSFORM });
                      }
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text').trim();
                      const check = validateExternalImageUrl(pasted);
                      if (check.valid) {
                        e.preventDefault();
                        setBannerUrlError(null);
                        setBannerUrlInput(check.url);
                        setImageEditor({
                          mode: 'banner',
                          url: check.url,
                          initialTransform:
                            check.url === bannerUrl
                              ? bannerTransform
                              : { ...DEFAULT_IMAGE_TRANSFORM },
                          isExisting: check.url === bannerUrl && Boolean(bannerUrl),
                        });
                      }
                    }}
                    placeholder="https://images.example.org/banner.jpg"
                    aria-label="Profile banner HTTPS URL"
                    className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => openBannerEditor()}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
                  >
                    <Crop className="h-3.5 w-3.5" />
                    Edit &amp; trim
                  </button>
                </div>
                {bannerUrlError && (
                  <p className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                    {bannerUrlError}
                  </p>
                )}
                {bannerUrl && bannerLoadStatus === 'error' && (
                  <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">
                    That banner image could not be loaded. Visitors will see your default accent
                    banner unless you replace the URL.
                  </p>
                )}
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  HTTPS only · Max 500 characters · SVG images blocked · Never uploaded to storage.
                  {bannerUrl && describeImageTransform(bannerTransform) && (
                    <span className="ml-1.5 font-medium text-slate-700 dark:text-slate-300">
                      ({describeImageTransform(bannerTransform)})
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* SECTION 3: ALL-IN-ONE APPEARANCE & PROFILE CUSTOMIZATION */}
          {section === 'customize' && (
            <div className="space-y-7">
              <ThemeStudioSection
                embedded
                onPackSelected={(pack) => {
                  if (pack.frameId) setAvatarFrame(pack.frameId);
                  if (pack.bioStyleId) setBioStyle(pack.bioStyleId);
                  if (pack.animationId) setProfileAnimation(pack.animationId);
                }}
              />
              {/* Profile accent colour */}
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Profile accent colour
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Styles your default banner, tab indicator, featured badge, and primary button.
                </p>
                <div className="mt-3 flex flex-wrap gap-2.5">
                  {PROFILE_ACCENTS.map((item) => {
                    const active = accentColor === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAccentColor(item.id)}
                        aria-pressed={active}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                          active
                            ? 'border-slate-900 bg-slate-50 text-slate-950 dark:border-slate-200 dark:bg-slate-800 dark:text-slate-50'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        <span className={`h-4 w-4 rounded-full ${item.swatchClass}`} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Avatar frame */}
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Avatar frame
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Updates across your profile, sidebar icon, posts, and comments for everyone.
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {PROFILE_FRAMES.filter(
                    (f) =>
                      !f.requiredTheme ||
                      isOwner ||
                      canUseTheme(f.requiredTheme) ||
                      Boolean(f.showMysteryTeaserWhenLocked),
                  ).map((frame) => {
                    const isLocked = Boolean(
                      frame.requiredTheme && !canUseTheme(frame.requiredTheme),
                    );
                    const active = !isLocked && avatarFrame === frame.id;
                    return (
                      <button
                        key={frame.id}
                        type="button"
                        disabled={isLocked}
                        aria-disabled={isLocked}
                        aria-label={isLocked ? 'Locked mystery avatar frame' : frame.label}
                        onClick={() => {
                          if (!isLocked) setAvatarFrame(frame.id);
                        }}
                        aria-pressed={active}
                        className={`relative flex flex-col items-center gap-2 overflow-hidden rounded-xl border p-3.5 text-center transition-colors ${
                          isLocked
                            ? 'cursor-not-allowed border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40'
                            : active
                              ? `${previewAccent.borderClass} ${previewAccent.softBgClass}`
                              : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div
                          className={`flex flex-col items-center gap-2 ${
                            isLocked ? 'pointer-events-none select-none blur-[3px]' : ''
                          }`}
                        >
                          <StudentAvatar
                            username={username || profile.username}
                            color={avatarColor}
                            preset={avatarPreset}
                            imageUrl={avatarUrl}
                            imageTransform={avatarTransform}
                            frame={frame.id}
                            disableAutoCosmetics
                            accentColor={accentColor}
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

              {/* Bio styling */}
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Bio typography style
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {BIO_STYLES.filter(
                    (b) =>
                      !b.requiredTheme ||
                      isOwner ||
                      canUseTheme(b.requiredTheme) ||
                      Boolean(b.showMysteryTeaserWhenLocked),
                  ).map((styleOpt) => {
                    const isLocked = Boolean(
                      styleOpt.requiredTheme && !canUseTheme(styleOpt.requiredTheme),
                    );
                    const active = !isLocked && bioStyle === styleOpt.id;
                    return (
                      <button
                        key={styleOpt.id}
                        type="button"
                        disabled={isLocked}
                        aria-disabled={isLocked}
                        aria-label={isLocked ? 'Locked mystery bio font' : styleOpt.label}
                        onClick={() => {
                          if (!isLocked) setBioStyle(styleOpt.id);
                        }}
                        aria-pressed={active}
                        className={`relative flex flex-col items-start overflow-hidden rounded-xl border p-3.5 text-left transition-colors ${
                          isLocked
                            ? 'cursor-not-allowed border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40'
                            : active
                              ? `${previewAccent.borderClass} ${previewAccent.softBgClass}`
                              : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div
                          className={
                            isLocked ? 'pointer-events-none select-none blur-[3px]' : ''
                          }
                        >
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
                              !isLocked && styleOpt.id === 'sketch'
                                ? 'font-sketch-body text-xs'
                                : ''
                            }`}
                          >
                            {isLocked ? 'Restricted font style' : styleOpt.description}
                          </span>
                        </div>
                        {isLocked && <LockedMysteryOverlay compact />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Profile header animation */}
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Profile banner animation
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {PROFILE_ANIMATIONS.filter(
                    (a) =>
                      !a.requiredTheme ||
                      isOwner ||
                      canUseTheme(a.requiredTheme) ||
                      Boolean(a.showMysteryTeaserWhenLocked),
                  ).map((animOpt) => {
                    const isLocked = Boolean(
                      animOpt.requiredTheme && !canUseTheme(animOpt.requiredTheme),
                    );
                    const active = !isLocked && profileAnimation === animOpt.id;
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
                                : 'from-cobalt-600/90 to-indigo-700/90';

                    return (
                      <button
                        key={animOpt.id}
                        type="button"
                        disabled={isLocked}
                        aria-disabled={isLocked}
                        aria-label={isLocked ? 'Locked mystery profile animation' : animOpt.label}
                        onClick={() => {
                          if (!isLocked) setProfileAnimation(animOpt.id);
                        }}
                        aria-pressed={active}
                        className={`relative flex flex-col items-start overflow-hidden rounded-xl border p-3.5 text-left transition-colors ${
                          isLocked
                            ? 'cursor-not-allowed border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40'
                            : active
                              ? `${previewAccent.borderClass} ${previewAccent.softBgClass}`
                              : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div
                          className={`w-full ${
                            isLocked ? 'pointer-events-none select-none blur-[3px]' : ''
                          }`}
                        >
                          <div
                            className={`relative mb-2.5 h-14 w-full overflow-hidden rounded-lg border border-slate-200/80 bg-gradient-to-r dark:border-slate-700 ${previewBg}`}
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
                            {isLocked ? 'Restricted profile animation' : animOpt.description}
                          </span>
                        </div>
                        {isLocked && <LockedMysteryOverlay compact />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Featured achievement selector */}
              <div>
                <label
                  htmlFor="edit-featured-achievement"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  <Sparkles className="h-4 w-4 text-slate-400" />
                  Featured achievement
                </label>
                <select
                  id="edit-featured-achievement"
                  value={featuredAchievementId}
                  onChange={(e) => setFeaturedAchievementId(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="">Automatic (latest unlocked badge)</option>
                  {ACHIEVEMENT_CATALOG.map((ach) => (
                    <option key={ach.id} value={ach.id}>
                      {ach.title} — {ach.category} ({ach.rarity.charAt(0).toUpperCase() + ach.rarity.slice(1)})
                    </option>
                  ))}
                </select>
                {featuredAchievementId && (
                  <div className="mt-2.5 flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                    <AchievementIcon id={featuredAchievementId} px={34} />
                    <span>Displays on your Overview tab once unlocked.</span>
                  </div>
                )}
              </div>

              {/* Pinned post selector */}
              <div>
                <label
                  htmlFor="edit-pinned-post"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  <Pin className="h-4 w-4 text-slate-400" />
                  Pinned post
                </label>
                <select
                  id="edit-pinned-post"
                  value={pinnedPostId}
                  onChange={(e) => setPinnedPostId(e.target.value)}
                  disabled={loadingPosts}
                  className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="">No pinned post</option>
                  {userPosts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {(p.title || p.content).slice(0, 78)}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  You can also pin or unpin any post directly from your profile&apos;s Posts tab.
                </p>
              </div>
            </div>
          )}

          {/* Privacy note + Footer actions */}
          <div className="mt-7 flex flex-col justify-between gap-3 border-t border-slate-100 pt-5 dark:border-slate-800/80 sm:flex-row sm:items-center">
            <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400 shrink-0" />
              Email, phone, and school info are never collected or shown publicly.
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleRequestCancel}
                disabled={saving}
                className="inline-flex min-h-[42px] items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {isDirty ? 'Cancel' : 'Back to profile'}
              </button>
              <button
                type="submit"
                disabled={saving || usernameStatus === 'taken' || usernameStatus === 'checking'}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg px-5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${previewAccent.buttonClass}`}
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  'Save changes'
                )}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Unsaved changes confirmation dialog */}
      {confirmLeaveOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsaved-profile-title"
        >
          <div
            onClick={() => setConfirmLeaveOpen(false)}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0D1321]">
            <h2
              id="unsaved-profile-title"
              className="font-display text-base font-bold text-slate-950 dark:text-slate-50"
            >
              Discard unsaved changes?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              You have made changes to your profile that have not been saved yet.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmLeaveOpen(false)}
                className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmLeaveOpen(false);
                  onCancel();
                }}
                className="inline-flex min-h-[38px] items-center rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Interactive trim / zoom / flip / rotate image pop-up */}
      <ImageEditorModal
        open={Boolean(imageEditor)}
        mode={imageEditor?.mode ?? 'avatar'}
        imageUrl={imageEditor?.url ?? ''}
        initialTransform={imageEditor?.initialTransform}
        onApply={(nextTransform) => {
          if (!imageEditor) return;
          if (imageEditor.mode === 'avatar') {
            setAvatarUrl(imageEditor.url);
            setAvatarUrlInput(imageEditor.url);
            setAvatarTransform(nextTransform);
            setAvatarUrlError(null);
          } else {
            setBannerUrl(imageEditor.url);
            setBannerUrlInput(imageEditor.url);
            setBannerTransform(nextTransform);
            setBannerUrlError(null);
          }
          setImageEditor(null);
        }}
        onCancel={() => {
          if (imageEditor) {
            if (imageEditor.mode === 'avatar') {
              setAvatarUrlInput(avatarUrl);
            } else {
              setBannerUrlInput(bannerUrl);
            }
          }
          setImageEditor(null);
        }}
        onRemoveImage={
          imageEditor?.isExisting
            ? () => {
                if (imageEditor.mode === 'avatar') {
                  setAvatarUrl('');
                  setAvatarUrlInput('');
                  setAvatarTransform({ ...DEFAULT_IMAGE_TRANSFORM });
                  setAvatarUrlError(null);
                } else {
                  setBannerUrl('');
                  setBannerUrlInput('');
                  setBannerTransform({ ...DEFAULT_IMAGE_TRANSFORM });
                  setBannerUrlError(null);
                }
                setImageEditor(null);
              }
            : undefined
        }
      />
    </div>
  );
}
