import { auth } from './firebase';
import type {
  CreateStudyRoomInput,
  StudyRecap,
  StudyRoomSnapshot,
  StudyRoomSummary,
} from './studyGroupTypes';

async function getAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to use Study Groups.');
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

async function parseError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (typeof data?.error === 'string' && data.error.trim()) return data.error;
  } catch {
    // Non-JSON response
  }
  return fallback;
}

export type StudyRoomsListResponse = {
  serverNow: number;
  livePublic: StudyRoomSummary[];
  myRooms: StudyRoomSummary[];
  archived: StudyRoomSummary[];
};

export async function fetchStudyRooms(): Promise<StudyRoomsListResponse> {
  const headers = await getAuthHeader();
  const res = await fetch('/api/study-groups', { headers });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Could not load study groups.'));
  }
  return (await res.json()) as StudyRoomsListResponse;
}

export async function createStudyRoom(
  input: CreateStudyRoomInput,
): Promise<{ room: StudyRoomSummary; inviteCode: string }> {
  const headers = await getAuthHeader();
  const res = await fetch('/api/study-groups', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Could not create study group.'));
  }
  return (await res.json()) as { room: StudyRoomSummary; inviteCode: string };
}

export async function lookupStudyRoomByCode(
  code: string,
): Promise<{ room: StudyRoomSummary; code: string }> {
  const headers = await getAuthHeader();
  const res = await fetch('/api/study-groups/lookup-code', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: code.trim().toUpperCase() }),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'No study group found for that invite code.'));
  }
  return (await res.json()) as { room: StudyRoomSummary; code: string };
}

export type StudyRoomAccessResponse =
  | { access: 'archived'; snapshot: StudyRoomSnapshot }
  | { access: 'ok'; summary: StudyRoomSummary }
  | {
      access: 'CODE_REQUIRED' | 'KNOCK_REQUIRED' | 'ROOM_FULL' | 'KICKED' | 'FORBIDDEN';
      error?: string;
      summary: StudyRoomSummary;
    };

export async function fetchStudyRoomAccess(
  roomId: string,
  inviteCode?: string,
): Promise<StudyRoomAccessResponse> {
  const headers = await getAuthHeader();
  const qs = inviteCode ? `?code=${encodeURIComponent(inviteCode.trim().toUpperCase())}` : '';
  const res = await fetch(`/api/study-groups/${encodeURIComponent(roomId)}${qs}`, { headers });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Could not access study group.'));
  }
  return (await res.json()) as StudyRoomAccessResponse;
}

export async function endStudyRoomEarly(
  roomId: string,
): Promise<{ archived: boolean; recap: StudyRecap | null }> {
  const headers = await getAuthHeader();
  const res = await fetch(`/api/study-groups/${encodeURIComponent(roomId)}/end`, {
    method: 'POST',
    headers,
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Could not end this study group.'));
  }
  return (await res.json()) as { archived: boolean; recap: StudyRecap | null };
}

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

export async function joinStudyRoomHttp(
  roomId: string,
  payload: {
    mode: 'join' | 'knock';
    inviteCode?: string;
    note?: string;
    profile: StudyRoomClientProfile;
  },
): Promise<StudyRoomHttpJoinResponse> {
  const headers = await getAuthHeader();
  const res = await fetch(`/api/study-groups/${encodeURIComponent(roomId)}/join`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    return {
      type: 'error',
      code: typeof data.code === 'string' ? data.code : undefined,
      error:
        typeof data.error === 'string' && data.error.trim()
          ? data.error
          : 'Could not join this study group.',
    };
  }
  return data as StudyRoomHttpJoinResponse;
}

export type StudyRoomHttpSnapshotResponse =
  | { type: 'room:init'; snapshot: StudyRoomSnapshot }
  | { type: 'knock:waiting'; roomTitle: string }
  | { type: 'knock:declined'; reason: string }
  | { type: 'room:kicked'; reason: string }
  | { type: 'error'; code?: string; error: string };

export async function fetchStudyRoomSnapshotHttp(
  roomId: string,
  inviteCode?: string,
): Promise<StudyRoomHttpSnapshotResponse> {
  const headers = await getAuthHeader();
  const qs = inviteCode ? `?code=${encodeURIComponent(inviteCode.trim().toUpperCase())}` : '';
  const res = await fetch(`/api/study-groups/${encodeURIComponent(roomId)}/snapshot${qs}`, {
    headers,
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    return {
      type: 'error',
      code: typeof data.code === 'string' ? data.code : undefined,
      error:
        typeof data.error === 'string' && data.error.trim()
          ? data.error
          : 'Could not refresh study group.',
    };
  }
  return data as StudyRoomHttpSnapshotResponse;
}

export async function sendStudyRoomActionHttp(
  roomId: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; snapshot?: StudyRoomSnapshot; error?: string; code?: string }> {
  const headers = await getAuthHeader();
  const res = await fetch(`/api/study-groups/${encodeURIComponent(roomId)}/action`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    return {
      ok: false,
      code: typeof data.code === 'string' ? data.code : undefined,
      error:
        typeof data.error === 'string' && data.error.trim()
          ? data.error
          : 'Action failed.',
    };
  }
  return {
    ok: true,
    snapshot: data.snapshot as StudyRoomSnapshot | undefined,
  };
}

export async function leaveStudyRoomHttp(roomId: string): Promise<void> {
  try {
    const headers = await getAuthHeader();
    await fetch(`/api/study-groups/${encodeURIComponent(roomId)}/leave`, {
      method: 'POST',
      headers,
      keepalive: true,
    });
  } catch {
    // Best effort on unmount
  }
}

export async function downloadStudyRecapMarkdown(roomId: string, title: string): Promise<void> {
  const headers = await getAuthHeader();
  const res = await fetch(`/api/study-groups/${encodeURIComponent(roomId)}/recap.md`, { headers });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Could not download Markdown recap.'));
  }
  const text = await res.text();
  triggerBlobDownload(text, `${slugify(title || roomId)}-recap.md`, 'text/markdown;charset=utf-8');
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
