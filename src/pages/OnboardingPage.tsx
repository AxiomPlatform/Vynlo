import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Crop,
  Loader2,
  LogOut,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { BetaTag } from '../components/BetaTag';
import { StudentAvatar } from '../components/StudentAvatar';
import { ThemeToggle } from '../components/ThemeToggle';
import { ImageEditorModal } from '../components/profile/ImageEditorModal';
import { ProfileBanner } from '../components/profile/ProfileBanner';
import { useAuth } from '../contexts/AuthContext';
import {
  DEFAULT_IMAGE_TRANSFORM,
  describeImageTransform,
  IMAGE_RECOMMENDED_SIZES,
  type ImageTransform,
} from '../lib/imageTransform';
import {
  BIO_STYLES,
  getBioStyle,
  getProfileAccent,
  PROFILE_ACCENTS,
  PROFILE_FRAMES,
  type BioStyleId,
  type ProfileFrameId,
} from '../lib/profileCosmetics';
import {
  checkUsernameAvailability,
  completeOnboardingTransaction,
  DISPLAY_NAME_MAX,
  UsernameTakenError,
} from '../lib/profileService';
import { validateExternalImageUrl } from '../lib/richText';
import {
  ALLOWED_INTERESTS,
  AVATAR_COLORS,
  AVATAR_PRESETS,
  BIO_MAX,
  EDUCATION_LEVELS,
  USERNAME_MAX,
  validateUsername,
  type AvatarColorId,
  type AvatarPresetId,
  type InterestOption,
} from '../lib/validation';

const STEPS = [
  { number: 1, title: 'Your identity' },
  { number: 2, title: 'Customize profile' },
  { number: 3, title: 'Your interests' },
  { number: 4, title: 'Your education' },
] as const;

export function OnboardingPage() {
  const { user, refreshAuthAndProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: Identity
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState(() => user?.displayName ?? '');
  const [avatarColor, setAvatarColor] = useState<AvatarColorId>('cobalt');
  const [avatarPreset, setAvatarPreset] = useState<AvatarPresetId>('initials');
  const [bio, setBio] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [usernameFeedback, setUsernameFeedback] = useState<string | null>(null);

  // Step 2: Picture, banner & free customization (optional)
  const [avatarUrlInput, setAvatarUrlInput] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarTransform, setAvatarTransform] = useState<ImageTransform>({
    ...DEFAULT_IMAGE_TRANSFORM,
  });
  const [avatarUrlError, setAvatarUrlError] = useState<string | null>(null);

  const [bannerUrlInput, setBannerUrlInput] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [bannerTransform, setBannerTransform] = useState<ImageTransform>({
    ...DEFAULT_IMAGE_TRANSFORM,
  });
  const [bannerUrlError, setBannerUrlError] = useState<string | null>(null);
  const [bannerLoadStatus, setBannerLoadStatus] = useState<
    'empty' | 'loading' | 'loaded' | 'error'
  >('empty');

  const [accentColor, setAccentColor] = useState<AvatarColorId>('cobalt');
  const [accentTouched, setAccentTouched] = useState(false);
  const [avatarFrame, setAvatarFrame] = useState<ProfileFrameId>('none');
  const [bioStyle, setBioStyle] = useState<BioStyleId>('clean');

  const [imageEditor, setImageEditor] = useState<{
    mode: 'avatar' | 'banner';
    url: string;
    initialTransform: ImageTransform;
    isExisting: boolean;
  } | null>(null);

  // Step 3: Interests
  const [interests, setInterests] = useState<InterestOption[]>([]);

  // Step 4: Education (optional, private by default)
  const [educationLevel, setEducationLevel] = useState('');
  const [showEducationOnProfile, setShowEducationOnProfile] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Debounced live username availability check
  useEffect(() => {
    const trimmed = username.trim();
    if (!trimmed) {
      setUsernameStatus('idle');
      setUsernameFeedback(null);
      return;
    }

    const formatError = validateUsername(trimmed);
    if (formatError) {
      setUsernameStatus('invalid');
      setUsernameFeedback(formatError);
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    setUsernameFeedback('Checking availability...');

    const timer = window.setTimeout(async () => {
      try {
        const res = await checkUsernameAvailability(trimmed, user?.uid);
        if (cancelled) return;
        if (res.available) {
          setUsernameStatus('available');
          setUsernameFeedback('Username is available');
        } else {
          setUsernameStatus('taken');
          setUsernameFeedback(res.error ?? 'That username is already taken.');
        }
      } catch {
        if (cancelled) return;
        setUsernameStatus('idle');
        setUsernameFeedback('We will double-check uniqueness when saving.');
      }
    }, 380);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, user?.uid]);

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
    setSubmitError(null);
  };

  const canProceedStep1 =
    !validateUsername(username) &&
    usernameStatus !== 'taken' &&
    usernameStatus !== 'checking';

  const handleNextFromStep1 = () => {
    setSubmitError(null);
    const err = validateUsername(username);
    if (err) {
      setUsernameStatus('invalid');
      setUsernameFeedback(err);
      return;
    }
    if (usernameStatus === 'taken') return;
    setStep(2);
  };

  const handleNextFromStep2 = () => {
    setSubmitError(null);
    if (avatarUrlInput.trim() !== avatarUrl) {
      const trimmed = avatarUrlInput.trim();
      if (!trimmed) {
        setAvatarUrl('');
        setAvatarTransform({ ...DEFAULT_IMAGE_TRANSFORM });
      } else {
        const check = validateExternalImageUrl(trimmed);
        if (!check.valid) {
          setAvatarUrlError(check.error);
          return;
        }
        setAvatarUrl(check.url);
        setAvatarUrlInput(check.url);
        setAvatarTransform({ ...DEFAULT_IMAGE_TRANSFORM });
      }
    }
    if (bannerUrlInput.trim() !== bannerUrl) {
      const trimmed = bannerUrlInput.trim();
      if (!trimmed) {
        setBannerUrl('');
        setBannerTransform({ ...DEFAULT_IMAGE_TRANSFORM });
      } else {
        const check = validateExternalImageUrl(trimmed);
        if (!check.valid) {
          setBannerUrlError(check.error);
          return;
        }
        setBannerUrl(check.url);
        setBannerUrlInput(check.url);
        setBannerTransform({ ...DEFAULT_IMAGE_TRANSFORM });
      }
    }
    setStep(3);
  };

  const handleNextFromStep3 = () => {
    setSubmitError(null);
    if (interests.length === 0) {
      setSubmitError('Select at least one interest so we can tailor your space.');
      return;
    }
    setStep(4);
  };

  const handleFinish = async (skipEducation = false) => {
    if (!user || submitting) return;
    setSubmitError(null);

    const err = validateUsername(username);
    if (err) {
      setStep(1);
      setUsernameStatus('invalid');
      setUsernameFeedback(err);
      return;
    }

    if (interests.length === 0) {
      setStep(3);
      setSubmitError('Please select at least one interest.');
      return;
    }

    setSubmitting(true);
    try {
      await completeOnboardingTransaction(user.uid, {
        username: username.trim(),
        displayName: displayName.trim(),
        avatarColor,
        avatarPreset,
        avatarUrl,
        avatarTransform,
        bannerUrl,
        bannerTransform,
        accentColor,
        avatarFrame,
        bioStyle,
        bio: bio.trim(),
        interests,
        educationLevel: skipEducation ? '' : educationLevel,
        showEducationOnProfile: skipEducation ? false : showEducationOnProfile,
      });
      await refreshAuthAndProfile();
      navigate('/app', { replace: true });
    } catch (error) {
      if (error instanceof UsernameTakenError) {
        setStep(1);
        setUsernameStatus('taken');
        setUsernameFeedback(error.message);
      } else {
        const msg = error instanceof Error ? error.message : '';
        if (msg.includes('Missing or insufficient permissions')) {
          setSubmitError(
            'Permission denied while creating your profile. Please publish the latest firestore.rules in your Firebase Console.',
          );
        } else {
          setSubmitError(
            msg ||
              'Could not save your profile right now. Please make sure your email is verified and try again.',
          );
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const previewAccent = getProfileAccent(accentColor);
  const previewBioStyle = getBioStyle(bioStyle);
  const previewTitle = displayName.trim() || `@${username.trim() || 'your_username'}`;

  const renderLivePreviewCard = (compact = false) => (
    <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900/60">
      <ProfileBanner
        bannerUrl={bannerUrl}
        bannerTransform={bannerTransform}
        accentColor={accentColor}
        heightClass={compact ? 'h-20 sm:h-24' : 'h-24 sm:h-28'}
        roundedClass=""
        onLoadStatusChange={setBannerLoadStatus}
      />
      <div className="px-4 pb-4">
        <div className="-mt-8 flex items-end justify-between gap-2">
          <div className="inline-flex rounded-full bg-white p-1 shadow-sm dark:bg-[#0D1321]">
            <StudentAvatar
              username={username || 'VN'}
              color={avatarColor}
              preset={avatarPreset}
              imageUrl={avatarUrl}
              imageTransform={avatarTransform}
              frame={avatarFrame}
              accentColor={accentColor}
              size="lg"
            />
          </div>
          <span
            className={`rounded-md px-2.5 py-1 text-[10px] font-semibold ${previewAccent.buttonClass}`}
          >
            Live preview
          </span>
        </div>
        <div className="mt-2">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <p className="truncate font-display text-base font-bold text-slate-950 dark:text-slate-50">
              {previewTitle}
            </p>
            {displayName.trim() && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                @{username.trim() || 'your_username'}
              </span>
            )}
          </div>
          {bio.trim() ? (
            <div className={`mt-1 ${previewBioStyle.wrapperClass}`}>
              <p className={`line-clamp-2 ${previewBioStyle.textClass}`}>{bio.trim()}</p>
            </div>
          ) : (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Your optional bio will appear here.
            </p>
          )}
          {interests.length > 0 && (
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {interests.slice(0, 4).join(' · ')}
              {showEducationOnProfile && educationLevel ? ` · ${educationLevel}` : ''}
            </p>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-[#0F172A] dark:bg-[#090D16] dark:text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-slate-200/80 bg-white dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <span className="inline-flex items-center gap-2 font-display text-[1.25rem] font-extrabold tracking-[-0.03em] text-slate-900 dark:text-slate-50">
            <span>
              vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
            </span>
            <BetaTag />
          </span>

          <div className="flex items-center gap-3">
            <ThemeToggle variant="icon" />
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100"
            >
              <LogOut className="h-4 w-4" />
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-6 sm:py-12">
        <div className="w-full max-w-[620px]">
          {/* Progress Indicator */}
          <div className="mb-6">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-cobalt-700 dark:text-cobalt-400">
                Step {step} of {STEPS.length} · {STEPS[step - 1].title}
              </span>
              <span className="font-mono tabular-nums">
                {Math.round((step / STEPS.length) * 100)}%
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-4 gap-2" aria-hidden="true">
              {STEPS.map((s) => (
                <div
                  key={s.number}
                  className={`h-1.5 rounded-full transition-colors duration-200 ${
                    s.number <= step ? 'bg-cobalt-600' : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_16px_40px_-24px_rgba(15,23,42,0.14)] dark:border-slate-800 dark:bg-[#0D1321] dark:shadow-[0_18px_44px_-24px_rgba(0,0,0,0.7)] sm:p-8">
            {submitError && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <p className="leading-snug">{submitError}</p>
              </div>
            )}

            {/* STEP 1 — Your identity */}
            {step === 1 && (
              <div>
                <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
                  Set up your identity
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Pick a unique username and fallback avatar. No real name required.
                </p>

                <div className="mt-5">{renderLivePreviewCard(true)}</div>

                {/* Display name (optional) */}
                <div className="mt-5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="onboarding-display-name"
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
                    id="onboarding-display-name"
                    type="text"
                    maxLength={DISPLAY_NAME_MAX}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="A nickname or first name"
                    className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600"
                  />
                </div>

                {/* Username */}
                <div className="mt-4">
                  <label
                    htmlFor="onboarding-username"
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
                      id="onboarding-username"
                      type="text"
                      maxLength={USERNAME_MAX}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="study_maya"
                      className={`block w-full rounded-lg border bg-white py-2.5 pr-10 pl-8 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-cobalt-600 focus:outline-none dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 ${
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
                  {usernameFeedback ? (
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
                  ) : (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      3–20 characters: letters, numbers, and underscores only.
                    </p>
                  )}
                </div>

                {/* Default Avatar Color */}
                <div className="mt-5">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Avatar colour
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2.5">
                    {AVATAR_COLORS.map((color) => {
                      const active = avatarColor === color.id;
                      return (
                        <button
                          key={color.id}
                          type="button"
                          onClick={() => {
                            setAvatarColor(color.id);
                            if (!accentTouched) setAccentColor(color.id);
                          }}
                          aria-label={`${color.label} avatar colour`}
                          aria-pressed={active}
                          className={`flex h-9 w-9 items-center justify-center rounded-full ${color.bg} transition-transform duration-150 ${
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

                {/* Avatar Icon / Preset */}
                <div className="mt-5">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Avatar style
                  </p>
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {AVATAR_PRESETS.map((preset) => {
                      const active = avatarPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setAvatarPreset(preset.id)}
                          aria-pressed={active}
                          className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-xs font-medium transition-colors duration-150 ${
                            active
                              ? 'border-cobalt-600 bg-cobalt-50/70 text-cobalt-800 dark:border-cobalt-500 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800'
                          }`}
                        >
                          <StudentAvatar
                            username={username || 'VN'}
                            color={avatarColor}
                            preset={preset.id}
                            size="sm"
                          />
                          <span>{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Short Bio */}
                <div className="mt-5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="onboarding-bio"
                      className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                    >
                      Short bio{' '}
                      <span className="font-normal text-slate-400 dark:text-slate-500">
                        (optional)
                      </span>
                    </label>
                    <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                      {bio.length}/{BIO_MAX}
                    </span>
                  </div>
                  <textarea
                    id="onboarding-bio"
                    rows={2}
                    maxLength={BIO_MAX}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="What subjects or hobbies are you into right now?"
                    className="mt-1.5 block w-full resize-none rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600"
                  />
                </div>

                <div className="mt-7 flex justify-end">
                  <button
                    type="button"
                    onClick={handleNextFromStep1}
                    disabled={!canProceedStep1}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-cobalt-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Continue
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2 — Customize profile (optional: picture, banner, accent, frame, bio style) */}
            {step === 2 && (
              <div>
                <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
                  Personalize your profile
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Optional. Add a profile picture, banner, and free style options—or skip and do it
                  later.
                </p>

                <div className="mt-5">{renderLivePreviewCard()}</div>

                <div className="mt-5 space-y-5">
                  {/* Profile picture URL */}
                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Profile picture URL
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-cobalt-700 dark:text-cobalt-400">
                          {IMAGE_RECOMMENDED_SIZES.avatar.summary}
                        </p>
                      </div>
                      {avatarUrl && (
                        <div className="flex shrink-0 items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => openAvatarEditor(avatarUrl)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400"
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
                    <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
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
                        className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => openAvatarEditor()}
                        className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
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
                    {avatarUrl && describeImageTransform(avatarTransform) && (
                      <p className="mt-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Applied: {describeImageTransform(avatarTransform)}
                      </p>
                    )}
                  </div>

                  {/* Banner URL */}
                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Profile banner URL
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-cobalt-700 dark:text-cobalt-400">
                          {IMAGE_RECOMMENDED_SIZES.banner.summary}
                        </p>
                      </div>
                      {bannerUrl && (
                        <div className="flex shrink-0 items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => openBannerEditor(bannerUrl)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400"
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
                    <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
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
                        className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => openBannerEditor()}
                        className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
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
                        Banner couldn&apos;t load—your default accent banner will be shown instead.
                      </p>
                    )}
                    {bannerUrl && describeImageTransform(bannerTransform) && (
                      <p className="mt-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Applied: {describeImageTransform(bannerTransform)}
                      </p>
                    )}
                  </div>

                  {/* Accent colour */}
                  <div>
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      Profile accent colour
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {PROFILE_ACCENTS.map((item) => {
                        const active = accentColor === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setAccentColor(item.id);
                              setAccentTouched(true);
                            }}
                            aria-label={`${item.label} accent colour`}
                            aria-pressed={active}
                            className={`flex h-8 w-8 items-center justify-center rounded-full ${item.swatchClass} transition-transform ${
                              active
                                ? 'scale-105 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-[#0D1321]'
                                : 'hover:scale-105'
                            }`}
                          >
                            {active && <Check className="h-3.5 w-3.5 text-white" />}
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
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {PROFILE_FRAMES.map((frame) => {
                        const active = avatarFrame === frame.id;
                        return (
                          <button
                            key={frame.id}
                            type="button"
                            onClick={() => setAvatarFrame(frame.id)}
                            aria-pressed={active}
                            className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                              active
                                ? `${previewAccent.borderClass} ${previewAccent.softBgClass} text-slate-950 dark:text-slate-50`
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            <StudentAvatar
                              username={username || 'VN'}
                              color={avatarColor}
                              preset={avatarPreset}
                              imageUrl={avatarUrl}
                              imageTransform={avatarTransform}
                              frame={frame.id}
                              accentColor={accentColor}
                              size="xs"
                            />
                            <span className="truncate">{frame.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Bio style */}
                  <div>
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      Bio style
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {BIO_STYLES.map((style) => {
                        const active = bioStyle === style.id;
                        return (
                          <button
                            key={style.id}
                            type="button"
                            onClick={() => setBioStyle(style.id)}
                            aria-pressed={active}
                            className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                              active
                                ? `${previewAccent.borderClass} ${previewAccent.softBgClass} text-slate-950 dark:text-slate-50`
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            {style.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </button>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarUrlError(null);
                        setBannerUrlError(null);
                        setStep(3);
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      Skip for now
                    </button>
                    <button
                      type="button"
                      onClick={handleNextFromStep2}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-cobalt-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-cobalt-700"
                    >
                      Continue
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3 — Your interests */}
            {step === 3 && (
              <div>
                <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
                  Pick your interests
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Select one or more topics to highlight relevant communities and study rooms.
                  You can update these anytime.
                </p>

                <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {ALLOWED_INTERESTS.map((interest) => {
                    const selected = interests.includes(interest);
                    return (
                      <button
                        key={interest}
                        type="button"
                        onClick={() => toggleInterest(interest)}
                        aria-pressed={selected}
                        className={`flex min-h-[48px] items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition-colors duration-150 ${
                          selected
                            ? 'border-cobalt-600 bg-cobalt-50 text-cobalt-800 dark:border-cobalt-500 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>{interest}</span>
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                            selected
                              ? 'border-cobalt-600 bg-cobalt-600 text-white'
                              : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                          }`}
                        >
                          {selected && <Check className="h-3.5 w-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                    {interests.length}
                  </span>{' '}
                  selected
                </p>

                <div className="mt-7 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </button>

                  <button
                    type="button"
                    onClick={handleNextFromStep3}
                    disabled={interests.length === 0}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-cobalt-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Continue
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4 — Your education (optional) */}
            {step === 4 && (
              <div>
                <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
                  Your current stage of study
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Optional. Grade level is private by default and we never ask for your school name.
                </p>

                <div className="mt-6">
                  <label
                    htmlFor="onboarding-education"
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    Grade level / year of study{' '}
                    <span className="font-normal text-slate-400 dark:text-slate-500">
                      (optional)
                    </span>
                  </label>
                  <select
                    id="onboarding-education"
                    value={educationLevel}
                    onChange={(e) => setEducationLevel(e.target.value)}
                    className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors hover:border-slate-300 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                  >
                    <option value="">Prefer not to specify</option>
                    {EDUCATION_LEVELS.map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>

                  {educationLevel && (
                    <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                      <span>Show grade level on my public student profile</span>
                      <input
                        type="checkbox"
                        checked={showEducationOnProfile}
                        onChange={(e) => setShowEducationOnProfile(e.target.checked)}
                        className="h-4 w-4 shrink-0 rounded accent-cobalt-600"
                      />
                    </label>
                  )}
                </div>

                {/* Live final profile card summary */}
                <div className="mt-6 space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Ready to enter Vynlo
                  </p>
                  {renderLivePreviewCard(true)}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Your email stays hidden and is never shown to other students.
                  </p>
                </div>

                <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    disabled={submitting}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </button>

                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <button
                      type="button"
                      onClick={() => void handleFinish(true)}
                      disabled={submitting}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-60 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      Skip this step
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleFinish(false)}
                      disabled={submitting}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-cobalt-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Finishing setup...
                        </>
                      ) : (
                        <>
                          Finish &amp; go to dashboard
                          <Check className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-slate-400 dark:text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            You can edit your profile, pictures, banner, and style anytime later.
          </p>
        </div>
      </main>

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
