import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Crop,
  Globe,
  Loader2,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  checkCommunityUsernameApi,
  CommunityApiError,
  createCommunityApi,
} from '../../lib/communityApi';
import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_LIMITS,
  normalizeCommunityUsername,
  validateCommunityHttpsUrl,
  validateCommunityUsername,
  type CommunityCategoryId,
  type CommunityDetail,
  type CommunityPrivacy,
} from '../../lib/communityTypes';
import {
  describeImageTransform,
  isDefaultImageTransform,
  type ImageTransform,
} from '../../lib/imageTransform';
import type { StudentProfile } from '../../lib/profileService';
import { ImageEditorModal } from '../profile/ImageEditorModal';
import { CommunityAvatar, CommunityBanner } from './CommunityAvatar';

type RuleDraft = {
  id: string;
  title: string;
  description: string;
};

export function CreateCommunityModal({
  open,
  profile,
  onClose,
  onCreated,
}: {
  open: boolean;
  profile: StudentProfile;
  onClose: () => void;
  onCreated: (community: CommunityDetail) => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CommunityCategoryId>('general-discussion');
  const [privacy, setPrivacy] = useState<CommunityPrivacy>('public');
  const [sharePostsToMainFeed, setSharePostsToMainFeed] = useState(false);

  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarTransform, setAvatarTransform] = useState<ImageTransform | null>(null);
  const [bannerUrl, setBannerUrl] = useState('');
  const [bannerTransform, setBannerTransform] = useState<ImageTransform | null>(null);
  const [imageEditorMode, setImageEditorMode] = useState<'avatar' | 'banner' | null>(null);
  const [rules, setRules] = useState<RuleDraft[]>([
    {
      id: 'r1',
      title: 'Be respectful and constructive',
      description: 'Treat fellow students kindly and keep feedback helpful.',
    },
    {
      id: 'r2',
      title: 'Stay relevant and avoid spam',
      description: 'Share content that fits the community and avoid duplicate promotions.',
    },
  ]);

  const [checkingSlug, setCheckingSlug] = useState(false);
  const [slugStatus, setSlugStatus] = useState<{
    checkedFor: string;
    available: boolean;
    warning?: string;
    error?: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  // Reset form state only when the modal opens
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setName('');
    setUsername('');
    setUsernameTouched(false);
    setDescription('');
    setCategory('general-discussion');
    setPrivacy('public');
    setSharePostsToMainFeed(false);
    setAvatarUrl('');
    setAvatarTransform(null);
    setBannerUrl('');
    setBannerTransform(null);
    setImageEditorMode(null);
    setError(null);
    setSlugStatus(null);
    setRules([
      {
        id: 'r1',
        title: 'Be respectful and constructive',
        description: 'Treat fellow students kindly and keep feedback helpful.',
      },
      {
        id: 'r2',
        title: 'Stay relevant and avoid spam',
        description: 'Share content that fits the community and avoid duplicate promotions.',
      },
    ]);
  }, [open]);

  // Lock body scroll and close on Escape while open
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting && !imageEditorMode) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, submitting, imageEditorMode]);

  // Debounced server-side username availability check
  useEffect(() => {
    if (!open) return;
    const trimmed = username.trim().toLowerCase();
    if (!trimmed) {
      setSlugStatus(null);
      setCheckingSlug(false);
      return;
    }
    const local = validateCommunityUsername(trimmed);
    if (!local.valid) {
      setSlugStatus({ checkedFor: trimmed, available: false, error: local.error });
      setCheckingSlug(false);
      return;
    }

    let cancelled = false;
    setCheckingSlug(true);
    const timer = window.setTimeout(() => {
      void checkCommunityUsernameApi(local.normalized)
        .then((res) => {
          if (cancelled) return;
          setSlugStatus({
            checkedFor: local.normalized,
            available: res.available,
            error: res.error,
          });
        })
        .catch((err) => {
          if (cancelled) return;
          const msg =
            err instanceof CommunityApiError
              ? err.message
              : 'Could not verify username right now — we will check it when you create the community.';
          setSlugStatus({
            checkedFor: local.normalized,
            available: true,
            warning: msg,
          });
        })
        .finally(() => {
          if (!cancelled) setCheckingSlug(false);
        });
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, username]);

  if (!open) return null;

  const avatarValidation = validateCommunityHttpsUrl(avatarUrl, {
    required: false,
    label: 'Avatar image URL',
  });
  const bannerValidation = validateCommunityHttpsUrl(bannerUrl, {
    required: false,
    label: 'Banner image URL',
  });

  const usernameCheck = validateCommunityUsername(username);
  const slugExplicitlyTaken =
    !checkingSlug &&
    slugStatus !== null &&
    slugStatus.checkedFor === usernameCheck.normalized &&
    slugStatus.available === false;

  const getStep1ValidationError = (): string | null => {
    if (name.trim().length < COMMUNITY_LIMITS.nameMin) {
      return `Community name must be at least ${COMMUNITY_LIMITS.nameMin} characters.`;
    }
    if (!usernameCheck.valid) {
      return usernameCheck.error ?? 'Enter a valid community username.';
    }
    if (checkingSlug) {
      return 'Still checking username availability — please wait a moment.';
    }
    if (slugExplicitlyTaken) {
      return slugStatus?.error ?? 'That community username is already taken.';
    }
    if (description.trim().length < COMMUNITY_LIMITS.descriptionMin) {
      return `Description must be at least ${COMMUNITY_LIMITS.descriptionMin} characters (${description.trim().length}/${COMMUNITY_LIMITS.descriptionMin}).`;
    }
    return null;
  };

  const canProceedStep1 = getStep1ValidationError() === null;

  const showFormError = (message: string) => {
    setError(message);
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoToStep2 = () => {
    const step1Err = getStep1ValidationError();
    if (step1Err) {
      showFormError(step1Err);
      return;
    }
    setError(null);
    setStep(2);
    bodyScrollRef.current?.scrollTo({ top: 0 });
  };

  const handleAddRule = () => {
    if (rules.length >= COMMUNITY_LIMITS.maxRules) return;
    setRules((prev) => [
      ...prev,
      { id: `r_${Date.now()}`, title: '', description: '' },
    ]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (step === 1) {
      handleGoToStep2();
      return;
    }

    setError(null);

    const step1Err = getStep1ValidationError();
    if (step1Err) {
      setStep(1);
      showFormError(step1Err);
      return;
    }

    if (!avatarValidation.valid) {
      showFormError(avatarValidation.error ?? 'Invalid avatar URL.');
      return;
    }
    if (!bannerValidation.valid) {
      showFormError(bannerValidation.error ?? 'Invalid banner URL.');
      return;
    }

    const cleanedRules = rules
      .map((r) => ({ title: r.title.trim(), description: r.description.trim() }))
      .filter((r) => r.title.length > 0);

    setSubmitting(true);
    try {
      const { community } = await createCommunityApi(profile, {
        name: name.trim(),
        username: usernameCheck.normalized,
        description: description.trim(),
        category,
        avatarUrl: avatarValidation.url,
        avatarTransform: avatarValidation.url ? avatarTransform : null,
        bannerUrl: bannerValidation.url,
        bannerTransform: bannerValidation.url ? bannerTransform : null,
        privacy,
        sharePostsToMainFeed: privacy === 'public' && sharePostsToMainFeed,
        rules: cleanedRules,
      });
      onCreated(community);
      onClose();
    } catch (err) {
      if (err instanceof CommunityApiError) {
        if (
          err.code === 'USERNAME_UNAVAILABLE' ||
          err.code === 'INVALID_NAME' ||
          err.code === 'INVALID_DESCRIPTION' ||
          err.code === 'INVALID_CATEGORY'
        ) {
          setStep(1);
        }
        showFormError(err.message);
      } else {
        showFormError('Could not create the community right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-community-title"
    >
      <div
        onClick={() => !submitting && onClose()}
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_56px_-16px_rgba(15,23,42,0.28)] dark:border-slate-800 dark:bg-[#0D1321] dark:shadow-[0_24px_56px_-16px_rgba(0,0,0,0.8)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="create-community-title"
              className="font-display text-lg font-bold tracking-[-0.02em] text-slate-950 dark:text-slate-50"
            >
              Create a community
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Step {step} of 2 · {step === 1 ? 'Identity & privacy' : 'Branding & rules'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close modal"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div ref={bodyScrollRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <p>{error}</p>
              </div>
            )}

            {step === 1 ? (
              <>
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="comm-name"
                      className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      Community name *
                    </label>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {name.length}/{COMMUNITY_LIMITS.nameMax}
                    </span>
                  </div>
                  <input
                    id="comm-name"
                    type="text"
                    required
                    maxLength={COMMUNITY_LIMITS.nameMax}
                    value={name}
                    onChange={(e) => {
                      const next = e.target.value;
                      setName(next);
                      if (!usernameTouched) {
                        setUsername(
                          normalizeCommunityUsername(next)
                            .slice(0, COMMUNITY_LIMITS.usernameMax)
                            .replace(/-+$/, ''),
                        );
                      }
                    }}
                    placeholder="e.g. Mathematics Hub"
                    className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="comm-username"
                      className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      Community username *
                    </label>
                    <span className="text-[11px] text-slate-400">
                      Lowercase letters, numbers, hyphens
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center rounded-lg border border-slate-200 bg-white focus-within:border-cobalt-600 dark:border-slate-700 dark:bg-slate-900">
                    <span className="select-none pl-3 font-mono text-xs text-slate-400 dark:text-slate-500">
                      /c/
                    </span>
                    <input
                      id="comm-username"
                      type="text"
                      required
                      maxLength={COMMUNITY_LIMITS.usernameMax}
                      value={username}
                      onChange={(e) => {
                        setUsernameTouched(true);
                        setUsername(e.target.value.toLowerCase().replace(/\s+/g, '-'));
                      }}
                      placeholder="mathematics-hub"
                      className="h-10 min-w-0 flex-1 bg-transparent pr-3 pl-0.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                    />
                    <span className="pr-3">
                      {checkingSlug ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
                      ) : slugStatus?.available ? (
                        <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : null}
                    </span>
                  </div>
                  {slugStatus && !checkingSlug && (
                    <p
                      className={`mt-1 text-[11px] ${
                        !slugStatus.available
                          ? 'text-rose-600 dark:text-rose-400'
                          : slugStatus.warning
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {!slugStatus.available
                        ? slugStatus.error
                        : slugStatus.warning
                          ? slugStatus.warning
                          : `/c/${slugStatus.checkedFor} is available.`}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="comm-desc"
                      className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      Description *
                    </label>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {description.length}/{COMMUNITY_LIMITS.descriptionMax}
                    </span>
                  </div>
                  <textarea
                    id="comm-desc"
                    rows={3}
                    required
                    maxLength={COMMUNITY_LIMITS.descriptionMax}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Tell students what this community is about, who it's for, and what people share here..."
                    className="mt-1.5 block w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  {description.trim().length > 0 &&
                    description.trim().length < COMMUNITY_LIMITS.descriptionMin && (
                      <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                        Add at least{' '}
                        {COMMUNITY_LIMITS.descriptionMin - description.trim().length} more{' '}
                        {COMMUNITY_LIMITS.descriptionMin - description.trim().length === 1
                          ? 'character'
                          : 'characters'}{' '}
                        (minimum {COMMUNITY_LIMITS.descriptionMin}).
                      </p>
                    )}
                </div>

                <div>
                  <label
                    htmlFor="comm-category"
                    className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Category *
                  </label>
                  <select
                    id="comm-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CommunityCategoryId)}
                    className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {COMMUNITY_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <fieldset>
                  <legend className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Privacy setting *
                  </legend>
                  <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setPrivacy('public')}
                      className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                        privacy === 'public'
                          ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-500 dark:bg-cobalt-600/15'
                          : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                      }`}
                    >
                      <Globe className="mt-0.5 h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Public
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                          Anyone on Vynlo can view posts and join immediately.
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPrivacy('private');
                        setSharePostsToMainFeed(false);
                      }}
                      className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                        privacy === 'private'
                          ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-500 dark:bg-cobalt-600/15'
                          : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                      }`}
                    >
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Private
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                          Only approved members can view posts and the member list. Joining requires
                          approval.
                        </p>
                      </div>
                    </button>
                  </div>
                  {privacy === 'public' && (
                    <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                      <input
                        type="checkbox"
                        checked={sharePostsToMainFeed}
                        onChange={(e) => setSharePostsToMainFeed(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-cobalt-600 focus:ring-cobalt-600"
                      />
                      <span className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        <strong className="font-semibold text-slate-900 dark:text-slate-100">
                          Also show community posts on the public main feed
                        </strong>{' '}
                        — posts will display where they came from (
                        <span className="font-mono">c/{username || 'community'}</span>). Moderators
                        can change this anytime.
                      </span>
                    </label>
                  )}
                </fieldset>
              </>
            ) : (
              <>
                {/* Live visual preview */}
                <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                  <CommunityBanner
                    name={name || 'Community'}
                    category={category}
                    bannerUrl={bannerValidation.valid ? bannerValidation.url : undefined}
                    bannerTransform={bannerTransform}
                    heightClass="h-28"
                  />
                  <div className="flex items-end gap-3 px-4 pb-3.5 -mt-7 relative">
                    <CommunityAvatar
                      name={name || 'Community'}
                      category={category}
                      avatarUrl={avatarValidation.valid ? avatarValidation.url : undefined}
                      avatarTransform={avatarTransform}
                      size="lg"
                      className="ring-4 ring-white dark:ring-[#0D1321]"
                    />
                    <div className="min-w-0 pb-0.5">
                      <p className="truncate font-display text-base font-bold text-slate-950 dark:text-slate-50">
                        {name || 'Your community'}
                      </p>
                      <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        /c/{username || 'username'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="comm-avatar-url"
                        className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                      >
                        Avatar HTTPS URL
                      </label>
                      {avatarUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setAvatarUrl('');
                            setAvatarTransform(null);
                          }}
                          className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <input
                      id="comm-avatar-url"
                      type="url"
                      value={avatarUrl}
                      onChange={(e) => {
                        setAvatarUrl(e.target.value);
                        setAvatarTransform(null);
                      }}
                      placeholder="https://example.com/icon.png"
                      className="mt-1.5 block h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    {avatarUrl && !avatarValidation.valid && (
                      <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                        {avatarValidation.error}
                      </p>
                    )}
                    {avatarUrl.trim() && avatarValidation.valid ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setImageEditorMode('avatar')}
                          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Crop className="h-3 w-3" />
                          Crop &amp; edit
                        </button>
                        {avatarTransform && !isDefaultImageTransform(avatarTransform) && (
                          <>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {describeImageTransform(avatarTransform)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setAvatarTransform(null)}
                              className="text-[11px] text-cobalt-700 hover:underline dark:text-cobalt-400"
                            >
                              Reset
                            </button>
                          </>
                        )}
                      </div>
                    ) : (
                      <p className="mt-1 text-[11px] text-slate-400">
                        Leave blank to use generated monogram artwork.
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="comm-banner-url"
                        className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                      >
                        Banner HTTPS URL{' '}
                        <span className="font-normal text-slate-400">(optional)</span>
                      </label>
                      {bannerUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setBannerUrl('');
                            setBannerTransform(null);
                          }}
                          className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <input
                      id="comm-banner-url"
                      type="url"
                      value={bannerUrl}
                      onChange={(e) => {
                        setBannerUrl(e.target.value);
                        setBannerTransform(null);
                      }}
                      placeholder="https://example.com/banner.jpg"
                      className="mt-1.5 block h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    {bannerUrl && !bannerValidation.valid && (
                      <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                        {bannerValidation.error}
                      </p>
                    )}
                    {bannerUrl.trim() && bannerValidation.valid && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setImageEditorMode('banner')}
                          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Crop className="h-3 w-3" />
                          Crop &amp; edit
                        </button>
                        {bannerTransform && !isDefaultImageTransform(bannerTransform) && (
                          <>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {describeImageTransform(bannerTransform)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setBannerTransform(null)}
                              className="text-[11px] text-cobalt-700 hover:underline dark:text-cobalt-400"
                            >
                              Reset
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Rules */}
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Community rules ({rules.length}/{COMMUNITY_LIMITS.maxRules})
                    </label>
                    <button
                      type="button"
                      onClick={handleAddRule}
                      disabled={rules.length >= COMMUNITY_LIMITS.maxRules}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-cobalt-700 hover:bg-cobalt-50 disabled:opacity-40 dark:text-cobalt-400 dark:hover:bg-cobalt-950/40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add rule
                    </button>
                  </div>
                  <div className="mt-2 space-y-2.5">
                    {rules.map((rule, idx) => (
                      <div
                        key={rule.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-slate-400">
                            {idx + 1}.
                          </span>
                          <input
                            type="text"
                            maxLength={COMMUNITY_LIMITS.ruleTitleMax}
                            value={rule.title}
                            onChange={(e) =>
                              setRules((prev) =>
                                prev.map((item) =>
                                  item.id === rule.id ? { ...item, title: e.target.value } : item,
                                ),
                              )
                            }
                            placeholder="Rule title"
                            className="h-8 flex-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setRules((prev) => prev.filter((item) => item.id !== rule.id))
                            }
                            aria-label="Remove rule"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          maxLength={COMMUNITY_LIMITS.ruleDescriptionMax}
                          value={rule.description}
                          onChange={(e) =>
                            setRules((prev) =>
                              prev.map((item) =>
                                item.id === rule.id
                                  ? { ...item, description: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder="Short explanation (optional)"
                          className="mt-2 block h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-slate-100 px-6 py-4 dark:border-slate-800">
            {step === 1 ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-200 px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStep(1)}
                disabled={submitting}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}

            {step === 1 ? (
              <button
                key="create-community-next"
                type="button"
                aria-disabled={!canProceedStep1}
                onClick={handleGoToStep2}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-cobalt-600 px-5 text-xs font-medium text-white transition-opacity hover:bg-cobalt-700 ${
                  !canProceedStep1 ? 'opacity-60' : ''
                }`}
              >
                Next: Branding &amp; rules
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                key="create-community-submit"
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-cobalt-600 px-5 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Create community
              </button>
            )}
          </div>
        </form>
      </div>
    </div>

    <ImageEditorModal
      open={imageEditorMode === 'avatar' && Boolean(avatarValidation.url)}
      mode="avatar"
      imageUrl={avatarValidation.url ?? ''}
      initialTransform={avatarTransform}
      onApply={(next) => {
        setAvatarTransform(isDefaultImageTransform(next) ? null : next);
        setImageEditorMode(null);
      }}
      onCancel={() => setImageEditorMode(null)}
      onRemoveImage={() => {
        setAvatarUrl('');
        setAvatarTransform(null);
        setImageEditorMode(null);
      }}
    />

    <ImageEditorModal
      open={imageEditorMode === 'banner' && Boolean(bannerValidation.url)}
      mode="banner"
      imageUrl={bannerValidation.url ?? ''}
      initialTransform={bannerTransform}
      onApply={(next) => {
        setBannerTransform(isDefaultImageTransform(next) ? null : next);
        setImageEditorMode(null);
      }}
      onCancel={() => setImageEditorMode(null)}
      onRemoveImage={() => {
        setBannerUrl('');
        setBannerTransform(null);
        setImageEditorMode(null);
      }}
    />
    </>
  );
}
