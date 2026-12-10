import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUp,
  BarChart2,
  Bookmark,
  CheckCircle2,
  Flag,
  HelpCircle,
  Link2,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  deletePost,
  formatRelativeTime,
  getPostTypeLabel,
  type FeedComment,
  type FeedPost,
} from '../../lib/feedService';
import { renderTextWithMentions, textMentionsUsername } from '../../lib/mentionHighlight';
import { toAuthorSnapshot, useAuthorProfile } from '../../lib/profileCache';
import type { StudentProfile } from '../../lib/profileService';
import { RoleBadge } from '../RoleBadge';
import { StudentAvatar } from '../StudentAvatar';
import { CommentThread } from './CommentThread';
import { ExternalImageCard } from './ExternalImageCard';
import { LinkPreviewCard } from './LinkPreviewCard';
import { PollWidget } from './PollWidget';
import { RichTextRenderer } from './RichTextRenderer';

type PostCardProps = {
  post: FeedPost;
  currentProfile: StudentProfile;
  reacted: boolean;
  saved: boolean;
  votedOptionIds?: string[];
  defaultExpandedComments?: boolean;
  onToggleReaction: (postId: string) => Promise<void>;
  onToggleSave: (postId: string) => Promise<void>;
  onVotePoll?: (postId: string, optionIds: string[]) => Promise<void>;
  onEditPost: (post: FeedPost) => void;
  onPostUpdated: (postId: string, changes: Partial<FeedPost>) => void;
  onPostDeleted: (postId: string) => void;
  onReportPost: (post: FeedPost) => void;
  onReportComment: (comment: FeedComment) => void;
  onSelectTag?: (tag: string) => void;
};

export function PostCard({
  post,
  currentProfile,
  reacted,
  saved,
  votedOptionIds = [],
  defaultExpandedComments = false,
  onToggleReaction,
  onToggleSave,
  onVotePoll,
  onEditPost,
  onPostUpdated,
  onPostDeleted,
  onReportPost,
  onReportComment,
  onSelectTag,
}: PostCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(defaultExpandedComments);
  const [reacting, setReacting] = useState(false);
  const [savingBookmark, setSavingBookmark] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);
  const isOwner = post.authorId === currentProfile.uid;
  const cachedAuthor = useAuthorProfile(isOwner ? undefined : post.authorId, {
    username: post.authorUsername,
    avatarColor: post.authorAvatarColor,
    avatarPreset: post.authorAvatarPreset,
  });
  const author = isOwner ? toAuthorSnapshot(currentProfile) : cachedAuthor;
  const isQuestion = post.type === 'question';
  const isPoll = post.type === 'poll';
  const isResource = post.type === 'resource';
  const isAnswered = isQuestion && post.acceptedCommentId.length > 0;
  const mentionsViewer =
    textMentionsUsername(post.title, currentProfile.username) ||
    textMentionsUsername(post.content, currentProfile.username) ||
    textMentionsUsername(post.formattedContent, currentProfile.username) ||
    textMentionsUsername(post.whatITried, currentProfile.username);

  // Avoid duplicating poll question / link title as redundant body text when user left context empty
  const showBodyText = (() => {
    const body = (post.formattedContent || post.content).trim();
    if (!body) return false;
    if (isPoll && post.poll && body === post.poll.question.trim()) return false;
    if (isResource && post.externalLink && body === post.externalLink.title.trim()) return false;
    return true;
  })();

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleReactClick = async () => {
    if (reacting) return;
    setCardError(null);
    setReacting(true);
    try {
      await onToggleReaction(post.id);
    } catch {
      setCardError('Could not update reaction. Please try again.');
    } finally {
      setReacting(false);
    }
  };

  const handleSaveClick = async () => {
    if (savingBookmark) return;
    setCardError(null);
    setSavingBookmark(true);
    try {
      await onToggleSave(post.id);
    } catch {
      setCardError('Could not update saved state. Please try again.');
    } finally {
      setSavingBookmark(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (deleting) return;
    setDeleting(true);
    setCardError(null);
    try {
      await deletePost(post.id);
      onPostDeleted(post.id);
    } catch {
      setCardError('Could not delete this post. Please try again.');
      setDeleting(false);
    }
  };

  return (
    <article
      className={`rounded-2xl border p-5 transition-colors ${
        mentionsViewer
          ? isQuestion
            ? 'border-cobalt-200/80 border-l-[3px] border-l-amber-400 bg-amber-50/35 hover:border-cobalt-300 dark:border-cobalt-500/25 dark:border-l-amber-400/80 dark:bg-amber-500/[0.06] dark:hover:border-cobalt-500/40'
            : 'border-amber-200/80 border-l-[3px] border-l-amber-400 bg-amber-50/35 hover:border-amber-300/90 dark:border-amber-500/25 dark:border-l-amber-400/80 dark:bg-amber-500/[0.06] dark:hover:border-amber-500/40'
          : isQuestion
            ? 'border-cobalt-200/80 bg-cobalt-50/20 hover:border-cobalt-300 dark:border-cobalt-500/25 dark:bg-[#0D1426] dark:hover:border-cobalt-500/40'
            : 'border-slate-200/90 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1321] dark:hover:border-slate-700'
      }`}
    >
      <div className="flex items-start gap-3">
        <Link
          to={`/u/${encodeURIComponent(author.username)}`}
          aria-label={`View @${author.username}'s profile`}
          className="mt-0.5 shrink-0 rounded-full transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-600"
        >
          <StudentAvatar
            uid={post.authorId}
            username={author.username}
            color={author.avatarColor}
            preset={author.avatarPreset}
            imageUrl={author.avatarUrl}
            imageTransform={author.avatarTransform}
            frame={author.avatarFrame}
            accentColor={author.accentColor}
            size="sm"
          />
        </Link>

        <div className="min-w-0 flex-1">
          {/* Top header row: unboxed metadata + More menu */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <Link
                to={`/u/${encodeURIComponent(author.username)}`}
                className="font-semibold text-slate-900 hover:text-cobalt-700 hover:underline dark:text-slate-100 dark:hover:text-cobalt-300"
              >
                {author.displayName || `@${author.username}`}
              </Link>
              <RoleBadge uid={post.authorId} size="xs" />
              {author.displayName && (
                <Link
                  to={`/u/${encodeURIComponent(author.username)}`}
                  className="text-slate-500 hover:text-cobalt-700 dark:text-slate-400 dark:hover:text-cobalt-300"
                >
                  @{author.username}
                </Link>
              )}
              <span aria-hidden="true">·</span>
              <span>{formatRelativeTime(post.createdAt)}</span>
              {post.isEdited && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-400 dark:text-slate-500">Edited</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 ${
                  isQuestion
                    ? 'font-medium text-cobalt-700 dark:text-cobalt-400'
                    : isPoll
                      ? 'font-medium text-indigo-700 dark:text-indigo-400'
                      : isResource
                        ? 'font-medium text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {isPoll && <BarChart2 className="h-3 w-3" />}
                {isResource && <Link2 className="h-3 w-3" />}
                {getPostTypeLabel(post.type)}
              </span>
              {post.topic && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {post.topic}
                  </span>
                </>
              )}
              {isQuestion && (
                <>
                  <span aria-hidden="true">·</span>
                  {isAnswered ? (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Answered
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                      <HelpCircle className="h-3.5 w-3.5" />
                      Unanswered
                    </span>
                  )}
                </>
              )}
            </div>

            {/* More (...) dropdown */}
            <div ref={menuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Post options"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-20 mt-1 w-40 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-[0_12px_28px_-12px_rgba(15,23,42,0.18)] dark:border-slate-700 dark:bg-slate-900 dark:shadow-[0_16px_32px_-12px_rgba(0,0,0,0.7)]"
                >
                  {isOwner ? (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          setConfirmDelete(false);
                          onEditPost(post);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
                      >
                        <Pencil className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                        Edit post
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          setConfirmDelete(true);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                        Delete post
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onReportPost(post);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
                    >
                      <Flag className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                      Report post
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Delete confirmation bar */}
          {confirmDelete && (
            <div
              role="alertdialog"
              aria-label="Confirm post deletion"
              className="mt-3 flex flex-col justify-between gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200 sm:flex-row sm:items-center"
            >
              <p className="font-medium">Delete this post permanently?</p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                  className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteConfirm()}
                  disabled={deleting}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-medium text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {deleting && <Loader2 className="h-3 w-3 animate-spin" />}
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          )}

          {/* Error banner */}
          {cardError && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
              <p>{cardError}</p>
            </div>
          )}

          {/* Question Title */}
          {isQuestion && post.title.trim() && (
            <h3 className="mt-2 font-display text-[17px] font-bold leading-snug tracking-[-0.015em] text-slate-950 dark:text-slate-50">
              {renderTextWithMentions(post.title, currentProfile.username, { keyPrefix: `pt-${post.id}` })}
            </h3>
          )}

          {/* Safe Rich Text Body */}
          {showBodyText && (
            <RichTextRenderer
              content={post.formattedContent || post.content}
              highlightUsername={currentProfile.username}
              className={isQuestion && post.title.trim() ? 'mt-1.5' : 'mt-2'}
            />
          )}

          {/* Question "What I've tried" section */}
          {isQuestion && post.whatITried.trim() && (
            <div className="mt-3 rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
              <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                What I&apos;ve tried
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {renderTextWithMentions(post.whatITried, currentProfile.username, {
                  keyPrefix: `pw-${post.id}`,
                })}
              </p>
            </div>
          )}

          {/* Interactive Poll */}
          {post.poll && (
            <PollWidget
              poll={post.poll}
              isAuthor={isOwner}
              votedOptionIds={votedOptionIds}
              onVote={onVotePoll ? (ids) => onVotePoll(post.id, ids) : undefined}
            />
          )}

          {/* Safe External Image */}
          {post.imageUrl && <ExternalImageCard imageUrl={post.imageUrl} />}

          {/* Safe HTTPS Link Preview */}
          {post.externalLink && <LinkPreviewCard link={post.externalLink} />}

          {/* Topic Tags (unboxed interactive text links, zero pill bloat) */}
          {post.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
              {post.tags.map((tag) =>
                onSelectTag ? (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onSelectTag(tag)}
                    className="font-medium text-cobalt-700 transition-colors hover:text-cobalt-800 hover:underline dark:text-cobalt-400 dark:hover:text-cobalt-300"
                  >
                    #{tag}
                  </button>
                ) : (
                  <span
                    key={tag}
                    className="font-medium text-cobalt-700 dark:text-cobalt-400"
                  >
                    #{tag}
                  </span>
                ),
              )}
            </div>
          )}

          {/* Action bar: Reaction, Comments, Save */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => void handleReactClick()}
                disabled={reacting}
                aria-pressed={reacted}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  reacted
                    ? 'bg-cobalt-50 text-cobalt-700 hover:bg-cobalt-100/80 dark:bg-cobalt-600/15 dark:text-cobalt-300 dark:hover:bg-cobalt-600/25'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                } disabled:opacity-70`}
              >
                <ArrowUp className="h-3.5 w-3.5" />
                <span className="font-mono tabular-nums">{post.reactionCount}</span>
                <span>Helpful</span>
              </button>

              <button
                type="button"
                onClick={() => setCommentsOpen((prev) => !prev)}
                aria-expanded={commentsOpen}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  commentsOpen
                    ? 'bg-slate-100 text-slate-950 dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span className="font-mono tabular-nums">{post.commentCount}</span>
                <span>
                  {isQuestion
                    ? post.commentCount === 1
                      ? 'Answer'
                      : 'Answers'
                    : post.commentCount === 1
                      ? 'Comment'
                      : 'Comments'}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleSaveClick()}
              disabled={savingBookmark}
              aria-pressed={saved}
              aria-label={saved ? 'Remove from saved posts' : 'Save post'}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                saved
                  ? 'bg-cobalt-50 text-cobalt-700 hover:bg-cobalt-100/80 dark:bg-cobalt-600/15 dark:text-cobalt-300 dark:hover:bg-cobalt-600/25'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              } disabled:opacity-70`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
              <span className="hidden sm:inline">{saved ? 'Saved' : 'Save'}</span>
            </button>
          </div>

          {/* Expandable Comment Thread */}
          {commentsOpen && (
            <CommentThread
              post={post}
              currentProfile={currentProfile}
              onCommentCountChange={(postId, nextCount, clearedAccepted) =>
                onPostUpdated(postId, {
                  commentCount: nextCount,
                  ...(clearedAccepted ? { acceptedCommentId: '' } : {}),
                })
              }
              onAcceptedAnswerChange={(postId, commentId) =>
                onPostUpdated(postId, { acceptedCommentId: commentId })
              }
              onReportComment={onReportComment}
            />
          )}
        </div>
      </div>
    </article>
  );
}
