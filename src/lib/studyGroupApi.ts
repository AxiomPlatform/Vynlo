import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  formatFirestoreError,
  generateClientId,
  isPermissionDeniedError,
  stripUndefined,
} from './firestoreHelpers';
import {
  MAX_ROOM_CAPACITY,
  MAX_STUDY_DURATION_MINUTES,
  MIN_ROOM_CAPACITY,
  MIN_STUDY_DURATION_MINUTES,
  POMODORO_PRESETS,
  STUDY_STAGE_META,
  type CreateStudyRoomInput,
  type FocusStatus,
  type PendingKnock,
  type PomodoroPhase,
  type PomodoroState,
  type RoomLockMode,
  type RoomMemberProfile,
  type RoomStatus,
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
} from './studyGroupTypes';

type StoredStudyPoll = StudyPoll & {
  secretCorrectOptionIndex?: number | null;
};

type StoredStudyRoom = {
  id: string;
  title: string;
  subject: StudySubject;
  goal: string;
  tags: string[];
  visibility: RoomVisibility;
  lockMode: RoomLockMode;
  status: RoomStatus;
  activeStage: StudyStage;
  stageChangedBy?: string;
  stageControlMode: StageControlMode;
  hostUid: string;
  hostUsername: string;
  hostDisplayName: string;
  cohostUids: string[];
  inviteCode: string;
  capacity: number;
  durationMinutes: number;
  createdAt: string;
  expiresAt: string;
  archivedAt?: string;
  warningSent: boolean;
  peakParticipants: number;
  members: Record<string, RoomMemberProfile>;
  pendingKnocks: Record<string, PendingKnock>;
  declinedUids: string[];
  kickedUids: string[];
  approvedUids: string[];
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
  polls: StoredStudyPoll[];
  recap?: StudyRecap;
};

export type PublicLiveStudyRoom = {
  id: string;
  title: string;
  subject: string;
  goal: string;
  hostUsername: string;
  onlineCount: number;
  capacity: number;
  durationMinutes: number;
  expiresAt: string;
  createdAt: string;
};

export type StudyRoomsListResponse = {
  serverNow: number;
  livePublic: StudyRoomSummary[];
  myRooms: StudyRoomSummary[];
  archived: StudyRoomSummary[];
};

export type StudyRoomAccessResponse =
  | { access: 'archived'; snapshot: StudyRoomSnapshot }
  | { access: 'ok'; summary: StudyRoomSummary }
  | {
      access: 'CODE_REQUIRED' | 'KNOCK_REQUIRED' | 'ROOM_FULL' | 'KICKED' | 'FORBIDDEN';
      error?: string;
      summary: StudyRoomSummary;
    };

export type StudyRoomClientProfile = {
  username: string;
  displayName: string;
  avatarUrl?: string;
  avatarColor?: string;
  avatarPreset?: string;
};

export type StudyRoomHttpJoinResponse =
  | { type: 'room:init'; snapshot: StudyRoomSnapshot }
  | { type: 'knock:waiting'; roomTitle: string }
  | { type: 'error'; code?: string; error: string };

export type StudyRoomHttpSnapshotResponse =
  | { type: 'room:init'; snapshot: StudyRoomSnapshot }
  | { type: 'knock:waiting'; roomTitle: string }
  | { type: 'knock:declined'; reason: string }
  | { type: 'room:kicked'; reason: string }
  | { type: 'error'; code?: string; error: string };

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateInviteCode(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => INVITE_ALPHABET[b % INVITE_ALPHABET.length]).join('');
}

function requireUid(): string {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to use Study Groups.');
  return user.uid;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function isRoomHostOrCohost(room: StoredStudyRoom, uid: string): boolean {
  return room.hostUid === uid || room.cohostUids.includes(uid);
}

function advancePomodoroIfNeeded(p: PomodoroState, now: number): PomodoroState {
  if (!p.running || !p.phaseEndsAt || now < p.phaseEndsAt) return p;
  const elapsed = p.phaseStartedAt
    ? Math.max(0, Math.round((p.phaseEndsAt - p.phaseStartedAt) / 1000))
    : p.phase === 'focus'
      ? p.focusSeconds
      : p.phase === 'short_break'
        ? p.shortBreakSeconds
        : p.longBreakSeconds;
  const completedFocusCycles =
    p.phase === 'focus' ? p.completedFocusCycles + 1 : p.completedFocusCycles;
  const totalFocusedSeconds =
    p.phase === 'focus' ? p.totalFocusedSeconds + elapsed : p.totalFocusedSeconds;
  let nextPhase: PomodoroPhase = 'focus';
  if (p.phase === 'focus') {
    nextPhase = completedFocusCycles % 4 === 0 ? 'long_break' : 'short_break';
  }
  const nextLen =
    nextPhase === 'focus'
      ? p.focusSeconds
      : nextPhase === 'short_break'
        ? p.shortBreakSeconds
        : p.longBreakSeconds;
  return {
    ...p,
    phase: nextPhase,
    running: false,
    remainingSeconds: nextLen,
    phaseEndsAt: null,
    phaseStartedAt: null,
    completedFocusCycles,
    totalFocusedSeconds,
  };
}

function buildRecap(room: StoredStudyRoom, endedEarly: boolean, now: number): StudyRecap {
  const p = advancePomodoroIfNeeded(room.pomodoro, now);
  let extraFocusSec = 0;
  if (p.running && p.phase === 'focus' && p.phaseStartedAt) {
    extraFocusSec = Math.max(0, Math.round((now - p.phaseStartedAt) / 1000));
  }
  const createdMs = Date.parse(room.createdAt) || now;
  const actualDurationMinutes = Math.max(1, Math.round((now - createdMs) / 60_000));
  const messages = room.messages.filter((m) => !m.deleted);
  const pinnedMessages = messages.filter((m) => m.isPinned);
  const qaMessages = messages.filter((m) => m.isQuestion);
  const participants = Array.from(
    new Set(Object.values(room.members).map((m) => m.username).filter(Boolean)),
  );
  const closedPolls: StudyPoll[] = room.polls.map((poll) => ({
    id: poll.id,
    question: poll.question,
    options: poll.options,
    isQuiz: poll.isQuiz,
    correctOptionIndex:
      poll.secretCorrectOptionIndex !== undefined
        ? poll.secretCorrectOptionIndex
        : poll.correctOptionIndex,
    votes: poll.votes,
    status: 'closed',
    authorUid: poll.authorUid,
    authorUsername: poll.authorUsername,
    createdAt: poll.createdAt,
    closedAt: poll.closedAt ?? new Date(now).toISOString(),
  }));

  return {
    generatedAt: new Date(now).toISOString(),
    endedEarly,
    actualDurationMinutes,
    peakParticipants: Math.max(room.peakParticipants, participants.length),
    totalFocusedMinutes: Math.round((p.totalFocusedSeconds + extraFocusSec) / 60),
    completedPomodoroCycles: p.completedFocusCycles,
    tasksCompleted: room.tasks.filter((t) => t.completed).length,
    tasksTotal: room.tasks.length,
    questionsAsked: qaMessages.length,
    questionsAnswered: qaMessages.filter((q) => q.isAnswered).length,
    pinnedCount: pinnedMessages.length,
    flashcardsCount: room.flashcards.length,
    pollsCount: closedPolls.length,
    whiteboardItemsCount: room.whiteboard.length,
    participants,
    notesMarkdown: room.notes.content || '',
    tasks: room.tasks,
    pinnedMessages,
    qaMessages,
    flashcards: room.flashcards,
    polls: closedPolls,
  };
}

function hydrateStoredRoom(id: string, raw: Record<string, unknown>): StoredStudyRoom {
  const nowIso = new Date().toISOString();
  const defaultPomo: PomodoroState = {
    phase: 'focus',
    running: false,
    focusSeconds: 25 * 60,
    shortBreakSeconds: 5 * 60,
    longBreakSeconds: 15 * 60,
    remainingSeconds: 25 * 60,
    phaseEndsAt: null,
    phaseStartedAt: null,
    completedFocusCycles: 0,
    totalFocusedSeconds: 0,
    controlMode: 'host_only',
  };
  const room: StoredStudyRoom = {
    id,
    title: typeof raw.title === 'string' ? raw.title : 'Study Room',
    subject: (typeof raw.subject === 'string' ? raw.subject : 'Other') as StudySubject,
    goal: typeof raw.goal === 'string' ? raw.goal : '',
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((x): x is string => typeof x === 'string')
      : [],
    visibility: raw.visibility === 'private' ? 'private' : 'public',
    lockMode: raw.lockMode === 'host_approval' ? 'host_approval' : 'open',
    status: raw.status === 'archived' ? 'archived' : 'live',
    activeStage:
      typeof raw.activeStage === 'string' && raw.activeStage in STUDY_STAGE_META
        ? (raw.activeStage as StudyStage)
        : 'notes',
    stageChangedBy: typeof raw.stageChangedBy === 'string' ? raw.stageChangedBy : undefined,
    stageControlMode: raw.stageControlMode === 'everyone' ? 'everyone' : 'host_only',
    hostUid: typeof raw.hostUid === 'string' ? raw.hostUid : '',
    hostUsername: typeof raw.hostUsername === 'string' ? raw.hostUsername : 'host',
    hostDisplayName: typeof raw.hostDisplayName === 'string' ? raw.hostDisplayName : 'Host',
    cohostUids: Array.isArray(raw.cohostUids)
      ? raw.cohostUids.filter((x): x is string => typeof x === 'string')
      : [],
    inviteCode: typeof raw.inviteCode === 'string' ? raw.inviteCode : '',
    capacity: typeof raw.capacity === 'number' ? raw.capacity : 10,
    durationMinutes: typeof raw.durationMinutes === 'number' ? raw.durationMinutes : 60,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso,
    expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : nowIso,
    archivedAt: typeof raw.archivedAt === 'string' ? raw.archivedAt : undefined,
    warningSent: Boolean(raw.warningSent),
    peakParticipants: typeof raw.peakParticipants === 'number' ? raw.peakParticipants : 1,
    members:
      raw.members && typeof raw.members === 'object'
        ? (raw.members as Record<string, RoomMemberProfile>)
        : {},
    pendingKnocks:
      raw.pendingKnocks && typeof raw.pendingKnocks === 'object'
        ? (raw.pendingKnocks as Record<string, PendingKnock>)
        : {},
    declinedUids: Array.isArray(raw.declinedUids)
      ? raw.declinedUids.filter((x): x is string => typeof x === 'string')
      : [],
    kickedUids: Array.isArray(raw.kickedUids)
      ? raw.kickedUids.filter((x): x is string => typeof x === 'string')
      : [],
    approvedUids: Array.isArray(raw.approvedUids)
      ? raw.approvedUids.filter((x): x is string => typeof x === 'string')
      : [],
    pomodoro:
      raw.pomodoro && typeof raw.pomodoro === 'object'
        ? { ...defaultPomo, ...(raw.pomodoro as Partial<PomodoroState>) }
        : defaultPomo,
    notes:
      raw.notes && typeof raw.notes === 'object'
        ? (raw.notes as StoredStudyRoom['notes'])
        : { content: '', revision: 0, lastEditedBy: '', updatedAt: nowIso },
    tasks: Array.isArray(raw.tasks) ? (raw.tasks as StudyTaskItem[]) : [],
    messages: Array.isArray(raw.messages) ? (raw.messages as StudyChatMessage[]) : [],
    whiteboard: Array.isArray(raw.whiteboard) ? (raw.whiteboard as WhiteboardItem[]) : [],
    flashcards: Array.isArray(raw.flashcards) ? (raw.flashcards as StudyFlashcard[]) : [],
    polls: Array.isArray(raw.polls) ? (raw.polls as StoredStudyPoll[]) : [],
    recap: raw.recap as StudyRecap | undefined,
  };

  // Auto-archive view if expired
  const now = Date.now();
  const expiresMs = Date.parse(room.expiresAt);
  if (room.status === 'live' && Number.isFinite(expiresMs) && expiresMs <= now) {
    room.status = 'archived';
    room.archivedAt = room.archivedAt ?? new Date(expiresMs).toISOString();
    room.recap = room.recap ?? buildRecap(room, false, now);
  }
  if (room.status === 'live' && Number.isFinite(expiresMs) && expiresMs - now <= 5 * 60_000) {
    room.warningSent = true;
  }
  return room;
}

function toSummary(room: StoredStudyRoom, viewerUid: string): StudyRoomSummary {
  const memberList = Object.values(room.members);
  const onlineCount =
    room.status === 'live' ? memberList.filter((m) => m.online).length : 0;
  const isHost = room.hostUid === viewerUid;
  const isMember = isHost || Boolean(room.members[viewerUid]) || room.approvedUids.includes(viewerUid);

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
    hostUsername: room.hostUsername,
    hostDisplayName: room.hostDisplayName,
    capacity: room.capacity,
    onlineCount,
    memberCount: memberList.length,
    durationMinutes: room.durationMinutes,
    createdAt: room.createdAt,
    expiresAt: room.expiresAt,
    archivedAt: room.archivedAt,
    pomodoroPhase: room.pomodoro.phase,
    pomodoroRunning: room.status === 'live' && room.pomodoro.running,
    isMember,
    isHost,
    inviteCode: isHost || isMember ? room.inviteCode : undefined,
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

function toSnapshot(room: StoredStudyRoom, viewerUid: string): StudyRoomSnapshot {
  const now = Date.now();
  const isStaff = isRoomHostOrCohost(room, viewerUid);
  const sanitizedPolls: StudyPoll[] = room.polls.map((poll) => ({
    id: poll.id,
    question: poll.question,
    options: poll.options,
    isQuiz: poll.isQuiz,
    correctOptionIndex:
      poll.status === 'closed'
        ? (poll.secretCorrectOptionIndex ?? poll.correctOptionIndex ?? null)
        : null,
    votes: poll.votes ?? {},
    status: poll.status,
    authorUid: poll.authorUid,
    authorUsername: poll.authorUsername,
    createdAt: poll.createdAt,
    closedAt: poll.closedAt,
  }));

  return {
    id: room.id,
    title: room.title,
    subject: room.subject,
    goal: room.goal,
    tags: room.tags,
    visibility: room.visibility,
    lockMode: room.lockMode,
    status: room.status,
    activeStage: room.activeStage,
    stageChangedBy: room.stageChangedBy,
    stageControlMode: room.stageControlMode,
    hostUid: room.hostUid,
    cohostUids: room.cohostUids,
    inviteCode: room.inviteCode,
    capacity: room.capacity,
    durationMinutes: room.durationMinutes,
    createdAt: room.createdAt,
    expiresAt: room.expiresAt,
    archivedAt: room.archivedAt,
    warningSent: room.warningSent,
    peakParticipants: room.peakParticipants,
    serverNow: now,
    members: Object.values(room.members).sort((a, b) => {
      if (a.role === 'host') return -1;
      if (b.role === 'host') return 1;
      if (a.online !== b.online) return a.online ? -1 : 1;
      return Date.parse(a.joinedAt) - Date.parse(b.joinedAt);
    }),
    pendingKnocks: isStaff ? Object.values(room.pendingKnocks) : [],
    pomodoro: advancePomodoroIfNeeded(room.pomodoro, now),
    notes: room.notes,
    tasks: room.tasks,
    messages: room.messages,
    whiteboard: room.whiteboard,
    flashcards: room.flashcards,
    polls: sanitizedPolls,
    recap: room.recap,
  };
}

/**
 * Public landing-page reader: fetches live public study rooms from Firestore.
 * Fails gracefully with `[]` if rules are not yet published.
 */
export async function fetchPublicLiveStudyRooms(limitCount = 3): Promise<PublicLiveStudyRoom[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'studyRooms'), where('visibility', '==', 'public'), limit(24)),
    );
    const now = Date.now();
    const list: PublicLiveStudyRoom[] = [];
    snap.forEach((docSnap) => {
      const room = hydrateStoredRoom(docSnap.id, docSnap.data() as Record<string, unknown>);
      if (room.status !== 'live') return;
      if (Date.parse(room.expiresAt) <= now) return;
      const onlineCount = Object.values(room.members).filter((m) => m.online).length;
      list.push({
        id: room.id,
        title: room.title,
        subject: room.subject,
        goal: room.goal,
        hostUsername: room.hostUsername,
        onlineCount: Math.max(1, onlineCount),
        capacity: room.capacity,
        durationMinutes: room.durationMinutes,
        expiresAt: room.expiresAt,
        createdAt: room.createdAt,
      });
    });
    list.sort((a, b) => b.onlineCount - a.onlineCount || Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return list.slice(0, Math.max(1, Math.min(limitCount, 12)));
  } catch {
    return [];
  }
}

export async function fetchStudyRooms(): Promise<StudyRoomsListResponse> {
  const uid = requireUid();
  try {
    const snap = await getDocs(query(collection(db, 'studyRooms'), limit(100)));
    const livePublic: StudyRoomSummary[] = [];
    const myRooms: StudyRoomSummary[] = [];
    const archived: StudyRoomSummary[] = [];

    snap.forEach((docSnap) => {
      const room = hydrateStoredRoom(docSnap.id, docSnap.data() as Record<string, unknown>);
      const summary = toSummary(room, uid);
      if (room.status === 'archived') {
        if (summary.isMember || room.visibility === 'public') {
          archived.push(summary);
        }
        return;
      }
      if (summary.isMember) {
        myRooms.push(summary);
      }
      if (room.visibility === 'public') {
        livePublic.push(summary);
      }
    });

    livePublic.sort(
      (a, b) => b.onlineCount - a.onlineCount || Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
    myRooms.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    archived.sort(
      (a, b) =>
        Date.parse(b.archivedAt ?? b.expiresAt) - Date.parse(a.archivedAt ?? a.expiresAt),
    );

    return {
      serverNow: Date.now(),
      livePublic,
      myRooms,
      archived: archived.slice(0, 30),
    };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      throw new Error(formatFirestoreError(err, 'Could not load study groups.'));
    }
    throw new Error(formatFirestoreError(err, 'Could not load study groups.'));
  }
}

export async function createStudyRoom(
  input: CreateStudyRoomInput,
): Promise<{ room: StudyRoomSummary; inviteCode: string }> {
  const uid = requireUid();
  const title = input.title.trim().slice(0, 80);
  if (title.length < 2) {
    throw new Error('Room title must be at least 2 characters.');
  }
  const durationMinutes = clamp(
    Math.round(Number(input.durationMinutes) || 60),
    MIN_STUDY_DURATION_MINUTES,
    MAX_STUDY_DURATION_MINUTES,
  );
  const capacity = clamp(
    Math.round(Number(input.capacity) || 10),
    MIN_ROOM_CAPACITY,
    MAX_ROOM_CAPACITY,
  );
  const preset =
    POMODORO_PRESETS.find((p) => p.id === input.pomodoroPreset) ?? POMODORO_PRESETS[0];

  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + durationMinutes * 60_000).toISOString();
  const id = generateClientId('srm');
  const inviteCode = generateInviteCode();

  const hostMember: RoomMemberProfile = stripUndefined({
    uid,
    username: input.hostUsername.trim() || 'student',
    displayName: input.hostDisplayName.trim() || input.hostUsername.trim() || 'Student',
    avatarUrl: input.hostAvatarUrl || undefined,
    avatarColor: input.hostAvatarColor || 'cobalt',
    avatarPreset: input.hostAvatarPreset || 'initials',
    role: 'host',
    focusStatus: 'focusing',
    microGoal: '',
    online: true,
    joinedAt: createdAt,
  });

  const stored: StoredStudyRoom = stripUndefined({
    id,
    title,
    subject: input.subject,
    goal: (input.goal ?? '').trim().slice(0, 220),
    tags: Array.from(
      new Set(
        (input.tags ?? [])
          .map((t) => t.trim().toLowerCase().slice(0, 24))
          .filter(Boolean),
      ),
    ).slice(0, 6),
    visibility: input.visibility === 'private' ? 'private' : 'public',
    lockMode: input.lockMode === 'host_approval' ? 'host_approval' : 'open',
    status: 'live',
    activeStage: 'notes',
    stageControlMode: 'host_only',
    hostUid: uid,
    hostUsername: hostMember.username,
    hostDisplayName: hostMember.displayName,
    cohostUids: [],
    inviteCode,
    capacity,
    durationMinutes,
    createdAt,
    expiresAt,
    warningSent: false,
    peakParticipants: 1,
    members: { [uid]: hostMember },
    pendingKnocks: {},
    declinedUids: [],
    kickedUids: [],
    approvedUids: [uid],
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
      controlMode: input.pomodoroControlMode === 'everyone' ? 'everyone' : 'host_only',
    },
    notes: {
      content: '',
      revision: 0,
      lastEditedBy: hostMember.username,
      updatedAt: createdAt,
    },
    tasks: [],
    messages: [],
    whiteboard: [],
    flashcards: [],
    polls: [],
  });

  try {
    await setDoc(doc(db, 'studyRooms', id), stored);
    return { room: toSummary(stored, uid), inviteCode };
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not create study group.'));
  }
}

export async function lookupStudyRoomByCode(
  code: string,
): Promise<{ room: StudyRoomSummary; code: string }> {
  const uid = requireUid();
  const normalized = code.trim().toUpperCase();
  if (!normalized) throw new Error('Enter an invite code.');
  try {
    const snap = await getDocs(
      query(collection(db, 'studyRooms'), where('inviteCode', '==', normalized), limit(5)),
    );
    if (snap.empty) {
      throw new Error('No study group found for that invite code.');
    }
    const found = snap.docs
      .map((d) => hydrateStoredRoom(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => Number(b.status === 'live') - Number(a.status === 'live'))[0];
    return { room: toSummary(found, uid), code: normalized };
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'No study group found for that invite code.'));
  }
}

export async function fetchStudyRoomAccess(
  roomId: string,
  inviteCode?: string,
): Promise<StudyRoomAccessResponse> {
  const uid = requireUid();
  try {
    const snap = await getDoc(doc(db, 'studyRooms', roomId));
    if (!snap.exists()) {
      throw new Error('Study group not found.');
    }
    const room = hydrateStoredRoom(snap.id, snap.data() as Record<string, unknown>);
    const summary = toSummary(room, uid);

    if (room.status === 'archived') {
      return { access: 'archived', snapshot: toSnapshot(room, uid) };
    }
    if (room.kickedUids.includes(uid) && room.hostUid !== uid) {
      return {
        access: 'KICKED',
        error: 'You were removed from this study group by the host.',
        summary,
      };
    }

    const isAlreadyMember =
      room.hostUid === uid || Boolean(room.members[uid]) || room.approvedUids.includes(uid);
    if (isAlreadyMember) {
      return { access: 'ok', summary };
    }

    const onlineCount = Object.values(room.members).filter((m) => m.online).length;
    if (onlineCount >= room.capacity) {
      return {
        access: 'ROOM_FULL',
        error: 'This study group is currently at full capacity.',
        summary,
      };
    }

    const cleanCode = (inviteCode ?? '').trim().toUpperCase();
    const codeMatches = Boolean(cleanCode && cleanCode === room.inviteCode.toUpperCase());

    if (room.visibility === 'private' && !codeMatches) {
      return {
        access: 'CODE_REQUIRED',
        error: cleanCode ? 'That invite code is incorrect.' : undefined,
        summary,
      };
    }

    if (room.lockMode === 'host_approval' && !codeMatches) {
      return {
        access: 'KNOCK_REQUIRED',
        summary,
      };
    }

    return { access: 'ok', summary };
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not access study group.'));
  }
}

export async function endStudyRoomEarly(
  roomId: string,
): Promise<{ archived: boolean; recap: StudyRecap | null }> {
  const uid = requireUid();
  try {
    const ref = doc(db, 'studyRooms', roomId);
    let finalRecap: StudyRecap | null = null;
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Study group not found.');
      const room = hydrateStoredRoom(snap.id, snap.data() as Record<string, unknown>);
      if (!isRoomHostOrCohost(room, uid)) {
        throw new Error('Only the host or co-host can end this room.');
      }
      const now = Date.now();
      const recap = room.recap ?? buildRecap(room, true, now);
      finalRecap = recap;
      const offlineMembers: Record<string, RoomMemberProfile> = {};
      for (const [k, m] of Object.entries(room.members)) {
        offlineMembers[k] = { ...m, online: false };
      }
      tx.update(
        ref,
        stripUndefined({
          status: 'archived',
          archivedAt: new Date(now).toISOString(),
          members: offlineMembers,
          pomodoro: { ...room.pomodoro, running: false, phaseEndsAt: null, phaseStartedAt: null },
          recap,
        }),
      );
    });
    return { archived: true, recap: finalRecap };
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not end this study group.'));
  }
}

export async function joinStudyRoomHttp(
  roomId: string,
  payload: {
    mode: 'join' | 'knock';
    inviteCode?: string;
    note?: string;
    profile: StudyRoomClientProfile;
  },
): Promise<StudyRoomHttpJoinResponse> {
  const uid = requireUid();
  try {
    const ref = doc(db, 'studyRooms', roomId);
    let result: StudyRoomHttpJoinResponse = {
      type: 'error',
      error: 'Could not join this study group.',
    };

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        result = { type: 'error', code: 'NOT_FOUND', error: 'Study group not found.' };
        return;
      }
      const room = hydrateStoredRoom(snap.id, snap.data() as Record<string, unknown>);
      if (room.status === 'archived') {
        result = { type: 'room:init', snapshot: toSnapshot(room, uid) };
        return;
      }
      if (room.kickedUids.includes(uid) && room.hostUid !== uid) {
        result = {
          type: 'error',
          code: 'KICKED',
          error: 'You were removed from this study group by the host.',
        };
        return;
      }

      const cleanCode = (payload.inviteCode ?? '').trim().toUpperCase();
      const codeMatches = Boolean(cleanCode && cleanCode === room.inviteCode.toUpperCase());
      const alreadyAllowed =
        room.hostUid === uid || Boolean(room.members[uid]) || room.approvedUids.includes(uid);

      if (payload.mode === 'knock' && !alreadyAllowed && !codeMatches) {
        const knock: PendingKnock = stripUndefined({
          uid,
          username: payload.profile.username,
          displayName: payload.profile.displayName || payload.profile.username,
          avatarUrl: payload.profile.avatarUrl,
          avatarColor: payload.profile.avatarColor,
          avatarPreset: payload.profile.avatarPreset,
          note: (payload.note ?? '').trim().slice(0, 180),
          requestedAt: new Date().toISOString(),
        });
        const pendingKnocks = { ...room.pendingKnocks, [uid]: knock };
        const declinedUids = room.declinedUids.filter((id) => id !== uid);
        tx.update(ref, stripUndefined({ pendingKnocks, declinedUids }));
        result = { type: 'knock:waiting', roomTitle: room.title };
        return;
      }

      if (!alreadyAllowed) {
        if (room.visibility === 'private' && !codeMatches) {
          result = {
            type: 'error',
            code: 'CODE_REQUIRED',
            error: 'Valid invite code required to join this private room.',
          };
          return;
        }
        if (room.lockMode === 'host_approval' && !codeMatches) {
          result = {
            type: 'error',
            code: 'KNOCK_REQUIRED',
            error: 'Host approval is required to enter this room.',
          };
          return;
        }
        const onlineCount = Object.values(room.members).filter((m) => m.online).length;
        if (onlineCount >= room.capacity) {
          result = {
            type: 'error',
            code: 'ROOM_FULL',
            error: 'This study group is currently full.',
          };
          return;
        }
      }

      const existing = room.members[uid];
      const role =
        room.hostUid === uid
          ? 'host'
          : room.cohostUids.includes(uid)
            ? 'cohost'
            : 'member';
      const member: RoomMemberProfile = stripUndefined({
        uid,
        username: payload.profile.username || existing?.username || 'student',
        displayName:
          payload.profile.displayName ||
          existing?.displayName ||
          payload.profile.username ||
          'Student',
        avatarUrl: payload.profile.avatarUrl ?? existing?.avatarUrl,
        avatarColor: payload.profile.avatarColor ?? existing?.avatarColor ?? 'cobalt',
        avatarPreset: payload.profile.avatarPreset ?? existing?.avatarPreset ?? 'initials',
        role,
        focusStatus: existing?.focusStatus ?? 'focusing',
        microGoal: existing?.microGoal ?? '',
        online: true,
        joinedAt: existing?.joinedAt ?? new Date().toISOString(),
      });

      const members = { ...room.members, [uid]: member };
      const onlineCount = Object.values(members).filter((m) => m.online).length;
      const peakParticipants = Math.max(room.peakParticipants, onlineCount);
      const approvedUids = room.approvedUids.includes(uid)
        ? room.approvedUids
        : [...room.approvedUids, uid];
      const pendingKnocks = { ...room.pendingKnocks };
      delete pendingKnocks[uid];

      tx.update(
        ref,
        stripUndefined({
          members,
          peakParticipants,
          approvedUids,
          pendingKnocks,
        }),
      );

      room.members = members;
      room.peakParticipants = peakParticipants;
      room.approvedUids = approvedUids;
      room.pendingKnocks = pendingKnocks;
      result = { type: 'room:init', snapshot: toSnapshot(room, uid) };
    });

    return result;
  } catch (err) {
    return {
      type: 'error',
      error: formatFirestoreError(err, 'Could not join this study group.'),
    };
  }
}

export async function fetchStudyRoomSnapshotHttp(
  roomId: string,
  _inviteCode?: string,
): Promise<StudyRoomHttpSnapshotResponse> {
  const uid = requireUid();
  try {
    const snap = await getDoc(doc(db, 'studyRooms', roomId));
    if (!snap.exists()) {
      return { type: 'error', code: 'NOT_FOUND', error: 'Study group not found.' };
    }
    const room = hydrateStoredRoom(snap.id, snap.data() as Record<string, unknown>);
    if (room.kickedUids.includes(uid) && room.hostUid !== uid) {
      return { type: 'room:kicked', reason: 'You were removed from this room by the host.' };
    }
    if (room.declinedUids.includes(uid) && !room.members[uid]) {
      return {
        type: 'knock:declined',
        reason: 'The host declined your request to join this study group.',
      };
    }
    if (room.pendingKnocks[uid] && !room.members[uid]) {
      return { type: 'knock:waiting', roomTitle: room.title };
    }
    return { type: 'room:init', snapshot: toSnapshot(room, uid) };
  } catch (err) {
    return {
      type: 'error',
      error: formatFirestoreError(err, 'Could not refresh study group.'),
    };
  }
}

/**
 * Real-time Firestore subscription for live Study Room collaboration on both
 * Vercel and local/Cloud Run environments without WebSocket failures.
 */
export function subscribeStudyRoomSnapshot(
  roomId: string,
  onEvent: (event: StudyRoomHttpSnapshotResponse) => void,
): () => void {
  const user = auth.currentUser;
  if (!user || !roomId) return () => {};
  const uid = user.uid;

  return onSnapshot(
    doc(db, 'studyRooms', roomId),
    (snap) => {
      if (!snap.exists()) {
        onEvent({ type: 'error', code: 'NOT_FOUND', error: 'Study group no longer exists.' });
        return;
      }
      const room = hydrateStoredRoom(snap.id, snap.data() as Record<string, unknown>);
      if (room.kickedUids.includes(uid) && room.hostUid !== uid) {
        onEvent({ type: 'room:kicked', reason: 'You were removed from this room by the host.' });
        return;
      }
      if (room.declinedUids.includes(uid) && !room.members[uid]) {
        onEvent({
          type: 'knock:declined',
          reason: 'The host declined your request to join this study group.',
        });
        return;
      }
      if (room.pendingKnocks[uid] && !room.members[uid]) {
        onEvent({ type: 'knock:waiting', roomTitle: room.title });
        return;
      }
      onEvent({ type: 'room:init', snapshot: toSnapshot(room, uid) });
    },
    (err) => {
      onEvent({
        type: 'error',
        error: formatFirestoreError(err, 'Lost connection to study group.'),
      });
    },
  );
}

export async function sendStudyRoomActionHttp(
  roomId: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; snapshot?: StudyRoomSnapshot; error?: string; code?: string }> {
  const uid = requireUid();
  const type = typeof payload.type === 'string' ? payload.type : '';
  if (!type) return { ok: false, error: 'Missing action type.' };

  try {
    const ref = doc(db, 'studyRooms', roomId);
    let outSnapshot: StudyRoomSnapshot | undefined;
    let actionError: string | undefined;

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        actionError = 'Study group not found.';
        return;
      }
      const room = hydrateStoredRoom(snap.id, snap.data() as Record<string, unknown>);
      if (room.status !== 'live') {
        actionError = 'This study group has already ended.';
        return;
      }
      const actor = room.members[uid];
      if (!actor && room.hostUid !== uid) {
        actionError = 'Join the room first.';
        return;
      }
      const actorUsername = actor?.username ?? room.hostUsername;
      const actorDisplayName = actor?.displayName ?? room.hostDisplayName;
      const isStaff = isRoomHostOrCohost(room, uid);
      const now = Date.now();
      const nowIso = new Date(now).toISOString();

      switch (type) {
        case 'member:status': {
          if (!actor) break;
          const nextStatus = payload.focusStatus as FocusStatus | undefined;
          const validStatus =
            nextStatus === 'focusing' ||
            nextStatus === 'open' ||
            nextStatus === 'break' ||
            nextStatus === 'help'
              ? nextStatus
              : actor.focusStatus;
          const nextGoal =
            typeof payload.microGoal === 'string'
              ? payload.microGoal.trim().slice(0, 80)
              : actor.microGoal;
          room.members = {
            ...room.members,
            [uid]: { ...actor, focusStatus: validStatus, microGoal: nextGoal, online: true },
          };
          tx.update(ref, { members: stripUndefined(room.members) });
          break;
        }
        case 'stage:set': {
          const nextStage = payload.stage as StudyStage;
          if (!nextStage || !(nextStage in STUDY_STAGE_META)) {
            actionError = 'Invalid activity.';
            return;
          }
          if (room.stageControlMode === 'host_only' && !isStaff) {
            actionError = 'Only the host can switch the shared activity right now.';
            return;
          }
          room.activeStage = nextStage;
          room.stageChangedBy = actorUsername;
          tx.update(ref, { activeStage: nextStage, stageChangedBy: actorUsername });
          break;
        }
        case 'host:stage_control': {
          if (!isStaff) {
            actionError = 'Only the host can change activity controls.';
            return;
          }
          room.stageControlMode =
            room.stageControlMode === 'host_only' ? 'everyone' : 'host_only';
          tx.update(ref, { stageControlMode: room.stageControlMode });
          break;
        }
        case 'host:toggle_lock': {
          if (!isStaff) {
            actionError = 'Only the host can lock or unlock this room.';
            return;
          }
          room.lockMode = room.lockMode === 'open' ? 'host_approval' : 'open';
          tx.update(ref, { lockMode: room.lockMode });
          break;
        }
        case 'host:regen_code': {
          if (!isStaff) {
            actionError = 'Only the host can regenerate the invite code.';
            return;
          }
          room.inviteCode = generateInviteCode();
          tx.update(ref, { inviteCode: room.inviteCode });
          break;
        }
        case 'host:toggle_cohost': {
          if (room.hostUid !== uid) {
            actionError = 'Only the room host can assign co-hosts.';
            return;
          }
          const targetUid = String(payload.targetUid ?? '');
          const target = room.members[targetUid];
          if (!target || targetUid === room.hostUid) return;
          const isCohost = room.cohostUids.includes(targetUid);
          room.cohostUids = isCohost
            ? room.cohostUids.filter((id) => id !== targetUid)
            : [...room.cohostUids, targetUid];
          room.members = {
            ...room.members,
            [targetUid]: { ...target, role: isCohost ? 'member' : 'cohost' },
          };
          tx.update(
            ref,
            stripUndefined({ cohostUids: room.cohostUids, members: room.members }),
          );
          break;
        }
        case 'host:kick': {
          if (!isStaff) {
            actionError = 'Only the host can remove participants.';
            return;
          }
          const targetUid = String(payload.targetUid ?? '');
          if (!targetUid || targetUid === room.hostUid) return;
          const members = { ...room.members };
          delete members[targetUid];
          room.members = members;
          room.cohostUids = room.cohostUids.filter((id) => id !== targetUid);
          room.approvedUids = room.approvedUids.filter((id) => id !== targetUid);
          if (!room.kickedUids.includes(targetUid)) {
            room.kickedUids = [...room.kickedUids, targetUid];
          }
          tx.update(
            ref,
            stripUndefined({
              members: room.members,
              cohostUids: room.cohostUids,
              approvedUids: room.approvedUids,
              kickedUids: room.kickedUids,
            }),
          );
          break;
        }
        case 'host:resolve_knock': {
          if (!isStaff) {
            actionError = 'Only the host can approve or decline join requests.';
            return;
          }
          const targetUid = String(payload.targetUid ?? '');
          const approve = payload.approve === true;
          const knock = room.pendingKnocks[targetUid];
          if (!knock) return;
          const pendingKnocks = { ...room.pendingKnocks };
          delete pendingKnocks[targetUid];
          room.pendingKnocks = pendingKnocks;
          if (approve) {
            const newMember: RoomMemberProfile = stripUndefined({
              uid: knock.uid,
              username: knock.username,
              displayName: knock.displayName,
              avatarUrl: knock.avatarUrl,
              avatarColor: knock.avatarColor,
              avatarPreset: knock.avatarPreset,
              role: 'member',
              focusStatus: 'focusing',
              microGoal: '',
              online: true,
              joinedAt: nowIso,
            });
            room.members = { ...room.members, [targetUid]: newMember };
            if (!room.approvedUids.includes(targetUid)) {
              room.approvedUids = [...room.approvedUids, targetUid];
            }
            const onlineCount = Object.values(room.members).filter((m) => m.online).length;
            room.peakParticipants = Math.max(room.peakParticipants, onlineCount);
          } else if (!room.declinedUids.includes(targetUid)) {
            room.declinedUids = [...room.declinedUids, targetUid];
          }
          tx.update(
            ref,
            stripUndefined({
              pendingKnocks: room.pendingKnocks,
              members: room.members,
              approvedUids: room.approvedUids,
              declinedUids: room.declinedUids,
              peakParticipants: room.peakParticipants,
            }),
          );
          break;
        }
        case 'host:end_room': {
          if (!isStaff) {
            actionError = 'Only the host can end this room.';
            return;
          }
          const recap = buildRecap(room, true, now);
          const offlineMembers: Record<string, RoomMemberProfile> = {};
          for (const [k, m] of Object.entries(room.members)) {
            offlineMembers[k] = { ...m, online: false };
          }
          room.status = 'archived';
          room.archivedAt = nowIso;
          room.members = offlineMembers;
          room.pomodoro = {
            ...room.pomodoro,
            running: false,
            phaseEndsAt: null,
            phaseStartedAt: null,
          };
          room.recap = recap;
          tx.update(
            ref,
            stripUndefined({
              status: 'archived',
              archivedAt: nowIso,
              members: offlineMembers,
              pomodoro: room.pomodoro,
              recap,
            }),
          );
          break;
        }
        case 'chat:send': {
          const text = typeof payload.text === 'string' ? payload.text.trim().slice(0, 1200) : '';
          if (!text) return;
          const id =
            typeof payload.id === 'string' && payload.id.trim()
              ? payload.id.trim()
              : generateClientId('msg');
          if (room.messages.some((m) => m.id === id)) break;
          const message: StudyChatMessage = stripUndefined({
            id,
            authorUid: uid,
            authorUsername: actorUsername,
            authorDisplayName: actorDisplayName,
            authorAvatarUrl: actor?.avatarUrl,
            authorAvatarColor: actor?.avatarColor,
            authorAvatarPreset: actor?.avatarPreset,
            text,
            replyToId: typeof payload.replyToId === 'string' ? payload.replyToId : undefined,
            isQuestion: Boolean(payload.isQuestion),
            isAnswered: false,
            isPinned: false,
            reactions: {},
            createdAt: nowIso,
          });
          room.messages = [...room.messages, message].slice(-250);
          tx.update(ref, { messages: stripUndefined(room.messages) });
          break;
        }
        case 'chat:react': {
          const messageId = String(payload.messageId ?? '');
          const emoji = String(payload.emoji ?? '').slice(0, 12);
          if (!messageId || !emoji) return;
          room.messages = room.messages.map((m) => {
            if (m.id !== messageId) return m;
            const reactions = { ...(m.reactions ?? {}) };
            const current = new Set(reactions[emoji] ?? []);
            if (current.has(uid)) current.delete(uid);
            else current.add(uid);
            if (current.size === 0) delete reactions[emoji];
            else reactions[emoji] = Array.from(current);
            return { ...m, reactions };
          });
          tx.update(ref, { messages: stripUndefined(room.messages) });
          break;
        }
        case 'chat:pin': {
          const messageId = String(payload.messageId ?? '');
          room.messages = room.messages.map((m) =>
            m.id === messageId ? { ...m, isPinned: !m.isPinned } : m,
          );
          tx.update(ref, { messages: stripUndefined(room.messages) });
          break;
        }
        case 'chat:answer': {
          const messageId = String(payload.messageId ?? '');
          room.messages = room.messages.map((m) =>
            m.id === messageId ? { ...m, isAnswered: !m.isAnswered } : m,
          );
          tx.update(ref, { messages: stripUndefined(room.messages) });
          break;
        }
        case 'chat:delete': {
          const messageId = String(payload.messageId ?? '');
          room.messages = room.messages.map((m) => {
            if (m.id !== messageId) return m;
            if (m.authorUid !== uid && !isStaff) return m;
            return { ...m, deleted: true, text: 'Message removed' };
          });
          tx.update(ref, { messages: stripUndefined(room.messages) });
          break;
        }
        case 'timer:control': {
          const p = advancePomodoroIfNeeded(room.pomodoro, now);
          if (p.controlMode === 'host_only' && !isStaff) {
            actionError = 'Only the host can control the Pomodoro timer.';
            return;
          }
          const action = String(payload.action ?? '');
          let next = { ...p };
          if (action === 'start') {
            if (!next.running) {
              const rem = Math.max(10, next.remainingSeconds || next.focusSeconds);
              next.running = true;
              next.phaseStartedAt = now;
              next.phaseEndsAt = now + rem * 1000;
            }
          } else if (action === 'pause') {
            if (next.running && next.phaseEndsAt) {
              const rem = Math.max(0, Math.round((next.phaseEndsAt - now) / 1000));
              if (next.phase === 'focus' && next.phaseStartedAt) {
                next.totalFocusedSeconds += Math.max(0, Math.round((now - next.phaseStartedAt) / 1000));
              }
              next.running = false;
              next.remainingSeconds = rem;
              next.phaseEndsAt = null;
              next.phaseStartedAt = null;
            }
          } else if (action === 'reset') {
            const len =
              next.phase === 'focus'
                ? next.focusSeconds
                : next.phase === 'short_break'
                  ? next.shortBreakSeconds
                  : next.longBreakSeconds;
            next.running = false;
            next.remainingSeconds = len;
            next.phaseEndsAt = null;
            next.phaseStartedAt = null;
          } else if (action === 'skip') {
            const nextPhase: PomodoroPhase =
              next.phase === 'focus'
                ? (next.completedFocusCycles + 1) % 4 === 0
                  ? 'long_break'
                  : 'short_break'
                : 'focus';
            const len =
              nextPhase === 'focus'
                ? next.focusSeconds
                : nextPhase === 'short_break'
                  ? next.shortBreakSeconds
                  : next.longBreakSeconds;
            next.phase = nextPhase;
            next.running = false;
            next.remainingSeconds = len;
            next.phaseEndsAt = null;
            next.phaseStartedAt = null;
          } else if (action === 'preset') {
            const focusMin = clamp(Number(payload.focusMin) || 25, 5, 90);
            const shortMin = clamp(Number(payload.shortMin) || 5, 1, 30);
            const longMin = clamp(Number(payload.longMin) || 15, 5, 45);
            next.focusSeconds = focusMin * 60;
            next.shortBreakSeconds = shortMin * 60;
            next.longBreakSeconds = longMin * 60;
            next.running = false;
            next.phase = 'focus';
            next.remainingSeconds = next.focusSeconds;
            next.phaseEndsAt = null;
            next.phaseStartedAt = null;
          } else if (action === 'toggle_control' && isStaff) {
            next.controlMode = next.controlMode === 'host_only' ? 'everyone' : 'host_only';
          }
          room.pomodoro = next;
          tx.update(ref, { pomodoro: stripUndefined(next) });
          break;
        }
        case 'notes:update': {
          const content =
            typeof payload.content === 'string' ? payload.content.slice(0, 40_000) : '';
          room.notes = {
            content,
            revision: (room.notes.revision || 0) + 1,
            lastEditedBy: actorUsername,
            updatedAt: nowIso,
          };
          tx.update(ref, { notes: stripUndefined(room.notes) });
          break;
        }
        case 'task:add': {
          const text = typeof payload.text === 'string' ? payload.text.trim().slice(0, 200) : '';
          if (!text) return;
          const id =
            typeof payload.id === 'string' && payload.id.trim()
              ? payload.id.trim()
              : generateClientId('tsk');
          if (room.tasks.some((t) => t.id === id)) break;
          const task: StudyTaskItem = stripUndefined({
            id,
            text,
            completed: false,
            createdBy: actorUsername,
            assignee:
              typeof payload.assignee === 'string' && payload.assignee.trim()
                ? payload.assignee.trim().slice(0, 40)
                : undefined,
            createdAt: nowIso,
          });
          room.tasks = [...room.tasks, task].slice(-120);
          tx.update(ref, { tasks: stripUndefined(room.tasks) });
          break;
        }
        case 'task:toggle': {
          const taskId = String(payload.taskId ?? '');
          room.tasks = room.tasks.map((t) =>
            t.id === taskId
              ? stripUndefined({
                  ...t,
                  completed: !t.completed,
                  completedBy: !t.completed ? actorUsername : undefined,
                })
              : t,
          );
          tx.update(ref, { tasks: stripUndefined(room.tasks) });
          break;
        }
        case 'task:delete': {
          const taskId = String(payload.taskId ?? '');
          room.tasks = room.tasks.filter((t) => t.id !== taskId);
          tx.update(ref, { tasks: stripUndefined(room.tasks) });
          break;
        }
        case 'task:clear_completed': {
          room.tasks = room.tasks.filter((t) => !t.completed);
          tx.update(ref, { tasks: stripUndefined(room.tasks) });
          break;
        }
        case 'wb:add': {
          const item = payload.item as WhiteboardItem | undefined;
          if (!item || typeof item.id !== 'string') return;
          if (room.whiteboard.some((w) => w.id === item.id)) break;
          room.whiteboard = [...room.whiteboard, stripUndefined({ ...item, authorUid: uid })].slice(
            -350,
          );
          tx.update(ref, { whiteboard: stripUndefined(room.whiteboard) });
          break;
        }
        case 'wb:update': {
          const itemId = String(payload.itemId ?? '');
          const patch = (payload.patch as Partial<WhiteboardItem> | undefined) ?? {};
          room.whiteboard = room.whiteboard.map((w) =>
            w.id === itemId ? stripUndefined({ ...w, ...patch, id: w.id }) : w,
          );
          tx.update(ref, { whiteboard: stripUndefined(room.whiteboard) });
          break;
        }
        case 'wb:delete': {
          const itemId = String(payload.itemId ?? '');
          room.whiteboard = room.whiteboard.filter((w) => w.id !== itemId);
          tx.update(ref, { whiteboard: stripUndefined(room.whiteboard) });
          break;
        }
        case 'wb:clear': {
          room.whiteboard = [];
          tx.update(ref, { whiteboard: [] });
          break;
        }
        case 'card:add': {
          const front = typeof payload.front === 'string' ? payload.front.trim().slice(0, 300) : '';
          const back = typeof payload.back === 'string' ? payload.back.trim().slice(0, 600) : '';
          if (!front || !back) return;
          const id =
            typeof payload.id === 'string' && payload.id.trim()
              ? payload.id.trim()
              : generateClientId('crd');
          if (room.flashcards.some((c) => c.id === id)) break;
          const card: StudyFlashcard = stripUndefined({
            id,
            front,
            back,
            hint:
              typeof payload.hint === 'string' && payload.hint.trim()
                ? payload.hint.trim().slice(0, 180)
                : undefined,
            tag:
              typeof payload.tag === 'string' && payload.tag.trim()
                ? payload.tag.trim().slice(0, 32)
                : undefined,
            authorUid: uid,
            authorUsername: actorUsername,
            createdAt: nowIso,
          });
          room.flashcards = [...room.flashcards, card].slice(-120);
          tx.update(ref, { flashcards: stripUndefined(room.flashcards) });
          break;
        }
        case 'card:delete': {
          const cardId = String(payload.cardId ?? '');
          room.flashcards = room.flashcards.filter((c) => c.id !== cardId);
          tx.update(ref, { flashcards: stripUndefined(room.flashcards) });
          break;
        }
        case 'poll:create': {
          const question =
            typeof payload.question === 'string' ? payload.question.trim().slice(0, 200) : '';
          const rawOptions = Array.isArray(payload.options) ? payload.options : [];
          const options = rawOptions
            .map((o) => (typeof o === 'string' ? o : (o as { text?: string })?.text ?? ''))
            .map((t) => t.trim().slice(0, 120))
            .filter(Boolean)
            .slice(0, 6)
            .map((text) => ({ text }));
          if (!question || options.length < 2) {
            actionError = 'Add a question and at least 2 options.';
            return;
          }
          const isQuiz = Boolean(payload.isQuiz);
          const correctIdx =
            isQuiz && typeof payload.correctOptionIndex === 'number'
              ? clamp(Math.floor(payload.correctOptionIndex), 0, options.length - 1)
              : null;
          const id =
            typeof payload.id === 'string' && payload.id.trim()
              ? payload.id.trim()
              : generateClientId('pol');
          if (room.polls.some((p) => p.id === id)) break;
          const poll: StoredStudyPoll = stripUndefined({
            id,
            question,
            options,
            isQuiz,
            correctOptionIndex: null,
            secretCorrectOptionIndex: correctIdx,
            votes: {},
            status: 'open',
            authorUid: uid,
            authorUsername: actorUsername,
            createdAt: nowIso,
          });
          room.polls = [poll, ...room.polls].slice(0, 40);
          tx.update(ref, { polls: stripUndefined(room.polls) });
          break;
        }
        case 'poll:vote': {
          const pollId = String(payload.pollId ?? '');
          const optionIndex = Number(payload.optionIndex);
          room.polls = room.polls.map((poll) => {
            if (poll.id !== pollId || poll.status !== 'open') return poll;
            if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= poll.options.length) {
              return poll;
            }
            return { ...poll, votes: { ...(poll.votes ?? {}), [uid]: optionIndex } };
          });
          tx.update(ref, { polls: stripUndefined(room.polls) });
          break;
        }
        case 'poll:close': {
          const pollId = String(payload.pollId ?? '');
          room.polls = room.polls.map((poll) => {
            if (poll.id !== pollId) return poll;
            if (poll.authorUid !== uid && !isStaff) return poll;
            return {
              ...poll,
              status: 'closed',
              correctOptionIndex: poll.secretCorrectOptionIndex ?? poll.correctOptionIndex ?? null,
              closedAt: nowIso,
            };
          });
          tx.update(ref, { polls: stripUndefined(room.polls) });
          break;
        }
        default:
          break;
      }

      outSnapshot = toSnapshot(room, uid);
    });

    if (actionError) {
      return { ok: false, error: actionError };
    }
    return { ok: true, snapshot: outSnapshot };
  } catch (err) {
    return {
      ok: false,
      error: formatFirestoreError(err, 'Action failed.'),
    };
  }
}

export async function leaveStudyRoomHttp(roomId: string): Promise<void> {
  try {
    const user = auth.currentUser;
    if (!user || !roomId) return;
    const ref = doc(db, 'studyRooms', roomId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const data = snap.data() as Record<string, unknown>;
    if (data.status !== 'live') return;
    const members = (data.members as Record<string, RoomMemberProfile> | undefined) ?? {};
    const me = members[user.uid];
    if (!me || !me.online) return;
    await updateDoc(ref, {
      [`members.${user.uid}.online`]: false,
    });
  } catch {
    // Best effort on unmount
  }
}

export async function downloadStudyRecapMarkdown(roomId: string, title: string): Promise<void> {
  requireUid();
  try {
    const snap = await getDoc(doc(db, 'studyRooms', roomId));
    if (!snap.exists()) throw new Error('Study group not found.');
    const room = hydrateStoredRoom(snap.id, snap.data() as Record<string, unknown>);
    const recap = room.recap ?? buildRecap(room, false, Date.now());
    const text = buildStudyRecapMarkdownClient(room.title, room.subject, room.goal, recap);
    triggerBlobDownload(text, `${slugify(title || room.title || roomId)}-recap.md`, 'text/markdown;charset=utf-8');
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not download Markdown recap.'));
  }
}

export function triggerBlobDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'study-group'
  );
}

export function buildStudyRecapMarkdownClient(
  title: string,
  subject: string,
  goal: string,
  recap: StudyRecap,
): string {
  const lines: string[] = [
    `# ${title} — Study Recap`,
    '',
    `**Subject:** ${subject}  `,
    ...(goal ? [`**Goal:** ${goal}  `] : []),
    `**Duration:** ${recap.actualDurationMinutes} min · **Peak students:** ${recap.peakParticipants} · **Focused Pomodoro:** ${recap.totalFocusedMinutes} min (${recap.completedPomodoroCycles} cycles)`,
    `**Tasks completed:** ${recap.tasksCompleted}/${recap.tasksTotal} · **Questions answered:** ${recap.questionsAnswered}/${recap.questionsAsked} · **Flashcards:** ${recap.flashcardsCount}`,
    '',
    ...(recap.participants.length > 0
      ? [`**Participants:** ${recap.participants.map((u) => `@${u}`).join(', ')}`, '']
      : []),
    '## Collaborative Notes',
    '',
    recap.notesMarkdown.trim() || '_No notes recorded during this session._',
    '',
  ];

  if (recap.tasks.length > 0) {
    lines.push('## Shared Task Checklist', '');
    for (const t of recap.tasks) {
      const box = t.completed ? 'x' : ' ';
      const assignee = t.assignee ? ` (@${t.assignee})` : '';
      lines.push(`- [${box}] ${t.text}${assignee}`);
    }
    lines.push('');
  }

  if (recap.pinnedMessages.length > 0) {
    lines.push('## Pinned Highlights', '');
    for (const m of recap.pinnedMessages) {
      lines.push(`- **@${m.authorUsername}:** ${m.text}`);
    }
    lines.push('');
  }

  if (recap.qaMessages.length > 0) {
    lines.push('## Q&A Log', '');
    for (const q of recap.qaMessages) {
      lines.push(`- [${q.isAnswered ? 'Answered' : 'Open'}] **@${q.authorUsername}:** ${q.text}`);
    }
    lines.push('');
  }

  if (recap.flashcards.length > 0) {
    lines.push('## Flashcards', '');
    for (const c of recap.flashcards) {
      lines.push(`- **Q:** ${c.front}  \n  **A:** ${c.back}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function getStudyWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/study-groups`;
}

export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}
