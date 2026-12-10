import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  CheckCircle2,
  ExternalLink,
  Flag,
  Heart,
  Loader2,
  MessageSquare,
  Pin,
  Reply,
  Trash2,
  X,
} from 'lucide-react';
import {
  CommunityApiError,
  createCommunityCommentApi,
  deleteCommunityCommentApi,
  listCommunityCommentsApi,
  toggleAcceptedCommunityAnswerApi,
} from '../../lib/communityApi';
import {
  COMMUNITY_LIMITS,
  canModerateCommunity,
  type CommunityComment,
  type CommunityPost,
  type CommunityRole,
} from '../../lib/communityTypes';
import { renderTextWithMentions, textMentionsUsername } from '../../lib/mentionHighlight';
import type { MentionCandidate } from '../../lib/mentionSearch';
import type { StudentProfile } from '../../lib/profileService';
import { RichTextRenderer } from '../feed/RichTextRenderer';
import { MentionSuggestionsPopover, useMentionAutocomplete } from '../MentionAutocomplete';
import { StudentAvatar } from '../StudentAvatar';
import { RoleBadge } from '../RoleBadge';
import { CommunityAvatar } from './CommunityAvatar';
import type { CommunityReportTarget } from './CommunityReportModal';

function formatRelativeIso(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const POST_TYPE_TEXT: Record<CommunityPost['type'], string> = {
  general: 'General post',
  question: 'Question',
  poll: 'Poll',
  resource: 'Resource',
};

export function CommunityPostCard({
  post,
  viewerProfile,
  viewerRole,
  viewerIsApproved,
  viewerPostingRestricted,
  blockedUids,
  showCommunitySource = false,
  onToggleReact,
  onToggleSave,
  onVotePoll,
  onTogglePin,
  onDeletePost,
  onPostChange,
  onReport,
}: {
  post: CommunityPost;
  viewerProfile: StudentProfile;
  viewerRole: CommunityRole | null;
  viewerIsApproved: boolean;
  viewerPostingRestricted?: boolean;
  blockedUids?: Set<string>;
  showCommunitySource?: boolean;
  onToggleReact: (postId: string) => Promise<void>;
  onToggleSave: (postId: string) => Promise<void>;
  onVotePoll: (postId: string, optionIds: string[]) => Promise<void>;
  onTogglePin: (postId: string) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
  onPostChange: (next: CommunityPost) => void;
  onReport: (target: CommunityReportTarget) => void;
}) {
  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);
  const [voting, setVoting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyDelete, setBusyDelete] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [draftCaret, setDraftCaret] = useState<number | null>(null);
  const [replyTo, setReplyTo] = useState<CommunityComment | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const commentInputRef = useRef<HTMLInputElement | null>(null);

  const isAuthor = post.authorId === viewerProfile.uid;
  const isMod = canModerateCommunity(viewerRole);
  const canDelete = isAuthor || isMod;

  useEffect(() => {
    if (!commentsOpen) return;
    let cancelled = false;
    setCommentsLoading(true);
    setCommentError(null);
    void listCommunityCommentsApi(post.communityId, post.id)
      .then((res) => {
        if (!cancelled) setComments(res.comments);
      })
      .catch((err) => {
        if (!cancelled) {
          setCommentError(
            err instanceof CommunityApiError ? err.message : 'Could not load comments.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setCommentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [commentsOpen, post.communityId, post.id]);

  const localMentionCandidates = useMemo<MentionCandidate[]>(() => {
    const map = new Map<string, MentionCandidate>();
    map.set(post.authorUsername.toLowerCase(), {
      uid: post.authorId,
      username: post.authorUsername,
      displayName: post.authorDisplayName,
      avatarColor: post.authorAvatarColor,
      avatarPreset: post.authorAvatarPreset,
      avatarUrl: post.authorAvatarUrl,
      isLocal: true,
    });
    for (const c of comments) {
      const k = c.authorUsername.toLowerCase();
      if (!map.has(k)) {
        map.set(k, {
          uid: c.authorId,
          username: c.authorUsername,
          displayName: c.authorDisplayName,
          avatarColor: c.authorAvatarColor,
          avatarPreset: c.authorAvatarPreset,
          avatarUrl: c.authorAvatarUrl,
          isLocal: true,
        });
      }
    }
    return Array.from(map.values());
  }, [post, comments]);

  const mention = useMentionAutocomplete({
    text: draft,
    caret: draftCaret,
    localCandidates: localMentionCandidates,
    excludeUid: viewerProfile.uid,
    onInsert: (nextText, nextCaret) => {
      if (nextText.length > COMMUNITY_LIMITS.commentMax) return;
      setDraft(nextText);
      setDraftCaret(nextCaret);
      window.requestAnimationFrame(() => {
        const el = commentInputRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      });
    },
  });

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || submittingComment) return;
    setCommentError(null);
    setSubmittingComment(true);
    try {
      const { comment } = await createCommunityCommentApi(
        post.communityId,
        post.id,
        viewerProfile,
        draft.trim(),
        replyTo?.id ?? null,
      );
      setComments((prev) => [...prev, comment]);
      onPostChange({ ...post, commentCount: post.commentCount + 1 });
      setDraft('');
      setDraftCaret(null);
      setReplyTo(null);
    } catch (err) {
      setCommentError(
        err instanceof CommunityApiError ? err.message : 'Could not post comment.',
      );
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deleteCommunityCommentApi(post.communityId, post.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      onPostChange({
        ...post,
        commentCount: Math.max(0, post.commentCount - 1),
        acceptedCommentId:
          post.acceptedCommentId === commentId ? null : post.acceptedCommentId,
      });
    } catch (err) {
      setCommentError(
        err instanceof CommunityApiError ? err.message : 'Could not delete comment.',
      );
    }
  };

  const handleAcceptAnswer = async (commentId: string) => {
    try {
      const { post: updated } = await toggleAcceptedCommunityAnswerApi(
        post.communityId,
        post.id,
        commentId,
      );
      onPostChange(updated);
    } catch (err) {
      setCommentError(
        err instanceof CommunityApiError ? err.message : 'Could not update accepted answer.',
      );
    }
  };

  const visibleComments = comments.filter((c) => !blockedUids?.has(c.authorId));
  const rootComments = visibleComments.filter((c) => !c.parentCommentId);
  const repliesByParent = new Map<string, CommunityComment[]>();
  for (const c of visibleComments) {
    if (c.parentCommentId) {
      const arr = repliesByParent.get(c.parentCommentId) ?? [];
      arr.push(c);
      repliesByParent.set(c.parentCommentId, arr);
    }
  }

  const poll = post.poll;
  const hasVoted = post.viewerVotedOptionIds.length > 0;
  const pollClosed = Boolean(poll?.closesAt && Date.parse(poll.closesAt) <= Date.now());
  const showPollResults = hasVoted || pollClosed;
  const mentionsViewer =
    textMentionsUsername(post.title, viewerProfile.username) ||
    textMentionsUsername(post.content, viewerProfile.username) ||
    textMentionsUsername(post.formattedContent, viewerProfile.username) ||
    textMentionsUsername(post.whatITried, viewerProfile.username);

  return (
    <article
      className={`rounded-2xl border p-5 transition-colors ${
        mentionsViewer
          ? 'border-amber-200/80 border-l-[3px] border-l-amber-400 bg-amber-50/35 hover:border-amber-300/90 dark:border-amber-500/25 dark:border-l-amber-400/80 dark:bg-amber-500/[0.06] dark:hover:border-amber-500/40'
          : 'border-slate-200/90 bg-white hover:border-slate-300/90 dark:border-slate-800 dark:bg-[#0D1321] dark:hover:border-slate-700/90'
      }`}
    >
      {/* Reddit-style community origin bar when cross-posted to the public main feed */}
      {showCommunitySource && (
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800/80">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <Link
              to={`/c/${encodeURIComponent(post.communityUsername)}`}
              className="inline-flex min-w-0 items-center gap-2 font-semibold text-slate-900 hover:text-cobalt-700 dark:text-slate-100 dark:hover:text-cobalt-300"
            >
              <CommunityAvatar
                name={post.communityName}
                category={post.communityCategory ?? 'general-discussion'}
                avatarUrl={post.communityAvatarUrl}
                avatarTransform={post.communityAvatarTransform}
                size="xs"
                className="h-5 w-5 rounded-md text-[9px]"
              />
              <span className="truncate font-mono text-[11px]">c/{post.communityUsername}</span>
            </Link>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
              ·
            </span>
            <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {post.communityName}
            </span>
          </div>
          <Link
            to={`/c/${encodeURIComponent(post.communityUsername)}`}
            className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-cobalt-700 hover:underline dark:text-cobalt-400"
          >
            <span>Open</span>
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      )}

      {/* Pinned indicator (shown inside the community itself) */}
      {post.isPinned && !showCommunitySource && (
        <div className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold text-cobalt-700 dark:text-cobalt-400">
          <Pin className="h-3 w-3" />
          <span>Pinned by moderators</span>
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link to={`/u/${encodeURIComponent(post.authorUsername.toLowerCase())}`}>
            <StudentAvatar
              uid={post.authorId}
              username={post.authorUsername}
              color={post.authorAvatarColor}
              preset={post.authorAvatarPreset}
              imageUrl={post.authorAvatarUrl}
              size="sm"
            />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
              <Link
                to={`/u/${encodeURIComponent(post.authorUsername.toLowerCase())}`}
                className="truncate font-semibold text-slate-900 hover:text-cobalt-700 hover:underline dark:text-slate-100 dark:hover:text-cobalt-300"
              >
                {post.authorDisplayName || `@${post.authorUsername}`}
              </Link>
              <span className="text-slate-400">@{post.authorUsername}</span>
              <RoleBadge
                uid={post.authorId}
                communityRole={post.authorRole}
                customRole={post.authorCustomRole}
                inCommunity={!showCommunitySource}
                size="xs"
              />
              {post.authorTags && post.authorTags.length > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {post.authorTags[0]}
                  </span>
                </>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {post.channelName && (
                <>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    #{post.channelName}
                  </span>
                  <span aria-hidden="true"> · </span>
                </>
              )}
              {POST_TYPE_TEXT[post.type]}
              <span aria-hidden="true"> · </span>
              {formatRelativeIso(post.createdAt)}
              {post.type === 'question' && post.acceptedCommentId && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    Answered
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isMod && (
            <button
              type="button"
              onClick={() => void onTogglePin(post.id)}
              title={post.isPinned ? 'Unpin post' : 'Pin post'}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                post.isPinned
                  ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/20 dark:text-cobalt-300'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
            </button>
          )}
          {canDelete && !confirmDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              title={isAuthor ? 'Delete post' : 'Remove post'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          {canDelete && confirmDelete && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300">
              <button
                type="button"
                disabled={busyDelete}
                onClick={async () => {
                  setBusyDelete(true);
                  await onDeletePost(post.id);
                  setBusyDelete(false);
                }}
                className="font-semibold underline"
              >
                {busyDelete ? 'Removing…' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="text-slate-500"
              >
                Cancel
              </button>
            </span>
          )}
          {!isAuthor && (
            <button
              type="button"
              onClick={() =>
                onReport({
                  communityId: post.communityId,
                  targetType: 'post',
                  targetId: post.id,
                  postId: post.id,
                  targetAuthorUid: post.authorId,
                  targetAuthorUsername: post.authorUsername,
                  excerpt: post.title || post.content.slice(0, 140),
                })
              }
              title="Report post"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <Flag className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Title & body */}
      {post.title && (
        <h3 className="mt-3 font-display text-base font-bold tracking-[-0.01em] text-slate-950 dark:text-slate-50">
          {renderTextWithMentions(post.title, viewerProfile.username, {
            keyPrefix: `cp-title-${post.id}`,
          })}
        </h3>
      )}
      {post.formattedContent && (
        <div className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <RichTextRenderer
            content={post.formattedContent}
            highlightUsername={viewerProfile.username}
          />
        </div>
      )}

      {/* What I tried (Question) */}
      {post.whatITried && (
        <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/50">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider dark:text-slate-400">
            What I tried
          </p>
          <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            {renderTextWithMentions(post.whatITried, viewerProfile.username, {
              keyPrefix: `cp-what-${post.id}`,
            })}
          </p>
        </div>
      )}

      {/* External image */}
      {post.imageUrl && !imgFailed && (
        <div className="mt-3 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
          <img
            src={post.imageUrl}
            alt={post.imageAlt || post.title || 'Post attachment'}
            onError={() => setImgFailed(true)}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="max-h-96 w-full object-cover"
          />
        </div>
      )}

      {/* External HTTPS resource link */}
      {post.externalLink && (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
          <a
            href={post.externalLink.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group min-w-0 flex-1"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-cobalt-700 group-hover:underline dark:text-cobalt-400">
              <span className="truncate">{post.externalLink.title}</span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </p>
            {post.externalLink.description && (
              <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                {post.externalLink.description}
              </p>
            )}
            <p className="mt-1 font-mono text-[11px] text-slate-400">
              {post.externalLink.domain}
            </p>
          </a>
          {!isAuthor && (
            <button
              type="button"
              onClick={() =>
                onReport({
                  communityId: post.communityId,
                  targetType: 'link',
                  targetId: `${post.id}_link`,
                  postId: post.id,
                  targetAuthorUid: post.authorId,
                  targetAuthorUsername: post.authorUsername,
                  excerpt: post.externalLink!.url,
                })
              }
              title="Report external link"
              className="text-[11px] text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
            >
              Report link
            </button>
          )}
        </div>
      )}

      {/* Poll */}
      {poll && (
        <div className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/50">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            {poll.question}
          </p>
          <div className="space-y-1.5">
            {poll.options.map((opt) => {
              const pct =
                poll.totalVoters > 0
                  ? Math.round((opt.votes / poll.totalVoters) * 100)
                  : 0;
              const picked = post.viewerVotedOptionIds.includes(opt.id);
              const selected = selectedOptions.includes(opt.id);

              if (showPollResults) {
                return (
                  <div
                    key={opt.id}
                    className={`relative overflow-hidden rounded-lg border px-3 py-2 text-xs ${
                      picked
                        ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-500 dark:bg-cobalt-950/40'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800 dark:text-slate-100">
                        {opt.text}
                        {picked && ' (Your vote)'}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {pct}% · {opt.votes}
                      </span>
                    </div>
                  </div>
                );
              }

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    if (poll.allowMultiple) {
                      setSelectedOptions((prev) =>
                        prev.includes(opt.id)
                          ? prev.filter((id) => id !== opt.id)
                          : [...prev, opt.id],
                      );
                    } else {
                      setSelectedOptions([opt.id]);
                    }
                  }}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                    selected
                      ? 'border-cobalt-600 bg-cobalt-50 font-medium text-cobalt-900 dark:border-cobalt-500 dark:bg-cobalt-600/20 dark:text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <span>{opt.text}</span>
                  {selected && <Check className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              {poll.totalVoters} {poll.totalVoters === 1 ? 'vote' : 'votes'}
              {pollClosed ? ' · Closed' : ''}
            </span>
            {!showPollResults && selectedOptions.length > 0 && (
              <button
                type="button"
                disabled={voting}
                onClick={async () => {
                  setVoting(true);
                  await onVotePoll(post.id, selectedOptions);
                  setVoting(false);
                }}
                className="inline-flex items-center gap-1 rounded-md bg-cobalt-600 px-3 py-1 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
              >
                {voting && <Loader2 className="h-3 w-3 animate-spin" />}
                Submit vote
              </button>
            )}
          </div>
        </div>
      )}

      {/* Unboxed inline tags */}
      {post.tags.length > 0 && (
        <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
          {post.tags.map((t) => `#${t}`).join('  ')}
        </p>
      )}

      {/* Action bar */}
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void onToggleReact(post.id)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
              post.viewerReacted
                ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${post.viewerReacted ? 'fill-current' : ''}`} />
            <span className="font-mono tabular-nums">{post.reactionCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setCommentsOpen((o) => !o)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
              commentsOpen
                ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/20 dark:text-cobalt-300'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span className="font-mono tabular-nums">{post.commentCount}</span>
            <span className="hidden sm:inline">
              {post.type === 'question' ? 'Answers' : 'Comments'}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void onToggleSave(post.id)}
          aria-label={post.viewerSaved ? 'Unsave post' : 'Save post'}
          className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors ${
            post.viewerSaved
              ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/20 dark:text-cobalt-300'
              : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          }`}
        >
          <Bookmark className={`h-3.5 w-3.5 ${post.viewerSaved ? 'fill-current' : ''}`} />
          <span className="hidden sm:inline">{post.viewerSaved ? 'Saved' : 'Save'}</span>
        </button>
      </div>

      {/* Comments & Replies */}
      {commentsOpen && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          {commentError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{commentError}</p>
          )}

          {commentsLoading ? (
            <div className="flex items-center gap-2 py-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading {post.type === 'question' ? 'answers' : 'comments'}…
            </div>
          ) : rootComments.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No {post.type === 'question' ? 'answers' : 'comments'} yet. Start the conversation.
            </p>
          ) : (
            <ul className="space-y-3">
              {rootComments.map((c) => {
                const isAccepted = post.acceptedCommentId === c.id;
                const cMentionsViewer = textMentionsUsername(c.content, viewerProfile.username);
                const replies = repliesByParent.get(c.id) ?? [];
                return (
                  <li key={c.id} className="space-y-2">
                    <div
                      className={`flex items-start gap-2.5 rounded-xl p-2.5 ${
                        isAccepted
                          ? 'border border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-950/30'
                          : cMentionsViewer
                            ? 'border border-amber-200/80 border-l-[3px] border-l-amber-400 bg-amber-50/45 dark:border-amber-500/25 dark:border-l-amber-400/80 dark:bg-amber-500/[0.07]'
                            : 'bg-slate-50/70 dark:bg-slate-900/50'
                      }`}
                    >
                      <StudentAvatar
                        uid={c.authorId}
                        username={c.authorUsername}
                        color={c.authorAvatarColor}
                        preset={c.authorAvatarPreset}
                        imageUrl={c.authorAvatarUrl}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
                          <Link
                            to={`/u/${encodeURIComponent(c.authorUsername.toLowerCase())}`}
                            className="font-semibold text-slate-900 hover:underline dark:text-slate-100"
                          >
                            {c.authorDisplayName || `@${c.authorUsername}`}
                          </Link>
                          <RoleBadge
                            uid={c.authorId}
                            communityRole={c.authorRole}
                            customRole={c.authorCustomRole}
                            inCommunity={!showCommunitySource}
                            size="xs"
                          />
                          <span className="text-[11px] text-slate-400">
                            {formatRelativeIso(c.createdAt)}
                          </span>
                          {isAccepted && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" /> Accepted answer
                            </span>
                          )}
                        </div>
                        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                          {renderTextWithMentions(c.content, viewerProfile.username, {
                            keyPrefix: `cc-${c.id}`,
                          })}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 text-[11px] text-slate-500 dark:text-slate-400">
                          {viewerIsApproved && !viewerPostingRestricted && (
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTo(c);
                                commentInputRef.current?.focus();
                              }}
                              className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                            >
                              <Reply className="h-3 w-3" /> Reply
                            </button>
                          )}
                          {post.type === 'question' && isAuthor && (
                            <button
                              type="button"
                              onClick={() => void handleAcceptAnswer(c.id)}
                              className="inline-flex items-center gap-1 font-medium text-cobalt-700 hover:underline dark:text-cobalt-400"
                            >
                              <Check className="h-3 w-3" />
                              {isAccepted ? 'Unmark accepted' : 'Accept answer'}
                            </button>
                          )}
                          {(c.authorId === viewerProfile.uid || isMod) && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteComment(c.id)}
                              className="text-rose-600 hover:underline dark:text-rose-400"
                            >
                              Delete
                            </button>
                          )}
                          {c.authorId !== viewerProfile.uid && (
                            <button
                              type="button"
                              onClick={() =>
                                onReport({
                                  communityId: post.communityId,
                                  targetType: 'comment',
                                  targetId: c.id,
                                  postId: post.id,
                                  targetAuthorUid: c.authorId,
                                  targetAuthorUsername: c.authorUsername,
                                  excerpt: c.content.slice(0, 140),
                                })
                              }
                              className="hover:text-slate-900 dark:hover:text-slate-100"
                            >
                              Report
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Nested replies */}
                    {replies.length > 0 && (
                      <ul className="ml-8 space-y-2">
                        {replies.map((r) => {
                          const rMentionsViewer = textMentionsUsername(
                            r.content,
                            viewerProfile.username,
                          );
                          return (
                            <li
                              key={r.id}
                              className={`flex items-start gap-2 rounded-lg p-2 ${
                                rMentionsViewer
                                  ? 'border border-amber-200/80 border-l-[3px] border-l-amber-400 bg-amber-50/45 dark:border-amber-500/25 dark:border-l-amber-400/80 dark:bg-amber-500/[0.07]'
                                  : 'bg-slate-50/50 dark:bg-slate-900/35'
                              }`}
                            >
                              <StudentAvatar
                                uid={r.authorId}
                                username={r.authorUsername}
                                color={r.authorAvatarColor}
                                preset={r.authorAvatarPreset}
                                imageUrl={r.authorAvatarUrl}
                                size="xs"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 text-xs">
                                  <Link
                                    to={`/u/${encodeURIComponent(r.authorUsername.toLowerCase())}`}
                                    className="font-semibold text-slate-900 hover:underline dark:text-slate-100"
                                  >
                                    @{r.authorUsername}
                                  </Link>
                                  <RoleBadge
                                    uid={r.authorId}
                                    communityRole={r.authorRole}
                                    customRole={r.authorCustomRole}
                                    inCommunity={!showCommunitySource}
                                    size="xs"
                                  />
                                  <span className="text-[11px] text-slate-400">
                                    {formatRelativeIso(r.createdAt)}
                                  </span>
                                </div>
                                <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-slate-700 dark:text-slate-300">
                                  {renderTextWithMentions(r.content, viewerProfile.username, {
                                    keyPrefix: `cr-${r.id}`,
                                  })}
                                </p>
                                {(r.authorId === viewerProfile.uid || isMod) && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteComment(r.id)}
                                    className="mt-1 text-[11px] text-rose-600 hover:underline dark:text-rose-400"
                                  >
                                    Delete
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* Add comment / reply form */}
          {viewerIsApproved ? (
            viewerPostingRestricted ? (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Your commenting privileges are currently restricted in this community.
              </p>
            ) : (
              <form onSubmit={handleAddComment} className="space-y-1.5 pt-1">
                {replyTo && (
                  <div className="flex items-center justify-between rounded-md bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <span>
                      Replying to <strong>@{replyTo.authorUsername}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      aria-label="Cancel reply"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
                <div className="flex items-start gap-2">
                  <div className="relative min-w-0 flex-1">
                    <MentionSuggestionsPopover
                      open={mention.isOpen}
                      query={mention.query}
                      candidates={mention.candidates}
                      loading={mention.loading}
                      activeIndex={mention.activeIndex}
                      onHoverIndex={mention.setActiveIndex}
                      onSelect={mention.selectCandidate}
                      placement="above"
                      localLabel="In thread"
                    />
                    <input
                      ref={commentInputRef}
                      type="text"
                      maxLength={COMMUNITY_LIMITS.commentMax}
                      value={draft}
                      onChange={(e) => {
                        setDraft(e.target.value);
                        setDraftCaret(e.target.selectionStart);
                      }}
                      onClick={(e) => setDraftCaret(e.currentTarget.selectionStart)}
                      onKeyUp={(e) => setDraftCaret(e.currentTarget.selectionStart)}
                      onKeyDown={(e) => {
                        if (mention.handleKeyDown(e)) return;
                      }}
                      onBlur={() => window.setTimeout(() => mention.dismiss(), 120)}
                      placeholder={
                        replyTo
                          ? `Reply to @${replyTo.authorUsername}… (@ to mention)`
                          : post.type === 'question'
                            ? 'Write an answer… (@ to mention)'
                            : 'Write a comment… (@ to mention)'
                      }
                      className="block w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingComment || !draft.trim()}
                    className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-lg bg-cobalt-600 px-3.5 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
                  >
                    {submittingComment ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Reply'}
                  </button>
                </div>
              </form>
            )
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Join this community to post comments and replies.
            </p>
          )}
        </div>
      )}
    </article>
  );
}
