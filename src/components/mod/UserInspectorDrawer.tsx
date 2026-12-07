import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Ban,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  Flag,
  MessageSquarePlus,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { StudentAvatar } from '../StudentAvatar';
import {
  hasModPermission,
  ROLE_DEFINITIONS,
  type AccountSanctionItem,
  type ModeratorRole,
  type ModUserDirectoryItem,
} from '../../lib/modPermissions';

type UserInspectorDrawerProps = {
  user: ModUserDirectoryItem;
  currentRole: ModeratorRole;
  canSeeEmails: boolean;
  userSanctions: AccountSanctionItem[];
  onClose: () => void;
  onAddNote: (uid: string, username: string, text: string) => Promise<void>;
  onToggleWatchlist: (
    uid: string,
    username: string,
    nextWatchlisted: boolean,
    reason: string,
  ) => Promise<void>;
  onQuickSanction: (
    user: ModUserDirectoryItem,
    type: 'warning' | 'suspension' | 'permanent_ban',
    reason: string,
    durationHours?: number,
  ) => Promise<void>;
  onLiftSanction: (sanctionId: string) => Promise<void>;
  onOpenReportForUser: (user: ModUserDirectoryItem) => void;
};

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function UserInspectorDrawer({
  user,
  currentRole,
  canSeeEmails,
  userSanctions,
  onClose,
  onAddNote,
  onToggleWatchlist,
  onQuickSanction,
  onLiftSanction,
  onOpenReportForUser,
}: UserInspectorDrawerProps) {
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const [watchlistReason, setWatchlistReason] = useState(user.watchlistReason ?? '');
  const [togglingWatch, setTogglingWatch] = useState(false);

  const [activeAction, setActiveAction] = useState<
    null | 'warning' | 'suspension' | 'permanent_ban'
  >(null);
  const [actionReason, setActionReason] = useState('');
  const [actionDuration, setActionDuration] = useState('24');
  const [actionBusy, setActionBusy] = useState(false);

  const [liftingId, setLiftingId] = useState<string | null>(null);

  const canNote = hasModPermission(currentRole, 'reports:note');
  const canWarn = hasModPermission(currentRole, 'accounts:warn');
  const canSuspend = hasModPermission(currentRole, 'accounts:suspend');
  const canBan = hasModPermission(currentRole, 'accounts:ban_permanent');

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = noteText.trim();
    if (!clean || savingNote) return;
    setSavingNote(true);
    try {
      await onAddNote(user.uid, user.username, clean);
      setNoteText('');
    } finally {
      setSavingNote(false);
    }
  };

  const handleWatchlistClick = async () => {
    if (togglingWatch) return;
    setTogglingWatch(true);
    try {
      await onToggleWatchlist(
        user.uid,
        user.username,
        !user.watchlisted,
        watchlistReason.trim(),
      );
    } finally {
      setTogglingWatch(false);
    }
  };

  const handleSubmitSanction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAction || !actionReason.trim() || actionBusy) return;
    setActionBusy(true);
    try {
      await onQuickSanction(
        user,
        activeAction,
        actionReason.trim(),
        activeAction === 'suspension'
          ? Math.max(1, Math.min(8760, Number(actionDuration) || 24))
          : undefined,
      );
      setActiveAction(null);
      setActionReason('');
    } finally {
      setActionBusy(false);
    }
  };

  const handleLift = async (id: string) => {
    if (liftingId) return;
    setLiftingId(id);
    try {
      await onLiftSanction(id);
    } finally {
      setLiftingId(null);
    }
  };

  const activeSanctions = userSanctions.filter((s) => s.active);
  const pastSanctions = userSanctions.filter((s) => !s.active);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Inspect account @${user.username}`}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-3.5">
            <StudentAvatar
              username={user.username}
              color={user.avatarColor as Parameters<typeof StudentAvatar>[0]['color']}
              preset={user.avatarPreset as Parameters<typeof StudentAvatar>[0]['preset']}
              imageUrl={user.avatarUrl}
              size="lg"
            />
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-slate-950 dark:text-slate-50">
                {user.displayName || `@${user.username}`}
              </h2>
              <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                @{user.username}
                {user.modRole ? ` · ${ROLE_DEFINITIONS[user.modRole].label}` : ' · Student'}
                {user.disabled ? ' · Auth disabled' : ''}
              </p>
              <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400 dark:text-slate-500">
                {user.uid}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close user inspector"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Account Summary */}
          <section className="space-y-2.5">
            {user.bio && (
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {user.bio}
              </p>
            )}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-y border-slate-100 py-3.5 text-xs dark:border-slate-800">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Email</dt>
                <dd className="mt-0.5 truncate font-medium text-slate-900 dark:text-slate-100">
                  {canSeeEmails && user.email
                    ? user.email
                    : user.emailMasked || 'Hidden (Admin SDK off)'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Joined</dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {formatDate(user.createdAt)}
                </dd>
              </div>
              {user.gradeLevel && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Grade level</dt>
                  <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                    {user.gradeLevel}
                  </dd>
                </div>
              )}
              {(user.followerCount !== undefined || user.followingCount !== undefined) && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Network</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {user.followerCount ?? 0} followers · {user.followingCount ?? 0} following
                  </dd>
                </div>
              )}
              {user.lastSignInAt && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Last sign-in</dt>
                  <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                    {formatDateTime(user.lastSignInAt)}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Standing</dt>
                <dd
                  className={`mt-0.5 font-medium ${
                    activeSanctions.some((s) => s.type === 'permanent_ban')
                      ? 'text-rose-600 dark:text-rose-400'
                      : activeSanctions.length > 0
                        ? 'text-amber-700 dark:text-amber-400'
                        : user.watchlisted
                          ? 'text-amber-600 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {activeSanctions.some((s) => s.type === 'permanent_ban')
                    ? 'Permanently banned'
                    : activeSanctions.length > 0
                      ? `${activeSanctions.length} active sanction${activeSanctions.length === 1 ? '' : 's'}`
                      : user.watchlisted
                        ? 'On watchlist'
                        : 'Good standing'}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
              {user.username && !user.username.includes(' ') && (
                <Link
                  to={`/u/${encodeURIComponent(user.username)}`}
                  className="inline-flex items-center gap-1.5 font-medium text-cobalt-700 hover:underline dark:text-cobalt-400"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  View student profile
                </Link>
              )}
              {canNote && (
                <button
                  type="button"
                  onClick={() => onOpenReportForUser(user)}
                  className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-950 hover:underline dark:text-slate-300 dark:hover:text-white"
                >
                  <Flag className="h-3.5 w-3.5" />
                  Open incident ticket
                </button>
              )}
            </div>
          </section>

          {/* Watchlist Toggle */}
          {canNote && (
            <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Moderator Watchlist
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {user.watchlisted
                      ? user.watchlistReason || 'Flagged for closer monitoring.'
                      : 'Quietly highlight this account in the Users directory.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={togglingWatch}
                  onClick={() => void handleWatchlistClick()}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
                    user.watchlisted
                      ? 'border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200/70 dark:border-amber-600/40 dark:bg-amber-950/50 dark:text-amber-200'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {user.watchlisted ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      Remove
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      Watch
                    </>
                  )}
                </button>
              </div>
              {!user.watchlisted && (
                <input
                  type="text"
                  maxLength={240}
                  value={watchlistReason}
                  onChange={(e) => setWatchlistReason(e.target.value)}
                  placeholder="Optional reason for watching..."
                  className="mt-2.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-cobalt-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              )}
            </section>
          )}

          {/* Quick Enforcement Actions */}
          {(canWarn || canSuspend || canBan) && (
            <section className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Quick Enforcement
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {canWarn && (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveAction(activeAction === 'warning' ? null : 'warning')
                    }
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      activeAction === 'warning'
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Warn
                  </button>
                )}
                {canSuspend && (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveAction(activeAction === 'suspension' ? null : 'suspension')
                    }
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      activeAction === 'suspension'
                        ? 'border-amber-600 bg-amber-600 text-white'
                        : 'border-amber-200 bg-amber-50/70 text-amber-900 hover:bg-amber-100 dark:border-amber-600/30 dark:bg-amber-950/30 dark:text-amber-200'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Suspend
                  </button>
                )}
                {canBan && (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveAction(activeAction === 'permanent_ban' ? null : 'permanent_ban')
                    }
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      activeAction === 'permanent_ban'
                        ? 'border-rose-600 bg-rose-600 text-white'
                        : 'border-rose-200 bg-rose-50/70 text-rose-800 hover:bg-rose-100 dark:border-rose-600/30 dark:bg-rose-950/30 dark:text-rose-200'
                    }`}
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Ban
                  </button>
                )}
              </div>

              {activeAction && (
                <form
                  onSubmit={(e) => void handleSubmitSanction(e)}
                  className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {activeAction === 'permanent_ban'
                        ? 'Permanent ban (passkey required)'
                        : activeAction === 'suspension'
                          ? 'Temporary suspension'
                          : 'Issue warning'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveAction(null)}
                      className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Cancel
                    </button>
                  </div>
                  {activeAction === 'suspension' && (
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-slate-600 dark:text-slate-400">
                        Duration (hours)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={8760}
                        value={actionDuration}
                        onChange={(e) => setActionDuration(e.target.value)}
                        className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                  )}
                  <textarea
                    required
                    rows={2}
                    maxLength={500}
                    value={actionReason}
                    onChange={(e) => setActionReason(e.target.value)}
                    placeholder="Reason recorded in the immutable audit log..."
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-cobalt-500 dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={actionBusy || !actionReason.trim()}
                    className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-60 ${
                      activeAction === 'permanent_ban'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : activeAction === 'suspension'
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-slate-900 hover:bg-slate-800 dark:bg-cobalt-600 dark:hover:bg-cobalt-700'
                    }`}
                  >
                    {activeAction === 'permanent_ban' && <Fingerprint className="h-3.5 w-3.5" />}
                    {actionBusy
                      ? 'Applying...'
                      : activeAction === 'permanent_ban'
                        ? 'Verify passkey & ban'
                        : 'Confirm action'}
                  </button>
                </form>
              )}
            </section>
          )}

          {/* Sanction History for User */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Sanction History ({userSanctions.length})
            </h3>
            {userSanctions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No warnings, suspensions, or bans on record.
              </p>
            ) : (
              <div className="space-y-2">
                {[...activeSanctions, ...pastSanctions].map((s) => {
                  const canLiftThis =
                    s.active &&
                    (s.type === 'permanent_ban' ? canBan : canSuspend);
                  return (
                    <div
                      key={s.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-3 text-xs dark:border-slate-800"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {s.type === 'permanent_ban'
                            ? 'Permanent ban'
                            : s.type === 'suspension'
                              ? `Suspension (${s.durationHours ?? 24}h)`
                              : 'Warning'}
                          <span
                            className={`ml-2 font-normal ${
                              s.active
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            · {s.active ? 'Active' : 'Lifted / Expired'}
                          </span>
                        </p>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{s.reason}</p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {formatDateTime(s.issuedAt)} · {ROLE_DEFINITIONS[s.issuedByRole].shortLabel}
                        </p>
                      </div>
                      {canLiftThis && (
                        <button
                          type="button"
                          disabled={liftingId === s.id}
                          onClick={() => void handleLift(s.id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {liftingId === s.id ? 'Lifting...' : 'Lift'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Internal Moderator Notes */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Internal Notes ({user.notes.length})
            </h3>
            {user.notes.length > 0 && (
              <div className="space-y-2">
                {user.notes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {n.authorLabel}
                      </span>{' '}
                      · {ROLE_DEFINITIONS[n.authorRole].shortLabel} · {formatDateTime(n.createdAt)}
                    </p>
                    <p className="mt-1 text-slate-700 dark:text-slate-300">{n.text}</p>
                  </div>
                ))}
              </div>
            )}
            {canNote && (
              <form onSubmit={(e) => void handleSaveNote(e)} className="flex gap-2">
                <input
                  type="text"
                  maxLength={500}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Add private staff note about this account..."
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-cobalt-500 dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={savingNote || noteText.trim().length < 2}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-950"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  Save
                </button>
              </form>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
