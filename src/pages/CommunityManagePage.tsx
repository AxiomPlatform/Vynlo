import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Ban,
  Check,
  CheckCircle2,
  Crop,
  Flag,
  Globe,
  Loader2,
  Lock,
  Pin,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserMinus,
  X,
} from 'lucide-react';
import { CommunityAvatar, CommunityBanner } from '../components/communities/CommunityAvatar';
import { CommunityChannelsEditor } from '../components/communities/CommunityChannelsEditor';
import { CommunityOnboardingEditor } from '../components/communities/CommunityOnboardingEditor';
import { CommunityRolesEditor } from '../components/communities/CommunityRolesEditor';
import { CommunitySettingsEditor } from '../components/communities/CommunitySettingsEditor';
import { ImageEditorModal } from '../components/profile/ImageEditorModal';
import { RoleBadge } from '../components/RoleBadge';
import { StudentAvatar } from '../components/StudentAvatar';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../contexts/AuthContext';
import {
  assignMemberCustomRoleApi,
  checkCommunityUsernameApi,
  CommunityApiError,
  deleteCommunityApi,
  deleteCommunityPostApi,
  getCommunityByUsernameApi,
  listCommunityMembersApi,
  listCommunityPostsApi,
  listCommunityReportsApi,
  listJoinRequestsApi,
  removeOrBanMemberApi,
  resolveCommunityReportApi,
  reviewJoinRequestApi,
  togglePinCommunityPostApi,
  togglePostingRestrictionApi,
  transferCommunityOwnershipApi,
  unbanMemberApi,
  updateCommunityApi,
  updateCommunityCustomRolesApi,
  updateCommunityFeedSharingApi,
  updateCommunityRulesApi,
  updateCommunitySettingsApi,
  updateMemberRoleApi,
  warnCommunityMemberApi,
} from '../lib/communityApi';
import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_LIMITS,
  canActOnMember,
  canAssignRole,
  canManageCommunitySettings,
  canModerateCommunity,
  canReviewJoinRequests,
  createDefaultCommunitySettings,
  getRoleLabel,
  hasCommunityPermission,
  validateCommunityHttpsUrl,
  type CommunityCategoryId,
  type CommunityCustomRole,
  type CommunityDetail,
  type CommunityJoinRequest,
  type CommunityMemberProfile,
  type CommunityPost,
  type CommunityPrivacy,
  type CommunityReportRecord,
  type CommunityRole,
  type CommunityRule,
  type CommunitySettings,
  type CommunityWarningRecord,
} from '../lib/communityTypes';
import {
  describeImageTransform,
  isDefaultImageTransform,
  type ImageTransform,
} from '../lib/imageTransform';

type ManageTab =
  | 'general'
  | 'roles'
  | 'settings'
  | 'onboarding'
  | 'channels'
  | 'privacy'
  | 'members'
  | 'content'
  | 'rules'
  | 'danger';

export function CommunityManagePage() {
  const { communityUsername = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [community, setCommunity] = useState<CommunityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const requestedTab = searchParams.get('tab');
  const [tab, setTab] = useState<ManageTab>(
    requestedTab === 'channels' ||
      requestedTab === 'onboarding' ||
      requestedTab === 'privacy' ||
      requestedTab === 'members' ||
      requestedTab === 'content' ||
      requestedTab === 'rules' ||
      requestedTab === 'roles' ||
      requestedTab === 'settings'
      ? requestedTab
      : 'general',
  );

  // General form
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CommunityCategoryId>('general-discussion');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarTransform, setAvatarTransform] = useState<ImageTransform | null>(null);
  const [bannerUrl, setBannerUrl] = useState('');
  const [bannerTransform, setBannerTransform] = useState<ImageTransform | null>(null);
  const [imageEditorMode, setImageEditorMode] = useState<'avatar' | 'banner' | null>(null);
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [slugAvailable, setSlugAvailable] = useState<{ ok: boolean; msg?: string } | null>(null);

  // Privacy & main feed sharing
  const [privacy, setPrivacy] = useState<CommunityPrivacy>('public');
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [savingFeedSharing, setSavingFeedSharing] = useState(false);
  const [savingRoles, setSavingRoles] = useState(false);
  const [savingAdvSettings, setSavingAdvSettings] = useState(false);

  // Members & Requests
  const [requests, setRequests] = useState<CommunityJoinRequest[]>([]);
  const [members, setMembers] = useState<CommunityMemberProfile[]>([]);
  const [banned, setBanned] = useState<CommunityMemberProfile[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [warnTarget, setWarnTarget] = useState<CommunityMemberProfile | null>(null);
  const [warnReason, setWarnReason] = useState('');

  // Content & Reports
  const [pinnedPosts, setPinnedPosts] = useState<CommunityPost[]>([]);
  const [reports, setReports] = useState<CommunityReportRecord[]>([]);
  const [warnings, setWarnings] = useState<CommunityWarningRecord[]>([]);

  // Rules
  const [rules, setRules] = useState<CommunityRule[]>([]);
  const [savingRules, setSavingRules] = useState(false);

  // Danger Zone
  const [transferUid, setTransferUid] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [dangerBusy, setDangerBusy] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const hydrate = useCallback(async () => {
    if (!communityUsername) return;
    setLoading(true);
    setError(null);
    try {
      const { community: detail } = await getCommunityByUsernameApi(communityUsername);
      if (!canModerateCommunity(detail.viewerRole)) {
        navigate(`/c/${encodeURIComponent(detail.username)}`, { replace: true });
        return;
      }
      setCommunity(detail);
      setName(detail.name);
      setSlug(detail.username);
      setDescription(detail.description);
      setCategory(detail.category);
      setAvatarUrl(detail.avatarUrl ?? '');
      setAvatarTransform(detail.avatarTransform ?? null);
      setBannerUrl(detail.bannerUrl ?? '');
      setBannerTransform(detail.bannerTransform ?? null);
      setPrivacy(detail.privacy);
      setRules(detail.rules);
      if (!canManageCommunitySettings(detail.viewerRole)) {
        setTab('content');
      }
    } catch (err) {
      setError(err instanceof CommunityApiError ? err.message : 'Could not load settings.');
    } finally {
      setLoading(false);
    }
  }, [communityUsername, navigate]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Live username check when renamed
  useEffect(() => {
    if (!community) return;
    const cleaned = slug.trim().toLowerCase();
    if (!cleaned || cleaned === community.username) {
      setSlugAvailable(null);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      void checkCommunityUsernameApi(cleaned, community.id).then((res) => {
        if (!cancelled) setSlugAvailable({ ok: res.available, msg: res.error });
      });
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [slug, community]);

  const loadMembersData = useCallback(async (comm: CommunityDetail, q = '') => {
    const [mRes, bRes, rRes] = await Promise.all([
      listCommunityMembersApi(comm.id, { search: q || undefined, limit: 50 }),
      listCommunityMembersApi(comm.id, { status: 'banned', limit: 50 }),
      canReviewJoinRequests(comm.viewerRole)
        ? listJoinRequestsApi(comm.id)
        : Promise.resolve({ requests: [] as CommunityJoinRequest[] }),
    ]);
    setMembers(mRes.items);
    setBanned(bRes.items);
    setRequests(rRes.requests);
  }, []);

  const loadModerationData = useCallback(async (comm: CommunityDetail) => {
    const [pRes, repRes] = await Promise.all([
      listCommunityPostsApi(comm.id, { filter: 'pinned', limit: 30, markVisited: false }),
      listCommunityReportsApi(comm.id),
    ]);
    setPinnedPosts(pRes.items);
    setReports(repRes.reports);
    setWarnings(repRes.warnings);
  }, []);

  useEffect(() => {
    if (!community) return;
    if (tab === 'members' || tab === 'danger') {
      void loadMembersData(community, memberSearch);
    } else if (tab === 'content') {
      void loadModerationData(community);
    }
  }, [tab, community, memberSearch, loadMembersData, loadModerationData]);

  if (!profile) return null;

  const isOwner = community?.viewerRole === 'owner';
  const canEditSettings = canManageCommunitySettings(community?.viewerRole ?? null);
  const canManageRoles = hasCommunityPermission(
    community?.viewerRole,
    community?.viewerCustomRole,
    'canManageRoles',
  );

  const handleSaveCustomRoles = async (nextRoles: CommunityCustomRole[]) => {
    if (!community || savingRoles) return;
    setSavingRoles(true);
    setError(null);
    try {
      const res = await updateCommunityCustomRolesApi(community.id, nextRoles);
      setCommunity((prev) => (prev ? { ...prev, customRoles: res.customRoles } : prev));
      setToast('Custom roles and permissions saved.');
    } catch (err) {
      setError(
        err instanceof CommunityApiError ? err.message : 'Could not save custom roles.',
      );
    } finally {
      setSavingRoles(false);
    }
  };

  const handleSaveAdvancedSettings = async (nextSettings: CommunitySettings) => {
    if (!community || savingAdvSettings) return;
    setSavingAdvSettings(true);
    setError(null);
    try {
      const { community: updated } = await updateCommunitySettingsApi(community.id, nextSettings);
      setCommunity(updated);
      setToast('Advanced community settings saved.');
    } catch (err) {
      setError(
        err instanceof CommunityApiError ? err.message : 'Could not save advanced settings.',
      );
    } finally {
      setSavingAdvSettings(false);
    }
  };

  const handleSaveGeneral = async (e: FormEvent) => {
    e.preventDefault();
    if (!community || savingGeneral) return;
    setSavingGeneral(true);
    setError(null);
    try {
      const { community: updated } = await updateCommunityApi(community.id, {
        name: name.trim(),
        username: slug.trim().toLowerCase(),
        description: description.trim(),
        category,
        avatarUrl: avatarUrl.trim(),
        avatarTransform: avatarUrl.trim() ? avatarTransform : null,
        bannerUrl: bannerUrl.trim(),
        bannerTransform: bannerUrl.trim() ? bannerTransform : null,
      });
      setCommunity(updated);
      setAvatarTransform(updated.avatarTransform ?? null);
      setBannerTransform(updated.bannerTransform ?? null);
      setToast('Community details saved.');
      if (updated.username !== communityUsername.toLowerCase()) {
        navigate(`/c/${encodeURIComponent(updated.username)}/manage`, { replace: true });
      }
    } catch (err) {
      setError(err instanceof CommunityApiError ? err.message : 'Could not save settings.');
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleSavePrivacy = async () => {
    if (!community || savingPrivacy) return;
    setSavingPrivacy(true);
    setError(null);
    try {
      const { community: updated } = await updateCommunityApi(community.id, { privacy });
      setCommunity(updated);
      setToast(
        updated.privacy === 'private'
          ? 'Community is now private. Existing posts and members are protected immediately and removed from the public main feed.'
          : 'Community is now public.',
      );
    } catch (err) {
      setError(err instanceof CommunityApiError ? err.message : 'Could not update privacy.');
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleToggleFeedSharing = async (nextEnabled: boolean) => {
    if (!community || savingFeedSharing) return;
    setSavingFeedSharing(true);
    setError(null);
    try {
      const { community: updated } = await updateCommunityFeedSharingApi(community.id, nextEnabled);
      setCommunity(updated);
      setToast(
        updated.sharePostsToMainFeed
          ? `Community posts will now appear on Vynlo’s public main feed tagged with c/${updated.username}.`
          : 'Community posts are now shown only inside this community.',
      );
    } catch (err) {
      setError(
        err instanceof CommunityApiError
          ? err.message
          : 'Could not update public feed sharing setting.',
      );
    } finally {
      setSavingFeedSharing(false);
    }
  };

  const handleSaveRules = async () => {
    if (!community || savingRules) return;
    for (let i = 0; i < rules.length; i++) {
      if (!rules[i].title.trim()) {
        setError(`Rule ${i + 1} needs a title before saving (or remove it).`);
        return;
      }
    }
    setSavingRules(true);
    setError(null);
    try {
      const { rules: saved } = await updateCommunityRulesApi(
        community.id,
        rules.map((r) => ({ id: r.id, title: r.title.trim(), description: r.description.trim() })),
      );
      setRules(saved);
      setCommunity((prev) => (prev ? { ...prev, rules: saved } : prev));
      setToast('Community rules updated.');
    } catch (err) {
      setError(err instanceof CommunityApiError ? err.message : 'Could not update rules.');
    } finally {
      setSavingRules(false);
    }
  };

  const moveRule = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= rules.length) return;
    setRules((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy.map((r, i) => ({ ...r, order: i }));
    });
  };

  const navTabs: Array<{ id: ManageTab; label: string; visible: boolean; badge?: number }> = [
    { id: 'general', label: 'General', visible: canEditSettings },
    {
      id: 'roles',
      label: 'Roles & Permissions',
      visible: canManageRoles,
      badge: community?.customRoles?.length || undefined,
    },
    { id: 'settings', label: 'Advanced Settings', visible: canEditSettings },
    { id: 'onboarding', label: 'Onboarding', visible: canEditSettings },
    { id: 'channels', label: 'Channels', visible: canEditSettings },
    { id: 'privacy', label: 'Privacy & Feed', visible: true },
    {
      id: 'members',
      label: 'Members & Requests',
      visible: true,
      badge: community?.pendingRequestCount || undefined,
    },
    {
      id: 'content',
      label: 'Content & Reports',
      visible: true,
      badge: community?.openReportCount || undefined,
    },
    { id: 'rules', label: 'Rules', visible: canEditSettings },
    { id: 'danger', label: 'Danger Zone', visible: isOwner },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-[#0D1321]/95">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Link
              to={`/c/${encodeURIComponent(community?.username || communityUsername)}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to community</span>
            </Link>
            {community && (
              <span className="hidden items-center gap-1.5 text-xs text-slate-400 sm:inline-flex">
                · Managing {community.name}
                <RoleBadge
                  communityRole={community.viewerRole}
                  customRole={community.viewerCustomRole}
                  inCommunity
                  size="xs"
                />
              </span>
            )}
          </div>
          <ThemeToggle variant="icon" />
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {toast && (
          <div className="mb-5 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              {toast}
            </span>
            <button type="button" onClick={() => setToast(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {error && (
          <div className="mb-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="flex-1">{error}</p>
            <button type="button" onClick={() => setError(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loading || !community ? (
          <div className="flex items-center gap-2 py-12 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading management dashboard…
          </div>
        ) : (
          <div className="space-y-6">
            {/* Real-time insights summary strip */}
            {community.insights && (
              <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-[#0D1321]">
                <div>
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400">Members</dt>
                  <dd className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                    {community.memberCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400">Posts (7d / all)</dt>
                  <dd className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                    {community.insights.postsThisWeek}
                    <span className="text-xs font-normal text-slate-400">
                      {' '}
                      / {community.postCount}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400">Onboarded</dt>
                  <dd className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                    {community.memberCount > 0
                      ? `${Math.round(
                          (community.insights.onboardingCompletedCount / community.memberCount) *
                            100,
                        )}%`
                      : '0%'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400">Solved Q&amp;A</dt>
                  <dd className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                    {community.insights.solvedQuestionsCount}
                    <span className="text-xs font-normal text-slate-400">
                      {' '}
                      / {community.insights.questionsCount}
                    </span>
                  </dd>
                </div>
              </dl>
            )}

            <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
            {/* Sidebar nav */}
            <nav aria-label="Management sections" className="space-y-1">
              {navTabs
                .filter((t) => t.visible)
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setError(null);
                      setTab(t.id);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                      tab === t.id
                        ? 'bg-cobalt-50 text-cobalt-800 dark:bg-cobalt-600/20 dark:text-cobalt-200'
                        : t.id === 'danger'
                          ? 'text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{t.label}</span>
                    {t.badge ? (
                      <span className="rounded bg-cobalt-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                        {t.badge}
                      </span>
                    ) : null}
                  </button>
                ))}
            </nav>

            {/* Panel */}
            <div className="min-w-0 space-y-6">
              {tab === 'general' && canEditSettings && (
                <form
                  onSubmit={handleSaveGeneral}
                  className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]"
                >
                  <h1 className="font-display text-lg font-bold text-slate-950 dark:text-slate-50">
                    General settings
                  </h1>

                  <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                    <CommunityBanner
                      name={name || community.name}
                      category={category}
                      bannerUrl={bannerUrl || undefined}
                      bannerTransform={bannerTransform}
                      heightClass="h-28"
                    />
                    <div className="-mt-7 flex items-end gap-3 px-4 pb-3 relative">
                      <CommunityAvatar
                        name={name || community.name}
                        category={category}
                        avatarUrl={avatarUrl || undefined}
                        avatarTransform={avatarTransform}
                        size="lg"
                        className="ring-4 ring-white dark:ring-[#0D1321]"
                      />
                      <div className="min-w-0 pb-0.5">
                        <p className="truncate font-display text-sm font-bold text-slate-950 dark:text-slate-50">
                          {name || community.name}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">/c/{slug}</p>
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Community name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={COMMUNITY_LIMITS.nameMax}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Community username
                      </label>
                      <div className="mt-1.5 flex items-center rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                        <span className="pl-3 font-mono text-xs text-slate-400">/c/</span>
                        <input
                          type="text"
                          required
                          maxLength={COMMUNITY_LIMITS.usernameMax}
                          value={slug}
                          onChange={(e) =>
                            setSlug(e.target.value.toLowerCase().replace(/\s+/g, '-'))
                          }
                          className="h-10 min-w-0 flex-1 bg-transparent px-1 font-mono text-xs focus:outline-none"
                        />
                      </div>
                      {slugAvailable && (
                        <p
                          className={`mt-1 text-[11px] ${
                            slugAvailable.ok ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {slugAvailable.ok ? 'Username available.' : slugAvailable.msg}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Description
                    </label>
                    <textarea
                      rows={3}
                      required
                      maxLength={COMMUNITY_LIMITS.descriptionMax}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="mt-1.5 block w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as CommunityCategoryId)}
                      className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                      {COMMUNITY_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Avatar HTTPS URL
                        </label>
                        {avatarUrl.trim() && (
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
                        type="url"
                        value={avatarUrl}
                        onChange={(e) => {
                          const next = e.target.value;
                          setAvatarUrl(next);
                          if (!next.trim() || next.trim() !== (community.avatarUrl ?? '')) {
                            setAvatarTransform(null);
                          }
                        }}
                        placeholder="https://..."
                        className="mt-1.5 block h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      {avatarUrl.trim() &&
                        validateCommunityHttpsUrl(avatarUrl, { required: false }).valid && (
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
                        )}
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Banner HTTPS URL
                        </label>
                        {bannerUrl.trim() && (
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
                        type="url"
                        value={bannerUrl}
                        onChange={(e) => {
                          const next = e.target.value;
                          setBannerUrl(next);
                          if (!next.trim() || next.trim() !== (community.bannerUrl ?? '')) {
                            setBannerTransform(null);
                          }
                        }}
                        placeholder="https://..."
                        className="mt-1.5 block h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      {bannerUrl.trim() &&
                        validateCommunityHttpsUrl(bannerUrl, { required: false }).valid && (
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

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      disabled={savingGeneral || slugAvailable?.ok === false}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-cobalt-600 px-5 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
                    >
                      {savingGeneral && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Save changes
                    </button>
                  </div>
                </form>
              )}

              {tab === 'roles' && canManageRoles && (
                <CommunityRolesEditor
                  initialRoles={community.customRoles ?? []}
                  saving={savingRoles}
                  onSave={handleSaveCustomRoles}
                />
              )}

              {tab === 'settings' && canEditSettings && (
                <CommunitySettingsEditor
                  initialSettings={community.settings ?? createDefaultCommunitySettings()}
                  customRoles={community.customRoles ?? []}
                  isPublic={community.privacy === 'public'}
                  saving={savingAdvSettings}
                  onSave={handleSaveAdvancedSettings}
                />
              )}

              {tab === 'privacy' && (
                <div className="space-y-6">
                  {canEditSettings && (
                    <div className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                      <h1 className="font-display text-lg font-bold text-slate-950 dark:text-slate-50">
                        Privacy &amp; access
                      </h1>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => setPrivacy('public')}
                          className={`flex items-start gap-3 rounded-xl border p-4 text-left ${
                            privacy === 'public'
                              ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-500 dark:bg-cobalt-600/15'
                              : 'border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <Globe className="mt-0.5 h-4 w-4 text-cobalt-600" />
                          <div>
                            <p className="text-xs font-semibold">Public</p>
                            <p className="mt-1 text-[11px] text-slate-500">
                              Anyone on Vynlo can view posts, view members, and join immediately.
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrivacy('private')}
                          className={`flex items-start gap-3 rounded-xl border p-4 text-left ${
                            privacy === 'private'
                              ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-500 dark:bg-cobalt-600/15'
                              : 'border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <Lock className="mt-0.5 h-4 w-4 text-cobalt-600" />
                          <div>
                            <p className="text-xs font-semibold">Private</p>
                            <p className="mt-1 text-[11px] text-slate-500">
                              Basic info is discoverable, but posts, comments, and member lists are
                              hidden from non-members. New joins require approval.
                            </p>
                          </div>
                        </button>
                      </div>
                      {community.privacy === 'public' && privacy === 'private' && (
                        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                          Switching to Private immediately hides all existing posts, comments, and
                          member records from anyone who is not an approved member, and disables
                          public main feed sharing.
                        </p>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={savingPrivacy || privacy === community.privacy}
                          onClick={() => void handleSavePrivacy()}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-cobalt-600 px-5 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
                        >
                          {savingPrivacy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Update privacy
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Public main feed cross-posting — editable by Owners, Admins, AND Moderators */}
                  <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
                          Public main feed visibility
                        </h2>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          When enabled, all posts in this community also appear on Vynlo’s Home and
                          Discover feeds with a source header showing{' '}
                          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                            c/{community.username}
                          </span>{' '}
                          and its channel—just like Reddit.
                        </p>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={community.sharePostsToMainFeed}
                        disabled={savingFeedSharing || community.privacy !== 'public'}
                        onClick={() => void handleToggleFeedSharing(!community.sharePostsToMainFeed)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                          community.sharePostsToMainFeed
                            ? 'bg-cobalt-600'
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      >
                        <span className="sr-only">Share community posts to public main feed</span>
                        <span
                          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                            community.sharePostsToMainFeed ? 'translate-x-5.5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                      <span>
                        {community.privacy !== 'public'
                          ? 'Unavailable while this community is Private. Switch to Public to enable main feed sharing.'
                          : community.sharePostsToMainFeed
                            ? `Active · Posts are public on the main feed attributed to c/${community.username}. Turning this off hides them from the main feed immediately.`
                            : 'Off · Posts stay inside this community page only.'}
                      </span>
                      {savingFeedSharing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    </div>
                  </div>
                </div>
              )}

              {tab === 'members' && (
                <div className="space-y-6">
                  {/* Pending Join Requests (Owner/Admin) */}
                  {canReviewJoinRequests(community.viewerRole) && (
                    <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                      <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
                        Pending join requests ({requests.length})
                      </h2>
                      {requests.length === 0 ? (
                        <p className="mt-2 text-xs text-slate-500">No pending requests.</p>
                      ) : (
                        <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                          {requests.map((req) => (
                            <li
                              key={req.userId}
                              className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="flex items-start gap-2.5">
                                <StudentAvatar
                                  uid={req.userId}
                                  username={req.username}
                                  color={req.avatarColor}
                                  preset={req.avatarPreset}
                                  imageUrl={req.avatarUrl}
                                  size="sm"
                                />
                                <div>
                                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {req.displayName || `@${req.username}`}{' '}
                                    <span className="font-normal text-slate-400">
                                      @{req.username}
                                    </span>
                                  </p>
                                  {req.message && (
                                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                                      &ldquo;{req.message}&rdquo;
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await reviewJoinRequestApi(
                                      community.id,
                                      profile,
                                      req.userId,
                                      true,
                                    );
                                    setToast(`Approved @${req.username}.`);
                                    void loadMembersData(community, memberSearch);
                                    void hydrate();
                                  }}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700"
                                >
                                  <Check className="h-3.5 w-3.5" /> Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await reviewJoinRequestApi(
                                      community.id,
                                      profile,
                                      req.userId,
                                      false,
                                    );
                                    setToast(`Declined @${req.username}.`);
                                    void loadMembersData(community, memberSearch);
                                    void hydrate();
                                  }}
                                  className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                                >
                                  Reject
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Approved Members */}
                  <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
                        Members ({members.length})
                      </h2>
                      <div className="relative sm:w-64">
                        <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="search"
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                          placeholder="Filter members..."
                          className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-8.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    </div>

                    <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                      {members.map((m) => {
                        const canAct =
                          m.uid !== profile.uid && canActOnMember(community.viewerRole, m.role);
                        return (
                          <li
                            key={m.uid}
                            className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <StudentAvatar
                                uid={m.uid}
                                username={m.username}
                                color={m.avatarColor}
                                preset={m.avatarPreset}
                                imageUrl={m.avatarUrl}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <p className="flex items-center gap-1 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  <span className="truncate">
                                    {m.displayName || `@${m.username}`}
                                  </span>
                                  <RoleBadge
                                    uid={m.uid}
                                    communityRole={m.role}
                                    customRole={m.customRole}
                                    inCommunity
                                    size="xs"
                                  />
                                  <span className="font-normal text-slate-400">@{m.username}</span>
                                </p>
                                {(m.postingRestricted || (m.warningCount ?? 0) > 0) && (
                                  <p className="text-[11px] text-slate-500">
                                    {m.postingRestricted ? 'Posting restricted' : ''}
                                    {m.postingRestricted && (m.warningCount ?? 0) > 0 ? ' · ' : ''}
                                    {(m.warningCount ?? 0) > 0
                                      ? `${m.warningCount} warning${m.warningCount === 1 ? '' : 's'}`
                                      : ''}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {canManageRoles &&
                                (community.customRoles?.length ?? 0) > 0 &&
                                (m.role !== 'owner' || isOwner) && (
                                  <select
                                    value={m.customRoleId ?? ''}
                                    aria-label={`Assign custom role for ${m.username}`}
                                    onChange={async (e) => {
                                      const nextId = e.target.value || null;
                                      try {
                                        await assignMemberCustomRoleApi(
                                          community.id,
                                          m.uid,
                                          nextId,
                                          profile,
                                        );
                                        const picked = community.customRoles.find(
                                          (r) => r.id === nextId,
                                        );
                                        setToast(
                                          picked
                                            ? `Assigned "${picked.name}" to @${m.username}.`
                                            : `Removed custom role from @${m.username}.`,
                                        );
                                        void loadMembersData(community, memberSearch);
                                      } catch (err) {
                                        setError(
                                          err instanceof CommunityApiError
                                            ? err.message
                                            : 'Custom role update failed.',
                                        );
                                      }
                                    }}
                                    className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                                  >
                                    <option value="">No custom role</option>
                                    {community.customRoles.map((cr) => (
                                      <option key={cr.id} value={cr.id}>
                                        {cr.name}
                                      </option>
                                    ))}
                                  </select>
                                )}

                              {canAct && (
                                <>
                                  {(canAssignRole(community.viewerRole, m.role, 'moderator') ||
                                    canAssignRole(community.viewerRole, m.role, 'member')) && (
                                    <select
                                      value={m.role}
                                      aria-label={`Change role for ${m.username}`}
                                      onChange={async (e) => {
                                        const next = e.target.value as Exclude<
                                          CommunityRole,
                                          'owner'
                                        >;
                                        try {
                                          await updateMemberRoleApi(
                                            community.id,
                                            profile,
                                            m.uid,
                                            next,
                                          );
                                          setToast(
                                            `Updated @${m.username} to ${getRoleLabel(next)}.`,
                                          );
                                          void loadMembersData(community, memberSearch);
                                        } catch (err) {
                                          setError(
                                            err instanceof CommunityApiError
                                              ? err.message
                                              : 'Role update failed.',
                                          );
                                        }
                                      }}
                                      className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                                    >
                                      {isOwner && <option value="admin">Admin</option>}
                                      <option value="moderator">Moderator</option>
                                      <option value="member">Member</option>
                                    </select>
                                  )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    setWarnTarget(m);
                                    setWarnReason('');
                                  }}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] text-slate-700 hover:bg-amber-50 hover:text-amber-800 dark:border-slate-700 dark:text-slate-300"
                                >
                                  <AlertTriangle className="h-3 w-3" /> Warn
                                </button>

                                <button
                                  type="button"
                                  onClick={async () => {
                                    await togglePostingRestrictionApi(
                                      community.id,
                                      profile,
                                      m.uid,
                                      !m.postingRestricted,
                                    );
                                    setToast(
                                      m.postingRestricted
                                        ? `Restored posting for @${m.username}.`
                                        : `Restricted posting for @${m.username}.`,
                                    );
                                    void loadMembersData(community, memberSearch);
                                  }}
                                  className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-2.5 text-[11px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                                >
                                  {m.postingRestricted ? 'Unrestrict' : 'Restrict'}
                                </button>

                                <button
                                  type="button"
                                  onClick={async () => {
                                    await removeOrBanMemberApi(community.id, profile, m.uid, {
                                      ban: false,
                                    });
                                    setToast(`Removed @${m.username}.`);
                                    void loadMembersData(community, memberSearch);
                                  }}
                                  title="Remove member"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700"
                                >
                                  <UserMinus className="h-3.5 w-3.5" />
                                </button>

                                {canEditSettings && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await removeOrBanMemberApi(community.id, profile, m.uid, {
                                        ban: true,
                                      });
                                      setToast(`Banned @${m.username}.`);
                                      void loadMembersData(community, memberSearch);
                                    }}
                                    title="Ban member"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:hover:bg-rose-950/30"
                                  >
                                    <Ban className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                </>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {/* Inline warning dialog */}
                  {warnTarget && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-950/40">
                      <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                        Issue warning to @{warnTarget.username}
                      </p>
                      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          maxLength={280}
                          value={warnReason}
                          onChange={(e) => setWarnReason(e.target.value)}
                          placeholder="Reason for warning..."
                          className="h-9 flex-1 rounded-lg border border-amber-200 bg-white px-3 text-xs text-slate-900 dark:border-amber-500/40 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (warnReason.trim().length < 3) return;
                            await warnCommunityMemberApi(
                              community.id,
                              profile,
                              warnTarget.uid,
                              warnReason.trim(),
                            );
                            setToast(`Warning issued to @${warnTarget.username}.`);
                            setWarnTarget(null);
                            setWarnReason('');
                            void loadMembersData(community, memberSearch);
                          }}
                          className="h-9 rounded-lg bg-amber-600 px-4 text-xs font-medium text-white hover:bg-amber-700"
                        >
                          Send warning
                        </button>
                        <button
                          type="button"
                          onClick={() => setWarnTarget(null)}
                          className="h-9 rounded-lg border border-amber-200 px-3 text-xs text-amber-900 dark:text-amber-200"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Banned members */}
                  {canEditSettings && banned.length > 0 && (
                    <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                      <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
                        Banned users ({banned.length})
                      </h2>
                      <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                        {banned.map((b) => (
                          <li key={b.uid} className="flex items-center justify-between py-2.5 text-xs">
                            <span>@{b.username}</span>
                            <button
                              type="button"
                              onClick={async () => {
                                await unbanMemberApi(community.id, b.uid);
                                setToast(`Unbanned @${b.username}.`);
                                void loadMembersData(community, memberSearch);
                              }}
                              className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
                            >
                              Unban
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {tab === 'content' && (
                <div className="space-y-6">
                  {/* Pinned Posts */}
                  <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                    <h2 className="flex items-center gap-1.5 font-display text-base font-bold text-slate-950 dark:text-slate-50">
                      <Pin className="h-4 w-4 text-cobalt-600" />
                      Pinned posts ({pinnedPosts.length})
                    </h2>
                    {pinnedPosts.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">No pinned posts right now.</p>
                    ) : (
                      <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                        {pinnedPosts.map((p) => (
                          <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {p.title || p.content.slice(0, 80)}
                              </p>
                              <p className="text-[11px] text-slate-500">By @{p.authorUsername}</p>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await togglePinCommunityPostApi(community.id, p.id);
                                setPinnedPosts((prev) => prev.filter((x) => x.id !== p.id));
                                setToast('Post unpinned.');
                              }}
                              className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
                            >
                              Unpin
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Reported Content */}
                  <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                    <h2 className="flex items-center gap-1.5 font-display text-base font-bold text-slate-950 dark:text-slate-50">
                      <Flag className="h-4 w-4 text-rose-600" />
                      Reported content ({reports.filter((r) => r.status === 'open').length} open)
                    </h2>
                    {reports.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">No community reports submitted.</p>
                    ) : (
                      <ul className="mt-4 space-y-3">
                        {reports.map((rep) => (
                          <li
                            key={rep.id}
                            className="rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {rep.targetType.toUpperCase()} · {rep.reason}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {rep.status}
                              </span>
                            </div>
                            <p className="mt-1.5 text-slate-600 dark:text-slate-300">
                              &ldquo;{rep.excerpt}&rdquo;
                            </p>
                            {rep.details && (
                              <p className="mt-1 text-[11px] text-slate-500">
                                Note: {rep.details}
                              </p>
                            )}
                            <p className="mt-1 text-[11px] text-slate-400">
                              Reported by @{rep.reporterUsername}
                              {rep.targetAuthorUsername
                                ? ` · Target: @${rep.targetAuthorUsername}`
                                : ''}
                            </p>
                            {rep.status === 'open' && (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {rep.targetType === 'post' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await deleteCommunityPostApi(
                                          community.id,
                                          rep.targetId,
                                          rep.reason,
                                        );
                                      } catch {
                                        // Post may already be removed
                                      }
                                      await resolveCommunityReportApi(
                                        community.id,
                                        rep.id,
                                        'resolved',
                                        'Post removed by moderator',
                                      );
                                      setToast('Post removed and report resolved.');
                                      void loadModerationData(community);
                                    }}
                                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-rose-700"
                                  >
                                    Remove post
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await resolveCommunityReportApi(
                                      community.id,
                                      rep.id,
                                      'resolved',
                                    );
                                    setToast('Report marked resolved.');
                                    void loadModerationData(community);
                                  }}
                                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700"
                                >
                                  Resolve
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await resolveCommunityReportApi(
                                      community.id,
                                      rep.id,
                                      'dismissed',
                                    );
                                    setToast('Report dismissed.');
                                    void loadModerationData(community);
                                  }}
                                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] text-slate-500 hover:bg-slate-50 dark:border-slate-700"
                                >
                                  Dismiss
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await resolveCommunityReportApi(
                                      community.id,
                                      rep.id,
                                      'escalated',
                                      'Escalated to Vynlo platform moderators',
                                    );
                                    setToast('Escalated to platform moderation queue.');
                                    void loadModerationData(community);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300"
                                >
                                  <ShieldAlert className="h-3 w-3" /> Escalate to platform
                                </button>
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Warnings log */}
                  {warnings.length > 0 && (
                    <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                      <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
                        Recent member warnings ({warnings.length})
                      </h2>
                      <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                        {warnings.slice(0, 10).map((w) => (
                          <li key={w.id} className="py-2.5">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              @{w.targetUsername} — {w.reason}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Issued by @{w.issuedByUsername} ·{' '}
                              {new Date(w.createdAt).toLocaleDateString()}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {tab === 'rules' && canEditSettings && (
                <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                  <div className="flex items-center justify-between">
                    <h1 className="font-display text-lg font-bold text-slate-950 dark:text-slate-50">
                      Rules ({rules.length}/{COMMUNITY_LIMITS.maxRules})
                    </h1>
                    <button
                      type="button"
                      disabled={rules.length >= COMMUNITY_LIMITS.maxRules}
                      onClick={() =>
                        setRules((prev) => [
                          ...prev,
                          {
                            id: `rule_${Date.now()}`,
                            title: '',
                            description: '',
                            order: prev.length,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add rule
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {rules.map((r, idx) => (
                      <div
                        key={r.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-slate-400">{idx + 1}.</span>
                          <input
                            type="text"
                            maxLength={COMMUNITY_LIMITS.ruleTitleMax}
                            value={r.title}
                            onChange={(e) =>
                              setRules((prev) =>
                                prev.map((x) =>
                                  x.id === r.id ? { ...x, title: e.target.value } : x,
                                ),
                              )
                            }
                            placeholder="Rule title"
                            className="h-8 flex-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                          />
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveRule(idx, -1)}
                            aria-label="Move rule up"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === rules.length - 1}
                            onClick={() => moveRule(idx, 1)}
                            aria-label="Move rule down"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRules((prev) => prev.filter((x) => x.id !== r.id))}
                            aria-label="Delete rule"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          maxLength={COMMUNITY_LIMITS.ruleDescriptionMax}
                          value={r.description}
                          onChange={(e) =>
                            setRules((prev) =>
                              prev.map((x) =>
                                x.id === r.id ? { ...x, description: e.target.value } : x,
                              ),
                            )
                          }
                          placeholder="Description (optional)"
                          className="mt-2 block h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      disabled={savingRules}
                      onClick={() => void handleSaveRules()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-cobalt-600 px-5 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
                    >
                      {savingRules && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Save rules
                    </button>
                  </div>
                </div>
              )}

              {tab === 'onboarding' && canEditSettings && (
                <CommunityOnboardingEditor
                  key={community.id}
                  community={community}
                  onSaved={(next) => {
                    setCommunity((prev) => (prev ? { ...prev, onboarding: next } : prev));
                    setError(null);
                    setToast('Onboarding flow & rules saved.');
                  }}
                  onRulesSaved={(savedRules) => {
                    setRules(savedRules);
                    setCommunity((prev) => (prev ? { ...prev, rules: savedRules } : prev));
                  }}
                  onError={setError}
                />
              )}

              {tab === 'channels' && canEditSettings && (
                <CommunityChannelsEditor
                  key={`${community.id}-ch-${community.channels.length}`}
                  community={community}
                  onSaved={(saved) => {
                    setCommunity((prev) => (prev ? { ...prev, channels: saved } : prev));
                    setError(null);
                    setToast('Channels updated.');
                  }}
                  onError={setError}
                />
              )}

              {tab === 'danger' && isOwner && (
                <div className="space-y-6">
                  {/* Transfer ownership */}
                  <div className="rounded-2xl border border-amber-200 bg-white p-6 dark:border-amber-500/30 dark:bg-[#0D1321]">
                    <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
                      Transfer ownership
                    </h2>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Transferring ownership promotes another approved member to Owner and changes
                      your role to Admin. You can then leave the community if desired.
                    </p>
                    <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                      <select
                        value={transferUid}
                        onChange={(e) => setTransferUid(e.target.value)}
                        className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="">Select an approved member...</option>
                        {members
                          .filter((m) => m.uid !== profile.uid)
                          .map((m) => (
                            <option key={m.uid} value={m.uid}>
                              @{m.username} ({getRoleLabel(m.role)})
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        disabled={!transferUid || dangerBusy}
                        onClick={async () => {
                          setDangerBusy(true);
                          try {
                            await transferCommunityOwnershipApi(community.id, profile, transferUid);
                            setToast('Ownership transferred.');
                            navigate(`/c/${encodeURIComponent(community.username)}`);
                          } catch (err) {
                            setError(
                              err instanceof CommunityApiError
                                ? err.message
                                : 'Could not transfer ownership.',
                            );
                          } finally {
                            setDangerBusy(false);
                          }
                        }}
                        className="inline-flex h-10 items-center justify-center rounded-lg bg-amber-600 px-4 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        Transfer ownership
                      </button>
                    </div>
                  </div>

                  {/* Delete community */}
                  <div className="rounded-2xl border border-rose-200 bg-white p-6 dark:border-rose-500/30 dark:bg-[#0D1321]">
                    <h2 className="font-display text-base font-bold text-rose-700 dark:text-rose-400">
                      Delete community
                    </h2>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Permanently deletes <strong>{community.name}</strong>, its community posts,
                      comments, memberships, join requests, and reports. Global posts and user
                      accounts are never affected.
                    </p>
                    <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                      <input
                        type="text"
                        value={deleteConfirm}
                        onChange={(e) => setDeleteConfirm(e.target.value)}
                        placeholder={`Type "${community.username}" to confirm`}
                        className="h-10 flex-1 rounded-lg border border-rose-200 bg-white px-3 font-mono text-xs dark:border-rose-500/40 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        disabled={
                          dangerBusy ||
                          deleteConfirm.trim().toLowerCase() !== community.username
                        }
                        onClick={async () => {
                          setDangerBusy(true);
                          try {
                            await deleteCommunityApi(community.id, deleteConfirm.trim());
                            navigate('/communities', { replace: true });
                          } catch (err) {
                            setError(
                              err instanceof CommunityApiError
                                ? err.message
                                : 'Could not delete community.',
                            );
                            setDangerBusy(false);
                          }
                        }}
                        className="inline-flex h-10 items-center justify-center rounded-lg bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        Delete permanently
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
            </div>
          </div>
        )}
      </main>

      <ImageEditorModal
        open={imageEditorMode === 'avatar' && Boolean(avatarUrl.trim())}
        mode="avatar"
        imageUrl={avatarUrl.trim()}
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
        open={imageEditorMode === 'banner' && Boolean(bannerUrl.trim())}
        mode="banner"
        imageUrl={bannerUrl.trim()}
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
    </div>
  );
}
