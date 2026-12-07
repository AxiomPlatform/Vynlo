import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir.ts';
import {
  MAX_ROOM_CAPACITY,
  MAX_STUDY_DURATION_MINUTES,
  MIN_ROOM_CAPACITY,
  MIN_STUDY_DURATION_MINUTES,
  POMODORO_PRESETS,
  STUDY_SUBJECTS,
  type CreateStudyRoomInput,
  type FocusStatus,
  type PendingKnock,
  type PomodoroControlMode,
  type PomodoroPhase,
  type PomodoroState,
  type RoomLockMode,
  type RoomMemberProfile,
  type RoomVisibility,
  type StageControlMode,
  type StudyChatMessage,
  type StudyFlashcard,
  type StudyPoll,
  type StudyRecap,
  type StudyRoomSnapshot,
  type StudyRoomSummary,
  type StudyStage,
  type StudySubject,
  type StudyTaskItem,
  type WhiteboardItem,
} from '../src/lib/studyGroupTypes.ts';

type StoredPoll = Omit<StudyPoll, 'correctOptionIndex'> & {
  secretCorrectOptionIndex: number | null;
};

export type StoredStudyRoom = {
  id: string;
  title: string;
  subject: StudySubject;
  goal: string;
  tags: string[];
  visibility: RoomVisibility;
  lockMode: RoomLockMode;
  status: 'live' | 'archived';
  activeStage: StudyStage;
  stageChangedBy?: string;
  stageControlMode: StageControlMode;
  hostUid: string;
  cohostUids: string[];
  kickedUids: string[];
  approvedUids: string[];
  inviteCode: string;
  capacity: number;
  durationMinutes: number;
  createdAt: string;
  expiresAt: string;
  archivedAt?: string;
  warningSent: boolean;
  peakParticipants: number;
  members: Record<string, RoomMemberProfile>;
  pendingKnocks: PendingKnock[];
  pomodoro: PomodoroState;
  notes: {
    content: string;
    revision: number;
    lastEditedBy: string;
    updatedAt: string;
  };
  tasks: StudyTaskItem[];
  messages: StudyChatMessage[];
  whiteboard: WhiteboardItem[];
  flashcards: StudyFlashcard[];
  polls: StoredPoll[];
  recap?: StudyRecap;
};

type PersistedStudyState = {
  version: 1;
  rooms: StoredStudyRoom[];
};

const DATA_DIR = resolveDataDir('.vynlo-study-data');
const STORE_PATH = path.resolve(DATA_DIR, 'rooms.json');
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_STORED_ROOMS = 150;
const MAX_MESSAGES_PER_ROOM = 400;
const MAX_WHITEBOARD_ITEMS = 600;
const MAX_TASKS_PER_ROOM = 100;
const MAX_FLASHCARDS_PER_ROOM = 120;
const MAX_POLLS_PER_ROOM = 40;
const MAX_NOTES_LENGTH = 20_000;

function generateInviteCode(): string {
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function toPublicPoll(p: StoredPoll): StudyPoll {
  return {
    id: p.id,
    question: p.question,
    options: p.options,
    isQuiz: p.isQuiz,
    correctOptionIndex: p.status === 'closed' ? p.secretCorrectOptionIndex : null,
    votes: { ...p.votes },
    status: p.status,
    authorUid: p.authorUid,
    authorUsername: p.authorUsername,
    createdAt: p.createdAt,
    closedAt: p.closedAt,
  };
}

export function isHostOrCohost(room: StoredStudyRoom, uid: string): boolean {
  return room.hostUid === uid || room.cohostUids.includes(uid);
}

function computePomodoroElapsedFocus(pomo: PomodoroState, now: number): number {
  if (!pomo.running || pomo.phase !== 'focus' || !pomo.phaseStartedAt) return 0;
  const effectiveEnd = pomo.phaseEndsAt ? Math.min(now, pomo.phaseEndsAt) : now;
  return Math.max(0, Math.floor((effectiveEnd - pomo.phaseStartedAt) / 1000));
}

export function buildMarkdownRecap(room: StoredStudyRoom, recap: StudyRecap): string {
  const lines: string[] = [
    `# ${room.title} — Study Recap`,
    '',
    `**Subject:** ${room.subject}  `,
    `**Session Date:** ${new Date(room.createdAt).toLocaleString()}  `,
    `**Duration:** ${recap.actualDurationMinutes} min (max ${room.durationMinutes} min)  `,
    `**Focused Pomodoro Time:** ${recap.totalFocusedMinutes} min (${recap.completedPomodoroCycles} cycle${recap.completedPomodoroCycles === 1 ? '' : 's'})  `,
    `**Participants (${recap.participants.length}):** ${recap.participants.map((u) => `@${u}`).join(', ') || 'None'}`,
    '',
  ];

  if (room.goal) {
    lines.push(`> **Goal:** ${room.goal}`, '');
  }

  if (recap.notesMarkdown.trim()) {
    lines.push('---', '', '## Shared Study Notes', '', recap.notesMarkdown.trim(), '');
  }

  if (recap.tasks.length > 0) {
    lines.push(
      '---',
      '',
      `## Task Checklist (${recap.tasksCompleted}/${recap.tasksTotal} completed)`,
      '',
    );
    for (const t of recap.tasks) {
      lines.push(`- [${t.completed ? 'x' : ' '}] ${t.text}${t.assignee ? ` (@${t.assignee})` : ''}`);
    }
    lines.push('');
  }

  if (recap.pinnedMessages.length > 0) {
    lines.push('---', '', '## Pinned Highlights', '');
    for (const m of recap.pinnedMessages) {
      lines.push(`- **@${m.authorUsername}:** ${m.text}`);
    }
    lines.push('');
  }

  if (recap.qaMessages.length > 0) {
    lines.push('---', '', '## Questions & Answers', '');
    for (const q of recap.qaMessages) {
      lines.push(`- ${q.isAnswered ? '[Answered]' : '[Open]'} **@${q.authorUsername}:** ${q.text}`);
    }
    lines.push('');
  }

  if (recap.flashcards.length > 0) {
    lines.push('---', '', `## Flashcards (${recap.flashcards.length})`, '');
    for (const c of recap.flashcards) {
      lines.push(`- **Q:** ${c.front}  `);
      lines.push(`  **A:** ${c.back}${c.hint ? ` *(Hint: ${c.hint})*` : ''}`);
    }
    lines.push('');
  }

  if (recap.polls.length > 0) {
    lines.push('---', '', `## Polls & Quick Quizzes (${recap.polls.length})`, '');
    for (const poll of recap.polls) {
      const totalVotes = Object.keys(poll.votes).length;
      lines.push(`### ${poll.question} (${totalVotes} vote${totalVotes === 1 ? '' : 's'})`);
      poll.options.forEach((opt, idx) => {
        const count = Object.values(poll.votes).filter((v) => v === idx).length;
        const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
        const correctMark = poll.isQuiz && poll.correctOptionIndex === idx ? ' ✓' : '';
        lines.push(`- ${opt.text}${correctMark}: ${count} (${pct}%)`);
      });
      lines.push('');
    }
  }

  return lines.join('\n');
}

class StudyGroupStore {
  private rooms = new Map<string, StoredStudyRoom>();
  private persistTimer: NodeJS.Timeout | null = null;
  private onWarningCb?: (room: StoredStudyRoom, remainingSeconds: number) => void;
  private onArchivedCb?: (room: StoredStudyRoom, recap: StudyRecap) => void;
  private onPomodoroPhaseEndCb?: (room: StoredStudyRoom) => void;

  constructor() {
    this.loadFromDisk();
    // On boot, immediately archive any rooms whose expiresAt already passed
    this.sweepLifecycle();
    setInterval(() => this.sweepLifecycle(), 5_000).unref();
  }

  setLifecycleHandlers(handlers: {
    onWarning: (room: StoredStudyRoom, remainingSeconds: number) => void;
    onArchived: (room: StoredStudyRoom, recap: StudyRecap) => void;
    onPomodoroPhaseEnd: (room: StoredStudyRoom) => void;
  }) {
    this.onWarningCb = handlers.onWarning;
    this.onArchivedCb = handlers.onArchived;
    this.onPomodoroPhaseEndCb = handlers.onPomodoroPhaseEnd;
  }

  private loadFromDisk() {
    try {
      if (!fs.existsSync(STORE_PATH)) return;
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedStudyState>;
      if (!Array.isArray(parsed.rooms)) return;
      for (const room of parsed.rooms) {
        if (!room || typeof room.id !== 'string') continue;
        // Reset online flags after server restart
        for (const m of Object.values(room.members ?? {})) {
          m.online = false;
        }
        room.pendingKnocks = [];
        if (!room.activeStage) room.activeStage = 'notes';
        if (!room.stageControlMode) room.stageControlMode = 'host_only';
        this.rooms.set(room.id, room);
      }
    } catch {
      // Ignore corrupt file gracefully
    }
  }

  private schedulePersist(immediate = false) {
    if (immediate) {
      if (this.persistTimer) {
        clearTimeout(this.persistTimer);
        this.persistTimer = null;
      }
      this.flushToDisk();
      return;
    }
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushToDisk();
    }, 600);
  }

  private flushToDisk() {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      const all = Array.from(this.rooms.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
      if (all.length > MAX_STORED_ROOMS) {
        const trimmed = all.slice(0, MAX_STORED_ROOMS);
        this.rooms.clear();
        for (const r of trimmed) this.rooms.set(r.id, r);
      }
      const payload: PersistedStudyState = {
        version: 1,
        rooms: Array.from(this.rooms.values()),
      };
      const tmp = `${STORE_PATH}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload), { mode: 0o600 });
      fs.renameSync(tmp, STORE_PATH);
    } catch (err) {
      console.warn('[study-store] Could not persist rooms:', err instanceof Error ? err.message : '');
    }
  }

  private sweepLifecycle() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.status !== 'live') continue;

      const expMs = new Date(room.expiresAt).getTime();
      const remMs = expMs - now;

      // Auto-archive once the hard 2h cap / session duration hits 0
      if (remMs <= 0) {
        const recap = this.archiveRoom(room.id, false);
        if (recap && this.onArchivedCb) {
          this.onArchivedCb(room, recap);
        }
        continue;
      }

      // Send 5-minute warning once
      if (!room.warningSent && remMs <= 5 * 60_000) {
        room.warningSent = true;
        this.schedulePersist();
        if (this.onWarningCb) {
          this.onWarningCb(room, Math.ceil(remMs / 1000));
        }
      }

      // Advance Pomodoro timer automatically when a running phase ends
      const pomo = room.pomodoro;
      if (pomo.running && pomo.phaseEndsAt && now >= pomo.phaseEndsAt) {
        this.advancePomodoroPhase(room, true);
        this.schedulePersist();
        if (this.onPomodoroPhaseEndCb) {
          this.onPomodoroPhaseEndCb(room);
        }
      }
    }
  }

  private advancePomodoroPhase(room: StoredStudyRoom, completedNaturally: boolean) {
    const p = room.pomodoro;
    const now = Date.now();
    if (p.phase === 'focus') {
      if (completedNaturally) {
        p.totalFocusedSeconds += p.focusSeconds;
        p.completedFocusCycles += 1;
      } else {
        p.totalFocusedSeconds += computePomodoroElapsedFocus(p, now);
      }
      const nextIsLong = p.completedFocusCycles > 0 && p.completedFocusCycles % 4 === 0;
      p.phase = nextIsLong ? 'long_break' : 'short_break';
      p.remainingSeconds = nextIsLong ? p.longBreakSeconds : p.shortBreakSeconds;
    } else {
      p.phase = 'focus';
      p.remainingSeconds = p.focusSeconds;
    }
    p.running = false;
    p.phaseEndsAt = null;
    p.phaseStartedAt = null;
  }

  createRoom(hostUid: string, input: CreateStudyRoomInput): StoredStudyRoom {
    const now = Date.now();
    const title = cleanText(input.title, 80);
    if (title.length < 3) {
      throw new Error('Room title must be at least 3 characters.');
    }
    const subject: StudySubject = (STUDY_SUBJECTS as readonly string[]).includes(input.subject)
      ? input.subject
      : 'Other';
    const goal = cleanText(input.goal ?? '', 240);
    const tags = Array.isArray(input.tags)
      ? Array.from(
          new Set(
            input.tags
              .map((t) => cleanText(t, 24).toLowerCase())
              .filter((t) => t.length >= 2),
          ),
        ).slice(0, 5)
      : [];

    const durationMinutes = clamp(
      Number(input.durationMinutes),
      MIN_STUDY_DURATION_MINUTES,
      MAX_STUDY_DURATION_MINUTES,
    );
    const capacity = clamp(Number(input.capacity) || 12, MIN_ROOM_CAPACITY, MAX_ROOM_CAPACITY);
    const visibility: RoomVisibility = input.visibility === 'private' ? 'private' : 'public';
    const lockMode: RoomLockMode =
      input.lockMode === 'host_approval' ? 'host_approval' : 'open';

    const preset =
      POMODORO_PRESETS.find((p) => p.id === input.pomodoroPreset) ?? POMODORO_PRESETS[0];
    const controlMode: PomodoroControlMode =
      input.pomodoroControlMode === 'everyone' ? 'everyone' : 'host_only';

    const id = `sg_${crypto.randomBytes(6).toString('hex')}`;
    const hostUsername = cleanText(input.hostUsername, 32).replace(/^@/, '') || 'student';
    const hostDisplayName = cleanText(input.hostDisplayName, 48) || `@${hostUsername}`;
    const nowIso = new Date(now).toISOString();

    const hostMember: RoomMemberProfile = {
      uid: hostUid,
      username: hostUsername,
      displayName: hostDisplayName,
      avatarUrl: cleanText(input.hostAvatarUrl ?? '', 500) || undefined,
      avatarColor: cleanText(input.hostAvatarColor ?? '', 24) || 'cobalt',
      avatarPreset: cleanText(input.hostAvatarPreset ?? '', 24) || 'initials',
      role: 'host',
      focusStatus: 'focusing',
      microGoal: '',
      online: false,
      joinedAt: nowIso,
    };

    const room: StoredStudyRoom = {
      id,
      title,
      subject,
      goal,
      tags,
      visibility,
      lockMode,
      status: 'live',
      activeStage: 'notes',
      stageChangedBy: hostUsername,
      stageControlMode: 'host_only',
      hostUid,
      cohostUids: [],
      kickedUids: [],
      approvedUids: [hostUid],
      inviteCode: generateInviteCode(),
      capacity,
      durationMinutes,
      createdAt: nowIso,
      expiresAt: new Date(now + durationMinutes * 60_000).toISOString(),
      warningSent: false,
      peakParticipants: 1,
      members: { [hostUid]: hostMember },
      pendingKnocks: [],
      pomodoro: {
        phase: 'focus',
        running: false,
        focusSeconds: preset.focusMin * 60,
        shortBreakSeconds: preset.shortMin * 60,
        longBreakSeconds: preset.longMin * 60,
        remainingSeconds: preset.focusMin * 60,
        phaseEndsAt: null,
        phaseStartedAt: null,
        completedFocusCycles: 0,
        totalFocusedSeconds: 0,
        controlMode,
      },
      notes: {
        content: goal ? `# ${title}\n\n> Goal: ${goal}\n\n## Shared Notes\n- ` : `# ${title}\n\n## Shared Notes\n- `,
        revision: 1,
        lastEditedBy: hostUsername,
        updatedAt: nowIso,
      },
      tasks: [],
      messages: [],
      whiteboard: [],
      flashcards: [],
      polls: [],
    };

    this.rooms.set(room.id, room);
    this.schedulePersist(true);
    return room;
  }

  getRoom(roomId: string): StoredStudyRoom | null {
    return this.rooms.get(roomId) ?? null;
  }

  findRoomByInviteCode(rawCode: string): StoredStudyRoom | null {
    const clean = cleanText(rawCode, 12).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 4) return null;
    for (const room of this.rooms.values()) {
      if (room.inviteCode.toUpperCase() === clean) return room;
    }
    return null;
  }

  toSummary(room: StoredStudyRoom, viewerUid: string): StudyRoomSummary {
    const membersArr = Object.values(room.members);
    const host = room.members[room.hostUid];
    const isMember = Boolean(room.members[viewerUid]);
    const isHost = isHostOrCohost(room, viewerUid);
    return {
      id: room.id,
      title: room.title,
      subject: room.subject,
      goal: room.goal,
      tags: room.tags,
      visibility: room.visibility,
      lockMode: room.lockMode,
      status: room.status,
      hostUid: room.hostUid,
      hostUsername: host?.username ?? 'host',
      hostDisplayName: host?.displayName ?? 'Host',
      capacity: room.capacity,
      onlineCount: membersArr.filter((m) => m.online).length,
      memberCount: membersArr.length,
      durationMinutes: room.durationMinutes,
      createdAt: room.createdAt,
      expiresAt: room.expiresAt,
      archivedAt: room.archivedAt,
      pomodoroPhase: room.pomodoro.phase,
      pomodoroRunning: room.pomodoro.running,
      isMember,
      isHost,
      inviteCode: isMember || isHost ? room.inviteCode : undefined,
      recapStats: room.recap
        ? {
            totalFocusedMinutes: room.recap.totalFocusedMinutes,
            tasksCompleted: room.recap.tasksCompleted,
            tasksTotal: room.recap.tasksTotal,
            flashcardsCount: room.recap.flashcardsCount,
          }
        : undefined,
    };
  }

  toSnapshot(room: StoredStudyRoom, viewerUid: string): StudyRoomSnapshot {
    const canSeeKnocks = isHostOrCohost(room, viewerUid);
    return {
      id: room.id,
      title: room.title,
      subject: room.subject,
      goal: room.goal,
      tags: room.tags,
      visibility: room.visibility,
      lockMode: room.lockMode,
      status: room.status,
      activeStage: room.activeStage ?? 'notes',
      stageChangedBy: room.stageChangedBy,
      stageControlMode: room.stageControlMode ?? 'host_only',
      hostUid: room.hostUid,
      cohostUids: [...room.cohostUids],
      inviteCode: room.inviteCode,
      capacity: room.capacity,
      durationMinutes: room.durationMinutes,
      createdAt: room.createdAt,
      expiresAt: room.expiresAt,
      archivedAt: room.archivedAt,
      warningSent: room.warningSent,
      peakParticipants: room.peakParticipants,
      serverNow: Date.now(),
      members: Object.values(room.members).sort((a, b) => {
        if (a.uid === room.hostUid) return -1;
        if (b.uid === room.hostUid) return 1;
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.username.localeCompare(b.username);
      }),
      pendingKnocks: canSeeKnocks ? [...room.pendingKnocks] : [],
      pomodoro: { ...room.pomodoro },
      notes: { ...room.notes },
      tasks: [...room.tasks],
      messages: room.messages.map((m) => ({ ...m, reactions: { ...m.reactions } })),
      whiteboard: [...room.whiteboard],
      flashcards: [...room.flashcards],
      polls: room.polls.map(toPublicPoll),
      recap: room.recap,
    };
  }

  setActiveStage(room: StoredStudyRoom, stage: StudyStage, byUsername: string): boolean {
    const allowed: StudyStage[] = ['notes', 'tasks', 'whiteboard', 'flashcards', 'polls'];
    if (!allowed.includes(stage)) return false;
    room.activeStage = stage;
    room.stageChangedBy = cleanText(byUsername, 32) || 'host';
    this.schedulePersist();
    return true;
  }

  setStageControlMode(room: StoredStudyRoom, mode: StageControlMode) {
    room.stageControlMode = mode === 'everyone' ? 'everyone' : 'host_only';
    this.schedulePersist();
  }

  listRoomsForViewer(viewerUid: string): {
    livePublic: StudyRoomSummary[];
    myRooms: StudyRoomSummary[];
    archived: StudyRoomSummary[];
  } {
    const livePublic: StudyRoomSummary[] = [];
    const myRooms: StudyRoomSummary[] = [];
    const archived: StudyRoomSummary[] = [];

    for (const room of this.rooms.values()) {
      const isMember = Boolean(room.members[viewerUid]);
      const summary = this.toSummary(room, viewerUid);
      if (room.status === 'live') {
        if (room.visibility === 'public') livePublic.push(summary);
        if (isMember) myRooms.push(summary);
      } else {
        if (room.visibility === 'public' || isMember) archived.push(summary);
      }
    }

    livePublic.sort((a, b) => b.onlineCount - a.onlineCount || b.createdAt.localeCompare(a.createdAt));
    myRooms.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    archived.sort((a, b) => (b.archivedAt || b.createdAt).localeCompare(a.archivedAt || a.createdAt));

    return { livePublic, myRooms, archived: archived.slice(0, 40) };
  }

  canJoinDirectly(
    room: StoredStudyRoom,
    uid: string,
    inviteCode?: string,
  ):
    | { ok: true }
    | { ok: false; code: 'KICKED' | 'FULL' | 'INVALID_CODE' | 'KNOCK_REQUIRED'; error: string } {
    if (room.kickedUids.includes(uid)) {
      return { ok: false, code: 'KICKED', error: 'You were removed from this study group by the host.' };
    }
    const alreadyApproved =
      room.hostUid === uid ||
      room.cohostUids.includes(uid) ||
      room.approvedUids.includes(uid) ||
      Boolean(room.members[uid]);

    if (!alreadyApproved && room.visibility === 'private') {
      const clean = cleanText(inviteCode ?? '', 12).toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (clean !== room.inviteCode.toUpperCase()) {
        return {
          ok: false,
          code: 'INVALID_CODE',
          error: 'This room is private. Enter a valid 6-character invite code.',
        };
      }
    }

    const onlineCount = Object.values(room.members).filter((m) => m.online && m.uid !== uid).length;
    if (onlineCount >= room.capacity && !isHostOrCohost(room, uid)) {
      return { ok: false, code: 'FULL', error: `This study group is at capacity (${room.capacity}).` };
    }

    if (!alreadyApproved && room.lockMode === 'host_approval' && room.status === 'live') {
      return {
        ok: false,
        code: 'KNOCK_REQUIRED',
        error: 'This room is locked. Request permission from the host to join.',
      };
    }

    return { ok: true };
  }

  upsertMemberOnline(
    room: StoredStudyRoom,
    profile: {
      uid: string;
      username: string;
      displayName: string;
      avatarUrl?: string;
      avatarColor?: string;
      avatarPreset?: string;
    },
  ): RoomMemberProfile {
    const existing = room.members[profile.uid];
    const role =
      room.hostUid === profile.uid
        ? 'host'
        : room.cohostUids.includes(profile.uid)
          ? 'cohost'
          : 'member';
    const member: RoomMemberProfile = {
      uid: profile.uid,
      username: cleanText(profile.username, 32).replace(/^@/, '') || existing?.username || 'student',
      displayName: cleanText(profile.displayName, 48) || existing?.displayName || profile.username,
      avatarUrl: cleanText(profile.avatarUrl ?? '', 500) || existing?.avatarUrl,
      avatarColor: cleanText(profile.avatarColor ?? '', 24) || existing?.avatarColor || 'cobalt',
      avatarPreset: cleanText(profile.avatarPreset ?? '', 24) || existing?.avatarPreset || 'initials',
      role,
      focusStatus: existing?.focusStatus ?? 'focusing',
      microGoal: existing?.microGoal ?? '',
      online: true,
      joinedAt: existing?.joinedAt ?? new Date().toISOString(),
    };
    room.members[profile.uid] = member;
    if (!room.approvedUids.includes(profile.uid)) {
      room.approvedUids.push(profile.uid);
    }
    const onlineNow = Object.values(room.members).filter((m) => m.online).length;
    if (onlineNow > room.peakParticipants) {
      room.peakParticipants = onlineNow;
    }
    room.pendingKnocks = room.pendingKnocks.filter((k) => k.uid !== profile.uid);
    this.schedulePersist();
    return member;
  }

  setMemberOffline(room: StoredStudyRoom, uid: string) {
    const m = room.members[uid];
    if (m) {
      m.online = false;
      this.schedulePersist();
    }
  }

  updateMemberStatus(
    room: StoredStudyRoom,
    uid: string,
    focusStatus?: FocusStatus,
    microGoal?: string,
  ): RoomMemberProfile | null {
    const m = room.members[uid];
    if (!m) return null;
    if (
      focusStatus === 'focusing' ||
      focusStatus === 'open' ||
      focusStatus === 'break' ||
      focusStatus === 'help'
    ) {
      m.focusStatus = focusStatus;
    }
    if (typeof microGoal === 'string') {
      m.microGoal = cleanText(microGoal, 60);
    }
    this.schedulePersist();
    return { ...m };
  }

  addKnock(room: StoredStudyRoom, knock: Omit<PendingKnock, 'requestedAt'>): PendingKnock {
    const clean: PendingKnock = {
      uid: knock.uid,
      username: cleanText(knock.username, 32).replace(/^@/, '') || 'student',
      displayName: cleanText(knock.displayName, 48) || knock.username,
      avatarUrl: cleanText(knock.avatarUrl ?? '', 500) || undefined,
      avatarColor: cleanText(knock.avatarColor ?? '', 24) || 'cobalt',
      avatarPreset: cleanText(knock.avatarPreset ?? '', 24) || 'initials',
      note: cleanText(knock.note, 140),
      requestedAt: new Date().toISOString(),
    };
    room.pendingKnocks = [
      ...room.pendingKnocks.filter((k) => k.uid !== clean.uid),
      clean,
    ].slice(-25);
    return clean;
  }

  resolveKnock(room: StoredStudyRoom, targetUid: string, approve: boolean): boolean {
    const existed = room.pendingKnocks.some((k) => k.uid === targetUid);
    room.pendingKnocks = room.pendingKnocks.filter((k) => k.uid !== targetUid);
    if (approve && !room.approvedUids.includes(targetUid)) {
      room.approvedUids.push(targetUid);
      this.schedulePersist();
    }
    return existed;
  }

  setLockMode(room: StoredStudyRoom, lockMode: RoomLockMode) {
    room.lockMode = lockMode;
    this.schedulePersist();
  }

  regenerateInviteCode(room: StoredStudyRoom): string {
    room.inviteCode = generateInviteCode();
    this.schedulePersist();
    return room.inviteCode;
  }

  toggleCohost(room: StoredStudyRoom, targetUid: string): boolean {
    if (targetUid === room.hostUid) return false;
    const m = room.members[targetUid];
    if (!m) return false;
    if (room.cohostUids.includes(targetUid)) {
      room.cohostUids = room.cohostUids.filter((id) => id !== targetUid);
      m.role = 'member';
    } else {
      room.cohostUids.push(targetUid);
      m.role = 'cohost';
    }
    this.schedulePersist();
    return true;
  }

  kickMember(room: StoredStudyRoom, targetUid: string): boolean {
    if (targetUid === room.hostUid) return false;
    room.cohostUids = room.cohostUids.filter((id) => id !== targetUid);
    room.approvedUids = room.approvedUids.filter((id) => id !== targetUid);
    if (!room.kickedUids.includes(targetUid)) {
      room.kickedUids.push(targetUid);
    }
    if (room.members[targetUid]) {
      room.members[targetUid].online = false;
    }
    this.schedulePersist();
    return true;
  }

  // ---------------------------------------------------------------------------
  // Pomodoro Controls
  // ---------------------------------------------------------------------------
  controlPomodoro(
    room: StoredStudyRoom,
    action: 'start' | 'pause' | 'reset' | 'skip' | 'config',
    payload?: {
      phase?: PomodoroPhase;
      focusMin?: number;
      shortMin?: number;
      longMin?: number;
      controlMode?: PomodoroControlMode;
    },
  ): PomodoroState {
    const p = room.pomodoro;
    const now = Date.now();

    if (action === 'start' && !p.running) {
      const rem = Math.max(1, p.remainingSeconds || p.focusSeconds);
      p.running = true;
      p.phaseStartedAt = now;
      p.phaseEndsAt = now + rem * 1000;
    } else if (action === 'pause' && p.running) {
      if (p.phase === 'focus') {
        p.totalFocusedSeconds += computePomodoroElapsedFocus(p, now);
      }
      p.remainingSeconds = p.phaseEndsAt
        ? Math.max(1, Math.ceil((p.phaseEndsAt - now) / 1000))
        : p.focusSeconds;
      p.running = false;
      p.phaseEndsAt = null;
      p.phaseStartedAt = null;
    } else if (action === 'reset') {
      if (p.running && p.phase === 'focus') {
        p.totalFocusedSeconds += computePomodoroElapsedFocus(p, now);
      }
      p.running = false;
      p.phaseEndsAt = null;
      p.phaseStartedAt = null;
      p.remainingSeconds =
        p.phase === 'focus'
          ? p.focusSeconds
          : p.phase === 'short_break'
            ? p.shortBreakSeconds
            : p.longBreakSeconds;
    } else if (action === 'skip') {
      this.advancePomodoroPhase(room, false);
    } else if (action === 'config' && payload) {
      if (typeof payload.focusMin === 'number') {
        p.focusSeconds = clamp(payload.focusMin, 5, 90) * 60;
      }
      if (typeof payload.shortMin === 'number') {
        p.shortBreakSeconds = clamp(payload.shortMin, 1, 30) * 60;
      }
      if (typeof payload.longMin === 'number') {
        p.longBreakSeconds = clamp(payload.longMin, 5, 45) * 60;
      }
      if (payload.controlMode === 'host_only' || payload.controlMode === 'everyone') {
        p.controlMode = payload.controlMode;
      }
      if (
        payload.phase === 'focus' ||
        payload.phase === 'short_break' ||
        payload.phase === 'long_break'
      ) {
        if (p.running && p.phase === 'focus') {
          p.totalFocusedSeconds += computePomodoroElapsedFocus(p, now);
        }
        p.phase = payload.phase;
        p.running = false;
        p.phaseEndsAt = null;
        p.phaseStartedAt = null;
      }
      if (!p.running) {
        p.remainingSeconds =
          p.phase === 'focus'
            ? p.focusSeconds
            : p.phase === 'short_break'
              ? p.shortBreakSeconds
              : p.longBreakSeconds;
      }
    }

    this.schedulePersist();
    return { ...p };
  }

  // ---------------------------------------------------------------------------
  // Notes & Checklist
  // ---------------------------------------------------------------------------
  updateNotes(room: StoredStudyRoom, content: string, editorUsername: string) {
    room.notes = {
      content: typeof content === 'string' ? content.slice(0, MAX_NOTES_LENGTH) : '',
      revision: room.notes.revision + 1,
      lastEditedBy: editorUsername,
      updatedAt: new Date().toISOString(),
    };
    this.schedulePersist();
    return { ...room.notes };
  }

  addTask(
    room: StoredStudyRoom,
    input: { id?: string; text: string; createdBy: string; assignee?: string },
  ): StudyTaskItem | null {
    const text = cleanText(input.text, 160);
    if (!text) return null;
    const id = cleanText(input.id ?? '', 64) || crypto.randomUUID();
    const existing = room.tasks.find((t) => t.id === id);
    if (existing) return existing;
    if (room.tasks.length >= MAX_TASKS_PER_ROOM) return null;
    const item: StudyTaskItem = {
      id,
      text,
      completed: false,
      createdBy: input.createdBy,
      assignee: cleanText(input.assignee ?? '', 32).replace(/^@/, '') || undefined,
      createdAt: new Date().toISOString(),
    };
    room.tasks.push(item);
    this.schedulePersist();
    return item;
  }

  toggleTask(room: StoredStudyRoom, taskId: string, actorUsername: string): StudyTaskItem | null {
    const task = room.tasks.find((t) => t.id === taskId);
    if (!task) return null;
    task.completed = !task.completed;
    task.completedBy = task.completed ? actorUsername : undefined;
    this.schedulePersist();
    return { ...task };
  }

  deleteTask(room: StoredStudyRoom, taskId: string): boolean {
    const before = room.tasks.length;
    room.tasks = room.tasks.filter((t) => t.id !== taskId);
    if (room.tasks.length !== before) {
      this.schedulePersist();
      return true;
    }
    return false;
  }

  clearCompletedTasks(room: StoredStudyRoom): string[] {
    const removed = room.tasks.filter((t) => t.completed).map((t) => t.id);
    if (removed.length > 0) {
      room.tasks = room.tasks.filter((t) => !t.completed);
      this.schedulePersist();
    }
    return removed;
  }

  // ---------------------------------------------------------------------------
  // Chat, Q&A & Reactions
  // ---------------------------------------------------------------------------
  addMessage(
    room: StoredStudyRoom,
    member: RoomMemberProfile,
    input: { id?: string; text: string; replyToId?: string; isQuestion?: boolean },
  ): StudyChatMessage | null {
    const text = cleanText(input.text, 1000);
    if (!text) return null;
    const id = cleanText(input.id ?? '', 64) || crypto.randomUUID();
    const existing = room.messages.find((m) => m.id === id);
    if (existing) return existing;

    const msg: StudyChatMessage = {
      id,
      authorUid: member.uid,
      authorUsername: member.username,
      authorDisplayName: member.displayName,
      authorAvatarUrl: member.avatarUrl,
      authorAvatarColor: member.avatarColor,
      authorAvatarPreset: member.avatarPreset,
      text,
      replyToId: input.replyToId ? cleanText(input.replyToId, 64) : undefined,
      isQuestion: Boolean(input.isQuestion || text.toLowerCase().startsWith('/q ')),
      isAnswered: false,
      isPinned: false,
      reactions: {},
      createdAt: new Date().toISOString(),
    };
    if (msg.text.toLowerCase().startsWith('/q ')) {
      msg.text = msg.text.slice(3).trim();
      if (!msg.text) return null;
    }
    room.messages.push(msg);
    if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
      room.messages = room.messages.slice(-MAX_MESSAGES_PER_ROOM);
    }
    this.schedulePersist();
    return msg;
  }

  toggleReaction(
    room: StoredStudyRoom,
    messageId: string,
    emoji: string,
    uid: string,
  ): StudyChatMessage | null {
    const cleanEmoji = cleanText(emoji, 8);
    if (!cleanEmoji) return null;
    const msg = room.messages.find((m) => m.id === messageId && !m.deleted);
    if (!msg) return null;
    const current = msg.reactions[cleanEmoji] ?? [];
    if (current.includes(uid)) {
      const next = current.filter((u) => u !== uid);
      if (next.length === 0) delete msg.reactions[cleanEmoji];
      else msg.reactions[cleanEmoji] = next;
    } else {
      if (Object.keys(msg.reactions).length >= 8 && !msg.reactions[cleanEmoji]) return msg;
      msg.reactions[cleanEmoji] = [...current, uid];
    }
    this.schedulePersist();
    return { ...msg, reactions: { ...msg.reactions } };
  }

  updateMessageFlag(
    room: StoredStudyRoom,
    messageId: string,
    patch: { isPinned?: boolean; isAnswered?: boolean; deleted?: boolean },
  ): StudyChatMessage | null {
    const msg = room.messages.find((m) => m.id === messageId);
    if (!msg) return null;
    if (typeof patch.isPinned === 'boolean') msg.isPinned = patch.isPinned;
    if (typeof patch.isAnswered === 'boolean') msg.isAnswered = patch.isAnswered;
    if (patch.deleted === true) {
      msg.deleted = true;
      msg.text = 'Message removed';
      msg.isPinned = false;
      msg.reactions = {};
    }
    this.schedulePersist();
    return { ...msg, reactions: { ...msg.reactions } };
  }

  // ---------------------------------------------------------------------------
  // Whiteboard Items (Idempotent delta operations)
  // ---------------------------------------------------------------------------
  addWhiteboardItem(room: StoredStudyRoom, item: WhiteboardItem): WhiteboardItem | null {
    if (!item || typeof item.id !== 'string') return null;
    const existing = room.whiteboard.find((w) => w.id === item.id);
    if (existing) return existing;
    if (room.whiteboard.length >= MAX_WHITEBOARD_ITEMS) {
      room.whiteboard.shift();
    }
    const sanitized: WhiteboardItem = {
      id: cleanText(item.id, 64) || crypto.randomUUID(),
      kind: item.kind,
      authorUid: item.authorUid,
      color: cleanText(item.color, 24) || '#2563EB',
      strokeWidth: clamp(Number(item.strokeWidth) || 3, 1, 28),
      points: Array.isArray(item.points)
        ? item.points.slice(0, 1200).map((n) => Math.round(Number(n) * 10) / 10)
        : undefined,
      x: typeof item.x === 'number' && Number.isFinite(item.x) ? Math.round(item.x) : undefined,
      y: typeof item.y === 'number' && Number.isFinite(item.y) ? Math.round(item.y) : undefined,
      width:
        typeof item.width === 'number' && Number.isFinite(item.width)
          ? Math.round(item.width)
          : undefined,
      height:
        typeof item.height === 'number' && Number.isFinite(item.height)
          ? Math.round(item.height)
          : undefined,
      radius:
        typeof item.radius === 'number' && Number.isFinite(item.radius)
          ? Math.round(item.radius)
          : undefined,
      rotation:
        typeof item.rotation === 'number' && Number.isFinite(item.rotation)
          ? Math.round(item.rotation * 10) / 10
          : undefined,
      scaleX:
        typeof item.scaleX === 'number' && Number.isFinite(item.scaleX)
          ? clamp(Math.round(item.scaleX * 1000) / 1000, 0.1, 10)
          : undefined,
      scaleY:
        typeof item.scaleY === 'number' && Number.isFinite(item.scaleY)
          ? clamp(Math.round(item.scaleY * 1000) / 1000, 0.1, 10)
          : undefined,
      text: typeof item.text === 'string' ? cleanText(item.text, 280) : undefined,
      fill: typeof item.fill === 'string' ? cleanText(item.fill, 40) : undefined,
      createdAt: Date.now(),
    };
    room.whiteboard.push(sanitized);
    this.schedulePersist();
    return sanitized;
  }

  updateWhiteboardItem(
    room: StoredStudyRoom,
    itemId: string,
    patch: Partial<
      Pick<
        WhiteboardItem,
        | 'x'
        | 'y'
        | 'width'
        | 'height'
        | 'radius'
        | 'rotation'
        | 'scaleX'
        | 'scaleY'
        | 'strokeWidth'
        | 'text'
        | 'color'
        | 'fill'
      >
    >,
  ): WhiteboardItem | null {
    const found = room.whiteboard.find((w) => w.id === itemId);
    if (!found) return null;
    if (typeof patch.x === 'number' && Number.isFinite(patch.x)) found.x = Math.round(patch.x);
    if (typeof patch.y === 'number' && Number.isFinite(patch.y)) found.y = Math.round(patch.y);
    if (typeof patch.width === 'number' && Number.isFinite(patch.width))
      found.width = Math.round(patch.width);
    if (typeof patch.height === 'number' && Number.isFinite(patch.height))
      found.height = Math.round(patch.height);
    if (typeof patch.radius === 'number' && Number.isFinite(patch.radius))
      found.radius = Math.max(2, Math.round(patch.radius));
    if (typeof patch.rotation === 'number' && Number.isFinite(patch.rotation))
      found.rotation = Math.round(patch.rotation * 10) / 10;
    if (typeof patch.scaleX === 'number' && Number.isFinite(patch.scaleX))
      found.scaleX = clamp(Math.round(patch.scaleX * 1000) / 1000, 0.1, 10);
    if (typeof patch.scaleY === 'number' && Number.isFinite(patch.scaleY))
      found.scaleY = clamp(Math.round(patch.scaleY * 1000) / 1000, 0.1, 10);
    if (typeof patch.strokeWidth === 'number' && Number.isFinite(patch.strokeWidth))
      found.strokeWidth = clamp(Number(patch.strokeWidth), 1, 28);
    if (typeof patch.text === 'string') found.text = cleanText(patch.text, 280);
    if (typeof patch.color === 'string') found.color = cleanText(patch.color, 24);
    if (typeof patch.fill === 'string') found.fill = cleanText(patch.fill, 40);
    this.schedulePersist();
    return { ...found };
  }

  deleteWhiteboardItem(room: StoredStudyRoom, itemId: string): boolean {
    const before = room.whiteboard.length;
    room.whiteboard = room.whiteboard.filter((w) => w.id !== itemId);
    if (room.whiteboard.length !== before) {
      this.schedulePersist();
      return true;
    }
    return false;
  }

  clearWhiteboard(room: StoredStudyRoom) {
    room.whiteboard = [];
    this.schedulePersist();
  }

  // ---------------------------------------------------------------------------
  // Flashcards & Quiz Polls
  // ---------------------------------------------------------------------------
  addFlashcard(
    room: StoredStudyRoom,
    input: {
      id?: string;
      front: string;
      back: string;
      hint?: string;
      tag?: string;
      authorUid: string;
      authorUsername: string;
    },
  ): StudyFlashcard | null {
    const front = cleanText(input.front, 260);
    const back = cleanText(input.back, 400);
    if (!front || !back) return null;
    const id = cleanText(input.id ?? '', 64) || crypto.randomUUID();
    const existing = room.flashcards.find((c) => c.id === id);
    if (existing) return existing;
    if (room.flashcards.length >= MAX_FLASHCARDS_PER_ROOM) return null;
    const card: StudyFlashcard = {
      id,
      front,
      back,
      hint: cleanText(input.hint ?? '', 140) || undefined,
      tag: cleanText(input.tag ?? '', 28) || undefined,
      authorUid: input.authorUid,
      authorUsername: input.authorUsername,
      createdAt: new Date().toISOString(),
    };
    room.flashcards.push(card);
    this.schedulePersist();
    return card;
  }

  deleteFlashcard(room: StoredStudyRoom, cardId: string): boolean {
    const before = room.flashcards.length;
    room.flashcards = room.flashcards.filter((c) => c.id !== cardId);
    if (room.flashcards.length !== before) {
      this.schedulePersist();
      return true;
    }
    return false;
  }

  createPoll(
    room: StoredStudyRoom,
    input: {
      id?: string;
      question: string;
      options: string[];
      isQuiz?: boolean;
      correctOptionIndex?: number | null;
      authorUid: string;
      authorUsername: string;
    },
  ): StudyPoll | null {
    const question = cleanText(input.question, 180);
    const options = Array.isArray(input.options)
      ? input.options.map((o) => cleanText(o, 90)).filter((o) => o.length > 0).slice(0, 6)
      : [];
    if (!question || options.length < 2) return null;
    const id = cleanText(input.id ?? '', 64) || crypto.randomUUID();
    const existing = room.polls.find((p) => p.id === id);
    if (existing) return toPublicPoll(existing);
    if (room.polls.length >= MAX_POLLS_PER_ROOM) return null;

    const isQuiz = Boolean(input.isQuiz);
    const rawCorrect = input.correctOptionIndex;
    const secretCorrect =
      isQuiz &&
      typeof rawCorrect === 'number' &&
      Number.isInteger(rawCorrect) &&
      rawCorrect >= 0 &&
      rawCorrect < options.length
        ? rawCorrect
        : null;

    const stored: StoredPoll = {
      id,
      question,
      options: options.map((text) => ({ text })),
      isQuiz: isQuiz && secretCorrect !== null,
      secretCorrectOptionIndex: secretCorrect,
      votes: {},
      status: 'open',
      authorUid: input.authorUid,
      authorUsername: input.authorUsername,
      createdAt: new Date().toISOString(),
    };
    room.polls.unshift(stored);
    this.schedulePersist();
    return toPublicPoll(stored);
  }

  votePoll(
    room: StoredStudyRoom,
    pollId: string,
    uid: string,
    optionIndex: number,
  ): StudyPoll | null {
    const poll = room.polls.find((p) => p.id === pollId && p.status === 'open');
    if (!poll) return null;
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= poll.options.length) {
      return null;
    }
    poll.votes[uid] = optionIndex;
    this.schedulePersist();
    return toPublicPoll(poll);
  }

  closePoll(room: StoredStudyRoom, pollId: string): StudyPoll | null {
    const poll = room.polls.find((p) => p.id === pollId && p.status === 'open');
    if (!poll) return null;
    poll.status = 'closed';
    poll.closedAt = new Date().toISOString();
    this.schedulePersist();
    return toPublicPoll(poll);
  }

  /**
   * Returns true if two users have both participated in the same study room
   * within the given lookback window (default: 30 days).
   */
  haveUsersGroupedRecently(uidA: string, uidB: string, windowDays = 30): boolean {
    if (!uidA || !uidB || uidA === uidB) return false;
    const cutoffMs = Date.now() - windowDays * 24 * 60 * 60 * 1000;
    for (const room of this.rooms.values()) {
      const mA = room.members[uidA];
      const mB = room.members[uidB];
      if (!mA || !mB) continue;
      const roomTs = Date.parse(room.archivedAt || room.createdAt);
      if (!Number.isNaN(roomTs) && roomTs >= cutoffMs) {
        return true;
      }
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Archive & Generate Deterministic Study Recap
  // ---------------------------------------------------------------------------
  archiveRoom(roomId: string, endedEarly: boolean): StudyRecap | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    if (room.status === 'archived' && room.recap) return room.recap;

    const now = Date.now();
    // Flush any in-progress focus seconds
    if (room.pomodoro.running && room.pomodoro.phase === 'focus') {
      room.pomodoro.totalFocusedSeconds += computePomodoroElapsedFocus(room.pomodoro, now);
    }
    room.pomodoro.running = false;
    room.pomodoro.phaseEndsAt = null;
    room.pomodoro.phaseStartedAt = null;

    // Reveal all open quiz polls when room archives
    const closedIso = new Date(now).toISOString();
    for (const poll of room.polls) {
      if (poll.status === 'open') {
        poll.status = 'closed';
        poll.closedAt = closedIso;
      }
    }

    // Mark everyone offline and clear knocks
    for (const m of Object.values(room.members)) {
      m.online = false;
    }
    room.pendingKnocks = [];

    const createdMs = new Date(room.createdAt).getTime();
    const actualDurationMinutes = Math.max(
      1,
      Math.min(room.durationMinutes, Math.round((now - createdMs) / 60_000)),
    );

    const visibleMessages = room.messages.filter((m) => !m.deleted);
    const pinnedMessages = visibleMessages.filter((m) => m.isPinned);
    const qaMessages = visibleMessages.filter((m) => m.isQuestion);
    const tasksCompleted = room.tasks.filter((t) => t.completed).length;

    const recap: StudyRecap = {
      generatedAt: closedIso,
      endedEarly,
      actualDurationMinutes,
      peakParticipants: Math.max(room.peakParticipants, Object.keys(room.members).length),
      totalFocusedMinutes: Math.round(room.pomodoro.totalFocusedSeconds / 60),
      completedPomodoroCycles: room.pomodoro.completedFocusCycles,
      tasksCompleted,
      tasksTotal: room.tasks.length,
      questionsAsked: qaMessages.length,
      questionsAnswered: qaMessages.filter((q) => q.isAnswered).length,
      pinnedCount: pinnedMessages.length,
      flashcardsCount: room.flashcards.length,
      pollsCount: room.polls.length,
      whiteboardItemsCount: room.whiteboard.length,
      participants: Object.values(room.members).map((m) => m.username),
      notesMarkdown: room.notes.content,
      tasks: [...room.tasks],
      pinnedMessages,
      qaMessages,
      flashcards: [...room.flashcards],
      polls: room.polls.map(toPublicPoll),
    };

    room.status = 'archived';
    room.archivedAt = closedIso;
    room.recap = recap;
    this.schedulePersist(true);
    return recap;
  }
}

export const studyStore = new StudyGroupStore();
