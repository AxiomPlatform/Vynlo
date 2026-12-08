import type http from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { WebSocket } from 'ws';
import type {
  CreateStudyRoomInput,
  FocusStatus,
  PomodoroControlMode,
  PomodoroPhase,
  StageControlMode,
  StudyStage,
  WhiteboardItem,
} from '../src/lib/studyGroupTypes.ts';
import { verifyFirebaseIdToken, type VerifiedFirebaseIdentity } from './firebaseVerify.ts';
import { notificationStore } from './notificationStore.ts';
import {
  buildMarkdownRecap,
  isHostOrCohost,
  studyStore,
  type StoredStudyRoom,
} from './studyStore.ts';

type AuthedRequest = Request & {
  fbUser?: VerifiedFirebaseIdentity;
};

type ClientMeta = {
  ws: WebSocket;
  uid: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  avatarColor?: string;
  avatarPreset?: string;
  roomId: string;
  state: 'joined' | 'knocking';
  lastCursorAt: number;
  lastMsgAt: number;
};

const roomSockets = new Map<string, Set<ClientMeta>>();
const VALID_ROOM_ID = /^sg_[a-f0-9]{12}$/;
const MAX_WS_PAYLOAD_BYTES = 64 * 1024;
const WS_OPEN = 1;

function addSocketToRoom(roomId: string, meta: ClientMeta) {
  let set = roomSockets.get(roomId);
  if (!set) {
    set = new Set();
    roomSockets.set(roomId, set);
  }
  set.add(meta);
}

function removeSocketFromRoom(meta: ClientMeta) {
  const set = roomSockets.get(meta.roomId);
  if (!set) return;
  set.delete(meta);
  if (set.size === 0) roomSockets.delete(meta.roomId);
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WS_OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Socket closed mid-send
    }
  }
}

function broadcastRoom(
  roomId: string,
  payload: unknown,
  options?: { excludeWs?: WebSocket; hostsOnly?: boolean; room?: StoredStudyRoom },
) {
  const set = roomSockets.get(roomId);
  if (!set) return;
  const serialized = JSON.stringify(payload);
  for (const client of set) {
    if (client.state !== 'joined') continue;
    if (options?.excludeWs && client.ws === options.excludeWs) continue;
    if (options?.hostsOnly && options.room && !isHostOrCohost(options.room, client.uid)) continue;
    if (client.ws.readyState === WS_OPEN) {
      try {
        client.ws.send(serialized);
      } catch {
        // Ignore broken pipe
      }
    }
  }
}

function hasOtherJoinedSocket(roomId: string, uid: string, excludeWs: WebSocket): boolean {
  const set = roomSockets.get(roomId);
  if (!set) return false;
  for (const c of set) {
    if (c.state === 'joined' && c.uid === uid && c.ws !== excludeWs) return true;
  }
  return false;
}

function extractBearer(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

async function requireVerifiedStudent(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  try {
    const identity = await verifyFirebaseIdToken(token);
    if (!identity.emailVerified) {
      res.status(403).json({ error: 'Please verify your email address to use Study Groups.' });
      return;
    }
    req.fbUser = identity;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired sign-in token.' });
  }
}

export function createStudyGroupsRouter() {
  const router = express.Router();

  // Public read-only list of live public study groups for homepage showcase (no invite codes or PII)
  router.get('/public-live', (req, res: Response) => {
    const rawLimit = Number(req.query.limit ?? 3);
    const limit = Number.isFinite(rawLimit) ? Math.min(9, Math.max(1, Math.floor(rawLimit))) : 3;
    const { livePublic } = studyStore.listRoomsForViewer('__public_preview__');
    const items = livePublic.slice(0, limit).map((room) => ({
      id: room.id,
      title: room.title,
      subject: room.subject,
      goal: room.goal,
      hostUsername: room.hostUsername,
      onlineCount: room.onlineCount,
      capacity: room.capacity,
      durationMinutes: room.durationMinutes,
      expiresAt: room.expiresAt,
      createdAt: room.createdAt,
    }));
    res.setHeader('Cache-Control', 'public, max-age=15');
    res.status(200).json({ serverNow: Date.now(), items });
  });

  router.use(requireVerifiedStudent);

  // List live public rooms, my joined rooms, and archived recaps
  router.get('/', (req: AuthedRequest, res: Response) => {
    const uid = req.fbUser!.uid;
    res.status(200).json({
      serverNow: Date.now(),
      ...studyStore.listRoomsForViewer(uid),
    });
  });

  // Create a new temporary study group (hard 2h max enforced in store)
  router.post('/', (req: AuthedRequest, res: Response) => {
    const user = req.fbUser!;
    const body = req.body as Partial<CreateStudyRoomInput>;
    try {
      const room = studyStore.createRoom(user.uid, {
        title: String(body.title ?? ''),
        subject: (body.subject ?? 'Other') as CreateStudyRoomInput['subject'],
        goal: typeof body.goal === 'string' ? body.goal : '',
        tags: Array.isArray(body.tags) ? body.tags : [],
        durationMinutes: Number(body.durationMinutes ?? 60),
        visibility: body.visibility === 'private' ? 'private' : 'public',
        lockMode: body.lockMode === 'host_approval' ? 'host_approval' : 'open',
        capacity: Number(body.capacity ?? 12),
        pomodoroPreset:
          body.pomodoroPreset === 'deep' || body.pomodoroPreset === 'sprint'
            ? body.pomodoroPreset
            : 'classic',
        pomodoroControlMode:
          body.pomodoroControlMode === 'everyone' ? 'everyone' : 'host_only',
        hostUsername:
          typeof body.hostUsername === 'string' && body.hostUsername.trim()
            ? body.hostUsername
            : user.email.split('@')[0] || 'student',
        hostDisplayName:
          typeof body.hostDisplayName === 'string' && body.hostDisplayName.trim()
            ? body.hostDisplayName
            : user.displayName || user.email.split('@')[0] || 'Student',
        hostAvatarUrl: typeof body.hostAvatarUrl === 'string' ? body.hostAvatarUrl : undefined,
        hostAvatarColor:
          typeof body.hostAvatarColor === 'string' ? body.hostAvatarColor : undefined,
        hostAvatarPreset:
          typeof body.hostAvatarPreset === 'string' ? body.hostAvatarPreset : undefined,
      });
      res.status(201).json({
        room: studyStore.toSummary(room, user.uid),
        inviteCode: room.inviteCode,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not create study group.',
      });
    }
  });

  // Resolve a 6-character invite code into a room ID
  router.post('/lookup-code', (req: AuthedRequest, res: Response) => {
    const uid = req.fbUser!.uid;
    const rawCode = typeof req.body?.code === 'string' ? req.body.code : '';
    const room = studyStore.findRoomByInviteCode(rawCode);
    if (!room) {
      res.status(404).json({ error: 'No study group found for that invite code.' });
      return;
    }
    if (room.kickedUids.includes(uid)) {
      res.status(403).json({ error: 'You were removed from this study group by the host.' });
      return;
    }
    res.status(200).json({
      room: studyStore.toSummary(room, uid),
      code: room.inviteCode,
    });
  });

  // Fetch room metadata or full read-only snapshot if archived / already accessible
  router.get('/:roomId', (req: AuthedRequest, res: Response) => {
    const uid = req.fbUser!.uid;
    const roomId = String(req.params.roomId ?? '');
    if (!VALID_ROOM_ID.test(roomId)) {
      res.status(404).json({ error: 'Study group not found.' });
      return;
    }
    const room = studyStore.getRoom(roomId);
    if (!room) {
      res.status(404).json({ error: 'Study group not found.' });
      return;
    }

    const inviteCode = typeof req.query.code === 'string' ? req.query.code : undefined;

    if (room.status === 'archived') {
      const canViewArchived =
        room.visibility === 'public' ||
        Boolean(room.members[uid]) ||
        (inviteCode && inviteCode.toUpperCase() === room.inviteCode.toUpperCase());
      if (!canViewArchived) {
        res.status(403).json({ error: 'This archived study group is private.' });
        return;
      }
      res.status(200).json({
        access: 'archived',
        snapshot: studyStore.toSnapshot(room, uid),
      });
      return;
    }

    const check = studyStore.canJoinDirectly(room, uid, inviteCode);
    if (!check.ok) {
      res.status(200).json({
        access: check.code,
        error: check.error,
        summary: studyStore.toSummary(room, uid),
      });
      return;
    }

    res.status(200).json({
      access: 'ok',
      summary: studyStore.toSummary(room, uid),
    });
  });

  // Download Markdown study recap for an archived (or host-requested) room
  router.get('/:roomId/recap.md', (req: AuthedRequest, res: Response) => {
    const uid = req.fbUser!.uid;
    const roomId = String(req.params.roomId ?? '');
    if (!VALID_ROOM_ID.test(roomId)) {
      res.status(404).json({ error: 'Study group not found.' });
      return;
    }
    const room = studyStore.getRoom(roomId);
    if (!room || !room.recap) {
      res.status(404).json({ error: 'Study recap is not available yet.' });
      return;
    }
    const allowed = room.visibility === 'public' || Boolean(room.members[uid]);
    if (!allowed) {
      res.status(403).json({ error: 'You do not have access to this recap.' });
      return;
    }
    const md = buildMarkdownRecap(room, room.recap);
    const safeSlug = room.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || room.id;
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}-recap.md"`);
    res.status(200).send(md);
  });

  // Host ends & archives room early via REST fallback
  router.post('/:roomId/end', (req: AuthedRequest, res: Response) => {
    const uid = req.fbUser!.uid;
    const roomId = String(req.params.roomId ?? '');
    const room = VALID_ROOM_ID.test(roomId) ? studyStore.getRoom(roomId) : null;
    if (!room) {
      res.status(404).json({ error: 'Study group not found.' });
      return;
    }
    if (room.hostUid !== uid) {
      res.status(403).json({ error: 'Only the host can end this study group.' });
      return;
    }
    const recap = studyStore.archiveRoom(room.id, true);
    if (recap) {
      broadcastRoom(room.id, {
        type: 'room:archived',
        recap,
        archivedAt: room.archivedAt,
        endedEarly: true,
      });
      for (const memberUid of Object.keys(room.members)) {
        if (memberUid === uid) continue;
        notificationStore.create({
          recipientId: memberUid,
          actorId: uid,
          type: 'study_group_update',
          title: 'Study group ended',
          message: `The host ended "${room.title}". Your read-only recap is ready.`,
          targetType: 'study_group',
          targetId: room.id,
          targetUrl: `/study/${encodeURIComponent(room.id)}`,
          idempotencyKey: `sg_ended:${room.id}:${memberUid}`,
        });
      }
    }
    res.status(200).json({ archived: true, recap });
  });

  // HTTP fallback: join or knock when WebSocket upgrades are unavailable (e.g. Vercel serverless)
  router.post('/:roomId/join', (req: AuthedRequest, res: Response) => {
    const fbIdentity = req.fbUser!;
    const roomId = String(req.params.roomId ?? '');
    if (!VALID_ROOM_ID.test(roomId)) {
      res.status(404).json({ type: 'error', code: 'NOT_FOUND', error: 'Study group not found.' });
      return;
    }
    const room = studyStore.getRoom(roomId);
    if (!room) {
      res.status(404).json({ type: 'error', code: 'NOT_FOUND', error: 'Study group not found.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const mode = body.mode === 'knock' ? 'knock' : 'join';
    const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode : undefined;
    const rawProfile = (body.profile && typeof body.profile === 'object'
      ? body.profile
      : {}) as Record<string, unknown>;

    const username =
      (typeof rawProfile.username === 'string' && rawProfile.username.trim()) ||
      fbIdentity.email.split('@')[0] ||
      'student';
    const displayName =
      (typeof rawProfile.displayName === 'string' && rawProfile.displayName.trim()) ||
      fbIdentity.displayName ||
      username;
    const avatarUrl = typeof rawProfile.avatarUrl === 'string' ? rawProfile.avatarUrl : undefined;
    const avatarColor =
      typeof rawProfile.avatarColor === 'string' ? rawProfile.avatarColor : undefined;
    const avatarPreset =
      typeof rawProfile.avatarPreset === 'string' ? rawProfile.avatarPreset : undefined;

    if (room.status === 'archived') {
      const canView =
        room.visibility === 'public' ||
        Boolean(room.members[fbIdentity.uid]) ||
        (inviteCode && inviteCode.toUpperCase() === room.inviteCode.toUpperCase());
      if (!canView) {
        res.status(403).json({
          type: 'error',
          code: 'FORBIDDEN',
          error: 'This archived study group is private.',
        });
        return;
      }
      res.status(200).json({ type: 'room:init', snapshot: studyStore.toSnapshot(room, fbIdentity.uid) });
      return;
    }

    const check = studyStore.canJoinDirectly(room, fbIdentity.uid, inviteCode);
    if (!check.ok) {
      if (check.code === 'KNOCK_REQUIRED' && mode === 'knock') {
        const knock = studyStore.addKnock(room, {
          uid: fbIdentity.uid,
          username,
          displayName,
          avatarUrl,
          avatarColor,
          avatarPreset,
          note: typeof body.note === 'string' ? body.note : '',
        });
        broadcastRoom(room.id, { type: 'knock:received', knock }, { hostsOnly: true, room });
        res.status(200).json({ type: 'knock:waiting', roomTitle: room.title });
        return;
      }
      res.status(403).json({ type: 'error', code: check.code, error: check.error });
      return;
    }

    const wasAlreadyMember = Boolean(room.members[fbIdentity.uid]);
    const member = studyStore.upsertMemberOnline(room, {
      uid: fbIdentity.uid,
      username,
      displayName,
      avatarUrl,
      avatarColor,
      avatarPreset,
    });

    if (!wasAlreadyMember && room.hostUid && room.hostUid !== fbIdentity.uid) {
      notificationStore.create({
        recipientId: room.hostUid,
        actorId: fbIdentity.uid,
        actorUsername: username,
        actorDisplayName: displayName,
        actorAvatarUrl: avatarUrl,
        type: 'study_group_join',
        title: 'New study participant',
        message: `${displayName} joined your study group "${room.title}"`,
        targetType: 'study_group',
        targetId: room.id,
        targetUrl: `/study/${encodeURIComponent(room.id)}`,
        groupKey: `sg_join:${room.id}`,
        idempotencyKey: `sg_join:${room.id}:${fbIdentity.uid}`,
      });
    }

    broadcastRoom(room.id, {
      type: 'member:updated',
      member,
      peakParticipants: room.peakParticipants,
    });
    res.status(200).json({ type: 'room:init', snapshot: studyStore.toSnapshot(room, fbIdentity.uid) });
  });

  // HTTP fallback: poll latest room snapshot
  router.get('/:roomId/snapshot', (req: AuthedRequest, res: Response) => {
    const uid = req.fbUser!.uid;
    const roomId = String(req.params.roomId ?? '');
    const room = VALID_ROOM_ID.test(roomId) ? studyStore.getRoom(roomId) : null;
    if (!room) {
      res.status(404).json({ type: 'error', code: 'NOT_FOUND', error: 'Study group not found.' });
      return;
    }

    const inviteCode = typeof req.query.code === 'string' ? req.query.code : undefined;

    if (room.status === 'archived') {
      const canView =
        room.visibility === 'public' ||
        Boolean(room.members[uid]) ||
        (inviteCode && inviteCode.toUpperCase() === room.inviteCode.toUpperCase());
      if (!canView) {
        res.status(403).json({
          type: 'error',
          code: 'FORBIDDEN',
          error: 'This archived study group is private.',
        });
        return;
      }
      res.status(200).json({ type: 'room:init', snapshot: studyStore.toSnapshot(room, uid) });
      return;
    }

    if (room.kickedUids.includes(uid)) {
      res.status(200).json({
        type: 'room:kicked',
        reason: 'You were removed from this study group by the host.',
      });
      return;
    }

    if (room.members[uid]) {
      res.status(200).json({ type: 'room:init', snapshot: studyStore.toSnapshot(room, uid) });
      return;
    }

    if (room.pendingKnocks.some((k) => k.uid === uid)) {
      res.status(200).json({ type: 'knock:waiting', roomTitle: room.title });
      return;
    }

    const check = studyStore.canJoinDirectly(room, uid, inviteCode);
    if (check.ok) {
      const fb = req.fbUser!;
      const fallbackUsername = fb.email.split('@')[0] || 'student';
      studyStore.upsertMemberOnline(room, {
        uid,
        username: fallbackUsername,
        displayName: fb.displayName || fallbackUsername,
      });
      res.status(200).json({ type: 'room:init', snapshot: studyStore.toSnapshot(room, uid) });
      return;
    }

    res.status(200).json({
      type: 'knock:declined',
      reason: check.error || 'The host declined your request to join.',
    });
  });

  // HTTP fallback: execute any study room mutation action and return updated snapshot
  router.post('/:roomId/action', (req: AuthedRequest, res: Response) => {
    const uid = req.fbUser!.uid;
    const roomId = String(req.params.roomId ?? '');
    const room = VALID_ROOM_ID.test(roomId) ? studyStore.getRoom(roomId) : null;
    if (!room) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Study group not found.' });
      return;
    }
    if (room.status === 'archived') {
      res.status(409).json({
        code: 'ARCHIVED',
        error: 'This study group is archived and read-only.',
      });
      return;
    }
    if (!room.members[uid]) {
      res.status(403).json({
        code: 'NOT_MEMBER',
        error: 'Join this study group first before interacting.',
      });
      return;
    }

    const msg = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const type = typeof msg.type === 'string' ? msg.type : '';
    if (type === 'chat:typing' || type === 'wb:cursor' || type === 'ping') {
      res.status(200).json({ ok: true });
      return;
    }

    let actionError: { code: string; error: string } | null = null;
    applyStudyRoomAction(room, uid, msg, {
      sendDirect: (payload) => {
        if (payload.type === 'error') {
          actionError = {
            code: typeof payload.code === 'string' ? payload.code : 'ERROR',
            error: typeof payload.error === 'string' ? payload.error : 'Action failed.',
          };
        }
      },
    });

    if (actionError) {
      const errObj = actionError as { code: string; error: string };
      res.status(errObj.code === 'FORBIDDEN' ? 403 : 400).json(errObj);
      return;
    }

    res.status(200).json({ ok: true, snapshot: studyStore.toSnapshot(room, uid) });
  });

  // HTTP fallback: mark participant offline when leaving the room
  router.post('/:roomId/leave', (req: AuthedRequest, res: Response) => {
    const uid = req.fbUser!.uid;
    const roomId = String(req.params.roomId ?? '');
    const room = VALID_ROOM_ID.test(roomId) ? studyStore.getRoom(roomId) : null;
    if (room) {
      room.pendingKnocks = room.pendingKnocks.filter((k) => k.uid !== uid);
      const set = roomSockets.get(roomId);
      const hasLiveSocket = Boolean(
        set && Array.from(set).some((c) => c.state === 'joined' && c.uid === uid),
      );
      if (!hasLiveSocket && room.members[uid]) {
        studyStore.setMemberOffline(room, uid);
        broadcastRoom(room.id, { type: 'member:updated', member: room.members[uid] });
      }
    }
    res.status(200).json({ ok: true });
  });

  return router;
}

function applyStudyRoomAction(
  room: StoredStudyRoom,
  uid: string,
  msg: Record<string, unknown>,
  options: {
    excludeWs?: WebSocket;
    sendDirect: (payload: Record<string, unknown>) => void;
    throttle?: { lastMsgAt: number; lastCursorAt: number };
  },
) {
  const member = room.members[uid];
  if (!member) return;
  const type = typeof msg.type === 'string' ? msg.type : '';
  const isHost = room.hostUid === uid;
  const isStaff = isHostOrCohost(room, uid);
  const { excludeWs, sendDirect, throttle } = options;

  switch (type) {
    // Presence & Focus status
    case 'member:status': {
      const updated = studyStore.updateMemberStatus(
        room,
        uid,
        msg.focusStatus as FocusStatus | undefined,
        typeof msg.microGoal === 'string' ? msg.microGoal : undefined,
      );
      if (updated) {
        broadcastRoom(room.id, { type: 'member:updated', member: updated });
      }
      break;
    }

    case 'chat:typing': {
      broadcastRoom(
        room.id,
        {
          type: 'chat:typing',
          uid,
          username: member.username,
          typing: msg.typing === true,
        },
        excludeWs ? { excludeWs } : undefined,
      );
      break;
    }

    // Chat, Q&A & Reactions
    case 'chat:send': {
      if (throttle) {
        const now = Date.now();
        if (now - throttle.lastMsgAt < 250) return; // gentle anti-flood
        throttle.lastMsgAt = now;
      }
      const created = studyStore.addMessage(room, member, {
        id: typeof msg.id === 'string' ? msg.id : undefined,
        text: typeof msg.text === 'string' ? msg.text : '',
        replyToId: typeof msg.replyToId === 'string' ? msg.replyToId : undefined,
        isQuestion: msg.isQuestion === true,
      });
      if (created) {
        broadcastRoom(room.id, { type: 'chat:created', message: created });
      }
      break;
    }

    case 'chat:react': {
      const updated = studyStore.toggleReaction(
        room,
        String(msg.messageId ?? ''),
        String(msg.emoji ?? ''),
        uid,
      );
      if (updated) {
        broadcastRoom(room.id, { type: 'chat:updated', message: updated });
      }
      break;
    }

    case 'chat:pin': {
      if (!isStaff) {
        sendDirect({ type: 'error', code: 'FORBIDDEN', error: 'Only hosts can pin messages.' });
        return;
      }
      const target = room.messages.find((m) => m.id === msg.messageId);
      if (!target) return;
      const updated = studyStore.updateMessageFlag(room, target.id, {
        isPinned: !target.isPinned,
      });
      if (updated) broadcastRoom(room.id, { type: 'chat:updated', message: updated });
      break;
    }

    case 'chat:answer': {
      const target = room.messages.find((m) => m.id === msg.messageId);
      if (!target || !target.isQuestion) return;
      if (!isStaff && target.authorUid !== uid) return;
      const updated = studyStore.updateMessageFlag(room, target.id, {
        isAnswered: !target.isAnswered,
      });
      if (updated) broadcastRoom(room.id, { type: 'chat:updated', message: updated });
      break;
    }

    case 'chat:delete': {
      const target = room.messages.find((m) => m.id === msg.messageId);
      if (!target) return;
      if (!isStaff && target.authorUid !== uid) return;
      const updated = studyStore.updateMessageFlag(room, target.id, { deleted: true });
      if (updated) broadcastRoom(room.id, { type: 'chat:updated', message: updated });
      break;
    }

    // Shared Pomodoro Timer
    case 'timer:control': {
      const action = msg.action;
      if (
        action !== 'start' &&
        action !== 'pause' &&
        action !== 'reset' &&
        action !== 'skip' &&
        action !== 'config'
      ) {
        return;
      }
      if (room.pomodoro.controlMode === 'host_only' && !isStaff) {
        sendDirect({
          type: 'error',
          code: 'FORBIDDEN',
          error: 'Only the host can control the Pomodoro timer right now.',
        });
        return;
      }
      if (action === 'config' && msg.controlMode && !isStaff) {
        return;
      }
      const next = studyStore.controlPomodoro(room, action, {
        phase: msg.phase as PomodoroPhase | undefined,
        focusMin: typeof msg.focusMin === 'number' ? msg.focusMin : undefined,
        shortMin: typeof msg.shortMin === 'number' ? msg.shortMin : undefined,
        longMin: typeof msg.longMin === 'number' ? msg.longMin : undefined,
        controlMode: msg.controlMode as PomodoroControlMode | undefined,
      });
      broadcastRoom(room.id, {
        type: 'timer:state',
        pomodoro: next,
        serverNow: Date.now(),
      });
      break;
    }

    // Collaborative Notes & Task Checklist
    case 'notes:update': {
      if (typeof msg.content !== 'string') return;
      const notes = studyStore.updateNotes(room, msg.content, member.username);
      broadcastRoom(room.id, { type: 'notes:updated', notes }, excludeWs ? { excludeWs } : undefined);
      sendDirect({ type: 'notes:ack', revision: notes.revision });
      break;
    }

    case 'task:add': {
      const task = studyStore.addTask(room, {
        id: typeof msg.id === 'string' ? msg.id : undefined,
        text: String(msg.text ?? ''),
        createdBy: member.username,
        assignee: typeof msg.assignee === 'string' ? msg.assignee : undefined,
      });
      if (task) broadcastRoom(room.id, { type: 'task:created', task });
      break;
    }

    case 'task:toggle': {
      const task = studyStore.toggleTask(room, String(msg.taskId ?? ''), member.username);
      if (task) broadcastRoom(room.id, { type: 'task:updated', task });
      break;
    }

    case 'task:delete': {
      const taskId = String(msg.taskId ?? '');
      if (studyStore.deleteTask(room, taskId)) {
        broadcastRoom(room.id, { type: 'task:deleted', taskId });
      }
      break;
    }

    case 'task:clear_completed': {
      const removedIds = studyStore.clearCompletedTasks(room);
      if (removedIds.length > 0) {
        broadcastRoom(room.id, { type: 'task:cleared', taskIds: removedIds });
      }
      break;
    }

    // Interactive Whiteboard (Konva vector delta sync)
    case 'wb:add': {
      const rawItem = msg.item as WhiteboardItem | undefined;
      if (!rawItem || typeof rawItem !== 'object') return;
      const validKinds = new Set([
        'pen',
        'highlighter',
        'arrow',
        'line',
        'rect',
        'circle',
        'diamond',
        'sticky',
        'text',
      ]);
      if (!validKinds.has(rawItem.kind)) return;
      const saved = studyStore.addWhiteboardItem(room, {
        ...rawItem,
        authorUid: uid,
      });
      if (saved) broadcastRoom(room.id, { type: 'wb:added', item: saved });
      break;
    }

    case 'wb:update': {
      const itemId = String(msg.itemId ?? '');
      const patch = (msg.patch && typeof msg.patch === 'object'
        ? msg.patch
        : {}) as Partial<WhiteboardItem>;
      const updated = studyStore.updateWhiteboardItem(room, itemId, patch);
      if (updated) {
        broadcastRoom(
          room.id,
          { type: 'wb:updated', item: updated },
          excludeWs ? { excludeWs } : undefined,
        );
      }
      break;
    }

    case 'wb:delete': {
      const itemId = String(msg.itemId ?? '');
      const existing = room.whiteboard.find((w) => w.id === itemId);
      if (!existing) return;
      if (studyStore.deleteWhiteboardItem(room, itemId)) {
        broadcastRoom(room.id, { type: 'wb:deleted', itemId });
      }
      break;
    }

    case 'wb:clear': {
      if (!isStaff) {
        sendDirect({
          type: 'error',
          code: 'FORBIDDEN',
          error: 'Only the host or co-host can clear the entire whiteboard.',
        });
        return;
      }
      studyStore.clearWhiteboard(room);
      broadcastRoom(room.id, { type: 'wb:cleared', by: member.username });
      break;
    }

    case 'wb:cursor': {
      if (throttle) {
        const now = Date.now();
        if (now - throttle.lastCursorAt < 55) return; // ~18 Hz throttle
        throttle.lastCursorAt = now;
      }
      if (typeof msg.x !== 'number' || typeof msg.y !== 'number') return;
      broadcastRoom(
        room.id,
        {
          type: 'wb:cursor',
          uid,
          username: member.username,
          color: typeof msg.color === 'string' ? msg.color.slice(0, 20) : '#2563EB',
          x: Math.round(msg.x),
          y: Math.round(msg.y),
        },
        excludeWs ? { excludeWs } : undefined,
      );
      break;
    }

    // Shared Flashcards
    case 'card:add': {
      const card = studyStore.addFlashcard(room, {
        id: typeof msg.id === 'string' ? msg.id : undefined,
        front: String(msg.front ?? ''),
        back: String(msg.back ?? ''),
        hint: typeof msg.hint === 'string' ? msg.hint : undefined,
        tag: typeof msg.tag === 'string' ? msg.tag : undefined,
        authorUid: uid,
        authorUsername: member.username,
      });
      if (card) broadcastRoom(room.id, { type: 'card:created', card });
      break;
    }

    case 'card:delete': {
      const cardId = String(msg.cardId ?? '');
      const found = room.flashcards.find((c) => c.id === cardId);
      if (!found) return;
      if (!isStaff && found.authorUid !== uid) return;
      if (studyStore.deleteFlashcard(room, cardId)) {
        broadcastRoom(room.id, { type: 'card:deleted', cardId });
      }
      break;
    }

    // Quick Quiz Polls
    case 'poll:create': {
      const poll = studyStore.createPoll(room, {
        id: typeof msg.id === 'string' ? msg.id : undefined,
        question: String(msg.question ?? ''),
        options: Array.isArray(msg.options) ? (msg.options as string[]) : [],
        isQuiz: msg.isQuiz === true,
        correctOptionIndex:
          typeof msg.correctOptionIndex === 'number' ? msg.correctOptionIndex : null,
        authorUid: uid,
        authorUsername: member.username,
      });
      if (poll) broadcastRoom(room.id, { type: 'poll:created', poll });
      break;
    }

    case 'poll:vote': {
      const poll = studyStore.votePoll(
        room,
        String(msg.pollId ?? ''),
        uid,
        Number(msg.optionIndex),
      );
      if (poll) broadcastRoom(room.id, { type: 'poll:updated', poll });
      break;
    }

    case 'poll:close': {
      const pollId = String(msg.pollId ?? '');
      const found = room.polls.find((p) => p.id === pollId);
      if (!found) return;
      if (!isStaff && found.authorUid !== uid) return;
      const closed = studyStore.closePoll(room, pollId);
      if (closed) broadcastRoom(room.id, { type: 'poll:updated', poll: closed });
      break;
    }

    // Host & Waiting-Room Management
    case 'host:resolve_knock': {
      if (!isStaff) return;
      const targetUid = String(msg.targetUid ?? '');
      const approve = msg.approve === true;
      studyStore.resolveKnock(room, targetUid, approve);
      broadcastRoom(
        room.id,
        { type: 'knock:resolved', targetUid, approve },
        { hostsOnly: true, room },
      );
      const set = roomSockets.get(room.id);
      if (set) {
        for (const c of set) {
          if (c.state === 'knocking' && c.uid === targetUid) {
            if (approve) {
              c.state = 'joined';
              const joinedMember = studyStore.upsertMemberOnline(room, c);
              sendJson(c.ws, {
                type: 'room:init',
                snapshot: studyStore.toSnapshot(room, c.uid),
              });
              broadcastRoom(
                room.id,
                {
                  type: 'member:updated',
                  member: joinedMember,
                  peakParticipants: room.peakParticipants,
                },
                { excludeWs: c.ws },
              );
            } else {
              sendJson(c.ws, {
                type: 'knock:declined',
                reason: 'The host declined your request to join.',
              });
              c.ws.close(4003, 'Declined');
            }
          }
        }
      }
      break;
    }

    case 'host:toggle_lock': {
      if (!isStaff) return;
      const nextMode = room.lockMode === 'host_approval' ? 'open' : 'host_approval';
      studyStore.setLockMode(room, nextMode);
      broadcastRoom(room.id, { type: 'room:lock_updated', lockMode: nextMode });
      break;
    }

    case 'stage:set': {
      const canSwitch = (room.stageControlMode ?? 'host_only') === 'everyone' || isStaff;
      if (!canSwitch) {
        sendDirect({
          type: 'error',
          code: 'FORBIDDEN',
          error: 'Only the host can switch the shared group activity right now.',
        });
        return;
      }
      const nextStage = msg.stage as StudyStage;
      if (studyStore.setActiveStage(room, nextStage, member.username)) {
        broadcastRoom(room.id, {
          type: 'stage:updated',
          activeStage: room.activeStage,
          stageChangedBy: room.stageChangedBy,
        });
      }
      break;
    }

    case 'host:stage_control': {
      if (!isStaff) return;
      const nextMode: StageControlMode =
        room.stageControlMode === 'everyone' ? 'host_only' : 'everyone';
      studyStore.setStageControlMode(room, nextMode);
      broadcastRoom(room.id, {
        type: 'stage:control_updated',
        stageControlMode: nextMode,
      });
      break;
    }

    case 'host:regen_code': {
      if (!isStaff) return;
      const inviteCode = studyStore.regenerateInviteCode(room);
      broadcastRoom(room.id, { type: 'room:code_updated', inviteCode });
      break;
    }

    case 'host:toggle_cohost': {
      if (!isHost) return;
      const targetUid = String(msg.targetUid ?? '');
      if (studyStore.toggleCohost(room, targetUid)) {
        const updatedMember = room.members[targetUid];
        if (updatedMember) {
          broadcastRoom(room.id, {
            type: 'member:updated',
            member: updatedMember,
            cohostUids: room.cohostUids,
          });
        }
      }
      break;
    }

    case 'host:kick': {
      if (!isStaff) return;
      const targetUid = String(msg.targetUid ?? '');
      if (targetUid === room.hostUid) return;
      if (!isHost && room.cohostUids.includes(targetUid)) return;
      if (studyStore.kickMember(room, targetUid)) {
        const set = roomSockets.get(room.id);
        if (set) {
          for (const c of set) {
            if (c.uid === targetUid) {
              sendJson(c.ws, {
                type: 'room:kicked',
                reason: 'You were removed from this study group by the host.',
              });
              c.ws.close(4003, 'Kicked');
            }
          }
        }
        const kickedMember = room.members[targetUid];
        if (kickedMember) {
          broadcastRoom(room.id, { type: 'member:updated', member: kickedMember });
        }
      }
      break;
    }

    case 'host:end_room': {
      if (!isHost) {
        sendDirect({
          type: 'error',
          code: 'FORBIDDEN',
          error: 'Only the room host can end and archive the session early.',
        });
        return;
      }
      const recap = studyStore.archiveRoom(room.id, true);
      if (recap) {
        broadcastRoom(room.id, {
          type: 'room:archived',
          recap,
          archivedAt: room.archivedAt,
          endedEarly: true,
        });
      }
      break;
    }

    default:
      break;
  }
}

export function attachStudyGroupsWebSocket(server: http.Server) {
  const wsPkg = 'ws';
  void import(wsPkg).then(({ WebSocketServer }: typeof import('ws')) => {
    initStudyGroupsWebSocket(server, WebSocketServer);
  });
}

function initStudyGroupsWebSocket(
  server: http.Server,
  WebSocketServer: typeof import('ws').WebSocketServer,
) {
  const wss = new WebSocketServer({
    server,
    path: '/ws/study-groups',
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  // Wire server lifecycle events (5-min warning, hard 2h expiry, Pomodoro phase end)
  studyStore.setLifecycleHandlers({
    onWarning: (room, remainingSeconds) => {
      broadcastRoom(room.id, {
        type: 'room:warning',
        remainingSeconds,
        message: '5 minutes remaining before this study group auto-archives into a read-only recap.',
      });
      for (const memberUid of Object.keys(room.members)) {
        notificationStore.create({
          recipientId: memberUid,
          actorId: 'system',
          type: 'study_group_expiring',
          title: 'Study group ending soon',
          message: `"${room.title}" auto-archives in 5 minutes.`,
          targetType: 'study_group',
          targetId: room.id,
          targetUrl: `/study/${encodeURIComponent(room.id)}`,
          idempotencyKey: `sg_warn:${room.id}:${memberUid}`,
        });
      }
    },
    onArchived: (room, recap) => {
      broadcastRoom(room.id, {
        type: 'room:archived',
        recap,
        archivedAt: room.archivedAt,
        endedEarly: false,
      });
      // Notify any waiting knockers too
      const set = roomSockets.get(room.id);
      if (set) {
        for (const c of set) {
          if (c.state === 'knocking') {
            sendJson(c.ws, {
              type: 'knock:declined',
              reason: 'This study group has ended and been archived.',
            });
          }
        }
      }
    },
    onPomodoroPhaseEnd: (room) => {
      broadcastRoom(room.id, {
        type: 'timer:state',
        pomodoro: room.pomodoro,
        serverNow: Date.now(),
        phaseCompleted: true,
      });
    },
  });

  wss.on('connection', (ws: WebSocket) => {
    let clientMeta: ClientMeta | null = null;
    let authed = false;

    const authTimeout = setTimeout(() => {
      if (!authed) {
        sendJson(ws, { type: 'error', code: 'AUTH_TIMEOUT', error: 'Authentication timed out.' });
        ws.close(4001, 'Auth timeout');
      }
    }, 10_000);

    ws.on('message', async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      if (type === 'ping') {
        sendJson(ws, { type: 'pong', serverNow: Date.now() });
        return;
      }

      // First message MUST authenticate & join/knock a room
      if (!authed) {
        if (type !== 'auth:join' && type !== 'auth:knock') {
          sendJson(ws, { type: 'error', code: 'AUTH_REQUIRED', error: 'Authenticate first.' });
          return;
        }
        const idToken = typeof msg.idToken === 'string' ? msg.idToken : '';
        const roomId = typeof msg.roomId === 'string' ? msg.roomId : '';
        const inviteCode = typeof msg.inviteCode === 'string' ? msg.inviteCode : undefined;
        const profile = (msg.profile && typeof msg.profile === 'object'
          ? msg.profile
          : {}) as Record<string, unknown>;

        if (!VALID_ROOM_ID.test(roomId)) {
          sendJson(ws, { type: 'error', code: 'NOT_FOUND', error: 'Study group not found.' });
          ws.close(4004, 'Not found');
          return;
        }

        let fbIdentity: VerifiedFirebaseIdentity;
        try {
          fbIdentity = await verifyFirebaseIdToken(idToken);
          if (!fbIdentity.emailVerified) {
            sendJson(ws, {
              type: 'error',
              code: 'EMAIL_UNVERIFIED',
              error: 'Verify your email before joining a study group.',
            });
            ws.close(4003, 'Email unverified');
            return;
          }
        } catch {
          sendJson(ws, { type: 'error', code: 'AUTH_INVALID', error: 'Invalid sign-in token.' });
          ws.close(4001, 'Invalid token');
          return;
        }

        const room = studyStore.getRoom(roomId);
        if (!room) {
          sendJson(ws, { type: 'error', code: 'NOT_FOUND', error: 'Study group not found.' });
          ws.close(4004, 'Not found');
          return;
        }

        clearTimeout(authTimeout);
        authed = true;

        const username =
          (typeof profile.username === 'string' && profile.username.trim()) ||
          fbIdentity.email.split('@')[0] ||
          'student';
        const displayName =
          (typeof profile.displayName === 'string' && profile.displayName.trim()) ||
          fbIdentity.displayName ||
          `@${username}`;

        // If archived, send read-only snapshot if allowed
        if (room.status === 'archived') {
          const canView =
            room.visibility === 'public' ||
            Boolean(room.members[fbIdentity.uid]) ||
            (inviteCode && inviteCode.toUpperCase() === room.inviteCode.toUpperCase());
          if (!canView) {
            sendJson(ws, {
              type: 'error',
              code: 'FORBIDDEN',
              error: 'This archived study group is private.',
            });
            ws.close(4003, 'Private');
            return;
          }
          sendJson(ws, { type: 'room:init', snapshot: studyStore.toSnapshot(room, fbIdentity.uid) });
          return;
        }

        const check = studyStore.canJoinDirectly(room, fbIdentity.uid, inviteCode);
        if (!check.ok) {
          if (check.code === 'KNOCK_REQUIRED' && type === 'auth:knock') {
            clientMeta = {
              ws,
              uid: fbIdentity.uid,
              username,
              displayName,
              avatarUrl: typeof profile.avatarUrl === 'string' ? profile.avatarUrl : undefined,
              avatarColor: typeof profile.avatarColor === 'string' ? profile.avatarColor : undefined,
              avatarPreset:
                typeof profile.avatarPreset === 'string' ? profile.avatarPreset : undefined,
              roomId: room.id,
              state: 'knocking',
              lastCursorAt: 0,
              lastMsgAt: 0,
            };
            addSocketToRoom(room.id, clientMeta);
            const knock = studyStore.addKnock(room, {
              uid: clientMeta.uid,
              username: clientMeta.username,
              displayName: clientMeta.displayName,
              avatarUrl: clientMeta.avatarUrl,
              avatarColor: clientMeta.avatarColor,
              avatarPreset: clientMeta.avatarPreset,
              note: typeof msg.note === 'string' ? msg.note : '',
            });
            sendJson(ws, { type: 'knock:waiting', roomTitle: room.title });
            broadcastRoom(
              room.id,
              { type: 'knock:received', knock },
              { hostsOnly: true, room },
            );
            return;
          }

          sendJson(ws, { type: 'error', code: check.code, error: check.error });
          ws.close(4003, check.code);
          return;
        }

        // Complete join
        clientMeta = {
          ws,
          uid: fbIdentity.uid,
          username,
          displayName,
          avatarUrl: typeof profile.avatarUrl === 'string' ? profile.avatarUrl : undefined,
          avatarColor: typeof profile.avatarColor === 'string' ? profile.avatarColor : undefined,
          avatarPreset: typeof profile.avatarPreset === 'string' ? profile.avatarPreset : undefined,
          roomId: room.id,
          state: 'joined',
          lastCursorAt: 0,
          lastMsgAt: 0,
        };
        const wasAlreadyMember = Boolean(room.members[clientMeta.uid]);
        addSocketToRoom(room.id, clientMeta);
        const member = studyStore.upsertMemberOnline(room, clientMeta);

        if (!wasAlreadyMember && room.hostUid && room.hostUid !== clientMeta.uid) {
          notificationStore.create({
            recipientId: room.hostUid,
            actorId: clientMeta.uid,
            actorUsername: clientMeta.username,
            actorDisplayName: clientMeta.displayName,
            actorAvatarUrl: clientMeta.avatarUrl,
            type: 'study_group_join',
            title: 'New study participant',
            message: `${clientMeta.displayName} joined your study group "${room.title}"`,
            targetType: 'study_group',
            targetId: room.id,
            targetUrl: `/study/${encodeURIComponent(room.id)}`,
            groupKey: `sg_join:${room.id}`,
            idempotencyKey: `sg_join:${room.id}:${clientMeta.uid}`,
          });
        }

        sendJson(ws, { type: 'room:init', snapshot: studyStore.toSnapshot(room, clientMeta.uid) });
        broadcastRoom(
          room.id,
          { type: 'member:updated', member, peakParticipants: room.peakParticipants },
          { excludeWs: ws },
        );
        return;
      }

      // Authenticated room events below
      if (!clientMeta || clientMeta.state !== 'joined') return;
      const room = studyStore.getRoom(clientMeta.roomId);
      if (!room) return;

      // Reject all mutations once archived (read-only guarantee)
      if (room.status === 'archived') {
        sendJson(ws, {
          type: 'error',
          code: 'ARCHIVED',
          error: 'This study group is archived and read-only.',
        });
        return;
      }

      applyStudyRoomAction(room, clientMeta.uid, msg, {
        excludeWs: ws,
        sendDirect: (payload) => sendJson(ws, payload),
        throttle: clientMeta,
      });
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (!clientMeta) return;
      const meta = clientMeta;
      removeSocketFromRoom(meta);
      const room = studyStore.getRoom(meta.roomId);
      if (!room) return;

      if (meta.state === 'knocking') {
        room.pendingKnocks = room.pendingKnocks.filter((k) => k.uid !== meta.uid);
        broadcastRoom(
          room.id,
          { type: 'knock:resolved', targetUid: meta.uid, approve: false },
          { hostsOnly: true, room },
        );
        return;
      }

      if (!hasOtherJoinedSocket(meta.roomId, meta.uid, ws)) {
        studyStore.setMemberOffline(room, meta.uid);
        const m = room.members[meta.uid];
        if (m) {
          broadcastRoom(room.id, { type: 'member:updated', member: m });
        }
      }
    });
  });

  return wss;
}
