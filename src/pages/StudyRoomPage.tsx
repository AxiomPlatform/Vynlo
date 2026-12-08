import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  CheckSquare,
  ChevronDown,
  Copy,
  Eye,
  FileText,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  NotebookPen,
  PenTool,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Target,
  Timer,
  Unlock,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { StudentAvatar } from '../components/StudentAvatar';
import { AmbientMixerPopover } from '../components/study/AmbientMixerPopover';
import {
  DeskPersonalizePopover,
  loadStudyDeskPrefs,
  saveStudyDeskPrefs,
  type StudyDeskPrefs,
} from '../components/study/DeskPersonalizePopover';
import { PomodoroPopover } from '../components/study/PomodoroPopover';
import { StudyFlashcardsPollsPanel } from '../components/study/StudyFlashcardsPollsPanel';
import { StudyNotesTasksPanel } from '../components/study/StudyNotesTasksPanel';
import { StudyRecapView } from '../components/study/StudyRecapView';
import { StudySidePanel, type SidePanelTab } from '../components/study/StudySidePanel';
import { StudyWhiteboardPanel } from '../components/study/StudyWhiteboardPanel';
import type { AvatarColorId, AvatarPresetId } from '../lib/validation';
import { useAuth } from '../contexts/AuthContext';
import { AmbientAudioEngine, type AmbientChannelId } from '../lib/ambientAudio';
import {
  endStudyRoomEarly,
  fetchStudyRoomAccess,
  fetchStudyRoomSnapshotHttp,
  formatCountdown,
  getStudyWebSocketUrl,
  joinStudyRoomHttp,
  leaveStudyRoomHttp,
  sendStudyRoomActionHttp,
} from '../lib/studyGroupApi';
import {
  FOCUS_STATUS_META,
  STUDY_STAGE_META,
  type FocusStatus,
  type PendingKnock,
  type PomodoroState,
  type RemoteCursor,
  type RoomLockMode,
  type RoomMemberProfile,
  type StageControlMode,
  type StudyChatMessage,
  type StudyFlashcard,
  type StudyPoll,
  type StudyRecap,
  type StudyRoomSnapshot,
  type StudyRoomSummary,
  type StudyStage,
  type StudyTaskItem,
  type WhiteboardItem,
} from '../lib/studyGroupTypes';

type RoomGateState =
  | { kind: 'loading' }
  | { kind: 'error'; title: string; message: string }
  | { kind: 'code_required'; summary: StudyRoomSummary; error?: string }
  | { kind: 'knock_prompt'; summary: StudyRoomSummary; error?: string }
  | { kind: 'knock_waiting'; summary: StudyRoomSummary }
  | { kind: 'ready' };

type MobileViewTab = 'stage' | 'chat' | 'people';

const STAGE_OPTIONS: {
  id: StudyStage;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'notes', hint: 'Write markdown notes together', icon: FileText },
  { id: 'tasks', hint: 'Track shared checklist goals', icon: CheckSquare },
  { id: 'whiteboard', hint: 'Draw diagrams with live cursors', icon: PenTool },
  { id: 'flashcards', hint: 'Review shared study deck', icon: Layers },
  { id: 'polls', hint: 'Run quick polls & quiz checks', icon: BarChart3 },
];

function makeClientId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function StudyRoomPage() {
  const { roomId = '' } = useParams<{ roomId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();

  const initialCode = (searchParams.get('code') ?? '').trim().toUpperCase();
  const [inviteCode, setInviteCode] = useState(initialCode);
  const [codeInput, setCodeInput] = useState(initialCode);
  const [knockNote, setKnockNote] = useState('');

  const [gate, setGate] = useState<RoomGateState>({ kind: 'loading' });
  const [snapshot, setSnapshot] = useState<StudyRoomSnapshot | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);

  const [mobileTab, setMobileTab] = useState<MobileViewTab>('stage');
  const [sideTab, setSideTab] = useState<SidePanelTab>('chat');
  const [sideOpen, setSideOpen] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatPreviews, setChatPreviews] = useState<StudyChatMessage[]>([]);
  const [activePopover, setActivePopover] = useState<
    'stage' | 'pomodoro' | 'audio' | 'desk' | 'host' | null
  >(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // User-local Study Room desk personalization (surface, font, sidebar size, scratchpad, focus mode)
  const [deskPrefs, setDeskPrefs] = useState<StudyDeskPrefs>(() => loadStudyDeskPrefs());
  const updateDeskPrefs = useCallback((patch: Partial<StudyDeskPrefs>) => {
    setDeskPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveStudyDeskPrefs(next);
      return next;
    });
  }, []);

  const scratchKey = `vynlo-study-scratch-${roomId}`;
  const [scratchText, setScratchText] = useState<string>(() => {
    if (typeof window === 'undefined' || !roomId) return '';
    try {
      return window.localStorage.getItem(`vynlo-study-scratch-${roomId}`) ?? '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    if (!roomId) return;
    try {
      window.localStorage.setItem(scratchKey, scratchText);
    } catch {
      // Ignore storage quota errors
    }
  }, [roomId, scratchKey, scratchText]);

  const sideOpenRef = useRef(sideOpen);
  const mobileTabRef = useRef(mobileTab);
  const sideTabRef = useRef(sideTab);
  const currentUsernameRef = useRef('');
  sideOpenRef.current = sideOpen;
  mobileTabRef.current = mobileTab;
  sideTabRef.current = sideTab;
  currentUsernameRef.current = profile?.username || user?.email?.split('@')[0] || '';

  const [remoteCursors, setRemoteCursors] = useState<RemoteCursor[]>([]);
  const [typingMap, setTypingMap] = useState<Record<string, { username: string; at: number }>>({});

  // Tick clock synchronized with server offset
  const clockOffsetRef = useRef(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Web Audio ambient mixer state
  const audioRef = useRef<AmbientAudioEngine | null>(null);
  const [volumes, setVolumes] = useState<Record<AmbientChannelId, number>>({
    rain: 0,
    brown: 0,
    ocean: 0,
    wind: 0,
    library: 0,
  });
  const [audioMuted, setAudioMuted] = useState(false);
  const [chimeEnabled, setChimeEnabled] = useState(true);
  const chimeEnabledRef = useRef(true);
  chimeEnabledRef.current = chimeEnabled;

  // WebSocket + HTTP fallback refs
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const httpFallbackRef = useRef(false);
  const httpPollTimerRef = useRef<number | null>(null);
  const httpInviteCodeRef = useRef<string | undefined>(undefined);
  const unmountedRef = useRef(false);
  const connectModeRef = useRef<'join' | 'knock' | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const pushChatPreview = useCallback((message: StudyChatMessage) => {
    setChatPreviews((prev) => {
      if (prev.some((m) => m.id === message.id)) return prev;
      return [...prev.slice(-1), message];
    });
    window.setTimeout(() => {
      setChatPreviews((prev) => prev.filter((m) => m.id !== message.id));
    }, 6000);
  }, []);

  const openChatNow = useCallback(() => {
    setSideTab('chat');
    setSideOpen(true);
    setMobileTab('chat');
    setUnreadCount(0);
    setChatPreviews([]);
  }, []);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new AmbientAudioEngine();
    }
    return audioRef.current;
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
      if (httpPollTimerRef.current !== null) window.clearInterval(httpPollTimerRef.current);
      if (httpFallbackRef.current && roomId) {
        httpFallbackRef.current = false;
        void leaveStudyRoomHttp(roomId);
      }
      if (wsRef.current) {
        try {
          wsRef.current.close(1000, 'Left room');
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.dispose();
        audioRef.current = null;
      }
    };
  }, [roomId]);

  // 1-second timer tick + stale cursor/typing cleanup
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now + clockOffsetRef.current);
      setRemoteCursors((prev) => {
        const next = prev.filter((c) => now - c.updatedAt < 4000);
        return next.length === prev.length ? prev : next;
      });
      setTypingMap((prev) => {
        const entries = Object.entries(prev).filter(([, v]) => now - v.at < 3500);
        return entries.length === Object.keys(prev).length ? prev : Object.fromEntries(entries);
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const sendWs = useCallback(
    (payload: Record<string, unknown>) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
        return;
      }
      if (!httpFallbackRef.current || !roomId) return;
      const type = typeof payload.type === 'string' ? payload.type : '';
      if (type === 'chat:typing' || type === 'wb:cursor' || type === 'ping') return;
      void sendStudyRoomActionHttp(roomId, payload).then((res) => {
        if (unmountedRef.current) return;
        if (res.ok && res.snapshot) {
          if (typeof res.snapshot.serverNow === 'number') {
            clockOffsetRef.current = res.snapshot.serverNow - Date.now();
            setNowMs(res.snapshot.serverNow);
          }
          setSnapshot(res.snapshot);
        } else if (!res.ok && res.error) {
          showToast(res.error);
        }
      });
    },
    [roomId, showToast],
  );

  const buildClientProfile = useCallback(() => {
    return {
      username: profile?.username || user?.email?.split('@')[0] || 'student',
      displayName: profile?.displayName || user?.displayName || profile?.username || 'Student',
      avatarUrl: profile?.avatarUrl || undefined,
      avatarColor: profile?.avatarColor || 'cobalt',
      avatarPreset: profile?.avatarPreset || 'initials',
    };
  }, [profile, user]);

  const handleServerEvent = useCallback(
    (msg: Record<string, unknown>) => {
      const type = typeof msg.type === 'string' ? msg.type : '';
      switch (type) {
        case 'room:init': {
          const snap = msg.snapshot as StudyRoomSnapshot;
          if (!snap) return;
          if (typeof snap.serverNow === 'number') {
            clockOffsetRef.current = snap.serverNow - Date.now();
            setNowMs(snap.serverNow);
          }
          setSnapshot(snap);
          setGate({ kind: 'ready' });
          setReconnecting(false);
          if (snap.warningSent && snap.status === 'live') {
            setWarningMessage(
              'Less than 5 minutes remaining before this study group auto-archives into a read-only recap.',
            );
          }
          break;
        }
        case 'knock:waiting': {
          setGate((prev) =>
            prev.kind === 'knock_prompt' || prev.kind === 'knock_waiting'
              ? { kind: 'knock_waiting', summary: prev.summary }
              : prev,
          );
          break;
        }
        case 'knock:declined': {
          connectModeRef.current = null;
          setGate({
            kind: 'error',
            title: 'Join request declined',
            message:
              typeof msg.reason === 'string'
                ? msg.reason
                : 'The host declined your request to join this study group.',
          });
          break;
        }
        case 'knock:received': {
          const knock = msg.knock as PendingKnock;
          if (!knock) return;
          setSnapshot((prev) => {
            if (!prev) return prev;
            const filtered = prev.pendingKnocks.filter((k) => k.uid !== knock.uid);
            return { ...prev, pendingKnocks: [...filtered, knock] };
          });
          showToast(`@${knock.username} knocked to join — open People tab to approve.`);
          break;
        }
        case 'knock:resolved': {
          const targetUid = String(msg.targetUid ?? '');
          setSnapshot((prev) =>
            prev
              ? { ...prev, pendingKnocks: prev.pendingKnocks.filter((k) => k.uid !== targetUid) }
              : prev,
          );
          break;
        }
        case 'member:updated': {
          const member = msg.member as RoomMemberProfile;
          if (!member) return;
          setSnapshot((prev) => {
            if (!prev) return prev;
            const exists = prev.members.some((m) => m.uid === member.uid);
            const members = exists
              ? prev.members.map((m) => (m.uid === member.uid ? member : m))
              : [...prev.members, member];
            return {
              ...prev,
              members,
              peakParticipants:
                typeof msg.peakParticipants === 'number'
                  ? msg.peakParticipants
                  : prev.peakParticipants,
              cohostUids: Array.isArray(msg.cohostUids)
                ? (msg.cohostUids as string[])
                : prev.cohostUids,
            };
          });
          break;
        }
        case 'stage:updated': {
          const nextStage = msg.activeStage as StudyStage;
          if (!nextStage || !(nextStage in STUDY_STAGE_META)) return;
          const by = typeof msg.stageChangedBy === 'string' ? msg.stageChangedBy : undefined;
          setSnapshot((prev) =>
            prev ? { ...prev, activeStage: nextStage, stageChangedBy: by } : prev,
          );
          if (by && by !== currentUsernameRef.current) {
            showToast(`@${by} switched the room to ${STUDY_STAGE_META[nextStage].label}`);
          }
          break;
        }
        case 'stage:control_updated': {
          const mode = msg.stageControlMode as StageControlMode;
          if (mode !== 'host_only' && mode !== 'everyone') return;
          setSnapshot((prev) => (prev ? { ...prev, stageControlMode: mode } : prev));
          showToast(
            mode === 'everyone'
              ? 'Everyone can now switch the shared activity.'
              : 'Host now leads the shared activity.',
          );
          break;
        }
        case 'chat:typing': {
          const uid = String(msg.uid ?? '');
          const username = String(msg.username ?? '');
          const typing = msg.typing === true;
          if (!uid || uid === user?.uid) return;
          setTypingMap((prev) => {
            const next = { ...prev };
            if (typing) next[uid] = { username, at: Date.now() };
            else delete next[uid];
            return next;
          });
          break;
        }
        case 'chat:created': {
          const created = msg.message as StudyChatMessage;
          if (!created) return;
          setSnapshot((prev) => {
            if (!prev) return prev;
            if (prev.messages.some((m) => m.id === created.id)) return prev;
            return { ...prev, messages: [...prev.messages, created] };
          });
          if (created.authorUid !== user?.uid) {
            const isSmallScreen = typeof window !== 'undefined' && window.innerWidth < 768;
            const chatHidden = isSmallScreen
              ? mobileTabRef.current !== 'chat'
              : !sideOpenRef.current || sideTabRef.current === 'people';
            if (chatHidden) {
              setUnreadCount((c) => Math.min(99, c + 1));
              pushChatPreview(created);
            }
          }
          break;
        }
        case 'chat:updated': {
          const updated = msg.message as StudyChatMessage;
          if (!updated) return;
          setSnapshot((prev) =>
            prev
              ? {
                  ...prev,
                  messages: prev.messages.map((m) => (m.id === updated.id ? updated : m)),
                }
              : prev,
          );
          break;
        }
        case 'timer:state': {
          const pomodoro = msg.pomodoro as PomodoroState;
          if (!pomodoro) return;
          if (typeof msg.serverNow === 'number') {
            clockOffsetRef.current = msg.serverNow - Date.now();
            setNowMs(msg.serverNow);
          }
          setSnapshot((prev) => (prev ? { ...prev, pomodoro } : prev));
          if (msg.phaseCompleted === true && chimeEnabledRef.current) {
            ensureAudio().playPomodoroChime(pomodoro.phase);
            showToast(
              pomodoro.phase === 'focus'
                ? 'Break finished — back to focus!'
                : 'Focus cycle complete — time for a break.',
            );
          }
          break;
        }
        case 'notes:updated': {
          const notes = msg.notes as StudyRoomSnapshot['notes'];
          if (!notes) return;
          setSnapshot((prev) => (prev ? { ...prev, notes } : prev));
          break;
        }
        case 'notes:ack': {
          const revision = Number(msg.revision);
          if (Number.isFinite(revision)) {
            setSnapshot((prev) =>
              prev ? { ...prev, notes: { ...prev.notes, revision } } : prev,
            );
          }
          break;
        }
        case 'task:created': {
          const task = msg.task as StudyTaskItem;
          if (!task) return;
          setSnapshot((prev) => {
            if (!prev || prev.tasks.some((t) => t.id === task.id)) return prev;
            return { ...prev, tasks: [...prev.tasks, task] };
          });
          break;
        }
        case 'task:updated': {
          const task = msg.task as StudyTaskItem;
          if (!task) return;
          setSnapshot((prev) =>
            prev ? { ...prev, tasks: prev.tasks.map((t) => (t.id === task.id ? task : t)) } : prev,
          );
          break;
        }
        case 'task:deleted': {
          const taskId = String(msg.taskId ?? '');
          setSnapshot((prev) =>
            prev ? { ...prev, tasks: prev.tasks.filter((t) => t.id !== taskId) } : prev,
          );
          break;
        }
        case 'task:cleared': {
          const ids = new Set(Array.isArray(msg.taskIds) ? (msg.taskIds as string[]) : []);
          setSnapshot((prev) =>
            prev ? { ...prev, tasks: prev.tasks.filter((t) => !ids.has(t.id)) } : prev,
          );
          break;
        }
        case 'wb:added': {
          const item = msg.item as WhiteboardItem;
          if (!item) return;
          setSnapshot((prev) => {
            if (!prev || prev.whiteboard.some((w) => w.id === item.id)) return prev;
            return { ...prev, whiteboard: [...prev.whiteboard, item] };
          });
          break;
        }
        case 'wb:updated': {
          const item = msg.item as WhiteboardItem;
          if (!item) return;
          setSnapshot((prev) =>
            prev
              ? { ...prev, whiteboard: prev.whiteboard.map((w) => (w.id === item.id ? item : w)) }
              : prev,
          );
          break;
        }
        case 'wb:deleted': {
          const itemId = String(msg.itemId ?? '');
          setSnapshot((prev) =>
            prev ? { ...prev, whiteboard: prev.whiteboard.filter((w) => w.id !== itemId) } : prev,
          );
          break;
        }
        case 'wb:cleared': {
          setSnapshot((prev) => (prev ? { ...prev, whiteboard: [] } : prev));
          if (typeof msg.by === 'string') {
            showToast(`Whiteboard cleared by @${msg.by}.`);
          }
          break;
        }
        case 'wb:cursor': {
          const uid = String(msg.uid ?? '');
          if (!uid || uid === user?.uid) return;
          const cursor: RemoteCursor = {
            uid,
            username: String(msg.username ?? 'student'),
            color: String(msg.color ?? '#2563EB'),
            x: Number(msg.x ?? 0),
            y: Number(msg.y ?? 0),
            updatedAt: Date.now(),
          };
          setRemoteCursors((prev) => {
            const exists = prev.some((c) => c.uid === uid);
            return exists ? prev.map((c) => (c.uid === uid ? cursor : c)) : [...prev, cursor];
          });
          break;
        }
        case 'card:created': {
          const card = msg.card as StudyFlashcard;
          if (!card) return;
          setSnapshot((prev) => {
            if (!prev || prev.flashcards.some((c) => c.id === card.id)) return prev;
            return { ...prev, flashcards: [...prev.flashcards, card] };
          });
          break;
        }
        case 'card:deleted': {
          const cardId = String(msg.cardId ?? '');
          setSnapshot((prev) =>
            prev ? { ...prev, flashcards: prev.flashcards.filter((c) => c.id !== cardId) } : prev,
          );
          break;
        }
        case 'poll:created': {
          const poll = msg.poll as StudyPoll;
          if (!poll) return;
          setSnapshot((prev) => {
            if (!prev || prev.polls.some((p) => p.id === poll.id)) return prev;
            return { ...prev, polls: [poll, ...prev.polls] };
          });
          break;
        }
        case 'poll:updated': {
          const poll = msg.poll as StudyPoll;
          if (!poll) return;
          setSnapshot((prev) =>
            prev ? { ...prev, polls: prev.polls.map((p) => (p.id === poll.id ? poll : p)) } : prev,
          );
          break;
        }
        case 'room:lock_updated': {
          const lockMode = msg.lockMode as RoomLockMode;
          setSnapshot((prev) => (prev ? { ...prev, lockMode } : prev));
          showToast(
            lockMode === 'host_approval'
              ? 'Room locked — new students will wait for host approval.'
              : 'Room unlocked — open for direct join.',
          );
          break;
        }
        case 'room:code_updated': {
          const nextCode = String(msg.inviteCode ?? '');
          setSnapshot((prev) => (prev ? { ...prev, inviteCode: nextCode } : prev));
          setInviteCode(nextCode);
          showToast(`Invite code regenerated: ${nextCode}`);
          break;
        }
        case 'room:warning': {
          setWarningMessage(
            typeof msg.message === 'string'
              ? msg.message
              : '5 minutes remaining before this study group auto-archives.',
          );
          break;
        }
        case 'room:archived': {
          connectModeRef.current = null;
          const recap = msg.recap as StudyRecap | undefined;
          const archivedAt =
            typeof msg.archivedAt === 'string' ? msg.archivedAt : new Date().toISOString();
          setSnapshot((prev) =>
            prev ? { ...prev, status: 'archived', archivedAt, recap: recap ?? prev.recap } : prev,
          );
          break;
        }
        case 'room:kicked': {
          connectModeRef.current = null;
          setSnapshot(null);
          setGate({
            kind: 'error',
            title: 'Removed from study group',
            message:
              typeof msg.reason === 'string'
                ? msg.reason
                : 'You were removed from this room by the host.',
          });
          break;
        }
        case 'error': {
          if (typeof msg.error === 'string') {
            showToast(msg.error);
          }
          break;
        }
        default:
          break;
      }
    },
    [ensureAudio, pushChatPreview, showToast, user?.uid],
  );

  const startHttpFallback = useCallback(
    async (mode: 'join' | 'knock', code?: string, note?: string) => {
      if (!user || !roomId || unmountedRef.current) return;
      httpFallbackRef.current = true;
      httpInviteCodeRef.current = code;

      if (httpPollTimerRef.current !== null) {
        window.clearInterval(httpPollTimerRef.current);
        httpPollTimerRef.current = null;
      }

      try {
        const res = await joinStudyRoomHttp(roomId, {
          mode,
          inviteCode: code || undefined,
          note: note || undefined,
          profile: buildClientProfile(),
        });
        if (unmountedRef.current) return;

        if (res.type === 'error') {
          httpFallbackRef.current = false;
          setWsConnected(false);
          setReconnecting(false);
          setGate({
            kind: 'error',
            title: res.code === 'ROOM_FULL' ? 'Study group is full' : 'Cannot join room',
            message: res.error,
          });
          return;
        }

        setWsConnected(true);
        setReconnecting(false);
        handleServerEvent(res as unknown as Record<string, unknown>);

        httpPollTimerRef.current = window.setInterval(() => {
          if (unmountedRef.current || !httpFallbackRef.current) return;
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
          void fetchStudyRoomSnapshotHttp(roomId, httpInviteCodeRef.current).then((pollRes) => {
            if (unmountedRef.current || !httpFallbackRef.current) return;
            if (pollRes.type === 'room:init') {
              const snap = pollRes.snapshot;
              if (typeof snap.serverNow === 'number') {
                clockOffsetRef.current = snap.serverNow - Date.now();
                setNowMs(snap.serverNow);
              }
              setSnapshot(snap);
              setGate({ kind: 'ready' });
              setWsConnected(true);
              setReconnecting(false);
              if (snap.status === 'archived' && httpPollTimerRef.current !== null) {
                window.clearInterval(httpPollTimerRef.current);
                httpPollTimerRef.current = null;
              }
            } else if (pollRes.type === 'room:kicked' || pollRes.type === 'knock:declined') {
              httpFallbackRef.current = false;
              if (httpPollTimerRef.current !== null) {
                window.clearInterval(httpPollTimerRef.current);
                httpPollTimerRef.current = null;
              }
              handleServerEvent(pollRes as unknown as Record<string, unknown>);
            }
          });
        }, 3000);
      } catch (err) {
        if (unmountedRef.current) return;
        httpFallbackRef.current = false;
        setWsConnected(false);
        setGate({
          kind: 'error',
          title: 'Connection error',
          message: err instanceof Error ? err.message : 'Could not join this study group.',
        });
      }
    },
    [buildClientProfile, handleServerEvent, roomId, user],
  );

  const openWebSocket = useCallback(
    async (mode: 'join' | 'knock', code?: string, note?: string) => {
      if (!user || !roomId || unmountedRef.current) return;
      connectModeRef.current = mode;

      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (httpPollTimerRef.current !== null) {
        window.clearInterval(httpPollTimerRef.current);
        httpPollTimerRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.close(1000, 'Reconnecting');
        } catch {
          // ignore
        }
        wsRef.current = null;
      }

      if (httpFallbackRef.current) {
        await startHttpFallback(mode, code, note);
        return;
      }

      let idToken: string;
      try {
        idToken = await user.getIdToken();
      } catch {
        setGate({
          kind: 'error',
          title: 'Sign-in error',
          message: 'Could not refresh your sign-in token. Please reload.',
        });
        return;
      }

      if (unmountedRef.current) return;

      let openedOnce = false;
      let ws: WebSocket;
      try {
        ws = new WebSocket(getStudyWebSocketUrl());
      } catch {
        void startHttpFallback(mode, code, note);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        openedOnce = true;
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: mode === 'knock' ? 'auth:knock' : 'auth:join',
            idToken,
            roomId,
            inviteCode: code || undefined,
            note: note || undefined,
            profile: buildClientProfile(),
          }),
        );
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as Record<string, unknown>;
          handleServerEvent(parsed);
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = (evt) => {
        if (unmountedRef.current) return;
        // If WebSocket handshake itself never opened (e.g. serverless hosts like Vercel),
        // seamlessly fall back to HTTP room sync instead of looping forever.
        if (!openedOnce && evt.code !== 1000) {
          wsRef.current = null;
          void startHttpFallback(mode, code, note);
          return;
        }
        setWsConnected(false);
        // Do not auto-reconnect on intentional close or explicit rejection codes (4001–4004)
        if (evt.code === 1000 || (evt.code >= 4001 && evt.code <= 4004)) {
          return;
        }
        if (connectModeRef.current === 'join') {
          setReconnecting(true);
          reconnectTimerRef.current = window.setTimeout(() => {
            void openWebSocket('join', code);
          }, 2200);
        }
      };
    },
    [buildClientProfile, handleServerEvent, roomId, startHttpFallback, user],
  );

  // Initial access check
  const checkAccess = useCallback(
    async (codeToTry?: string) => {
      if (!user || !roomId) return;
      setGate({ kind: 'loading' });
      try {
        const res = await fetchStudyRoomAccess(roomId, codeToTry);
        if (unmountedRef.current) return;

        if (res.access === 'archived') {
          setSnapshot(res.snapshot);
          setGate({ kind: 'ready' });
          return;
        }
        if (res.access === 'ok') {
          void openWebSocket('join', codeToTry);
          return;
        }
        if (res.access === 'CODE_REQUIRED') {
          setGate({ kind: 'code_required', summary: res.summary, error: res.error });
          return;
        }
        if (res.access === 'KNOCK_REQUIRED') {
          setGate({ kind: 'knock_prompt', summary: res.summary, error: res.error });
          return;
        }
        setGate({
          kind: 'error',
          title: res.access === 'ROOM_FULL' ? 'Study group is full' : 'Cannot join room',
          message: res.error || 'You do not have access to this study group.',
        });
      } catch (err) {
        if (unmountedRef.current) return;
        setGate({
          kind: 'error',
          title: 'Study group unavailable',
          message: err instanceof Error ? err.message : 'Could not load study group.',
        });
      }
    },
    [openWebSocket, roomId, user],
  );

  useEffect(() => {
    void checkAccess(inviteCode || undefined);
  }, [checkAccess, inviteCode]);

  // Derived timers
  const roomRemainingSeconds = useMemo(() => {
    if (!snapshot || snapshot.status === 'archived') return 0;
    const expiresMs = new Date(snapshot.expiresAt).getTime();
    return Math.max(0, Math.floor((expiresMs - nowMs) / 1000));
  }, [snapshot, nowMs]);

  const pomodoroDisplaySeconds = useMemo(() => {
    if (!snapshot) return 0;
    const p = snapshot.pomodoro;
    if (!p.running || !p.phaseEndsAt) return p.remainingSeconds;
    return Math.max(0, Math.ceil((p.phaseEndsAt - nowMs) / 1000));
  }, [snapshot, nowMs]);

  const currentUid = user?.uid ?? '';
  const isHost = Boolean(snapshot && snapshot.hostUid === currentUid);
  const isStaff = Boolean(
    snapshot && (snapshot.hostUid === currentUid || snapshot.cohostUids.includes(currentUid)),
  );
  const canControlPomodoro = Boolean(
    snapshot && (snapshot.pomodoro.controlMode === 'everyone' || isStaff),
  );
  const activeAudioCount = Object.values(volumes).filter((v) => v > 0.01).length;
  const typingUsers = Object.values(typingMap).map((v) => v.username);

  const handleCopyInvite = async () => {
    if (!snapshot) return;
    const url = `${window.location.origin}/study/${snapshot.id}${
      snapshot.visibility === 'private' && snapshot.inviteCode
        ? `?code=${encodeURIComponent(snapshot.inviteCode)}`
        : ''
    }`;
    const text = snapshot.inviteCode
      ? `${url} (Code: ${snapshot.inviteCode})`
      : url;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvite(true);
      showToast('Invite link and code copied.');
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      showToast('Could not copy invite link.');
    }
  };

  const handleEndEarly = async () => {
    if (!snapshot || !isHost) return;
    setConfirmEnd(false);
    setActivePopover(null);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      sendWs({ type: 'host:end_room' });
      return;
    }
    try {
      const res = await endStudyRoomEarly(snapshot.id);
      if (res.recap) {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                status: 'archived',
                archivedAt: new Date().toISOString(),
                recap: res.recap ?? prev.recap,
              }
            : prev,
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not end study group.');
    }
  };

  // Archived read-only recap view
  if (snapshot && snapshot.status === 'archived') {
    return <StudyRecapView snapshot={snapshot} />;
  }

  // Gate screens (loading, error, invite code, knock waiting room)
  if (!snapshot || gate.kind !== 'ready') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12 dark:bg-[#090E1A]">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
          {gate.kind === 'loading' && (
            <div className="flex flex-col items-center py-8 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-cobalt-600" />
              <p className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
                Connecting to study room…
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Verifying access and syncing live workspace
              </p>
            </div>
          )}

          {gate.kind === 'error' && (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {gate.title}
                </h1>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{gate.message}</p>
              </div>
              <Link
                to="/app"
                state={{ section: 'study-groups' }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cobalt-700"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Study Groups</span>
              </Link>
            </div>
          )}

          {gate.kind === 'code_required' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-cobalt-600 dark:text-cobalt-400">
                <KeyRound className="h-5 w-5" />
                <span className="text-xs font-semibold">Private Study Group</span>
              </div>
              <div>
                <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {gate.summary.title}
                </h1>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {gate.summary.subject} · Hosted by @{gate.summary.hostUsername}
                </p>
              </div>
              {gate.error && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {gate.error}
                </p>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = codeInput.trim().toUpperCase();
                  if (!clean) return;
                  setSearchParams({ code: clean }, { replace: true });
                  setInviteCode(clean);
                }}
                className="space-y-3"
              >
                <div>
                  <label
                    htmlFor="room-invite-code"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    Enter 6-character invite code
                  </label>
                  <input
                    id="room-invite-code"
                    type="text"
                    required
                    maxLength={8}
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="ABC123"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm tracking-widest text-slate-900 uppercase focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Link
                    to="/app"
                    state={{ section: 'study-groups' }}
                    className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    Cancel
                  </Link>
                  <button
                    type="submit"
                    className="rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cobalt-700"
                  >
                    Join room
                  </button>
                </div>
              </form>
            </div>
          )}

          {gate.kind === 'knock_prompt' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                <Lock className="h-5 w-5" />
                <span className="text-xs font-semibold">Host Approval Required</span>
              </div>
              <div>
                <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {gate.summary.title}
                </h1>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {gate.summary.subject} · Hosted by @{gate.summary.hostUsername} ·{' '}
                  {gate.summary.onlineCount}/{gate.summary.capacity} in room
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setGate({ kind: 'knock_waiting', summary: gate.summary });
                  void openWebSocket('knock', inviteCode || undefined, knockNote.trim());
                }}
                className="space-y-3"
              >
                <div>
                  <label
                    htmlFor="knock-note"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    Short note for the host (optional)
                  </label>
                  <input
                    id="knock-note"
                    type="text"
                    maxLength={120}
                    value={knockNote}
                    onChange={(e) => setKnockNote(e.target.value)}
                    placeholder="Working on the same calculus sheet!"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Link
                    to="/app"
                    state={{ section: 'study-groups' }}
                    className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    Back
                  </Link>
                  <button
                    type="submit"
                    className="rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cobalt-700"
                  >
                    Knock to join
                  </button>
                </div>
              </form>
            </div>
          )}

          {gate.kind === 'knock_waiting' && (
            <div className="space-y-4 py-4 text-center">
              <Loader2 className="mx-auto h-7 w-7 animate-spin text-amber-500" />
              <div>
                <h1 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Waiting for host approval
                </h1>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  @{gate.summary.hostUsername} has been notified. You&apos;ll enter{' '}
                  <strong>{gate.summary.title}</strong> automatically once approved.
                </p>
              </div>
              <Link
                to="/app"
                state={{ section: 'study-groups' }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Leave waiting room
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  const isUnderFiveMin = roomRemainingSeconds > 0 && roomRemainingSeconds <= 300;
  const onlineCount = snapshot.members.filter((m) => m.online).length;
  const activeStage: StudyStage =
    snapshot.activeStage && snapshot.activeStage in STUDY_STAGE_META
      ? snapshot.activeStage
      : 'notes';
  const stageControlMode: StageControlMode = snapshot.stageControlMode ?? 'host_only';
  const canSwitchStage = isStaff || stageControlMode === 'everyone';

  const completedTasksCount = snapshot.tasks.filter((t) => t.completed).length;
  const openPollsCount = snapshot.polls.filter((p) => !p.closedAt).length;

  const getStageCountLabel = (stage: StudyStage): string | null => {
    switch (stage) {
      case 'tasks':
        return snapshot.tasks.length > 0
          ? `${completedTasksCount}/${snapshot.tasks.length}`
          : null;
      case 'whiteboard':
        return snapshot.whiteboard.length > 0 ? String(snapshot.whiteboard.length) : null;
      case 'flashcards':
        return snapshot.flashcards.length > 0 ? String(snapshot.flashcards.length) : null;
      case 'polls':
        return openPollsCount > 0
          ? `${openPollsCount} open`
          : snapshot.polls.length > 0
            ? String(snapshot.polls.length)
            : null;
      default:
        return null;
    }
  };

  const activeStageOption =
    STAGE_OPTIONS.find((opt) => opt.id === activeStage) ?? STAGE_OPTIONS[0];
  const ActiveStageIcon = activeStageOption.icon;
  const activeStageCount = getStageCountLabel(activeStage);

  const handleSelectStage = (next: StudyStage) => {
    setActivePopover(null);
    setMobileTab('stage');
    if (next === activeStage || !canSwitchStage) return;
    setSnapshot((prev) =>
      prev
        ? { ...prev, activeStage: next, stageChangedBy: currentUsernameRef.current || undefined }
        : prev,
    );
    sendWs({ type: 'stage:set', stage: next });
  };

  const renderStageMenu = () => (
    <div className="w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between px-2.5 py-1.5">
        <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
          Shared room activity
        </span>
        <span className="text-[10px] text-slate-400">Synced for all</span>
      </div>
      <div className="space-y-0.5">
        {STAGE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const selected = opt.id === activeStage;
          const count = getStageCountLabel(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectStage(opt.id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                selected
                  ? 'bg-cobalt-50 text-cobalt-800 dark:bg-cobalt-950/60 dark:text-cobalt-200'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  selected
                    ? 'text-cobalt-600 dark:text-cobalt-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold leading-tight">
                  {STUDY_STAGE_META[opt.id].label}
                </p>
                <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                  {opt.hint}
                </p>
              </div>
              {count && (
                <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                  {count}
                </span>
              )}
              {selected && (
                <Check className="h-3.5 w-3.5 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
              )}
            </button>
          );
        })}
      </div>
      {isStaff && (
        <div className="mt-1.5 flex items-center justify-between border-t border-slate-100 px-2.5 pt-2 pb-1 text-[11px] dark:border-slate-800">
          <span className="text-slate-500 dark:text-slate-400">Who can switch?</span>
          <button
            type="button"
            onClick={() => sendWs({ type: 'host:stage_control' })}
            className="font-semibold text-cobalt-600 hover:text-cobalt-700 dark:text-cobalt-400 dark:hover:text-cobalt-300"
          >
            {stageControlMode === 'everyone' ? 'Everyone' : 'Host only'}
          </button>
        </div>
      )}
    </div>
  );

  const sidePanelProps = {
    messages: snapshot.messages,
    members: snapshot.members,
    pendingKnocks: snapshot.pendingKnocks,
    typingUsers,
    currentUid,
    isHost,
    isStaff,
    activeTab: sideTab,
    onTabChange: (next: SidePanelTab) => {
      setSideTab(next);
      if (next === 'chat') {
        setUnreadCount(0);
        setChatPreviews([]);
      }
    },
    onSendMessage: (text: string, opts: { replyToId?: string; isQuestion: boolean }) =>
      sendWs({ type: 'chat:send', id: makeClientId('msg'), text, ...opts }),
    onTyping: (typing: boolean) => sendWs({ type: 'chat:typing', typing }),
    onReact: (messageId: string, emoji: string) =>
      sendWs({ type: 'chat:react', messageId, emoji }),
    onPin: (messageId: string) => sendWs({ type: 'chat:pin', messageId }),
    onToggleAnswered: (messageId: string) => sendWs({ type: 'chat:answer', messageId }),
    onDeleteMessage: (messageId: string) => sendWs({ type: 'chat:delete', messageId }),
    onUpdateStatus: (focusStatus?: FocusStatus, microGoal?: string) =>
      sendWs({ type: 'member:status', focusStatus, microGoal }),
    onResolveKnock: (targetUid: string, approve: boolean) =>
      sendWs({ type: 'host:resolve_knock', targetUid, approve }),
    onToggleCohost: (targetUid: string) => sendWs({ type: 'host:toggle_cohost', targetUid }),
    onKickMember: (targetUid: string) => sendWs({ type: 'host:kick', targetUid }),
  };

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#090E1A] dark:text-slate-100">
      {/* Backdrop click catcher for open popovers */}
      {activePopover && (
        <div
          aria-hidden="true"
          onClick={() => setActivePopover(null)}
          className="fixed inset-0 z-20"
        />
      )}

      {/* Single Compact Top Bar */}
      <header className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-2.5 sm:px-3.5 dark:border-slate-800 dark:bg-[#0D1321]">
        {/* Left: Back + Title + inline count/countdown */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => navigate('/app', { state: { section: 'study-groups' } })}
            aria-label="Back to Study Groups"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div
            className="min-w-0"
            title={snapshot.goal ? `${snapshot.title} — Goal: ${snapshot.goal}` : snapshot.title}
          >
            <h1 className="truncate font-display text-sm leading-tight font-semibold text-slate-900 dark:text-white">
              {snapshot.title}
            </h1>
            <p className="truncate text-[11px] leading-tight text-slate-500 dark:text-slate-400">
              <span className="hidden sm:inline">{snapshot.subject} · </span>
              <span className="font-mono tabular-nums">
                {onlineCount}/{snapshot.capacity}
              </span>
              {' · '}
              <span
                title="Hard 2-hour max session countdown — auto-archives at 00:00"
                className={`font-mono tabular-nums ${
                  isUnderFiveMin ? 'font-semibold text-amber-600 dark:text-amber-400' : ''
                }`}
              >
                {formatCountdown(roomRemainingSeconds)}
              </span>
              {snapshot.lockMode === 'host_approval' && (
                <span className="hidden lg:inline"> · Locked</span>
              )}
            </p>
          </div>
        </div>

        {/* Center (md+): Direct segmented activity bar on xl+, compact dropdown on md–lg */}
        <div className="relative hidden shrink-0 md:block">
          {/* xl+ inline segmented switcher for effortless spatial navigation */}
          <div className="hidden items-center gap-0.5 rounded-xl bg-slate-100/90 p-1 xl:flex dark:bg-slate-900">
            {STAGE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = opt.id === activeStage;
              const count = getStageCountLabel(opt.id);
              const disabled = !canSwitchStage && !selected;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelectStage(opt.id)}
                  title={
                    disabled
                      ? 'The host is currently leading which activity is active'
                      : `${STUDY_STAGE_META[opt.id].label} — ${opt.hint}`
                  }
                  className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-white font-semibold text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                      : disabled
                        ? 'cursor-not-allowed text-slate-400/70 dark:text-slate-600'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      selected
                        ? 'text-cobalt-600 dark:text-cobalt-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span>{STUDY_STAGE_META[opt.id].shortLabel}</span>
                  {count && (
                    <span className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
            {!canSwitchStage && (
              <span
                title="Host leads which activity everyone works on"
                className="inline-flex items-center px-1.5 text-slate-400"
              >
                <Lock className="h-3 w-3" />
              </span>
            )}
          </div>

          {/* md–lg compact dropdown */}
          <div className="xl:hidden">
            {canSwitchStage ? (
              <button
                type="button"
                onClick={() => setActivePopover((p) => (p === 'stage' ? null : 'stage'))}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-900 transition-colors hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
              >
                <span className="hidden text-[11px] font-normal text-slate-500 lg:inline dark:text-slate-400">
                  Together:
                </span>
                <ActiveStageIcon className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
                <span>{STUDY_STAGE_META[activeStage].label}</span>
                {activeStageCount && (
                  <span className="font-mono text-[10px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                    {activeStageCount}
                  </span>
                )}
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>
            ) : (
              <div
                title="The host leads which activity everyone is working on together"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <span className="hidden text-[11px] text-slate-500 lg:inline dark:text-slate-400">
                  Together:
                </span>
                <ActiveStageIcon className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
                <span className="font-semibold text-slate-900 dark:text-white">
                  {STUDY_STAGE_META[activeStage].label}
                </span>
                {activeStageCount && (
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                    {activeStageCount}
                  </span>
                )}
                <Lock className="h-3 w-3 text-slate-400" />
              </div>
            )}
            {activePopover === 'stage' && canSwitchStage && (
              <div className="absolute top-full left-1/2 z-40 mt-2 -translate-x-1/2">
                {renderStageMenu()}
              </div>
            )}
          </div>
        </div>

        {/* Right: Pomodoro, Sounds, Invite, More/Host menu, Desktop Chat toggle */}
        <div className="flex shrink-0 items-center gap-1">
          {/* Synced Pomodoro */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setActivePopover((p) => (p === 'pomodoro' ? null : 'pomodoro'))}
              title="Shared Pomodoro timer"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors ${
                snapshot.pomodoro.running
                  ? 'border-cobalt-300 bg-cobalt-50 text-cobalt-800 dark:border-cobalt-800 dark:bg-cobalt-950/50 dark:text-cobalt-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Timer className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
              <span className="font-mono text-xs font-semibold tabular-nums">
                {formatCountdown(pomodoroDisplaySeconds)}
              </span>
            </button>
            {activePopover === 'pomodoro' && (
              <div className="fixed inset-x-3 top-14 z-40 flex justify-center sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:block">
                <PomodoroPopover
                  pomodoro={snapshot.pomodoro}
                  displaySeconds={pomodoroDisplaySeconds}
                  canControl={canControlPomodoro}
                  isStaff={isStaff}
                  onControl={(action, opts) =>
                    sendWs({ type: 'timer:control', action, ...opts })
                  }
                  onClose={() => setActivePopover(null)}
                />
              </div>
            )}
          </div>

          {/* Ambient sounds */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setActivePopover((p) => (p === 'audio' ? null : 'audio'))}
              title="Ambient focus sounds"
              aria-label="Ambient focus sounds"
              className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${
                activeAudioCount > 0 && !audioMuted
                  ? 'border-cobalt-300 bg-cobalt-50 text-cobalt-700 dark:border-cobalt-800 dark:bg-cobalt-950/50 dark:text-cobalt-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" />
              {activeAudioCount > 0 && !audioMuted && (
                <span className="font-mono text-[10px] tabular-nums">{activeAudioCount}</span>
              )}
            </button>
            {activePopover === 'audio' && (
              <div className="fixed inset-x-3 top-14 z-40 flex justify-center sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:block">
                <AmbientMixerPopover
                  volumes={volumes}
                  muted={audioMuted}
                  chimeEnabled={chimeEnabled}
                  onVolumeChange={(id, vol) => {
                    setVolumes((prev) => ({ ...prev, [id]: vol }));
                    ensureAudio().setChannelVolume(id, vol);
                  }}
                  onToggleMute={() => {
                    const next = !audioMuted;
                    setAudioMuted(next);
                    ensureAudio().setMuted(next);
                  }}
                  onToggleChime={() => setChimeEnabled((c) => !c)}
                  onResetAll={() => {
                    const zero: Record<AmbientChannelId, number> = {
                      rain: 0,
                      brown: 0,
                      ocean: 0,
                      wind: 0,
                      library: 0,
                    };
                    setVolumes(zero);
                    const eng = ensureAudio();
                    (Object.keys(zero) as AmbientChannelId[]).forEach((k) =>
                      eng.setChannelVolume(k, 0),
                    );
                  }}
                  onClose={() => setActivePopover(null)}
                />
              </div>
            )}
          </div>

          {/* Personalize your desk */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setActivePopover((p) => (p === 'desk' ? null : 'desk'))}
              title="Personalize your study desk"
              aria-label="Personalize your study desk"
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors ${
                activePopover === 'desk' || deskPrefs.focusMode || deskPrefs.showScratchpad
                  ? 'border-cobalt-300 bg-cobalt-50 text-cobalt-700 dark:border-cobalt-800 dark:bg-cobalt-950/50 dark:text-cobalt-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Desk</span>
            </button>
            {activePopover === 'desk' && (
              <div className="fixed inset-x-3 top-14 z-40 flex justify-center sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:block">
                <DeskPersonalizePopover
                  prefs={deskPrefs}
                  onChange={updateDeskPrefs}
                  onClose={() => setActivePopover(null)}
                />
              </div>
            )}
          </div>

          {/* Copy invite (large desktop inline) */}
          <button
            type="button"
            onClick={handleCopyInvite}
            title={`Copy invite link (Code: ${snapshot.inviteCode})`}
            className="hidden h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-700 hover:bg-slate-50 lg:inline-flex dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedInvite ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span className="font-mono text-[11px]">{snapshot.inviteCode}</span>
          </button>

          {/* More / Host menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setConfirmEnd(false);
                setActivePopover((p) => (p === 'host' ? null : 'host'));
              }}
              aria-label="Room options"
              className={`flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${
                !isStaff && !snapshot.goal ? 'lg:hidden' : ''
              }`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {activePopover === 'host' && (
              <div className="fixed right-3 top-14 z-40 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl sm:absolute sm:top-full sm:right-0 sm:mt-2 dark:border-slate-800 dark:bg-slate-900">
                {snapshot.goal && (
                  <div className="mb-1 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                    <span className="block text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
                      Session goal
                    </span>
                    <p className="mt-0.5 leading-snug text-slate-800 dark:text-slate-100">
                      {snapshot.goal}
                    </p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void handleCopyInvite();
                    setActivePopover(null);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 lg:hidden dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span className="inline-flex items-center gap-2">
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy invite</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {snapshot.inviteCode}
                  </span>
                </button>
                {isStaff && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        sendWs({ type: 'host:stage_control' });
                        setActivePopover(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>
                        {stageControlMode === 'everyone'
                          ? 'Host leads activity (lock stage)'
                          : 'Let everyone switch activity'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sendWs({ type: 'host:toggle_lock' });
                        setActivePopover(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {snapshot.lockMode === 'host_approval' ? (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          <span>Unlock room (open join)</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          <span>Lock room (require approval)</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sendWs({ type: 'host:regen_code' });
                        setActivePopover(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Regenerate invite code</span>
                    </button>
                  </>
                )}
                {isHost && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    {!confirmEnd ? (
                      <button
                        type="button"
                        onClick={() => setConfirmEnd(true)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>End &amp; archive recap now</span>
                      </button>
                    ) : (
                      <div className="space-y-2 rounded-lg bg-rose-50 p-2.5 text-xs dark:bg-rose-950/40">
                        <p className="font-medium text-rose-800 dark:text-rose-200">
                          End session for everyone and generate recap?
                        </p>
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmEnd(false)}
                            className="rounded px-2 py-1 text-[11px] text-slate-600 hover:bg-white dark:text-slate-300"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleEndEarly()}
                            className="rounded bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                          >
                            End room
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Desktop docked Chat toggle */}
          <button
            type="button"
            onClick={() => {
              setSideOpen((v) => {
                const next = !v;
                if (next) {
                  setUnreadCount(0);
                  setChatPreviews([]);
                }
                return next;
              });
            }}
            aria-label={sideOpen ? 'Hide chat panel' : 'Show chat panel'}
            className={`relative hidden h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors md:inline-flex ${
              sideOpen
                ? 'border-cobalt-300 bg-cobalt-50 text-cobalt-700 dark:border-cobalt-800 dark:bg-cobalt-950/50 dark:text-cobalt-300'
                : 'border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Chat</span>
            {(!sideOpen || sideTab === 'people') && unreadCount > 0 && (
              <span className="rounded bg-cobalt-600 px-1 py-0.5 font-mono text-[10px] leading-none font-semibold text-white tabular-nums">
                {unreadCount}
              </span>
            )}
            {isStaff && snapshot.pendingKnocks.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-[#0D1321]" />
            )}
          </button>
        </div>
      </header>

      {/* Subtle session countdown hairline */}
      <div
        aria-hidden="true"
        className="h-[2px] w-full shrink-0 bg-slate-200/70 dark:bg-slate-800/80"
      >
        <div
          className={`h-full transition-all duration-1000 ${
            isUnderFiveMin ? 'bg-amber-500' : 'bg-cobalt-600/70 dark:bg-cobalt-400/70'
          }`}
          style={{
            width: `${Math.min(
              100,
              Math.max(
                2,
                Math.round(
                  (roomRemainingSeconds / Math.max(60, snapshot.durationMinutes * 60)) * 100,
                ),
              ),
            )}%`,
          }}
        />
      </div>

      {/* Mobile slim Shared Stage bar (< md) */}
      <div className="relative z-20 flex h-9 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 md:hidden dark:border-slate-800 dark:bg-[#0B101D]">
        <div className="flex min-w-0 items-center gap-1.5 text-xs">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Together:</span>
          <ActiveStageIcon className="h-3.5 w-3.5 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
          <span className="truncate font-semibold text-slate-900 dark:text-white">
            {STUDY_STAGE_META[activeStage].label}
          </span>
          {activeStageCount && (
            <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
              {activeStageCount}
            </span>
          )}
        </div>
        {canSwitchStage ? (
          <button
            type="button"
            onClick={() => setActivePopover((p) => (p === 'stage' ? null : 'stage'))}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <span>Switch</span>
            <ChevronDown className="h-3 w-3 text-slate-400" />
          </button>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-slate-400">
            <Lock className="h-2.5 w-2.5" />
            <span>Host-led</span>
          </span>
        )}
        {activePopover === 'stage' && canSwitchStage && (
          <div className="fixed inset-x-3 top-[5.5rem] z-40 flex justify-center md:hidden">
            {renderStageMenu()}
          </div>
        )}
      </div>

      {/* Reconnecting banner */}
      {reconnecting && !wsConnected && (
        <div className="flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Connection interrupted — reconnecting…</span>
        </div>
      )}

      {/* 5-min expiry warning banner */}
      {warningMessage && (
        <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>{warningMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setWarningMessage(null)}
            aria-label="Dismiss warning"
            className="rounded p-0.5 hover:bg-amber-100 dark:hover:bg-amber-900/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main split: Live Presence Strip + Shared Stage + Breathable Chat Panel */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Collaborative Presence & Session Goal Bar (hidden in Quiet Focus Mode) */}
          {!deskPrefs.focusMode && mobileTab === 'stage' && (() => {
            const onlineList = snapshot.members.filter((m) => m.online);
            const meMember = snapshot.members.find((m) => m.uid === currentUid);
            const myStatus: FocusStatus = meMember?.focusStatus ?? 'focusing';
            const shownAvatars = onlineList.slice(0, 5);
            const extraCount = Math.max(0, onlineList.length - shownAvatars.length);
            return (
              <div className="hidden shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/85 px-4 py-1.5 text-xs backdrop-blur-xs md:flex dark:border-slate-800/80 dark:bg-[#0B111F]/90">
                {/* Left: Who is studying together right now */}
                <button
                  type="button"
                  onClick={() => {
                    setSideTab('people');
                    setSideOpen(true);
                  }}
                  className="group flex min-w-0 items-center gap-2.5 text-left"
                >
                  <div className="flex -space-x-1.5 shrink-0">
                    {shownAvatars.map((member) => (
                      <span
                        key={member.uid}
                        title={`${member.displayName} (@${member.username}) · ${
                          FOCUS_STATUS_META[member.focusStatus]?.label ?? 'Studying'
                        }`}
                        className="rounded-full ring-2 ring-white dark:ring-[#0B111F]"
                      >
                        <StudentAvatar
                          username={member.username}
                          uid={member.uid}
                          imageUrl={member.avatarUrl}
                          color={member.avatarColor as AvatarColorId}
                          preset={member.avatarPreset as AvatarPresetId}
                          size="xs"
                        />
                      </span>
                    ))}
                  </div>
                  <span className="truncate text-[11px] text-slate-600 group-hover:text-slate-900 dark:text-slate-300 dark:group-hover:text-white">
                    {onlineList.length <= 1 ? (
                      <>Studying solo — invite peers with code <span className="font-mono font-medium">{snapshot.inviteCode}</span></>
                    ) : (
                      <>
                        <span className="font-medium text-slate-800 dark:text-slate-100">
                          {shownAvatars
                            .slice(0, 2)
                            .map((m) => `@${m.username}`)
                            .join(', ')}
                        </span>
                        {onlineList.length > 2 && (
                          <span>
                            {' '}
                            +{onlineList.length - 2 + (extraCount > 0 ? 0 : 0)} studying
                          </span>
                        )}
                      </>
                    )}
                  </span>
                </button>

                {/* Center: Shared Session Goal */}
                {snapshot.goal && (
                  <div
                    title={snapshot.goal}
                    className="hidden min-w-0 max-w-md items-center gap-1.5 text-[11px] text-slate-600 lg:flex dark:text-slate-300"
                  >
                    <Target className="h-3.5 w-3.5 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                    <span className="truncate">{snapshot.goal}</span>
                  </div>
                )}

                {/* Right: Quick personal study status switcher */}
                <div className="flex shrink-0 items-center gap-1">
                  <span className="mr-1 hidden text-[11px] text-slate-400 xl:inline dark:text-slate-500">
                    Your status:
                  </span>
                  {(['focusing', 'open', 'break'] as FocusStatus[]).map((st) => {
                    const active = myStatus === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => sendWs({ type: 'member:status', focusStatus: st })}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                            : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {FOCUS_STATUS_META[st].shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {deskPrefs.focusMode && mobileTab === 'stage' && (
            <div className="hidden shrink-0 items-center justify-between border-b border-slate-200/70 bg-slate-50/90 px-4 py-1 text-[11px] text-slate-500 md:flex dark:border-slate-800/70 dark:bg-[#0B111F] dark:text-slate-400">
              <span>Quiet focus mode — presence bar and chat tucked away.</span>
              <button
                type="button"
                onClick={() => updateDeskPrefs({ focusMode: false })}
                className="inline-flex items-center gap-1 font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400"
              >
                <Eye className="h-3 w-3" />
                Exit focus mode
              </button>
            </div>
          )}

          <div className={`min-h-0 flex-1 w-full ${mobileTab === 'stage' ? 'block' : 'hidden md:block'}`}>
            {(activeStage === 'notes' || activeStage === 'tasks') && (
              <StudyNotesTasksPanel
                view={activeStage}
                notesContent={snapshot.notes.content}
                notesRevision={snapshot.notes.revision}
                notesLastEditedBy={snapshot.notes.lastEditedBy}
                notesUpdatedAt={snapshot.notes.updatedAt}
                tasks={snapshot.tasks}
                members={snapshot.members}
                onNotesChange={(content) => {
                  setSnapshot((prev) =>
                    prev ? { ...prev, notes: { ...prev.notes, content } } : prev,
                  );
                  sendWs({ type: 'notes:update', content });
                }}
                onAddTask={(text, assignee) =>
                  sendWs({ type: 'task:add', id: makeClientId('tsk'), text, assignee })
                }
                onToggleTask={(taskId) => sendWs({ type: 'task:toggle', taskId })}
                onDeleteTask={(taskId) => sendWs({ type: 'task:delete', taskId })}
                onClearCompletedTasks={() => sendWs({ type: 'task:clear_completed' })}
              />
            )}

            {activeStage === 'whiteboard' && (
              <StudyWhiteboardPanel
                items={snapshot.whiteboard}
                remoteCursors={remoteCursors}
                currentUid={currentUid}
                isStaff={isStaff}
                onAddItem={(item) => {
                  setSnapshot((prev) =>
                    prev && !prev.whiteboard.some((w) => w.id === item.id)
                      ? { ...prev, whiteboard: [...prev.whiteboard, item] }
                      : prev,
                  );
                  sendWs({ type: 'wb:add', item });
                }}
                onUpdateItem={(itemId, patch) => {
                  setSnapshot((prev) =>
                    prev
                      ? {
                          ...prev,
                          whiteboard: prev.whiteboard.map((w) =>
                            w.id === itemId ? { ...w, ...patch } : w,
                          ),
                        }
                      : prev,
                  );
                  sendWs({ type: 'wb:update', itemId, patch });
                }}
                onDeleteItem={(itemId) => {
                  setSnapshot((prev) =>
                    prev
                      ? { ...prev, whiteboard: prev.whiteboard.filter((w) => w.id !== itemId) }
                      : prev,
                  );
                  sendWs({ type: 'wb:delete', itemId });
                }}
                onClearBoard={() => sendWs({ type: 'wb:clear' })}
                onCursorMove={(x, y, color) => sendWs({ type: 'wb:cursor', x, y, color })}
              />
            )}

            {(activeStage === 'flashcards' || activeStage === 'polls') && (
              <StudyFlashcardsPollsPanel
                view={activeStage}
                flashcards={snapshot.flashcards}
                polls={snapshot.polls}
                currentUid={currentUid}
                isStaff={isStaff}
                deskSurfaceClass={`vynlo-desk-${deskPrefs.surface}`}
                cardFont={deskPrefs.cardFont}
                onAddCard={(input) =>
                  sendWs({ type: 'card:add', id: makeClientId('crd'), ...input })
                }
                onDeleteCard={(cardId) => sendWs({ type: 'card:delete', cardId })}
                onCreatePoll={(input) =>
                  sendWs({ type: 'poll:create', id: makeClientId('pol'), ...input })
                }
                onVotePoll={(pollId, optionIndex) =>
                  sendWs({ type: 'poll:vote', pollId, optionIndex })
                }
                onClosePoll={(pollId) => sendWs({ type: 'poll:close', pollId })}
              />
            )}
          </div>

          {/* Collapsible Private Scratchpad (only visible to current student, saved per room) */}
          {deskPrefs.showScratchpad && mobileTab === 'stage' && (
            <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-[#0D1321]">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  <NotebookPen className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
                  <span>Private scratchpad</span>
                  <span className="font-normal text-slate-400 dark:text-slate-500">
                    · saved locally on this device
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => updateDeskPrefs({ showScratchpad: false })}
                  aria-label="Hide scratchpad"
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <textarea
                rows={2}
                value={scratchText}
                onChange={(e) => setScratchText(e.target.value)}
                placeholder="Jot rough steps, formulas, or questions you want to ask next..."
                className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          )}

          {/* Native full-screen Chat / Q&A / People view on mobile (< md) */}
          {(mobileTab === 'chat' || mobileTab === 'people') && (
            <div className="h-full w-full md:hidden">
              <StudySidePanel {...sidePanelProps} />
            </div>
          )}
        </main>

        {/* Docked live Chat / Q&A / People side panel on md+ (wider, less cramped, hidden in focus mode) */}
        {sideOpen && !deskPrefs.focusMode && (
          <aside
            className={`hidden h-full shrink-0 border-l border-slate-200 md:block dark:border-slate-800 ${
              deskPrefs.sidebarSize === 'spacious'
                ? 'w-[360px] lg:w-[400px] xl:w-[430px]'
                : 'w-[320px] lg:w-[355px] xl:w-[385px]'
            }`}
          >
            <StudySidePanel {...sidePanelProps} />
          </aside>
        )}
      </div>

      {/* Spacious 3-button mobile bottom navigation (< md) */}
      <nav
        aria-label="Room navigation"
        className="grid shrink-0 grid-cols-3 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden dark:border-slate-800 dark:bg-[#0D1321]"
      >
        {(
          [
            {
              id: 'stage',
              label: STUDY_STAGE_META[activeStage].shortLabel,
              icon: ActiveStageIcon,
            },
            {
              id: 'chat',
              label: 'Chat',
              icon: MessageSquare,
              badge: unreadCount,
            },
            {
              id: 'people',
              label: `People (${onlineCount})`,
              icon: Users,
              alert: isStaff && snapshot.pendingKnocks.length > 0,
            },
          ] as {
            id: MobileViewTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
            badge?: number;
            alert?: boolean;
          }[]
        ).map((item) => {
          const Icon = item.icon;
          const active = mobileTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileTab(item.id);
                if (item.id === 'chat') {
                  setSideTab('chat');
                  setUnreadCount(0);
                  setChatPreviews([]);
                } else if (item.id === 'people') {
                  setSideTab('people');
                }
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-cobalt-600 dark:text-cobalt-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <span className="relative">
                <Icon className="h-4 w-4" />
                {item.badge && item.badge > 0 ? (
                  <span className="absolute -top-1.5 -right-2.5 flex min-w-[16px] items-center justify-center rounded bg-cobalt-600 px-1 font-mono text-[9px] leading-tight font-bold text-white tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
                {item.alert && (
                  <span className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-[#0D1321]" />
                )}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Incoming chat message preview pop-ups whenever Chat is hidden away */}
      {chatPreviews.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed right-3 bottom-16 z-40 flex w-[calc(100%-1.5rem)] max-w-xs flex-col gap-2 md:right-4 md:bottom-4"
        >
          {chatPreviews.map((m) => (
            <div
              key={m.id}
              className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white/95 p-2.5 shadow-lg backdrop-blur-md transition-all dark:border-slate-700 dark:bg-slate-900/95"
            >
              <button
                type="button"
                onClick={openChatNow}
                className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
              >
                <StudentAvatar
                  username={m.authorUsername}
                  color={(m.authorAvatarColor as AvatarColorId) || 'cobalt'}
                  preset={(m.authorAvatarPreset as AvatarPresetId) || 'initials'}
                  imageUrl={m.authorAvatarUrl}
                  size="xs"
                  className="mt-0.5 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-900 dark:text-white">
                    <span className="truncate">
                      {m.authorDisplayName || `@${m.authorUsername}`}
                    </span>
                    {m.isQuestion && (
                      <span className="shrink-0 font-medium text-cobalt-600 dark:text-cobalt-400">
                        · Q&amp;A
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 line-clamp-2 break-words text-xs leading-snug text-slate-600 dark:text-slate-300">
                    {m.text}
                  </p>
                  <p className="mt-1 text-[10px] font-medium text-cobalt-600 dark:text-cobalt-400">
                    Tap to reply in chat
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() =>
                  setChatPreviews((prev) => prev.filter((item) => item.id !== m.id))
                }
                aria-label="Dismiss message preview"
                className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Subtle transient toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-16 left-1/2 z-50 max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-lg border border-slate-200 bg-slate-900 px-3.5 py-2 text-center text-xs font-medium text-white shadow-lg md:bottom-4 dark:border-slate-700 dark:bg-white dark:text-slate-900"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
