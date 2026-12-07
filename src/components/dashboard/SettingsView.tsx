import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Shield,
} from 'lucide-react';
import {
  fetchBlockedUsers,
  unblockUser,
  updatePrivateSettings,
  type BlockedUserEntry,
  type PrivateAccountSettings,
} from '../../lib/profileService';
import { mapAuthError } from '../../lib/validation';
import { NotificationPreferencesSection } from '../notifications/NotificationPreferencesSection';
import { ShowcasePrivacyControls } from '../profile/ShowcasePrivacyControls';
import { ThemeStudioSection } from './ThemeStudioSection';

type SettingsViewProps = {
  uid: string;
  email: string;
  emailVerified: boolean;
  privateAccount: PrivateAccountSettings;
  onRefresh: () => Promise<void>;
  onSendPasswordReset: (email: string) => Promise<void>;
  onLogout: () => Promise<void>;
};

export function SettingsView({
  uid,
  email,
  emailVerified,
  privateAccount,
  onRefresh,
  onSendPasswordReset,
  onLogout,
}: SettingsViewProps) {
  const [profileVisibility, setProfileVisibility] = useState<'students' | 'private'>(
    privateAccount.profileVisibility,
  );
  const [showInterests, setShowInterests] = useState(privateAccount.showInterestsOnProfile);
  const [showEducation, setShowEducation] = useState(privateAccount.showEducationOnProfile);
  const [allowInvites, setAllowInvites] = useState(privateAccount.allowStudyGroupInvites);

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [sendingReset, setSendingReset] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const [blockedUsers, setBlockedUsers] = useState<BlockedUserEntry[]>([]);
  const [blockedLoading, setBlockedLoading] = useState(true);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setBlockedLoading(true);
    void fetchBlockedUsers(uid)
      .then((list) => {
        if (!cancelled) setBlockedUsers(list);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setBlockedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const handleUnblock = async (blockedUid: string) => {
    if (unblockingId) return;
    setUnblockingId(blockedUid);
    setError(null);
    try {
      await unblockUser(uid, blockedUid);
      setBlockedUsers((prev) => prev.filter((u) => u.blockedUid !== blockedUid));
      setSavedMsg('Account unblocked.');
    } catch {
      setError('Could not unblock this account right now.');
    } finally {
      setUnblockingId(null);
    }
  };

  const handleSavePrivacy = async () => {
    if (saving) return;
    setError(null);
    setSavedMsg(null);
    setSaving(true);

    try {
      await updatePrivateSettings(uid, {
        profileVisibility,
        showInterestsOnProfile: showInterests,
        showEducationOnProfile: showEducation,
        allowStudyGroupInvites: allowInvites,
        educationLevel: privateAccount.educationLevel,
      });
      await onRefresh();
      setSavedMsg('Privacy preferences saved.');
    } catch {
      setError('Could not update privacy settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!email || sendingReset) return;
    setError(null);
    setResetSent(false);
    setSendingReset(true);

    try {
      await onSendPasswordReset(email);
      setResetSent(true);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium text-cobalt-700 dark:text-cobalt-400">Preferences</p>
        <h1 className="mt-0.5 font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
          Account &amp; privacy settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your appearance, security details, and what appears on your student profile.
        </p>
      </div>

      {savedMsg && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          {savedMsg}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <p>{error}</p>
        </div>
      )}

      {/* Unified Appearance & Customizations */}
      <ThemeStudioSection />

      {/* Notification Preferences */}
      <NotificationPreferencesSection />

      {/* Account security (private to owner) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex items-center gap-2.5">
          <Lock className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
          <h2 className="font-display text-base font-semibold text-slate-950 dark:text-slate-50">
            Private account credentials
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Only you can see this section. Your email is never visible on your profile or stored in
          public collections.
        </p>

        <div className="mt-5 divide-y divide-slate-100 text-sm dark:divide-slate-800/80">
          <div className="flex flex-col justify-between gap-2 py-3.5 sm:flex-row sm:items-center">
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-100">Email address</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{email}</p>
            </div>
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {emailVerified ? 'Verified' : 'Not verified'}
            </span>
          </div>

          <div className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center">
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-100">Password</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {resetSent
                  ? 'Password reset email sent — check your inbox.'
                  : 'Managed securely by Firebase Authentication.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleResetPassword()}
              disabled={sendingReset}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 self-start sm:self-auto whitespace-nowrap shrink-0"
            >
              <KeyRound className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              {sendingReset ? 'Sending...' : 'Send reset email'}
            </button>
          </div>
        </div>
      </section>

      {/* Privacy Preferences */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex items-center gap-2.5">
          <Shield className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
          <h2 className="font-display text-base font-semibold text-slate-950 dark:text-slate-50">
            Student privacy controls
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Direct messaging is intentionally disabled in this version to keep student spaces safe.
        </p>

        <div className="mt-5 space-y-5">
          <div>
            <label
              htmlFor="privacy-visibility"
              className="block text-sm font-medium text-slate-900 dark:text-slate-100"
            >
              Profile visibility
            </label>
            <select
              id="privacy-visibility"
              value={profileVisibility}
              onChange={(e) => setProfileVisibility(e.target.value as 'students' | 'private')}
              className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 hover:border-slate-300 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600 dark:focus:border-cobalt-500 sm:max-w-xs"
            >
              <option value="students">Signed-in students on Vynlo</option>
              <option value="private">Private — only visible to me</option>
            </select>
          </div>

          <div className="border-t border-slate-100 pt-4 dark:border-slate-800/80">
            <ShowcasePrivacyControls standalone />
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800/80">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Show interests on profile
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Display your selected subject and hobby topics on your profile page.
                </p>
              </div>
              <input
                type="checkbox"
                checked={showInterests}
                onChange={(e) => setShowInterests(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 accent-cobalt-600 shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Show optional grade / year level
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  If provided, show your general study level. School names are never collected.
                </p>
              </div>
              <input
                type="checkbox"
                checked={showEducation}
                onChange={(e) => setShowEducation(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 accent-cobalt-600 shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Allow temporary study group invites
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Let peers invite you to short-lived study rooms when live rooms launch.
                </p>
              </div>
              <input
                type="checkbox"
                checked={allowInvites}
                onChange={(e) => setAllowInvites(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 accent-cobalt-600 shrink-0"
              />
            </label>
          </div>

          <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800/80">
            <button
              type="button"
              onClick={() => void handleSavePrivacy()}
              disabled={saving}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-cobalt-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                'Save privacy settings'
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Blocked accounts */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex items-center gap-2.5">
          <Ban className="h-4 w-4 text-slate-500 dark:text-slate-400" />
          <h2 className="font-display text-base font-semibold text-slate-950 dark:text-slate-50">
            Blocked accounts
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Blocked students cannot view your profile or follow you, and their posts are hidden from
          your feed.
        </p>

        {blockedLoading ? (
          <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">Loading...</p>
        ) : blockedUsers.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            You haven&apos;t blocked any accounts.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
            {blockedUsers.map((entry) => (
              <li
                key={entry.blockedUid}
                className="flex items-center justify-between gap-3 py-2.5 text-sm"
              >
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  @{entry.blockedUsername}
                </span>
                <button
                  type="button"
                  onClick={() => void handleUnblock(entry.blockedUid)}
                  disabled={unblockingId === entry.blockedUid}
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {unblockingId === entry.blockedUid ? 'Unblocking...' : 'Unblock'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Sign out */}
      <section className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321] sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-slate-50">
            Session
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Sign out of Vynlo on this browser. Your profile and preferences stay safely stored.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onLogout()}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70 self-start sm:self-auto whitespace-nowrap shrink-0"
        >
          <LogOut className="h-4 w-4" />
          Log out
        </button>
      </section>
    </div>
  );
}
