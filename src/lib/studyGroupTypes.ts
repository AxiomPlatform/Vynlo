export const MIN_STUDY_DURATION_MINUTES = 15;
export const MAX_STUDY_DURATION_MINUTES = 120; // Hard 2-hour cap for v1
export const MIN_ROOM_CAPACITY = 2;
export const MAX_ROOM_CAPACITY = 30;

export const STUDY_DURATION_PRESETS = [
  { label: '25m', minutes: 25 },
  { label: '45m', minutes: 45 },
  { label: '60m', minutes: 60 },
  { label: '90m', minutes: 90 },
  { label: '2h max', minutes: 120 },
] as const;

export const STUDY_SUBJECTS = [
  'Mathematics',
  'Science',
  'Technology',
  'Creativity',
  'Business',
  'Student Life',
  'Gaming',
  'Sports',
  'Other',
] as const;

export type StudySubject = (typeof STUDY_SUBJECTS)[number];

export type RoomVisibility = 'public' | 'private';
export type RoomLockMode = 'open' | 'host_approval';
export type RoomStatus = 'live' | 'archived';
export type RoomMemberRole = 'host' | 'cohost' | 'member';
export type FocusStatus = 'focusing' | 'open' | 'break' | 'help';
export type PomodoroPhase = 'focus' | 'short_break' | 'long_break';
export type PomodoroControlMode = 'host_only' | 'everyone';
export type StudyStage = 'notes' | 'tasks' | 'whiteboard' | 'flashcards' | 'polls';
export type StageControlMode = 'host_only' | 'everyone';

export const STUDY_STAGE_META: Record<
  StudyStage,
  { label: string; shortLabel: string }
> = {
  notes: { label: 'Shared Notes', shortLabel: 'Notes' },
  tasks: { label: 'Task Checklist', shortLabel: 'Tasks' },
  whiteboard: { label: 'Whiteboard', shortLabel: 'Board' },
  flashcards: { label: 'Flashcards', shortLabel: 'Cards' },
  polls: { label: 'Quizzes & Polls', shortLabel: 'Polls' },
};

export const FOCUS_STATUS_META: Record<
  FocusStatus,
  { label: string; shortLabel: string; toneClass: string }
> = {
  focusing: {
    label: 'Deep focusing',
    shortLabel: 'Focusing',
    toneClass: 'text-emerald-700 dark:text-emerald-400',
  },
  open: {
    label: 'Open to help',
    shortLabel: 'Open',
    toneClass: 'text-cobalt-700 dark:text-cobalt-400',
  },
  break: {
    label: 'Taking a break',
    shortLabel: 'Break',
    toneClass: 'text-amber-700 dark:text-amber-400',
  },
  help: {
    label: 'Need help',
    shortLabel: 'Stuck',
    toneClass: 'text-rose-600 dark:text-rose-400',
  },
};

export const POMODORO_PRESETS = [
  { id: 'classic', label: '25 / 5 Classic', focusMin: 25, shortMin: 5, longMin: 15 },
  { id: 'deep', label: '50 / 10 Deep Work', focusMin: 50, shortMin: 10, longMin: 20 },
  { id: 'sprint', label: '15 / 3 Sprint', focusMin: 15, shortMin: 3, longMin: 10 },
] as const;

export const NOTE_TEMPLATES: Record<string, { label: string; content: string }> = {
  blank: {
    label: 'Blank',
    content: '',
  },
  lecture: {
    label: 'Lecture Notes',
    content:
      '# Topic Title\n\n## Key Concepts\n- Concept 1:\n- Concept 2:\n\n## Formulas & Definitions\n- \n\n## Questions to Follow Up\n- [ ] ',
  },
  exam: {
    label: 'Exam Prep',
    content:
      '# Exam Revision Sheet\n\n## High-Priority Topics\n1. \n2. \n\n## Tricky Mistakes to Avoid\n- \n\n## Quick Memory Hooks\n- ',
  },
  problems: {
    label: 'Problem Set',
    content:
      '# Problem Solving Log\n\n## Problem 1\n- Given:\n- Approach:\n- Final Answer:\n\n## Problem 2\n- Given:\n- Approach:\n- Final Answer:',
  },
};

export type RoomMemberProfile = {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  avatarColor?: string;
  avatarPreset?: string;
  role: RoomMemberRole;
  focusStatus: FocusStatus;
  microGoal: string;
  online: boolean;
  joinedAt: string;
};

export type PendingKnock = {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  avatarColor?: string;
  avatarPreset?: string;
  note: string;
  requestedAt: string;
};

export type PomodoroState = {
  phase: PomodoroPhase;
  running: boolean;
  focusSeconds: number;
  shortBreakSeconds: number;
  longBreakSeconds: number;
  remainingSeconds: number; // Used when paused
  phaseEndsAt: number | null; // Epoch ms when running
  phaseStartedAt: number | null;
  completedFocusCycles: number;
  totalFocusedSeconds: number;
  controlMode: PomodoroControlMode;
};

export type StudyChatMessage = {
  id: string;
  authorUid: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl?: string;
  authorAvatarColor?: string;
  authorAvatarPreset?: string;
  text: string;
  replyToId?: string;
  isQuestion: boolean;
  isAnswered: boolean;
  isPinned: boolean;
  reactions: Record<string, string[]>; // emoji -> array of uids
  createdAt: string;
  deleted?: boolean;
};

export type StudyTaskItem = {
  id: string;
  text: string;
  completed: boolean;
  createdBy: string;
  completedBy?: string;
  assignee?: string;
  createdAt: string;
};

export type WhiteboardTool =
  | 'select'
  | 'hand'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'arrow'
  | 'line'
  | 'rect'
  | 'circle'
  | 'diamond'
  | 'sticky'
  | 'text';

export type WhiteboardBackground = 'dots' | 'grid' | 'blank';

export type WhiteboardItem = {
  id: string;
  kind:
    | 'pen'
    | 'highlighter'
    | 'arrow'
    | 'line'
    | 'rect'
    | 'circle'
    | 'diamond'
    | 'sticky'
    | 'text';
  authorUid: string;
  color: string;
  strokeWidth: number;
  points?: number[]; // For pen, highlighter, line, arrow
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  radius?: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  text?: string;
  fill?: string;
  createdAt: number;
};

export type RemoteCursor = {
  uid: string;
  username: string;
  color: string;
  x: number;
  y: number;
  updatedAt: number;
};

export type StudyFlashcard = {
  id: string;
  front: string;
  back: string;
  hint?: string;
  tag?: string;
  authorUid: string;
  authorUsername: string;
  createdAt: string;
};

export type StudyPollOption = {
  text: string;
};

export type StudyPoll = {
  id: string;
  question: string;
  options: StudyPollOption[];
  isQuiz: boolean;
  /** Sent to clients as null while open (unless author/host? Hidden for everyone until closed for fairness!) */
  correctOptionIndex: number | null;
  votes: Record<string, number>; // uid -> optionIndex
  status: 'open' | 'closed';
  authorUid: string;
  authorUsername: string;
  createdAt: string;
  closedAt?: string;
};

export type StudyRecap = {
  generatedAt: string;
  endedEarly: boolean;
  actualDurationMinutes: number;
  peakParticipants: number;
  totalFocusedMinutes: number;
  completedPomodoroCycles: number;
  tasksCompleted: number;
  tasksTotal: number;
  questionsAsked: number;
  questionsAnswered: number;
  pinnedCount: number;
  flashcardsCount: number;
  pollsCount: number;
  whiteboardItemsCount: number;
  participants: string[]; // @usernames
  notesMarkdown: string;
  tasks: StudyTaskItem[];
  pinnedMessages: StudyChatMessage[];
  qaMessages: StudyChatMessage[];
  flashcards: StudyFlashcard[];
  polls: StudyPoll[];
};

/** Compact summary shown in the lobby & dashboard right rail */
export type StudyRoomSummary = {
  id: string;
  title: string;
  subject: StudySubject;
  goal: string;
  tags: string[];
  visibility: RoomVisibility;
  lockMode: RoomLockMode;
  status: RoomStatus;
  hostUid: string;
  hostUsername: string;
  hostDisplayName: string;
  capacity: number;
  onlineCount: number;
  memberCount: number;
  durationMinutes: number;
  createdAt: string;
  expiresAt: string;
  archivedAt?: string;
  pomodoroPhase: PomodoroPhase;
  pomodoroRunning: boolean;
  isMember: boolean;
  isHost: boolean;
  inviteCode?: string; // Only included for host/members
  recapStats?: {
    totalFocusedMinutes: number;
    tasksCompleted: number;
    tasksTotal: number;
    flashcardsCount: number;
  };
};

/** Full room state sent on WebSocket room:init or archived recap fetch */
export type StudyRoomSnapshot = {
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
  cohostUids: string[];
  inviteCode: string;
  capacity: number;
  durationMinutes: number;
  createdAt: string;
  expiresAt: string;
  archivedAt?: string;
  warningSent: boolean;
  peakParticipants: number;
  serverNow: number;
  members: RoomMemberProfile[];
  pendingKnocks: PendingKnock[]; // Only populated for host/cohost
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
  polls: StudyPoll[];
  recap?: StudyRecap;
};

export type CreateStudyRoomInput = {
  title: string;
  subject: StudySubject;
  goal?: string;
  tags?: string[];
  durationMinutes: number;
  visibility: RoomVisibility;
  lockMode: RoomLockMode;
  capacity: number;
  pomodoroPreset?: 'classic' | 'deep' | 'sprint';
  pomodoroControlMode?: PomodoroControlMode;
  hostUsername: string;
  hostDisplayName: string;
  hostAvatarUrl?: string;
  hostAvatarColor?: string;
  hostAvatarPreset?: string;
};
