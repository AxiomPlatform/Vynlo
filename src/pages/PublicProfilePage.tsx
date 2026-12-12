import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Lock, UserX } from 'lucide-react';
import { EditProfileView } from '../components/dashboard/ProfileViews';
import { NotificationBellButton } from '../components/notifications/NotificationBellButton';
import { BetaTag } from '../components/BetaTag';
import { StudentProfileView } from '../components/profile/StudentProfileView';
import { StudentAvatar } from '../components/StudentAvatar';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../contexts/AuthContext';
import { primeProfileCache } from '../lib/profileCache';
import {
  resolveProfileByUsername,
  type ResolvedProfileResult,
} from '../lib/profileService';

export function PublicProfilePage() {
  const { username = '' } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const { profile: viewerProfile, privateAccount, refreshProfile } = useAuth();

  const [result, setResult] = useState<ResolvedProfileResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingOwn, setEditingOwn] = useState(false);

  const viewerUid = viewerProfile?.uid ?? '';

  useEffect(() => {
    if (!viewerUid) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setEditingOwn(false);

    const load = async () => {
      try {
        const res = await resolveProfileByUsername(username, viewerUid);
        if (res.status === 'ok') {
          primeProfileCache(res.profile);
        }
        if (!cancelled) setResult(res);
      } catch {
        if (!cancelled) {
          setError('Could not load this student profile right now. Please try again.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [username, viewerUid]);

  if (!viewerProfile) return null;

  const isViewingOwn =
    result?.status === 'ok' && result.profile.uid === viewerProfile.uid;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      {/* Compact top navigation bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0D1321]/90">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/app"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Feed</span>
            </Link>
            <span className="h-4 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />
            <Link
              to="/app"
              className="inline-flex items-center gap-1.5 font-display text-lg font-extrabold tracking-[-0.03em] text-slate-950 dark:text-slate-50"
            >
              <span>
                vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
              </span>
              <BetaTag size="xs" />
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <NotificationBellButton />
            <ThemeToggle variant="icon" />
            <Link
              to={`/u/${encodeURIComponent(viewerProfile.username)}`}
              className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <StudentAvatar
                uid={viewerProfile.uid}
                username={viewerProfile.username}
                color={viewerProfile.avatarColor}
                preset={viewerProfile.avatarPreset}
                imageUrl={viewerProfile.avatarUrl}
                imageTransform={viewerProfile.avatarTransform}
                frame={viewerProfile.avatarFrame}
                accentColor={viewerProfile.accentColor}
                size="xs"
              />
              <span className="hidden sm:inline">@{viewerProfile.username}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        {loading ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#0D1321]">
            <div className="h-44 animate-pulse bg-slate-200 dark:bg-slate-800" />
            <div className="px-6 pb-6">
              <div className="-mt-12 h-24 w-24 animate-pulse rounded-full border-4 border-white bg-slate-300 dark:border-[#0D1321] dark:bg-slate-700" />
              <div className="mt-4 h-6 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="mt-2 h-4 w-80 max-w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        ) : error ? (
          <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Unable to load profile</p>
              <p className="mt-1 text-xs">{error}</p>
            </div>
          </div>
        ) : !result || result.status === 'not_found' ? (
          <div className="rounded-2xl border border-slate-200/90 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-[#0D1321]">
            <UserX className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
            <h1 className="mt-4 font-display text-xl font-bold text-slate-950 dark:text-slate-50">
              Profile not found
            </h1>
            <p className="mx-auto mt-1.5 max-w-[40ch] text-sm text-slate-500 dark:text-slate-400">
              No student account matches{' '}
              <span className="font-medium text-slate-700 dark:text-slate-300">
                @{username.replace(/^@+/, '')}
              </span>
              . The username may have changed or the account may have been removed.
            </p>
            <Link
              to="/app"
              className="mt-6 inline-flex min-h-[40px] items-center rounded-lg bg-cobalt-600 px-5 py-2 text-xs font-semibold text-white hover:bg-cobalt-700"
            >
              Return to feed
            </Link>
          </div>
        ) : result.status === 'private' || result.status === 'blocked' ? (
          <div className="rounded-2xl border border-slate-200/90 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-[#0D1321]">
            <Lock className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
            <h1 className="mt-4 font-display text-xl font-bold text-slate-950 dark:text-slate-50">
              This profile is private
            </h1>
            <p className="mx-auto mt-1.5 max-w-[42ch] text-sm text-slate-500 dark:text-slate-400">
              @{result.username}&apos;s profile is currently unavailable to view.
            </p>
            <Link
              to="/app"
              className="mt-6 inline-flex min-h-[40px] items-center rounded-lg border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Back to dashboard
            </Link>
          </div>
        ) : editingOwn && isViewingOwn && privateAccount ? (
          <EditProfileView
            uid={viewerProfile.uid}
            profile={viewerProfile}
            privateAccount={privateAccount}
            onSaved={async () => {
              const updated = await refreshProfile();
              setEditingOwn(false);
              if (updated) {
                setResult({ status: 'ok', profile: updated, blockedByViewer: false });
                if (updated.usernameLower !== username.replace(/^@+/, '').toLowerCase()) {
                  navigate(`/u/${encodeURIComponent(updated.username)}`, { replace: true });
                }
              }
            }}
            onCancel={() => setEditingOwn(false)}
          />
        ) : (
          <StudentProfileView
            profile={isViewingOwn ? viewerProfile : result.profile}
            viewerProfile={viewerProfile}
            privateAccount={isViewingOwn ? privateAccount : null}
            initialBlockedByViewer={result.blockedByViewer}
            onEditClick={isViewingOwn ? () => setEditingOwn(true) : undefined}
            onBrowseCommunities={isViewingOwn ? () => navigate('/app') : undefined}
            onProfileMutated={async () => {
              await refreshProfile();
            }}
          />
        )}
      </main>
    </div>
  );
}
