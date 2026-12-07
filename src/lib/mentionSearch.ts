import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { auth, db } from './firebase';
import type { AvatarColorId, AvatarPresetId } from './validation';

export type MentionCandidate = {
  uid: string;
  username: string;
  displayName?: string;
  avatarColor?: AvatarColorId;
  avatarPreset?: AvatarPresetId;
  avatarUrl?: string;
  /** True when user is already participating in the current thread or study room */
  isLocal?: boolean;
};

const VALID_COLORS = new Set<string>([
  'amber',
  'cobalt',
  'emerald',
  'indigo',
  'rose',
  'sky',
  'slate',
  'violet',
]);

const VALID_PRESETS = new Set<string>([
  'atom',
  'book',
  'code',
  'compass',
  'gamepad',
  'initials',
  'palette',
  'star',
]);

function normalizeColor(v: unknown): AvatarColorId {
  return typeof v === 'string' && VALID_COLORS.has(v) ? (v as AvatarColorId) : 'cobalt';
}

function normalizePreset(v: unknown): AvatarPresetId {
  return typeof v === 'string' && VALID_PRESETS.has(v) ? (v as AvatarPresetId) : 'initials';
}

/**
 * Queries real students matching a username/display-name prefix.
 * Combines local conversation candidates, verified backend directory (public fields only),
 * and Firestore public `profiles` collection. Never returns emails or private PII.
 */
export async function searchMentionableUsers(
  rawQuery: string,
  opts?: {
    localCandidates?: MentionCandidate[];
    excludeUid?: string;
    maxResults?: number;
  },
): Promise<MentionCandidate[]> {
  const q = rawQuery.trim().replace(/^@+/, '').toLowerCase();
  const maxResults = Math.min(12, Math.max(1, opts?.maxResults ?? 6));
  if (!q) return [];

  const byHandle = new Map<string, MentionCandidate>();
  const addCandidate = (c: MentionCandidate, preferLocal = false) => {
    const handle = c.username.trim().replace(/^@+/, '');
    if (!handle) return;
    const key = handle.toLowerCase();
    if (opts?.excludeUid && c.uid === opts.excludeUid) return;
    const existing = byHandle.get(key);
    if (!existing) {
      byHandle.set(key, {
        ...c,
        username: handle,
        avatarColor: normalizeColor(c.avatarColor),
        avatarPreset: normalizePreset(c.avatarPreset),
        isLocal: Boolean(c.isLocal || preferLocal),
      });
    } else {
      byHandle.set(key, {
        uid: existing.uid || c.uid,
        username: existing.username || handle,
        displayName: existing.displayName || c.displayName,
        avatarColor: existing.avatarColor ?? normalizeColor(c.avatarColor),
        avatarPreset: existing.avatarPreset ?? normalizePreset(c.avatarPreset),
        avatarUrl: existing.avatarUrl || c.avatarUrl,
        isLocal: Boolean(existing.isLocal || c.isLocal || preferLocal),
      });
    }
  };

  // 1. Local participants in current thread / room (instant, ranked highest)
  for (const c of opts?.localCandidates ?? []) {
    const u = c.username.toLowerCase();
    const d = (c.displayName ?? '').toLowerCase();
    if (u.includes(q) || d.includes(q)) {
      addCandidate(c, true);
    }
  }

  // 2. Parallel server directory + Firestore public profiles prefix query
  const serverPromise = (async () => {
    try {
      const user = auth.currentUser;
      if (!user) return;
      const token = await user.getIdToken();
      const res = await fetch(
        `/api/notifications/mention-search?q=${encodeURIComponent(q)}&limit=${maxResults}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        users?: MentionCandidate[];
      } | null;
      for (const u of data?.users ?? []) {
        addCandidate(u);
      }
    } catch {
      // Non-fatal
    }
  })();

  const firestorePromise = (async () => {
    try {
      const end = `${q}\uf8ff`;
      const qRef = query(
        collection(db, 'profiles'),
        where('usernameLower', '>=', q),
        where('usernameLower', '<=', end),
        orderBy('usernameLower', 'asc'),
        limit(maxResults),
      );
      const snap = await getDocs(qRef);
      for (const docSnap of snap.docs) {
        const d = docSnap.data();
        if (typeof d.username !== 'string' || !d.username.trim()) continue;
        addCandidate({
          uid: docSnap.id,
          username: d.username.trim(),
          displayName: typeof d.displayName === 'string' ? d.displayName.trim() : undefined,
          avatarColor: normalizeColor(d.avatarColor),
          avatarPreset: normalizePreset(d.avatarPreset),
          avatarUrl: typeof d.avatarUrl === 'string' ? d.avatarUrl : undefined,
        });
      }
    } catch {
      // Fallback: if usernameLower index/field missing on older docs, try `usernames` collection
      try {
        const end = `${q}\uf8ff`;
        const uRef = query(
          collection(db, 'usernames'),
          where('__name__', '>=', q),
          where('__name__', '<=', end),
          limit(maxResults),
        );
        const snap = await getDocs(uRef);
        for (const docSnap of snap.docs) {
          const d = docSnap.data();
          const uid = typeof d.uid === 'string' ? d.uid : '';
          if (!uid) continue;
          addCandidate({
            uid,
            username: typeof d.username === 'string' && d.username ? d.username : docSnap.id,
          });
        }
      } catch {
        // Silent fallback
      }
    }
  })();

  await Promise.allSettled([serverPromise, firestorePromise]);

  const list = Array.from(byHandle.values());
  list.sort((a, b) => {
    // 1. Local thread/room members first
    if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
    // 2. Exact prefix match on username next
    const aStarts = a.username.toLowerCase().startsWith(q);
    const bStarts = b.username.toLowerCase().startsWith(q);
    if (aStarts !== bStarts) return aStarts ? -1 : 1;
    // 3. Alphabetical
    return a.username.toLowerCase().localeCompare(b.username.toLowerCase());
  });

  return list.slice(0, maxResults);
}

export type ActiveMentionMatch = {
  query: string;
  /** Index of the `@` character */
  startIndex: number;
  /** Caret end index where query ends */
  endIndex: number;
};

/**
 * Detects if the caret is currently typing an `@mention` (at least 1 letter/char after `@`).
 * Ignores email addresses (e.g. `name@domain`).
 */
export function getActiveMention(text: string, caretIndex: number | null): ActiveMentionMatch | null {
  const pos = caretIndex === null || caretIndex < 0 ? text.length : Math.min(caretIndex, text.length);
  const before = text.slice(0, pos);
  const match = before.match(/(^|[\s([{"'.,!?;:])@([a-zA-Z0-9_.-]{1,24})$/);
  if (!match) return null;
  const queryText = match[2];
  if (!queryText) return null;
  const startIndex = pos - queryText.length - 1;
  return {
    query: queryText,
    startIndex,
    endIndex: pos,
  };
}

export function insertMentionIntoText(
  text: string,
  match: ActiveMentionMatch,
  username: string,
): { nextText: string; nextCaret: number } {
  const prefix = text.slice(0, match.startIndex);
  const suffix = text.slice(match.endIndex);
  const needsSpace = suffix.length === 0 || !/^\s/.test(suffix);
  const inserted = `@${username}${needsSpace ? ' ' : ''}`;
  const nextText = `${prefix}${inserted}${suffix}`;
  return {
    nextText,
    nextCaret: prefix.length + inserted.length,
  };
}
