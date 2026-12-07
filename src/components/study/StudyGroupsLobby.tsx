import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  ArrowRight,
  Clock,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Timer,
  Users,
  X,
} from 'lucide-react';
import type { StudentProfile } from '../../lib/profileService';
import {
  createStudyRoom,
  fetchStudyRooms,
  formatCountdown,
  lookupStudyRoomByCode,
} from '../../lib/studyGroupApi';
import {
  MAX_ROOM_CAPACITY,
  MAX_STUDY_DURATION_MINUTES,
  MIN_ROOM_CAPACITY,
  MIN_STUDY_DURATION_MINUTES,
  POMODORO_PRESETS,
  STUDY_DURATION_PRESETS,
  STUDY_SUBJECTS,
  type PomodoroControlMode,
  type RoomLockMode,
  type RoomVisibility,
  type StudyRoomSummary,
  type StudySubject,
} from '../../lib/studyGroupTypes';

type StudyGroupsLobbyProps = {
  profile: StudentProfile | null;
};

type LobbyTab = 'live' | 'mine' | 'archived';

export function StudyGroupsLobby({ profile }: StudyGroupsLobbyProps) {
  const navigate = useNavigate();

  const [tab, setTab] = useState<LobbyTab>('live');
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joiningCode, setJoiningCode] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [livePublic, setLivePublic] = useState<StudyRoomSummary[]>([]);
  const [myRooms, setMyRooms] = useState<StudyRoomSummary[]>([]);
  const [archived, setArchived] = useState<StudyRoomSummary[]>([]);
  const [clockOffset, setClockOffset] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<StudySubject>('Mathematics');
  const [goal, setGoal] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [visibility, setVisibility] = useState<RoomVisibility>('public');
  const [lockMode, setLockMode] = useState<RoomLockMode>('open');
  const [capacity, setCapacity] = useState(12);
  const [pomodoroPreset, setPomodoroPreset] = useState<'classic' | 'deep' | 'sprint'>('classic');
  const [pomodoroControlMode, setPomodoroControlMode] =
    useState<PomodoroControlMode>('host_only');

  const loadRooms = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await fetchStudyRooms();
      setLivePublic(res.livePublic);
      setMyRooms(res.myRooms);
      setArchived(res.archived);
      const offset = res.serverNow - Date.now();
      setClockOffset(offset);
      setNowMs(res.serverNow);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load study groups.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
    const poll = window.setInterval(() => void loadRooms(true), 20_000);
    return () => window.clearInterval(poll);
  }, [loadRooms]);

  useEffect(() => {
    const tick = window.setInterval(() => {
      setNowMs(Date.now() + clockOffset);
    }, 1000);
    return () => window.clearInterval(tick);
  }, [clockOffset]);

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) return;
    setJoiningCode(true);
    setJoinError(null);
    try {
      const res = await lookupStudyRoomByCode(cleaned);
      navigate(`/study/${res.room.id}?code=${encodeURIComponent(res.code)}`);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Invite code not found.');
    } finally {
      setJoiningCode(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const clampedDuration = Math.max(
        MIN_STUDY_DURATION_MINUTES,
        Math.min(MAX_STUDY_DURATION_MINUTES, Math.round(durationMinutes)),
      );
      const clampedCapacity = Math.max(
        MIN_ROOM_CAPACITY,
        Math.min(MAX_ROOM_CAPACITY, Math.round(capacity)),
      );
      const tags = tagsRaw
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean)
        .slice(0, 5);

      const res = await createStudyRoom({
        title: title.trim(),
        subject,
        goal: goal.trim(),
        tags,
        durationMinutes: clampedDuration,
        visibility,
        lockMode,
        capacity: clampedCapacity,
        pomodoroPreset,
        pomodoroControlMode,
        hostUsername: profile?.username || 'student',
        hostDisplayName: profile?.displayName || profile?.username || 'Student',
        hostAvatarUrl: profile?.avatarUrl || undefined,
        hostAvatarColor: profile?.avatarColor || 'cobalt',
        hostAvatarPreset: profile?.avatarPreset || 'initials',
      });

      setCreateOpen(false);
      navigate(`/study/${res.room.id}?code=${encodeURIComponent(res.inviteCode)}`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create study group.');
    } finally {
      setCreating(false);
    }
  };

  const sourceList = tab === 'live' ? livePublic : tab === 'mine' ? myRooms : archived;

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sourceList.filter((r) => {
      if (subjectFilter !== 'all' && r.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.goal.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q) ||
        r.hostUsername.toLowerCase().includes(q) ||
        r.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [search, sourceList, subjectFilter]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            Study Groups
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Focused, temporary live rooms up to 2 hours with synced Pomodoro, notes, whiteboard,
            flashcards, and automatic recaps.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadRooms()}
            title="Refresh rooms"
            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-cobalt-700"
          >
            <Plus className="h-4 w-4" />
            <span>New study group</span>
          </button>
        </div>
      </div>

      {/* Inline join-by-code + filter toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          {/* Segmented view tabs */}
          <div className="inline-flex max-w-full overflow-x-auto rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800/90">
            {(
              [
                { id: 'live', label: 'Live Now', count: livePublic.length },
                { id: 'mine', label: 'My Rooms', count: myRooms.length },
                { id: 'archived', label: 'Archived Recaps', count: archived.length },
              ] as const
            ).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Join with invite code */}
          <form onSubmit={handleJoinByCode} className="flex w-full items-center gap-1.5 sm:w-auto">
            <div className="relative flex-1 sm:flex-initial">
              <KeyRound className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={joinCode}
                maxLength={8}
                onChange={(e) => {
                  setJoinCode(e.target.value.toUpperCase());
                  if (joinError) setJoinError(null);
                }}
                placeholder="Invite code"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-2 pl-8 font-mono text-xs tracking-wider text-slate-900 uppercase placeholder:font-sans placeholder:tracking-normal placeholder:normal-case focus:border-cobalt-500 focus:bg-white focus:outline-none sm:w-32 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={!joinCode.trim() || joiningCode}
              className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {joiningCode ? 'Joining…' : 'Join'}
            </button>
          </form>
        </div>

        {joinError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{joinError}</p>
        )}

        {/* Search + subject filter */}
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-2.5 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, topic, goal, or @host…"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <label htmlFor="lobby-subject-filter" className="sr-only">
            Filter by subject
          </label>
          <select
            id="lobby-subject-filter"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="all">All subjects</option>
            {STUDY_SUBJECTS.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Room cards */}
      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1321]"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-6 text-center dark:border-rose-900/60 dark:bg-rose-950/30">
          <p className="text-sm font-medium text-rose-700 dark:text-rose-300">{error}</p>
          <button
            type="button"
            onClick={() => void loadRooms()}
            className="mt-3 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-xs hover:bg-slate-50 dark:bg-slate-900 dark:text-white"
          >
            Try again
          </button>
        </div>
      ) : filteredRooms.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-[#0D1321]">
          <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            {tab === 'live'
              ? 'No live study groups right now'
              : tab === 'mine'
                ? 'You haven’t joined an active room yet'
                : 'No archived study recaps yet'}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            {tab === 'archived'
              ? 'Completed rooms automatically generate read-only notes, tasks, and flashcard recaps here.'
              : 'Start a temporary session (15m–2h max) and invite classmates with a link or 6-character code.'}
          </p>
          {tab !== 'archived' && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cobalt-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Start a study group</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredRooms.map((room) => {
            const isArchived = room.status === 'archived';
            const totalSec = room.durationMinutes * 60;
            const remSec = isArchived
              ? 0
              : Math.max(0, Math.floor((new Date(room.expiresAt).getTime() - nowMs) / 1000));
            const elapsedPct =
              totalSec > 0 ? Math.min(100, Math.max(0, Math.round(((totalSec - remSec) / totalSec) * 100))) : 100;
            const targetUrl =
              room.inviteCode && room.visibility === 'private'
                ? `/study/${room.id}?code=${encodeURIComponent(room.inviteCode)}`
                : `/study/${room.id}`;

            return (
              <article
                key={room.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1321] dark:hover:border-slate-700"
              >
                <div>
                  {/* Clean dot-separated metadata row (zero pills) */}
                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <span className="truncate">
                      {room.subject} ·{' '}
                      {room.visibility === 'private' ? 'Private' : 'Public'}
                      {room.lockMode === 'host_approval' ? ' · Approval' : ''}
                      {room.isHost ? ' · Host' : ''}
                    </span>
                    {!isArchived ? (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 font-mono tabular-nums ${
                          remSec <= 300
                            ? 'font-semibold text-amber-600 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Clock className="h-3 w-3" />
                        {formatCountdown(remSec)} left
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 text-slate-400">
                        <Archive className="h-3 w-3" />
                        Archived
                      </span>
                    )}
                  </div>

                  <h2 className="mt-1.5 font-display text-base font-semibold text-slate-900 dark:text-white">
                    {room.title}
                  </h2>

                  {room.goal && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                      {room.goal}
                    </p>
                  )}

                  {room.tags.length > 0 && (
                    <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                      {room.tags.map((t) => `#${t}`).join('  ')}
                    </p>
                  )}
                </div>

                <div className="mt-4 space-y-2.5">
                  {!isArchived ? (
                    <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${
                          remSec <= 300 ? 'bg-amber-500' : 'bg-cobalt-600'
                        }`}
                        style={{ width: `${elapsedPct}%` }}
                      />
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {isArchived && room.recapStats ? (
                        <span className="font-mono tabular-nums">
                          {room.recapStats.totalFocusedMinutes}m focused ·{' '}
                          {room.recapStats.tasksCompleted}/{room.recapStats.tasksTotal} tasks ·{' '}
                          {room.recapStats.flashcardsCount} cards
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Users className="h-3 w-3" />
                            {room.onlineCount}/{room.capacity}
                          </span>
                          {room.pomodoroRunning && (
                            <span className="inline-flex items-center gap-1 text-cobalt-600 dark:text-cobalt-400">
                              <Timer className="h-3 w-3" />
                              {room.pomodoroPhase === 'focus' ? 'Focusing' : 'Break'}
                            </span>
                          )}
                          <span>@{room.hostUsername}</span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(targetUrl)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cobalt-600 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-cobalt-500 dark:hover:text-white"
                    >
                      <span>
                        {isArchived
                          ? 'View recap'
                          : room.isMember
                            ? 'Rejoin'
                            : room.lockMode === 'host_approval'
                              ? 'Knock'
                              : 'Join'}
                      </span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create Study Group Modal */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create a temporary study group"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:p-5 dark:border-slate-800 dark:bg-[#0D1321]">
            <div className="mb-4 flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  New Study Group
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Temporary live room · hard 2-hour max · auto-archives into a recap
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError && (
              <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {createError}
              </p>
            )}

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Room title
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={80}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. AP Calculus Midterm Sprint"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Subject
                  </label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value as StudySubject)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {STUDY_SUBJECTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Capacity ({MIN_ROOM_CAPACITY}–{MAX_ROOM_CAPACITY} students)
                  </label>
                  <input
                    type="number"
                    min={MIN_ROOM_CAPACITY}
                    max={MAX_ROOM_CAPACITY}
                    value={capacity}
                    onChange={(e) => setCapacity(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Session goal (optional)
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="Finish chapters 4–5 and review 15 flashcards"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Tags (optional, comma-separated)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={tagsRaw}
                  onChange={(e) => setTagsRaw(e.target.value)}
                  placeholder="derivatives, exam-prep, quiet"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              {/* Duration selector (capped at 120m / 2h max) */}
              <div>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Duration (2h max for v1)
                  </label>
                  <span className="font-mono text-xs font-semibold text-cobalt-600 tabular-nums dark:text-cobalt-400">
                    {durationMinutes === 120 ? '2h 00m (max)' : `${durationMinutes} min`}
                  </span>
                </div>
                <div className="mb-2 grid grid-cols-5 gap-1.5">
                  {STUDY_DURATION_PRESETS.map((p) => (
                    <button
                      key={p.minutes}
                      type="button"
                      onClick={() => setDurationMinutes(p.minutes)}
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                        durationMinutes === p.minutes
                          ? 'border-cobalt-600 bg-cobalt-50 text-cobalt-700 dark:border-cobalt-500 dark:bg-cobalt-950/50 dark:text-cobalt-300'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={MIN_STUDY_DURATION_MINUTES}
                  max={MAX_STUDY_DURATION_MINUTES}
                  step={5}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-cobalt-600 dark:bg-slate-800"
                />
              </div>

              {/* Visibility & Host lock */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setVisibility('public')}
                  className={`flex items-start gap-2 rounded-xl border p-3 text-left transition-colors ${
                    visibility === 'public'
                      ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-500 dark:bg-cobalt-950/40'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Globe className="mt-0.5 h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">Public</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Listed in lobby
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('private')}
                  className={`flex items-start gap-2 rounded-xl border p-3 text-left transition-colors ${
                    visibility === 'private'
                      ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-500 dark:bg-cobalt-950/40'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">Private</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Invite code only
                    </p>
                  </div>
                </button>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-slate-500" />
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Require host approval
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      New students knock in a waiting room before entering
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={lockMode === 'host_approval'}
                  onChange={(e) => setLockMode(e.target.checked ? 'host_approval' : 'open')}
                  className="h-4 w-4 rounded accent-cobalt-600"
                />
              </label>

              {/* Pomodoro defaults */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Pomodoro preset
                  </label>
                  <select
                    value={pomodoroPreset}
                    onChange={(e) =>
                      setPomodoroPreset(e.target.value as 'classic' | 'deep' | 'sprint')
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {POMODORO_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Timer control
                  </label>
                  <select
                    value={pomodoroControlMode}
                    onChange={(e) =>
                      setPomodoroControlMode(e.target.value as PomodoroControlMode)
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="host_only">Host &amp; co-hosts only</option>
                    <option value="everyone">Everyone in room</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || title.trim().length < 3}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-45"
                >
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Create &amp; enter room</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
