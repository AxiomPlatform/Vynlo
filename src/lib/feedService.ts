import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  type DocumentData,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  type QueryDocumentSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { emitNotificationEvent, extractMentionedUsernames } from './notificationApi';
import type { StudentProfile } from './profileService';
import {
  getSafeHttpsHref,
  MAX_TAGS_PER_POST,
  sanitizeTagList,
  stripFormattingToPlainText,
  validateExternalImageUrl,
  validateHttpsUrl,
  type ExternalLinkMeta,
} from './richText';
import {
  ALLOWED_INTERESTS,
  type AvatarColorId,
  type AvatarPresetId,
  type InterestOption,
} from './validation';

// Synchronized with firestore.rules
export const POST_MAX_LENGTH = 3000;
export const POST_FORMATTED_MAX_LENGTH = 4500;
export const POST_TITLE_MAX_LENGTH = 160;
export const WHAT_I_TRIED_MAX_LENGTH = 1000;
export const POLL_QUESTION_MAX_LENGTH = 200;
export const POLL_OPTION_MAX_LENGTH = 100;
export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 6;
export const COMMENT_MAX_LENGTH = 1000;
export const REPORT_DETAILS_MAX = 500;
export const FEED_PAGE_SIZE = 10;
export const COMMENTS_LIMIT = 50;
export const SAVED_POSTS_LIMIT = 30;
export const DRAFTS_LIMIT = 20;

export type PostType = 'general' | 'question' | 'poll' | 'resource' | 'study';
export type ComposerPostType = 'general' | 'question' | 'poll' | 'resource';
export type FeedFilter = 'all' | 'questions' | 'discussions' | 'polls' | 'resources';
export type PostTopic = '' | InterestOption;

export type PollDurationId = 'none' | '1h' | '6h' | '24h' | '72h' | '168h';

export const POLL_DURATION_OPTIONS: { id: PollDurationId; label: string; ms: number | null }[] = [
  { id: 'none', label: 'No closing time', ms: null },
  { id: '1h', label: '1 hour', ms: 60 * 60 * 1000 },
  { id: '6h', label: '6 hours', ms: 6 * 60 * 60 * 1000 },
  { id: '24h', label: '1 day', ms: 24 * 60 * 60 * 1000 },
  { id: '72h', label: '3 days', ms: 3 * 24 * 60 * 60 * 1000 },
  { id: '168h', label: '7 days', ms: 7 * 24 * 60 * 60 * 1000 },
];

export const COMPOSER_POST_TYPES: {
  id: ComposerPostType;
  label: string;
  shortLabel: string;
  description: string;
  placeholder: string;
}[] = [
  {
    id: 'general',
    label: 'General post',
    shortLabel: 'General',
    description: 'Share everyday thoughts, hobbies, updates, or non-study discussions',
    placeholder: "What's on your mind? Share a casual update, hobby, win, or general topic...",
  },
  {
    id: 'question',
    label: 'Question',
    shortLabel: 'Question',
    description: 'Ask for help and mark an accepted answer',
    placeholder: 'Explain the problem clearly. Add formulas, steps, or context so peers can help...',
  },
  {
    id: 'poll',
    label: 'Poll',
    shortLabel: 'Poll',
    description: 'Gather opinions with 2 to 6 voting options',
    placeholder: 'Add optional context or background for your poll...',
  },
  {
    id: 'resource',
    label: 'Resource',
    shortLabel: 'Resource',
    description: 'Share a helpful HTTPS link, article, or video',
    placeholder: 'Tell classmates why this resource is useful and what they will learn from it...',
  },
];

// Kept for backwards compatibility with legacy 'study' posts
export const POST_TYPE_OPTIONS: {
  id: PostType;
  label: string;
  shortLabel: string;
  placeholder: string;
}[] = [
  {
    id: 'general',
    label: 'General post',
    shortLabel: 'General',
    placeholder: "What's on your mind? Share a casual update, hobby, win, or general topic...",
  },
  {
    id: 'question',
    label: 'Question',
    shortLabel: 'Question',
    placeholder: 'Ask a clear question and share what you have tried so far...',
  },
  {
    id: 'poll',
    label: 'Poll',
    shortLabel: 'Poll',
    placeholder: 'Add optional context for your poll...',
  },
  {
    id: 'resource',
    label: 'Resource',
    shortLabel: 'Resource',
    placeholder: 'Explain why this resource is helpful...',
  },
  {
    id: 'study',
    label: 'Study discussion',
    shortLabel: 'Study discussion',
    placeholder: 'Share study notes, revision methods, or start a subject discussion...',
  },
];

export const REPORT_REASONS = [
  { id: 'harassment', label: 'Harassment or bullying' },
  { id: 'inappropriate', label: 'Inappropriate or unsafe content' },
  { id: 'spam', label: 'Spam or self-promotion' },
  { id: 'misinformation', label: 'Misleading or harmful advice' },
  { id: 'self_harm', label: 'Self-harm or safety concern' },
  { id: 'other', label: 'Other guideline concern' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['id'];

export type PollOption = {
  id: string;
  text: string;
  votes: number;
};

export type PostPoll = {
  question: string;
  options: PollOption[];
  allowMultiple: boolean;
  totalVoters: number;
  closesAt: Timestamp | null;
};

export type FeedPost = {
  id: string;
  authorId: string;
  authorUsername: string;
  authorAvatarColor: AvatarColorId;
  authorAvatarPreset: AvatarPresetId;
  type: PostType;
  topic: PostTopic;
  title: string;
  content: string;
  formattedContent: string;
  tags: string[];
  whatITried: string;
  externalLink: ExternalLinkMeta | null;
  imageUrl: string;
  poll: PostPoll | null;
  reactionCount: number;
  commentCount: number;
  acceptedCommentId: string;
  isEdited: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
};

export type CreatePostInput = {
  type: PostType;
  topic: PostTopic;
  title?: string;
  formattedContent: string;
  tags?: string[];
  whatITried?: string;
  externalLink?: ExternalLinkMeta | null;
  imageUrl?: string;
  poll?: {
    question: string;
    options: string[];
    allowMultiple: boolean;
    duration: PollDurationId;
  } | null;
};

export type UpdatePostInput = {
  type: PostType;
  topic: PostTopic;
  title?: string;
  formattedContent: string;
  tags?: string[];
  whatITried?: string;
  externalLink?: ExternalLinkMeta | null;
  imageUrl?: string;
};

export type PostDraft = {
  id: string;
  uid: string;
  type: ComposerPostType;
  topic: PostTopic;
  title: string;
  formattedContent: string;
  tags: string[];
  whatITried: string;
  externalLink: ExternalLinkMeta | null;
  imageUrl: string;
  includePoll: boolean;
  pollQuestion: string;
  pollOptions: string[];
  pollAllowMultiple: boolean;
  pollDuration: PollDurationId;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
};

export type SaveDraftInput = Omit<PostDraft, 'id' | 'uid' | 'createdAt' | 'updatedAt'> & {
  id?: string;
};

export type FeedComment = {
  id: string;
  postId: string;
  authorId: string;
  authorUsername: string;
  authorAvatarColor: AvatarColorId;
  authorAvatarPreset: AvatarPresetId;
  content: string;
  isEdited: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
};

export type SavedPostEntry = {
  postId: string;
  savedAt: Timestamp | null;
  post: FeedPost | null;
};

export type FeedPageResult = {
  posts: FeedPost[];
  cursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
  reactedIds: Record<string, boolean>;
  savedIds: Record<string, boolean>;
  pollVotesByPost: Record<string, string[]>;
  usedClientFilterFallback: boolean;
};

export const REPORT_COOLDOWN_MS = 5 * 60 * 1000;

export function formatCooldownDuration(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(safe / 60);
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export class ReportCooldownError extends Error {
  readonly retryAfterSeconds: number;
  readonly cooldownEndsAt: number;

  constructor(retryAfterSeconds: number, cooldownEndsAt?: number) {
    const safeSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
    super(
      `You can submit one report every 5 minutes. Please wait ${formatCooldownDuration(safeSeconds)}.`,
    );
    this.name = 'ReportCooldownError';
    this.retryAfterSeconds = safeSeconds;
    this.cooldownEndsAt = cooldownEndsAt ?? Date.now() + safeSeconds * 1000;
  }
}

function reportCooldownStorageKey(uid: string): string {
  return `vynlo_report_cooldown_until_${uid}`;
}

export function getLocalReportCooldown(uid: string): {
  onCooldown: boolean;
  retryAfterSeconds: number;
  cooldownEndsAt: number | null;
} {
  if (!uid || typeof window === 'undefined') {
    return { onCooldown: false, retryAfterSeconds: 0, cooldownEndsAt: null };
  }
  try {
    const raw = window.localStorage.getItem(reportCooldownStorageKey(uid));
    const endsAt = raw ? Number(raw) : 0;
    if (!Number.isFinite(endsAt) || endsAt <= Date.now()) {
      if (raw) window.localStorage.removeItem(reportCooldownStorageKey(uid));
      return { onCooldown: false, retryAfterSeconds: 0, cooldownEndsAt: null };
    }
    const retryAfterSeconds = Math.ceil((endsAt - Date.now()) / 1000);
    return { onCooldown: true, retryAfterSeconds, cooldownEndsAt: endsAt };
  } catch {
    return { onCooldown: false, retryAfterSeconds: 0, cooldownEndsAt: null };
  }
}

export function setLocalReportCooldownEndsAt(uid: string, endsAtMs: number): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    if (endsAtMs <= Date.now()) {
      window.localStorage.removeItem(reportCooldownStorageKey(uid));
    } else {
      window.localStorage.setItem(reportCooldownStorageKey(uid), String(Math.floor(endsAtMs)));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchServerReportCooldown(uid: string): Promise<{
  onCooldown: boolean;
  retryAfterSeconds: number;
  cooldownEndsAt: number | null;
}> {
  const local = getLocalReportCooldown(uid);
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return local;
    const resp = await fetch('/api/mod/intake/report-cooldown', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) return local;
    const data = (await resp.json().catch(() => null)) as {
      onCooldown?: boolean;
      retryAfterSeconds?: number;
      cooldownEndsAt?: number | null;
    } | null;
    if (data?.onCooldown && typeof data.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0) {
      const serverEndsAt =
        typeof data.cooldownEndsAt === 'number' && data.cooldownEndsAt > Date.now()
          ? data.cooldownEndsAt
          : Date.now() + data.retryAfterSeconds * 1000;
      const mergedEndsAt = Math.max(serverEndsAt, local.cooldownEndsAt ?? 0);
      setLocalReportCooldownEndsAt(uid, mergedEndsAt);
      return {
        onCooldown: true,
        retryAfterSeconds: Math.ceil((mergedEndsAt - Date.now()) / 1000),
        cooldownEndsAt: mergedEndsAt,
      };
    }
    return local;
  } catch {
    return local;
  }
}

export class DuplicateReportError extends Error {
  constructor() {
    super('You have already submitted a report for this content.');
    this.name = 'DuplicateReportError';
  }
}

export class AlreadyVotedError extends Error {
  constructor() {
    super('You have already voted on this poll.');
    this.name = 'AlreadyVotedError';
  }
}

export function getPostTypeLabel(type: PostType): string {
  return POST_TYPE_OPTIONS.find((opt) => opt.id === type)?.shortLabel ?? 'Discussion';
}

function sanitizeTopic(raw: string): PostTopic {
  if (!raw) return '';
  const allowed = new Set<string>(ALLOWED_INTERESTS);
  return allowed.has(raw) ? (raw as InterestOption) : '';
}

function mapExternalLink(raw: unknown): ExternalLinkMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const safeUrl = getSafeHttpsHref(typeof obj.url === 'string' ? obj.url : '');
  if (!safeUrl) return null;

  let domain = '';
  try {
    domain = new URL(safeUrl).hostname.replace(/^www\./i, '');
  } catch {
    return null;
  }

  const safeThumb =
    typeof obj.thumbnailUrl === 'string' && obj.thumbnailUrl
      ? getSafeHttpsHref(obj.thumbnailUrl)
      : null;
  const kind =
    obj.kind === 'youtube' || obj.kind === 'article' || obj.kind === 'website'
      ? obj.kind
      : 'website';

  return {
    url: safeUrl,
    domain: typeof obj.domain === 'string' && obj.domain.trim() ? obj.domain.trim().slice(0, 120) : domain,
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 140) : domain,
    description: typeof obj.description === 'string' ? obj.description.trim().slice(0, 260) : '',
    ...(safeThumb ? { thumbnailUrl: safeThumb } : {}),
    kind,
  };
}

function mapPoll(raw: unknown): PostPoll | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.options) || obj.options.length < POLL_MIN_OPTIONS) return null;

  const options: PollOption[] = obj.options.slice(0, POLL_MAX_OPTIONS).map((item, idx) => {
    const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: typeof o.id === 'string' && o.id ? o.id : `opt_${idx}`,
      text: String(o.text ?? '').slice(0, POLL_OPTION_MAX_LENGTH),
      votes: typeof o.votes === 'number' && Number.isFinite(o.votes) ? Math.max(0, Math.floor(o.votes)) : 0,
    };
  });

  return {
    question: String(obj.question ?? '').slice(0, POLL_QUESTION_MAX_LENGTH),
    options,
    allowMultiple: Boolean(obj.allowMultiple),
    totalVoters:
      typeof obj.totalVoters === 'number' && Number.isFinite(obj.totalVoters)
        ? Math.max(0, Math.floor(obj.totalVoters))
        : 0,
    closesAt: obj.closesAt instanceof Timestamp ? obj.closesAt : null,
  };
}

function mapPostType(raw: unknown): PostType {
  if (raw === 'question' || raw === 'study' || raw === 'poll' || raw === 'resource') {
    return raw;
  }
  return 'general';
}

function mapPostDoc(snap: QueryDocumentSnapshot<DocumentData>): FeedPost {
  const d = snap.data();
  const content = String(d.content ?? '');
  const formattedContent =
    typeof d.formattedContent === 'string' && d.formattedContent.trim().length > 0
      ? d.formattedContent
      : content;
  const safeImage =
    typeof d.imageUrl === 'string' && d.imageUrl.trim()
      ? getSafeHttpsHref(d.imageUrl) ?? ''
      : '';

  return {
    id: snap.id,
    authorId: String(d.authorId ?? ''),
    authorUsername: String(d.authorUsername ?? 'student'),
    authorAvatarColor: (d.authorAvatarColor ?? 'cobalt') as AvatarColorId,
    authorAvatarPreset: (d.authorAvatarPreset ?? 'initials') as AvatarPresetId,
    type: mapPostType(d.type),
    topic: sanitizeTopic(String(d.topic ?? '')),
    title: typeof d.title === 'string' ? d.title : '',
    content,
    formattedContent,
    tags: Array.isArray(d.tags)
      ? d.tags.filter((t): t is string => typeof t === 'string').slice(0, MAX_TAGS_PER_POST)
      : [],
    whatITried: typeof d.whatITried === 'string' ? d.whatITried : '',
    externalLink: mapExternalLink(d.externalLink),
    imageUrl: safeImage,
    poll: mapPoll(d.poll),
    reactionCount: typeof d.reactionCount === 'number' ? Math.max(0, d.reactionCount) : 0,
    commentCount: typeof d.commentCount === 'number' ? Math.max(0, d.commentCount) : 0,
    acceptedCommentId: String(d.acceptedCommentId ?? ''),
    isEdited: Boolean(d.isEdited),
    createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
    updatedAt: d.updatedAt instanceof Timestamp ? d.updatedAt : null,
  };
}

function mapDraftDoc(snap: QueryDocumentSnapshot<DocumentData>): PostDraft {
  const d = snap.data();
  const type: ComposerPostType =
    d.type === 'question' || d.type === 'poll' || d.type === 'resource' ? d.type : 'general';
  const duration: PollDurationId = POLL_DURATION_OPTIONS.some((o) => o.id === d.pollDuration)
    ? (d.pollDuration as PollDurationId)
    : 'none';
  const rawOptions = Array.isArray(d.pollOptions)
    ? d.pollOptions.filter((o): o is string => typeof o === 'string').slice(0, POLL_MAX_OPTIONS)
    : ['', ''];
  while (rawOptions.length < 2) rawOptions.push('');

  return {
    id: snap.id,
    uid: String(d.uid ?? ''),
    type,
    topic: sanitizeTopic(String(d.topic ?? '')),
    title: typeof d.title === 'string' ? d.title : '',
    formattedContent: typeof d.formattedContent === 'string' ? d.formattedContent : '',
    tags: Array.isArray(d.tags)
      ? d.tags.filter((t): t is string => typeof t === 'string').slice(0, MAX_TAGS_PER_POST)
      : [],
    whatITried: typeof d.whatITried === 'string' ? d.whatITried : '',
    externalLink: mapExternalLink(d.externalLink),
    imageUrl: typeof d.imageUrl === 'string' ? d.imageUrl : '',
    includePoll: Boolean(d.includePoll),
    pollQuestion: typeof d.pollQuestion === 'string' ? d.pollQuestion : '',
    pollOptions: rawOptions,
    pollAllowMultiple: Boolean(d.pollAllowMultiple),
    pollDuration: duration,
    createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
    updatedAt: d.updatedAt instanceof Timestamp ? d.updatedAt : null,
  };
}

function mapCommentDoc(snap: QueryDocumentSnapshot<DocumentData>): FeedComment {
  const d = snap.data();
  return {
    id: snap.id,
    postId: String(d.postId ?? ''),
    authorId: String(d.authorId ?? ''),
    authorUsername: String(d.authorUsername ?? 'student'),
    authorAvatarColor: (d.authorAvatarColor ?? 'cobalt') as AvatarColorId,
    authorAvatarPreset: (d.authorAvatarPreset ?? 'initials') as AvatarPresetId,
    content: String(d.content ?? ''),
    isEdited: Boolean(d.isEdited),
    createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
    updatedAt: d.updatedAt instanceof Timestamp ? d.updatedAt : null,
  };
}

async function hydrateUserFlags(
  posts: FeedPost[],
  currentUid: string,
): Promise<{
  reactedIds: Record<string, boolean>;
  savedIds: Record<string, boolean>;
  pollVotesByPost: Record<string, string[]>;
}> {
  const reactedIds: Record<string, boolean> = {};
  const savedIds: Record<string, boolean> = {};
  const pollVotesByPost: Record<string, string[]> = {};
  if (posts.length === 0) return { reactedIds, savedIds, pollVotesByPost };

  await Promise.all(
    posts.map(async (post) => {
      try {
        const lookups: [
          Promise<DocumentData | null>,
          Promise<DocumentData | null>,
          Promise<DocumentData | null>,
        ] = [
          getDoc(doc(db, 'posts', post.id, 'reactions', currentUid)).then((s) =>
            s.exists() ? s.data() : null,
          ),
          getDoc(doc(db, 'users', currentUid, 'savedPosts', post.id)).then((s) =>
            s.exists() ? s.data() : null,
          ),
          post.poll
            ? getDoc(doc(db, 'posts', post.id, 'pollVotes', currentUid)).then((s) =>
                s.exists() ? s.data() : null,
              )
            : Promise.resolve(null),
        ];

        const [reactData, saveData, voteData] = await Promise.all(lookups);
        if (reactData) reactedIds[post.id] = true;
        if (saveData) savedIds[post.id] = true;
        if (voteData && Array.isArray(voteData.optionIds)) {
          pollVotesByPost[post.id] = voteData.optionIds.filter(
            (id): id is string => typeof id === 'string',
          );
        }
      } catch {
        // Non-fatal: defaults to false / unvoted if individual flag lookup fails
      }
    }),
  );

  return { reactedIds, savedIds, pollVotesByPost };
}

function isMissingIndexError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  const msg = 'message' in error ? String((error as { message?: unknown }).message) : '';
  return code === 'failed-precondition' || msg.toLowerCase().includes('requires an index');
}

function matchesFeedFilter(post: FeedPost, filter: FeedFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'questions') return post.type === 'question';
  if (filter === 'polls') return post.type === 'poll' || post.poll !== null;
  if (filter === 'resources') return post.type === 'resource';
  return post.type === 'general' || post.type === 'study';
}

export async function fetchFeedPage({
  filter,
  currentUid,
  pageSize = FEED_PAGE_SIZE,
  cursor = null,
}: {
  filter: FeedFilter;
  currentUid: string;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<FeedPageResult> {
  const postsCol = collection(db, 'posts');
  const fetchCount = pageSize + 1;

  try {
    const constraints =
      filter === 'questions'
        ? [where('type', '==', 'question'), orderBy('createdAt', 'desc')]
        : filter === 'polls'
          ? [where('type', '==', 'poll'), orderBy('createdAt', 'desc')]
          : filter === 'resources'
            ? [where('type', '==', 'resource'), orderBy('createdAt', 'desc')]
            : filter === 'discussions'
              ? [where('type', 'in', ['general', 'study']), orderBy('createdAt', 'desc')]
              : [orderBy('createdAt', 'desc')];

    const q = cursor
      ? query(postsCol, ...constraints, startAfter(cursor), limit(fetchCount))
      : query(postsCol, ...constraints, limit(fetchCount));

    const snapshot = await getDocs(q);
    const docs = snapshot.docs;
    const hasMore = docs.length > pageSize;
    const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;
    const posts = pageDocs.map(mapPostDoc);
    const nextCursor = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
    const { reactedIds, savedIds, pollVotesByPost } = await hydrateUserFlags(posts, currentUid);

    return {
      posts,
      cursor: nextCursor,
      hasMore,
      reactedIds,
      savedIds,
      pollVotesByPost,
      usedClientFilterFallback: false,
    };
  } catch (error) {
    if (filter !== 'all' && isMissingIndexError(error)) {
      try {
        const fallbackBatch = Math.min(30, pageSize * 3);
        const q = cursor
          ? query(
              postsCol,
              orderBy('createdAt', 'desc'),
              startAfter(cursor),
              limit(fallbackBatch + 1),
            )
          : query(postsCol, orderBy('createdAt', 'desc'), limit(fallbackBatch + 1));

        const snapshot = await getDocs(q);
        const docs = snapshot.docs;
        const hasMore = docs.length > fallbackBatch;
        const pageDocs = hasMore ? docs.slice(0, fallbackBatch) : docs;
        const allMapped = pageDocs.map(mapPostDoc);
        const filtered = allMapped.filter((p) => matchesFeedFilter(p, filter));
        const nextCursor = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
        const { reactedIds, savedIds, pollVotesByPost } = await hydrateUserFlags(
          filtered,
          currentUid,
        );

        return {
          posts: filtered,
          cursor: nextCursor,
          hasMore,
          reactedIds,
          savedIds,
          pollVotesByPost,
          usedClientFilterFallback: true,
        };
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, 'posts');
      }
    }

    handleFirestoreError(error, OperationType.LIST, 'posts');
  }
}

export async function fetchSinglePost(
  postId: string,
  currentUid: string,
): Promise<{
  post: FeedPost | null;
  reacted: boolean;
  saved: boolean;
  pollVotes: string[];
}> {
  try {
    const snap = await getDoc(doc(db, 'posts', postId));
    if (!snap.exists()) {
      return { post: null, reacted: false, saved: false, pollVotes: [] };
    }
    const post = mapPostDoc(snap as QueryDocumentSnapshot<DocumentData>);
    const { reactedIds, savedIds, pollVotesByPost } = await hydrateUserFlags([post], currentUid);
    return {
      post,
      reacted: Boolean(reactedIds[postId]),
      saved: Boolean(savedIds[postId]),
      pollVotes: pollVotesByPost[postId] ?? [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `posts/${postId}`);
  }
}

function buildValidatedExternalLink(raw: ExternalLinkMeta | null | undefined): ExternalLinkMeta | null {
  if (!raw || !raw.url.trim()) return null;
  const checked = validateHttpsUrl(raw.url);
  if (!checked.valid) {
    throw new Error(checked.error);
  }
  const safeThumb = raw.thumbnailUrl ? getSafeHttpsHref(raw.thumbnailUrl) : null;
  const out: ExternalLinkMeta = {
    url: checked.url,
    domain: checked.domain.slice(0, 120),
    title: (raw.title.trim() || checked.domain).slice(0, 140),
    description: raw.description.trim().slice(0, 260),
    kind: raw.kind === 'youtube' || raw.kind === 'article' ? raw.kind : 'website',
  };
  if (safeThumb) {
    out.thumbnailUrl = safeThumb;
  }
  return out;
}

function buildValidatedPoll(
  raw: CreatePostInput['poll'],
  required: boolean,
): PostPoll | null {
  if (!raw) {
    if (required) throw new Error('Poll posts require a question and at least 2 options.');
    return null;
  }
  const question = raw.question.trim();
  if (question.length < 3) {
    throw new Error('Enter a poll question (at least 3 characters).');
  }
  if (question.length > POLL_QUESTION_MAX_LENGTH) {
    throw new Error(`Poll question must be ${POLL_QUESTION_MAX_LENGTH} characters or fewer.`);
  }

  const cleanedTexts = raw.options
    .map((o) => o.trim())
    .filter((o) => o.length > 0);

  if (cleanedTexts.length < POLL_MIN_OPTIONS) {
    throw new Error(`Add at least ${POLL_MIN_OPTIONS} non-empty poll options.`);
  }
  if (cleanedTexts.length > POLL_MAX_OPTIONS) {
    throw new Error(`Polls can have at most ${POLL_MAX_OPTIONS} options.`);
  }

  const lowerSeen = new Set<string>();
  for (const text of cleanedTexts) {
    if (text.length > POLL_OPTION_MAX_LENGTH) {
      throw new Error(`Each poll option must be ${POLL_OPTION_MAX_LENGTH} characters or fewer.`);
    }
    const lower = text.toLowerCase();
    if (lowerSeen.has(lower)) {
      throw new Error('Poll options must be unique.');
    }
    lowerSeen.add(lower);
  }

  const durationOpt = POLL_DURATION_OPTIONS.find((d) => d.id === raw.duration);
  const closesAt =
    durationOpt && durationOpt.ms !== null
      ? Timestamp.fromMillis(Date.now() + durationOpt.ms)
      : null;

  return {
    question,
    options: cleanedTexts.map((text, idx) => ({
      id: `opt_${idx}`,
      text,
      votes: 0,
    })),
    allowMultiple: Boolean(raw.allowMultiple),
    totalVoters: 0,
    closesAt,
  };
}

export async function createPost(
  profile: StudentProfile,
  payload: CreatePostInput,
): Promise<FeedPost> {
  const cleanTitle = (payload.title ?? '').trim();
  if (payload.type === 'question' && cleanTitle.length < 5) {
    throw new Error('Enter a clear question title (at least 5 characters).');
  }
  if (cleanTitle.length > POST_TITLE_MAX_LENGTH) {
    throw new Error(`Title must be ${POST_TITLE_MAX_LENGTH} characters or fewer.`);
  }

  const cleanFormatted = payload.formattedContent.trim();
  if (cleanFormatted.length > POST_FORMATTED_MAX_LENGTH) {
    throw new Error(`Formatted content exceeds the maximum length.`);
  }

  const plainFromBody = stripFormattingToPlainText(cleanFormatted);
  const poll =
    payload.type === 'poll'
      ? buildValidatedPoll(payload.poll, true)
      : payload.type === 'general' && payload.poll
        ? buildValidatedPoll(payload.poll, false)
        : null;

  const externalLink = buildValidatedExternalLink(payload.externalLink);
  if (payload.type === 'resource' && !externalLink) {
    throw new Error('Resource posts require a valid HTTPS link.');
  }

  let cleanImageUrl = '';
  if (payload.imageUrl && payload.imageUrl.trim()) {
    const imgCheck = validateExternalImageUrl(payload.imageUrl);
    if (!imgCheck.valid) {
      throw new Error(imgCheck.error);
    }
    cleanImageUrl = imgCheck.url;
  }

  const cleanWhatITried =
    payload.type === 'question' ? (payload.whatITried ?? '').trim() : '';
  if (cleanWhatITried.length > WHAT_I_TRIED_MAX_LENGTH) {
    throw new Error(`"What I've tried" must be ${WHAT_I_TRIED_MAX_LENGTH} characters or fewer.`);
  }

  // Ensure non-empty plain `content` for backwards compatibility with existing rules & search
  const fallbackContent =
    payload.type === 'poll' && poll
      ? poll.question
      : payload.type === 'resource' && externalLink
        ? externalLink.title
        : '';
  const cleanContent = (plainFromBody || fallbackContent).trim();

  if (!cleanContent) {
    throw new Error('Write something before publishing your post.');
  }
  if (cleanContent.length > POST_MAX_LENGTH) {
    throw new Error(`Posts must be ${POST_MAX_LENGTH} characters or fewer.`);
  }

  const cleanTopic = sanitizeTopic(payload.topic);
  if (payload.type === 'question' && !cleanTopic) {
    throw new Error('Select a subject or category for your question.');
  }

  const cleanTags = sanitizeTagList(payload.tags ?? []);
  const postRef = doc(collection(db, 'posts'));

  const docData: Record<string, unknown> = {
    authorId: profile.uid,
    authorUsername: profile.username,
    authorAvatarColor: profile.avatarColor,
    authorAvatarPreset: profile.avatarPreset,
    type: payload.type,
    topic: cleanTopic,
    content: cleanContent,
    reactionCount: 0,
    commentCount: 0,
    acceptedCommentId: '',
    isEdited: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanTitle) docData.title = cleanTitle;
  if (cleanFormatted && cleanFormatted !== cleanContent) {
    docData.formattedContent = cleanFormatted;
  }
  if (cleanTags.length > 0) docData.tags = cleanTags;
  if (cleanWhatITried) docData.whatITried = cleanWhatITried;
  if (externalLink) docData.externalLink = externalLink;
  if (cleanImageUrl) docData.imageUrl = cleanImageUrl;
  if (poll) docData.poll = poll;

  try {
    await setDoc(postRef, docData);
    const createdSnap = await getDoc(postRef);
    const createdPost: FeedPost = createdSnap.exists()
      ? mapPostDoc(createdSnap as QueryDocumentSnapshot<DocumentData>)
      : {
          id: postRef.id,
          authorId: profile.uid,
          authorUsername: profile.username,
          authorAvatarColor: profile.avatarColor,
          authorAvatarPreset: profile.avatarPreset,
          type: payload.type,
          topic: cleanTopic,
          title: cleanTitle,
          content: cleanContent,
          formattedContent: cleanFormatted || cleanContent,
          tags: cleanTags,
          whatITried: cleanWhatITried,
          externalLink: externalLink ?? null,
          imageUrl: cleanImageUrl,
          poll: poll ?? null,
          reactionCount: 0,
          commentCount: 0,
          acceptedCommentId: '',
          isEdited: false,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        };

    void notifyMentionedUsers({
      text: `${cleanTitle} ${cleanContent} ${cleanWhatITried}`.trim(),
      actor: {
        uid: profile.uid,
        username: profile.username,
        displayName: profile.displayName,
        avatarColor: profile.avatarColor,
        avatarPreset: profile.avatarPreset,
        avatarUrl: profile.avatarUrl,
      },
      postId: createdPost.id,
      sourceId: createdPost.id,
      contextLabel: 'a post',
      previewText: (cleanTitle || cleanContent).slice(0, 140),
    });

    return createdPost;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `posts/${postRef.id}`);
  }
}

async function notifyMentionedUsers(opts: {
  text: string;
  actor: {
    uid: string;
    username: string;
    displayName?: string;
    avatarColor?: AvatarColorId;
    avatarPreset?: AvatarPresetId;
    avatarUrl?: string;
  };
  postId: string;
  sourceId: string;
  contextLabel: string;
  previewText: string;
  skipUid?: string;
}): Promise<void> {
  const handles = extractMentionedUsernames(opts.text);
  if (handles.length === 0) return;
  const actorLabel = opts.actor.displayName || `@${opts.actor.username}`;
  await Promise.allSettled(
    handles.map(async (handle) => {
      if (handle === opts.actor.username.toLowerCase()) return;
      const usernameSnap = await getDoc(doc(db, 'usernames', handle));
      if (!usernameSnap.exists()) return;
      const targetUid = String(usernameSnap.data()?.uid ?? '').trim();
      if (!targetUid || targetUid === opts.actor.uid || targetUid === opts.skipUid) return;
      await emitNotificationEvent({
        recipientId: targetUid,
        actorUsername: opts.actor.username,
        actorDisplayName: opts.actor.displayName,
        actorAvatarColor: opts.actor.avatarColor,
        actorAvatarPreset: opts.actor.avatarPreset,
        actorAvatarUrl: opts.actor.avatarUrl,
        type: 'mention',
        title: 'You were mentioned',
        message: `${actorLabel} mentioned you in ${opts.contextLabel}`,
        previewText: opts.previewText,
        targetType: 'post',
        targetId: opts.postId,
        targetUrl: `/app?post=${encodeURIComponent(opts.postId)}`,
        idempotencyKey: `mention:${opts.sourceId}:${targetUid}`,
      });
    }),
  );
}

export async function updatePost(
  postId: string,
  currentAcceptedCommentId: string,
  payload: UpdatePostInput,
  fallbackPollQuestion?: string,
): Promise<Partial<FeedPost>> {
  const cleanTitle = (payload.title ?? '').trim();
  if (payload.type === 'question' && cleanTitle.length < 5) {
    throw new Error('Enter a clear question title (at least 5 characters).');
  }
  if (cleanTitle.length > POST_TITLE_MAX_LENGTH) {
    throw new Error(`Title must be ${POST_TITLE_MAX_LENGTH} characters or fewer.`);
  }

  const cleanFormatted = payload.formattedContent.trim();
  if (cleanFormatted.length > POST_FORMATTED_MAX_LENGTH) {
    throw new Error('Formatted content exceeds the maximum length.');
  }

  const externalLink = buildValidatedExternalLink(payload.externalLink);
  if (payload.type === 'resource' && !externalLink) {
    throw new Error('Resource posts require a valid HTTPS link.');
  }

  let cleanImageUrl = '';
  if (payload.imageUrl && payload.imageUrl.trim()) {
    const imgCheck = validateExternalImageUrl(payload.imageUrl);
    if (!imgCheck.valid) {
      throw new Error(imgCheck.error);
    }
    cleanImageUrl = imgCheck.url;
  }

  const cleanWhatITried =
    payload.type === 'question' ? (payload.whatITried ?? '').trim() : '';
  if (cleanWhatITried.length > WHAT_I_TRIED_MAX_LENGTH) {
    throw new Error(`"What I've tried" must be ${WHAT_I_TRIED_MAX_LENGTH} characters or fewer.`);
  }

  const plainFromBody = stripFormattingToPlainText(cleanFormatted);
  const cleanContent = (
    plainFromBody ||
    (payload.type === 'poll' ? fallbackPollQuestion ?? '' : '') ||
    (payload.type === 'resource' && externalLink ? externalLink.title : '')
  ).trim();

  if (!cleanContent) {
    throw new Error('Post text cannot be empty.');
  }
  if (cleanContent.length > POST_MAX_LENGTH) {
    throw new Error(`Posts must be ${POST_MAX_LENGTH} characters or fewer.`);
  }

  const cleanTopic = sanitizeTopic(payload.topic);
  const cleanTags = sanitizeTagList(payload.tags ?? []);
  const nextAccepted = payload.type === 'question' ? currentAcceptedCommentId : '';

  const updateFields = {
    type: payload.type,
    topic: cleanTopic,
    title: cleanTitle,
    content: cleanContent,
    formattedContent: cleanFormatted || cleanContent,
    tags: cleanTags,
    whatITried: cleanWhatITried,
    externalLink: externalLink ?? null,
    imageUrl: cleanImageUrl,
    acceptedCommentId: nextAccepted,
    isEdited: true,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'posts', postId), updateFields);
    return {
      type: payload.type,
      topic: cleanTopic,
      title: cleanTitle,
      content: cleanContent,
      formattedContent: cleanFormatted || cleanContent,
      tags: cleanTags,
      whatITried: cleanWhatITried,
      externalLink: externalLink ?? null,
      imageUrl: cleanImageUrl,
      acceptedCommentId: nextAccepted,
      isEdited: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `posts/${postId}`);
  }
}

export async function deletePost(postId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'posts', postId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `posts/${postId}`);
  }
}

/**
 * Atomic transaction guaranteeing strictly ONE poll vote per verified user per post.
 * Votes are final (no update/delete allowed in Firestore rules) to prevent manipulation.
 */
export async function voteOnPoll(
  postId: string,
  uid: string,
  selectedOptionIds: string[],
): Promise<{ poll: PostPoll; votedOptionIds: string[] }> {
  const uniqueSelected = Array.from(new Set(selectedOptionIds.filter(Boolean)));
  if (uniqueSelected.length === 0) {
    throw new Error('Select at least one option to vote.');
  }

  const postRef = doc(db, 'posts', postId);
  const voteRef = doc(db, 'posts', postId, 'pollVotes', uid);

  try {
    return await runTransaction(db, async (transaction) => {
      const [postSnap, voteSnap] = await Promise.all([
        transaction.get(postRef),
        transaction.get(voteRef),
      ]);

      if (!postSnap.exists()) {
        throw new Error('This post is no longer available.');
      }

      if (voteSnap.exists()) {
        throw new AlreadyVotedError();
      }

      const rawPoll = mapPoll(postSnap.data().poll);
      if (!rawPoll) {
        throw new Error('This post does not have an active poll.');
      }

      if (rawPoll.closesAt && rawPoll.closesAt.toMillis() <= Date.now()) {
        throw new Error('This poll has already closed.');
      }

      if (!rawPoll.allowMultiple && uniqueSelected.length !== 1) {
        throw new Error('This poll only allows selecting one option.');
      }

      const validOptionIds = new Set(rawPoll.options.map((o) => o.id));
      for (const id of uniqueSelected) {
        if (!validOptionIds.has(id)) {
          throw new Error('Selected poll option is invalid.');
        }
      }

      const selectedSet = new Set(uniqueSelected);
      const nextOptions = rawPoll.options.map((opt) => ({
        id: opt.id,
        text: opt.text,
        votes: selectedSet.has(opt.id) ? opt.votes + 1 : opt.votes,
      }));

      const nextPoll: PostPoll = {
        question: rawPoll.question,
        options: nextOptions,
        allowMultiple: rawPoll.allowMultiple,
        totalVoters: rawPoll.totalVoters + 1,
        closesAt: rawPoll.closesAt,
      };

      transaction.set(voteRef, {
        uid,
        optionIds: uniqueSelected,
        createdAt: serverTimestamp(),
      });

      transaction.update(postRef, {
        poll: nextPoll,
      });

      return { poll: nextPoll, votedOptionIds: uniqueSelected };
    });
  } catch (error) {
    if (error instanceof AlreadyVotedError) throw error;
    handleFirestoreError(error, OperationType.WRITE, `posts/${postId}/pollVotes/${uid}`);
  }
}

// ---------------------------------------------------------------------------
// Private Drafts (/users/{uid}/drafts/{draftId})
// ---------------------------------------------------------------------------

export async function fetchDrafts(uid: string): Promise<PostDraft[]> {
  try {
    const q = query(
      collection(db, 'users', uid, 'drafts'),
      orderBy('updatedAt', 'desc'),
      limit(DRAFTS_LIMIT),
    );
    const snap = await getDocs(q);
    return snap.docs.map(mapDraftDoc);
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (code === 'permission-denied') {
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/drafts`);
  }
}

export async function saveDraft(uid: string, input: SaveDraftInput): Promise<PostDraft> {
  const draftRef = input.id
    ? doc(db, 'users', uid, 'drafts', input.id)
    : doc(collection(db, 'users', uid, 'drafts'));

  const cleanOptions = input.pollOptions
    .slice(0, POLL_MAX_OPTIONS)
    .map((o) => o.slice(0, POLL_OPTION_MAX_LENGTH));
  while (cleanOptions.length < 2) cleanOptions.push('');

  const safeLink =
    input.externalLink && input.externalLink.url.trim()
      ? mapExternalLink(input.externalLink)
      : null;

  const safeImage =
    input.imageUrl.trim() && getSafeHttpsHref(input.imageUrl.trim())
      ? getSafeHttpsHref(input.imageUrl.trim())!
      : '';

  const payload = {
    uid,
    type: input.type,
    topic: sanitizeTopic(input.topic),
    title: input.title.slice(0, POST_TITLE_MAX_LENGTH),
    formattedContent: input.formattedContent.slice(0, POST_FORMATTED_MAX_LENGTH),
    tags: sanitizeTagList(input.tags),
    whatITried: input.whatITried.slice(0, WHAT_I_TRIED_MAX_LENGTH),
    externalLink: safeLink,
    imageUrl: safeImage,
    includePoll: Boolean(input.includePoll),
    pollQuestion: input.pollQuestion.slice(0, POLL_QUESTION_MAX_LENGTH),
    pollOptions: cleanOptions,
    pollAllowMultiple: Boolean(input.pollAllowMultiple),
    pollDuration: input.pollDuration,
    updatedAt: serverTimestamp(),
  };

  try {
    if (input.id) {
      await updateDoc(draftRef, payload);
    } else {
      await setDoc(draftRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }

    const snap = await getDoc(draftRef);
    if (snap.exists()) {
      return mapDraftDoc(snap as QueryDocumentSnapshot<DocumentData>);
    }

    return {
      id: draftRef.id,
      ...payload,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
  } catch (error) {
    handleFirestoreError(
      error,
      input.id ? OperationType.UPDATE : OperationType.CREATE,
      `users/${uid}/drafts/${draftRef.id}`,
    );
  }
}

export async function deleteDraft(uid: string, draftId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'drafts', draftId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/drafts/${draftId}`);
  }
}

// ---------------------------------------------------------------------------
// Reactions, Comments, Accepted Answers, Saved Posts, Safety Reports
// ---------------------------------------------------------------------------

export async function togglePostReaction(
  postId: string,
  uid: string,
): Promise<{ reacted: boolean; reactionCount: number }> {
  const postRef = doc(db, 'posts', postId);
  const reactionRef = doc(db, 'posts', postId, 'reactions', uid);

  try {
    const txResult = await runTransaction(db, async (transaction) => {
      const [postSnap, reactionSnap] = await Promise.all([
        transaction.get(postRef),
        transaction.get(reactionRef),
      ]);

      if (!postSnap.exists()) {
        throw new Error('This post is no longer available.');
      }

      const data = postSnap.data();
      const authorId = String(data.authorId ?? '');
      const preview = String(data.title || data.content || '').slice(0, 140);

      const currentCount =
        typeof data.reactionCount === 'number' ? Math.max(0, data.reactionCount) : 0;

      if (reactionSnap.exists()) {
        const nextCount = Math.max(0, currentCount - 1);
        transaction.delete(reactionRef);
        transaction.update(postRef, { reactionCount: nextCount });
        return { reacted: false, reactionCount: nextCount, authorId, preview };
      } else {
        const nextCount = currentCount + 1;
        transaction.set(reactionRef, {
          uid,
          type: 'helpful',
          createdAt: serverTimestamp(),
        });
        transaction.update(postRef, { reactionCount: nextCount });
        return { reacted: true, reactionCount: nextCount, authorId, preview };
      }
    });

    if (txResult.reacted && txResult.authorId && txResult.authorId !== uid) {
      const targetAuthorId = txResult.authorId;
      const preview = txResult.preview;
      void (async () => {
        try {
          const actorSnap = await getDoc(doc(db, 'profiles', uid));
          const a = actorSnap.exists() ? actorSnap.data() : null;
          const actorUsername = typeof a?.username === 'string' ? a.username : undefined;
          const actorDisplayName = typeof a?.displayName === 'string' ? a.displayName : undefined;
          const label = actorDisplayName || (actorUsername ? `@${actorUsername}` : 'Someone');
          await emitNotificationEvent({
            recipientId: targetAuthorId,
            actorUsername,
            actorDisplayName,
            actorAvatarColor: a?.avatarColor as AvatarColorId | undefined,
            actorAvatarPreset: a?.avatarPreset as AvatarPresetId | undefined,
            actorAvatarUrl: typeof a?.avatarUrl === 'string' ? a.avatarUrl : undefined,
            type: 'post_like',
            title: 'New reaction',
            message: `${label} reacted to your post`,
            previewText: preview,
            targetType: 'post',
            targetId: postId,
            targetUrl: `/app?post=${encodeURIComponent(postId)}`,
            groupKey: `like:post:${postId}`,
            idempotencyKey: `like:${postId}:${uid}`,
          });
        } catch {
          // Best-effort
        }
      })();
    }

    return { reacted: txResult.reacted, reactionCount: txResult.reactionCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `posts/${postId}/reactions/${uid}`);
  }
}

export async function fetchComments(
  postId: string,
  maxLimit = COMMENTS_LIMIT,
): Promise<FeedComment[]> {
  try {
    const q = query(
      collection(db, 'posts', postId, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(maxLimit),
    );
    const snap = await getDocs(q);
    return snap.docs.map(mapCommentDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `posts/${postId}/comments`);
  }
}

export async function createComment(
  postId: string,
  profile: StudentProfile,
  content: string,
): Promise<{ comment: FeedComment; commentCount: number }> {
  const cleanContent = content.trim();
  if (!cleanContent) {
    throw new Error('Comment cannot be empty.');
  }
  if (cleanContent.length > COMMENT_MAX_LENGTH) {
    throw new Error(`Comments must be ${COMMENT_MAX_LENGTH} characters or fewer.`);
  }

  const postRef = doc(db, 'posts', postId);
  const commentRef = doc(collection(db, 'posts', postId, 'comments'));

  try {
    const txResult = await runTransaction(db, async (transaction) => {
      const postSnap = await transaction.get(postRef);
      if (!postSnap.exists()) {
        throw new Error('This post is no longer available.');
      }

      const data = postSnap.data();
      const authorId = String(data.authorId ?? '');
      const postType = String(data.type ?? 'general');

      const currentCount =
        typeof data.commentCount === 'number' ? Math.max(0, data.commentCount) : 0;
      const updatedCount = currentCount + 1;
      const now = serverTimestamp();

      transaction.set(commentRef, {
        postId,
        authorId: profile.uid,
        authorUsername: profile.username,
        authorAvatarColor: profile.avatarColor,
        authorAvatarPreset: profile.avatarPreset,
        content: cleanContent,
        isEdited: false,
        createdAt: now,
        updatedAt: now,
      });

      transaction.update(postRef, { commentCount: updatedCount });
      return { nextCount: updatedCount, authorId, postType };
    });

    const createdSnap = await getDoc(commentRef);
    const comment: FeedComment = createdSnap.exists()
      ? mapCommentDoc(createdSnap as QueryDocumentSnapshot<DocumentData>)
      : {
          id: commentRef.id,
          postId,
          authorId: profile.uid,
          authorUsername: profile.username,
          authorAvatarColor: profile.avatarColor,
          authorAvatarPreset: profile.avatarPreset,
          content: cleanContent,
          isEdited: false,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        };

    const actorLabel = profile.displayName || `@${profile.username}`;
    if (txResult.authorId && txResult.authorId !== profile.uid) {
      const isQuestion = txResult.postType === 'question';
      void emitNotificationEvent({
        recipientId: txResult.authorId,
        actorUsername: profile.username,
        actorDisplayName: profile.displayName,
        actorAvatarColor: profile.avatarColor,
        actorAvatarPreset: profile.avatarPreset,
        actorAvatarUrl: profile.avatarUrl,
        type: isQuestion ? 'question_answer' : 'post_comment',
        title: isQuestion ? 'New answer' : 'New comment',
        message: isQuestion
          ? `${actorLabel} answered your question`
          : `${actorLabel} commented on your post`,
        previewText: cleanContent.slice(0, 140),
        targetType: 'comment',
        targetId: postId,
        targetUrl: `/app?post=${encodeURIComponent(postId)}`,
        groupKey: `${isQuestion ? 'answer' : 'comment'}:post:${postId}`,
        idempotencyKey: `comment:${comment.id}`,
      });
    }

    void notifyMentionedUsers({
      text: cleanContent,
      actor: {
        uid: profile.uid,
        username: profile.username,
        displayName: profile.displayName,
        avatarColor: profile.avatarColor,
        avatarPreset: profile.avatarPreset,
        avatarUrl: profile.avatarUrl,
      },
      postId,
      sourceId: comment.id,
      contextLabel: 'a comment',
      previewText: cleanContent.slice(0, 140),
      skipUid: txResult.authorId || undefined,
    });

    return { comment, commentCount: txResult.nextCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `posts/${postId}/comments/${commentRef.id}`);
  }
}

export async function updateComment(
  postId: string,
  commentId: string,
  content: string,
): Promise<void> {
  const cleanContent = content.trim();
  if (!cleanContent) {
    throw new Error('Comment cannot be empty.');
  }
  if (cleanContent.length > COMMENT_MAX_LENGTH) {
    throw new Error(`Comments must be ${COMMENT_MAX_LENGTH} characters or fewer.`);
  }

  try {
    await updateDoc(doc(db, 'posts', postId, 'comments', commentId), {
      content: cleanContent,
      isEdited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `posts/${postId}/comments/${commentId}`);
  }
}

export async function deleteComment(
  postId: string,
  commentId: string,
): Promise<{ commentCount: number; clearedAccepted: boolean }> {
  const postRef = doc(db, 'posts', postId);
  const commentRef = doc(db, 'posts', postId, 'comments', commentId);

  try {
    return await runTransaction(db, async (transaction) => {
      const [postSnap, commentSnap] = await Promise.all([
        transaction.get(postRef),
        transaction.get(commentRef),
      ]);

      if (!commentSnap.exists()) {
        const count = postSnap.exists() ? Number(postSnap.data().commentCount ?? 0) : 0;
        return { commentCount: count, clearedAccepted: false };
      }

      if (!postSnap.exists()) {
        throw new Error('Parent post not found.');
      }

      const currentCount =
        typeof postSnap.data().commentCount === 'number'
          ? Math.max(0, postSnap.data().commentCount)
          : 0;
      const nextCount = Math.max(0, currentCount - 1);
      const wasAccepted = postSnap.data().acceptedCommentId === commentId;

      transaction.delete(commentRef);
      if (wasAccepted) {
        transaction.update(postRef, {
          commentCount: nextCount,
          acceptedCommentId: '',
        });
      } else {
        transaction.update(postRef, {
          commentCount: nextCount,
        });
      }

      return { commentCount: nextCount, clearedAccepted: wasAccepted };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `posts/${postId}/comments/${commentId}`);
  }
}

export async function setAcceptedAnswer(postId: string, commentId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'posts', postId), {
      acceptedCommentId: commentId,
      updatedAt: serverTimestamp(),
    });

    if (commentId) {
      void (async () => {
        try {
          const currentUid = auth.currentUser?.uid;
          if (!currentUid) return;
          const [postSnap, commentSnap, actorSnap] = await Promise.all([
            getDoc(doc(db, 'posts', postId)),
            getDoc(doc(db, 'posts', postId, 'comments', commentId)),
            getDoc(doc(db, 'profiles', currentUid)),
          ]);
          if (!commentSnap.exists()) return;
          const commentAuthorId = String(commentSnap.data()?.authorId ?? '');
          if (!commentAuthorId || commentAuthorId === currentUid) return;
          const a = actorSnap.exists() ? actorSnap.data() : null;
          const actorUsername = typeof a?.username === 'string' ? a.username : undefined;
          const actorDisplayName = typeof a?.displayName === 'string' ? a.displayName : undefined;
          const label = actorDisplayName || (actorUsername ? `@${actorUsername}` : 'The author');
          const postTitle = postSnap.exists()
            ? String(postSnap.data()?.title || postSnap.data()?.content || '').slice(0, 120)
            : '';
          await emitNotificationEvent({
            recipientId: commentAuthorId,
            actorUsername,
            actorDisplayName,
            actorAvatarColor: a?.avatarColor as AvatarColorId | undefined,
            actorAvatarPreset: a?.avatarPreset as AvatarPresetId | undefined,
            actorAvatarUrl: typeof a?.avatarUrl === 'string' ? a.avatarUrl : undefined,
            type: 'accepted_answer',
            title: 'Answer accepted',
            message: `${label} marked your answer as the accepted solution`,
            previewText: postTitle,
            targetType: 'comment',
            targetId: postId,
            targetUrl: `/app?post=${encodeURIComponent(postId)}`,
            idempotencyKey: `accepted:${postId}:${commentId}`,
          });
        } catch {
          // Best-effort
        }
      })();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `posts/${postId}`);
  }
}

export async function toggleSavePost(
  uid: string,
  postId: string,
  currentlySaved: boolean,
): Promise<boolean> {
  const ref = doc(db, 'users', uid, 'savedPosts', postId);
  try {
    if (currentlySaved) {
      await deleteDoc(ref);
      return false;
    } else {
      await setDoc(ref, {
        uid,
        postId,
        savedAt: serverTimestamp(),
      });
      return true;
    }
  } catch (error) {
    handleFirestoreError(
      error,
      currentlySaved ? OperationType.DELETE : OperationType.CREATE,
      `users/${uid}/savedPosts/${postId}`,
    );
  }
}

export async function fetchSavedPosts(uid: string): Promise<{
  entries: SavedPostEntry[];
  reactedIds: Record<string, boolean>;
  pollVotesByPost: Record<string, string[]>;
}> {
  const path = `users/${uid}/savedPosts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'savedPosts'),
      orderBy('savedAt', 'desc'),
      limit(SAVED_POSTS_LIMIT),
    );
    const snap = await getDocs(q);
    const entries: SavedPostEntry[] = await Promise.all(
      snap.docs.map(async (bookmarkDoc) => {
        const data = bookmarkDoc.data();
        const postId = String(data.postId ?? bookmarkDoc.id);
        const savedAt = data.savedAt instanceof Timestamp ? data.savedAt : null;
        try {
          const postSnap = await getDoc(doc(db, 'posts', postId));
          return {
            postId,
            savedAt,
            post: postSnap.exists()
              ? mapPostDoc(postSnap as QueryDocumentSnapshot<DocumentData>)
              : null,
          };
        } catch {
          return { postId, savedAt, post: null };
        }
      }),
    );

    const existingPosts = entries.map((e) => e.post).filter((p): p is FeedPost => p !== null);
    const { reactedIds, pollVotesByPost } = await hydrateUserFlags(existingPosts, uid);
    return { entries, reactedIds, pollVotesByPost };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export type UserAnswerEntry = {
  comment: FeedComment;
  postTitle: string;
  postType: PostType;
  postAuthorUsername: string;
  isAccepted: boolean;
};

/**
 * Fetches paginated posts created by a specific student (with graceful fallback
 * if the composite (authorId, createdAt) index is not yet created).
 */
export async function fetchUserPostsPage({
  authorUid,
  currentUid,
  onlyQuestions = false,
  pageSize = FEED_PAGE_SIZE,
  cursor = null,
}: {
  authorUid: string;
  currentUid: string;
  onlyQuestions?: boolean;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<FeedPageResult> {
  const postsCol = collection(db, 'posts');
  const fetchCount = pageSize + 1;

  try {
    const constraints = onlyQuestions
      ? [
          where('authorId', '==', authorUid),
          where('type', '==', 'question'),
          orderBy('createdAt', 'desc'),
        ]
      : [where('authorId', '==', authorUid), orderBy('createdAt', 'desc')];

    const q = cursor
      ? query(postsCol, ...constraints, startAfter(cursor), limit(fetchCount))
      : query(postsCol, ...constraints, limit(fetchCount));

    const snap = await getDocs(q);
    const docs = snap.docs;
    const hasMore = docs.length > pageSize;
    const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;
    const posts = pageDocs.map(mapPostDoc);
    const nextCursor = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
    const { reactedIds, savedIds, pollVotesByPost } = await hydrateUserFlags(posts, currentUid);

    return {
      posts,
      cursor: nextCursor,
      hasMore,
      reactedIds,
      savedIds,
      pollVotesByPost,
      usedClientFilterFallback: false,
    };
  } catch (error) {
    if (isMissingIndexError(error)) {
      try {
        const fallbackBatch = 30;
        const q = cursor
          ? query(
              postsCol,
              orderBy('createdAt', 'desc'),
              startAfter(cursor),
              limit(fallbackBatch + 1),
            )
          : query(postsCol, orderBy('createdAt', 'desc'), limit(fallbackBatch + 1));

        const snap = await getDocs(q);
        const docs = snap.docs;
        const hasMore = docs.length > fallbackBatch;
        const pageDocs = hasMore ? docs.slice(0, fallbackBatch) : docs;
        const filtered = pageDocs
          .map(mapPostDoc)
          .filter(
            (p) => p.authorId === authorUid && (!onlyQuestions || p.type === 'question'),
          );
        const nextCursor = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
        const { reactedIds, savedIds, pollVotesByPost } = await hydrateUserFlags(
          filtered,
          currentUid,
        );

        return {
          posts: filtered,
          cursor: nextCursor,
          hasMore,
          reactedIds,
          savedIds,
          pollVotesByPost,
          usedClientFilterFallback: true,
        };
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, 'posts');
      }
    }
    handleFirestoreError(error, OperationType.LIST, 'posts');
  }
}

/**
 * Fetches recent answers/comments written by a student across posts.
 * Uses a bounded collectionGroup query and hydrates parent post context.
 */
export async function fetchUserAnswers(
  authorUid: string,
  maxLimit = 20,
): Promise<UserAnswerEntry[]> {
  try {
    const q = query(
      collectionGroup(db, 'comments'),
      where('authorId', '==', authorUid),
      orderBy('createdAt', 'desc'),
      limit(maxLimit),
    );
    const snap = await getDocs(q);
    const comments = snap.docs.map(mapCommentDoc);
    if (comments.length === 0) return [];

    const uniquePostIds = Array.from(new Set(comments.map((c) => c.postId).filter(Boolean)));
    const postMap = new Map<string, FeedPost>();

    await Promise.all(
      uniquePostIds.map(async (pid) => {
        try {
          const pSnap = await getDoc(doc(db, 'posts', pid));
          if (pSnap.exists()) {
            postMap.set(pid, mapPostDoc(pSnap as QueryDocumentSnapshot<DocumentData>));
          }
        } catch {
          // Skip deleted or inaccessible parent posts
        }
      }),
    );

    return comments.map((comment) => {
      const parent = postMap.get(comment.postId);
      const excerpt = parent
        ? parent.title || parent.content.slice(0, 110)
        : 'Original post unavailable';
      return {
        comment,
        postTitle: excerpt,
        postType: parent?.type ?? 'general',
        postAuthorUsername: parent?.authorUsername ?? 'student',
        isAccepted: Boolean(
          parent && parent.type === 'question' && parent.acceptedCommentId === comment.id,
        ),
      };
    });
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (isMissingIndexError(error) || code === 'permission-denied') {
      // Graceful bounded fallback: scan recent posts that have comments
      try {
        const recentPostsSnap = await getDocs(
          query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(15)),
        );
        const postsWithComments = recentPostsSnap.docs
          .map(mapPostDoc)
          .filter((p) => p.commentCount > 0)
          .slice(0, 10);

        const entries: UserAnswerEntry[] = [];
        await Promise.all(
          postsWithComments.map(async (parent) => {
            try {
              const cSnap = await getDocs(
                query(collection(db, 'posts', parent.id, 'comments'), limit(30)),
              );
              cSnap.docs.forEach((d) => {
                const c = mapCommentDoc(d);
                if (c.authorId === authorUid) {
                  entries.push({
                    comment: c,
                    postTitle: parent.title || parent.content.slice(0, 110),
                    postType: parent.type,
                    postAuthorUsername: parent.authorUsername,
                    isAccepted:
                      parent.type === 'question' && parent.acceptedCommentId === c.id,
                  });
                }
              });
            } catch {
              // Ignore individual post comment lookup failure
            }
          }),
        );

        entries.sort(
          (a, b) =>
            (b.comment.createdAt?.toMillis() ?? 0) - (a.comment.createdAt?.toMillis() ?? 0),
        );
        return entries.slice(0, maxLimit);
      } catch {
        return [];
      }
    }
    handleFirestoreError(error, OperationType.LIST, 'comments');
  }
}

export async function submitReport(
  uid: string,
  payload: {
    targetType: 'post' | 'comment' | 'user';
    targetId: string;
    postId: string;
    reason: ReportReason;
    details: string;
    targetAuthorUsername?: string;
    excerpt?: string;
  },
): Promise<void> {
  const localCooldown = getLocalReportCooldown(uid);
  if (localCooldown.onCooldown) {
    throw new ReportCooldownError(
      localCooldown.retryAfterSeconds,
      localCooldown.cooldownEndsAt ?? undefined,
    );
  }

  const reportId = `${payload.targetType}_${payload.targetId}_${uid}`;
  const cleanDetails = payload.details.trim().slice(0, REPORT_DETAILS_MAX);

  // 1. Submit to authenticated server intake so the report immediately appears
  //    in the Moderator Report Queue and enforces the universal 5-min cooldown.
  let intakeOk = false;
  let intakeDuplicate = false;
  let serverCooldownEndsAt: number | null = null;
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (idToken) {
      const resp = await fetch('/api/mod/intake/report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          targetType: payload.targetType,
          targetId: payload.targetId,
          postId: payload.postId || payload.targetId,
          reason: payload.reason,
          details: cleanDetails,
          targetAuthorUsername: payload.targetAuthorUsername || 'unknown',
          excerpt: (payload.excerpt || '').slice(0, 300),
        }),
      });
      if (resp.status === 429) {
        const body = (await resp.json().catch(() => null)) as {
          retryAfterSeconds?: number;
          cooldownEndsAt?: number | null;
        } | null;
        const retrySecs =
          typeof body?.retryAfterSeconds === 'number' && body.retryAfterSeconds > 0
            ? body.retryAfterSeconds
            : Math.ceil(REPORT_COOLDOWN_MS / 1000);
        const endsAt =
          typeof body?.cooldownEndsAt === 'number' && body.cooldownEndsAt > Date.now()
            ? body.cooldownEndsAt
            : Date.now() + retrySecs * 1000;
        setLocalReportCooldownEndsAt(uid, endsAt);
        throw new ReportCooldownError(retrySecs, endsAt);
      }
      if (resp.ok) {
        const body = (await resp.json().catch(() => null)) as {
          duplicate?: boolean;
          cooldownEndsAt?: number | null;
        } | null;
        intakeOk = true;
        intakeDuplicate = body?.duplicate === true;
        if (typeof body?.cooldownEndsAt === 'number' && body.cooldownEndsAt > Date.now()) {
          serverCooldownEndsAt = body.cooldownEndsAt;
        }
      }
    }
  } catch (err) {
    if (err instanceof ReportCooldownError) {
      throw err;
    }
    // Fall through to Firestore write on transient network errors
  }

  // 2. Write strictly whitelisted fields matching firestore.rules isValidReport()
  let firestoreOk = false;
  let firestoreDenied = false;
  let firestoreErr: unknown = null;
  try {
    await setDoc(doc(db, 'reports', reportId), {
      reporterId: uid,
      targetType: payload.targetType,
      targetId: payload.targetId,
      postId: payload.postId || payload.targetId,
      reason: payload.reason,
      details: cleanDetails,
      status: 'submitted',
      createdAt: serverTimestamp(),
    });
    firestoreOk = true;
  } catch (error) {
    firestoreErr = error;
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (code === 'permission-denied' || code === 'already-exists') {
      firestoreDenied = true;
    }
  }

  if (intakeDuplicate && !firestoreOk) {
    throw new DuplicateReportError();
  }
  if (intakeOk || firestoreOk) {
    if (!intakeDuplicate) {
      setLocalReportCooldownEndsAt(uid, serverCooldownEndsAt ?? Date.now() + REPORT_COOLDOWN_MS);
    }
    return;
  }
  if (firestoreDenied) {
    throw new DuplicateReportError();
  }
  if (firestoreErr) {
    handleFirestoreError(firestoreErr, OperationType.CREATE, `reports/${reportId}`);
  }
}

export function formatRelativeTime(timestamp: Timestamp | null): string {
  if (!timestamp) return 'Just now';
  const date = timestamp.toDate();
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));

  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function formatPollTimeLeft(closesAt: Timestamp | null): {
  closed: boolean;
  label: string;
} {
  if (!closesAt) {
    return { closed: false, label: 'Open poll' };
  }
  const diffMs = closesAt.toMillis() - Date.now();
  if (diffMs <= 0) {
    return { closed: true, label: 'Poll closed' };
  }
  const diffMin = Math.ceil(diffMs / 60000);
  if (diffMin < 60) return { closed: false, label: `${diffMin}m left` };
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return { closed: false, label: `${diffHr}h left` };
  const diffDays = Math.ceil(diffHr / 24);
  return { closed: false, label: `${diffDays}d left` };
}
