import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Flag,
  Loader2,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  COMMENT_MAX_LENGTH,
  createComment,
  deleteComment,
  fetchComments,
  formatRelativeTime,
  setAcceptedAnswer,
  updateComment,
  type FeedComment,
  type FeedPost,
} from '../../lib/feedService';
import type { MentionCandidate } from '../../lib/mentionSearch';
import { toAuthorSnapshot, useAuthorProfile } from '../../lib/profileCache';
import type { StudentProfile } from '../../lib/profileService';
import { MentionSuggestionsPopover, useMentionAutocomplete } from '../MentionAutocomplete';
import { RoleBadge } from '../RoleBadge';
import { StudentAvatar } from '../StudentAvatar';

function renderCommentWithMentions(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(^|[^\w@.])@([a-zA-Z0-9._-]{2,24})/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const [full, prefix, handle] = match;
    const mentionStart = match.index + prefix.length;
    if (mentionStart > lastIndex) {
      parts.push(text.slice(lastIndex, mentionStart));
    }
    parts.push(
      <Link
        key={`${mentionStart}-${handle}`}
        to={`/u/${encodeURIComponent(handle.toLowerCase())}`}
        className="font-medium text-cobalt-700 hover:underline dark:text-cobalt-400"
      >
        @{handle}
      </Link>,
    );
    lastIndex = match.index + full.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function CommentAuthorAvatar({
  comment,
  currentProfile,
}: {
  comment: FeedComment;
  currentProfile: StudentProfile;
}) {
  const isOwn = comment.authorId === currentProfile.uid;
  const cached = useAuthorProfile(isOwn ? undefined : comment.authorId, {
    username: comment.authorUsername,
    avatarColor: comment.authorAvatarColor,
    avatarPreset: comment.authorAvatarPreset,
  });
  const author = isOwn ? toAuthorSnapshot(currentProfile) : cached;
  return (
    <Link
      to={`/u/${encodeURIComponent(author.username)}`}
      aria-label={`View @${author.username}'s profile`}
      className="mt-0.5 shrink-0 rounded-full hover:opacity-90"
    >
      <StudentAvatar
        uid={comment.authorId}
        username={author.username}
        color={author.avatarColor}
        preset={author.avatarPreset}
        imageUrl={author.avatarUrl}
        imageTransform={author.avatarTransform}
        frame={author.avatarFrame}
        accentColor={author.accentColor}
        size="xs"
      />
    </Link>
  );
}

function CommentAuthorHandle({
  comment,
  currentProfile,
}: {
  comment: FeedComment;
  currentProfile: StudentProfile;
}) {
  const isOwn = comment.authorId === currentProfile.uid;
  const cached = useAuthorProfile(isOwn ? undefined : comment.authorId, {
    username: comment.authorUsername,
    avatarColor: comment.authorAvatarColor,
    avatarPreset: comment.authorAvatarPreset,
  });
  const author = isOwn ? toAuthorSnapshot(currentProfile) : cached;
  return (
    <>
      <Link
        to={`/u/${encodeURIComponent(author.username)}`}
        className="font-semibold text-slate-900 hover:text-cobalt-700 hover:underline dark:text-slate-100 dark:hover:text-cobalt-300"
      >
        {author.displayName || `@${author.username}`}
      </Link>
      {author.displayName && (
        <Link
          to={`/u/${encodeURIComponent(author.username)}`}
          className="text-slate-500 hover:text-cobalt-700 dark:text-slate-400 dark:hover:text-cobalt-300"
        >
          @{author.username}
        </Link>
      )}
    </>
  );
}

type CommentThreadProps = {
  post: FeedPost;
  currentProfile: StudentProfile;
  onCommentCountChange: (postId: string, nextCount: number, clearedAccepted?: boolean) => void;
  onAcceptedAnswerChange: (postId: string, commentId: string) => void;
  onReportComment: (comment: FeedComment) => void;
};

export function CommentThread({
  post,
  currentProfile,
  onCommentCountChange,
  onAcceptedAnswerChange,
  onReportComment,
}: CommentThreadProps) {
  const [comments, setComments] = useState<FeedComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [draftCaret, setDraftCaret] = useState<number | null>(null);
  const draftInputRef = useRef<HTMLInputElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  const isQuestionAuthor = post.type === 'question' && post.authorId === currentProfile.uid;

  const localMentionCandidates = useMemo<MentionCandidate[]>(() => {
    const map = new Map<string, MentionCandidate>();
    if (post.authorUsername) {
      map.set(post.authorUsername.toLowerCase(), {
        uid: post.authorId,
        username: post.authorUsername,
        avatarColor: post.authorAvatarColor,
        avatarPreset: post.authorAvatarPreset,
        isLocal: true,
      });
    }
    for (const c of comments) {
      if (!c.authorUsername) continue;
      const key = c.authorUsername.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          uid: c.authorId,
          username: c.authorUsername,
          avatarColor: c.authorAvatarColor,
          avatarPreset: c.authorAvatarPreset,
          isLocal: true,
        });
      }
    }
    return Array.from(map.values());
  }, [post.authorId, post.authorUsername, post.authorAvatarColor, post.authorAvatarPreset, comments]);

  const mention = useMentionAutocomplete({
    text: draft,
    caret: draftCaret,
    localCandidates: localMentionCandidates,
    excludeUid: currentProfile.uid,
    onInsert: (nextText, nextCaret) => {
      if (nextText.length > COMMENT_MAX_LENGTH) return;
      setDraft(nextText);
      setDraftCaret(nextCaret);
      window.requestAnimationFrame(() => {
        const el = draftInputRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      });
    },
  });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    fetchComments(post.id)
      .then((list) => {
        if (cancelled) return;
        setComments(list);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('Could not load comments right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [post.id]);

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setActionError(null);

    const trimmed = draft.trim();
    if (!trimmed) return;
    if (trimmed.length > COMMENT_MAX_LENGTH) {
      setActionError(`Comments must be ${COMMENT_MAX_LENGTH} characters or fewer.`);
      return;
    }

    setSubmitting(true);
    try {
      const { comment, commentCount } = await createComment(post.id, currentProfile, trimmed);
      setComments((prev) => [...prev, comment]);
      setDraft('');
      onCommentCountChange(post.id, commentCount);
    } catch {
      setActionError('Could not post your comment. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (comment: FeedComment) => {
    setEditingId(comment.id);
    setEditText(comment.content);
    setConfirmDeleteId(null);
    setActionError(null);
  };

  const handleSaveEdit = async (commentId: string) => {
    if (savingEdit) return;
    const trimmed = editText.trim();
    if (!trimmed) {
      setActionError('Comment cannot be empty.');
      return;
    }
    if (trimmed.length > COMMENT_MAX_LENGTH) {
      setActionError(`Comments must be ${COMMENT_MAX_LENGTH} characters or fewer.`);
      return;
    }

    setSavingEdit(true);
    setActionError(null);
    try {
      await updateComment(post.id, commentId, trimmed);
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, content: trimmed, isEdited: true } : c)),
      );
      setEditingId(null);
      setEditText('');
    } catch {
      setActionError('Could not update your comment.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (deletingId) return;
    setDeletingId(commentId);
    setActionError(null);

    try {
      const { commentCount, clearedAccepted } = await deleteComment(post.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setConfirmDeleteId(null);
      onCommentCountChange(post.id, commentCount, clearedAccepted);
    } catch {
      setActionError('Could not delete that comment.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleAccepted = async (commentId: string) => {
    if (!isQuestionAuthor || acceptingId) return;
    const nextAccepted = post.acceptedCommentId === commentId ? '' : commentId;
    setAcceptingId(commentId);
    setActionError(null);

    try {
      await setAcceptedAnswer(post.id, nextAccepted);
      onAcceptedAnswerChange(post.id, nextAccepted);
    } catch {
      setActionError('Could not update accepted answer.');
    } finally {
      setAcceptingId(null);
    }
  };

  const orderedComments = post.acceptedCommentId
    ? [
        ...comments.filter((c) => c.id === post.acceptedCommentId),
        ...comments.filter((c) => c.id !== post.acceptedCommentId),
      ]
    : comments;

  return (
    <div className="mt-3.5 space-y-3 border-t border-slate-100 pt-3.5 dark:border-slate-800/80">
      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
          <p>{actionError}</p>
        </div>
      )}

      {loading ? (
        <div className="space-y-3 py-1" aria-busy="true" aria-label="Loading comments">
          {[0, 1].map((idx) => (
            <div key={idx} className="flex items-start gap-2.5 animate-pulse">
              <div className="h-7 w-7 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
              <div className="flex-1 space-y-1.5 pt-0.5">
                <div className="h-3 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            </div>
          ))}
        </div>
      ) : loadError ? (
        <p className="text-xs text-rose-700 dark:text-rose-400">{loadError}</p>
      ) : orderedComments.length === 0 ? (
        <p className="py-1 text-xs text-slate-500 dark:text-slate-400">
          {post.type === 'question'
            ? 'No answers yet. Share a helpful explanation below.'
            : 'No comments yet. Start the conversation below.'}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {orderedComments.map((comment) => {
            const isOwn = comment.authorId === currentProfile.uid;
            const isAccepted =
              post.type === 'question' && post.acceptedCommentId === comment.id;
            const isEditing = editingId === comment.id;
            const isConfirmingDelete = confirmDeleteId === comment.id;

            return (
              <li
                key={comment.id}
                className={`py-3 first:pt-1 last:pb-1 transition-colors ${
                  isAccepted
                    ? 'mb-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-3 dark:border-emerald-500/30 dark:bg-emerald-950/30'
                    : ''
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <CommentAuthorAvatar comment={comment} currentProfile={currentProfile} />

                  <div className="min-w-0 flex-1 text-xs">
                    {/* Unboxed metadata row */}
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-slate-500 dark:text-slate-400">
                      <CommentAuthorHandle comment={comment} currentProfile={currentProfile} />
                      <RoleBadge uid={comment.authorId} size="xs" />
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(comment.createdAt)}</span>
                      {comment.isEdited && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-400 dark:text-slate-500">Edited</span>
                        </>
                      )}
                      {isAccepted && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            Accepted answer
                          </span>
                        </>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="mt-2 space-y-2">
                        <textarea
                          rows={2}
                          maxLength={COMMENT_MAX_LENGTH}
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          className="block w-full resize-y rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs leading-relaxed text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                            {editText.length}/{COMMENT_MAX_LENGTH}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setEditText('');
                              }}
                              disabled={savingEdit}
                              className="rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveEdit(comment.id)}
                              disabled={savingEdit || !editText.trim()}
                              className="inline-flex items-center gap-1 rounded-md bg-cobalt-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
                            >
                              {savingEdit && <Loader2 className="h-3 w-3 animate-spin" />}
                              Save
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-slate-700 dark:text-slate-300">
                        {renderCommentWithMentions(comment.content)}
                      </p>
                    )}

                    {/* Action row */}
                    {!isEditing && (
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {isQuestionAuthor && (
                          <button
                            type="button"
                            onClick={() => void handleToggleAccepted(comment.id)}
                            disabled={acceptingId === comment.id}
                            className={`inline-flex items-center gap-1 font-medium transition-colors ${
                              isAccepted
                                ? 'text-emerald-800 hover:text-emerald-950 dark:text-emerald-300 dark:hover:text-emerald-200'
                                : 'text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300'
                            }`}
                          >
                            {acceptingId === comment.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Check className="h-3 w-3" />
                            )}
                            {isAccepted ? 'Unmark accepted' : 'Mark as accepted answer'}
                          </button>
                        )}

                        {isOwn && !isConfirmingDelete && (
                          <>
                            <button
                              type="button"
                              onClick={() => startEdit(comment)}
                              className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(comment.id)}
                              className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 dark:text-rose-400 dark:hover:text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          </>
                        )}

                        {isOwn && isConfirmingDelete && (
                          <span className="inline-flex items-center gap-2 font-medium text-rose-700 dark:text-rose-400">
                            Delete comment?
                            <button
                              type="button"
                              onClick={() => void handleDelete(comment.id)}
                              disabled={deletingId === comment.id}
                              className="underline hover:text-rose-900 dark:hover:text-rose-200"
                            >
                              {deletingId === comment.id ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                            >
                              Cancel
                            </button>
                          </span>
                        )}

                        {!isOwn && (
                          <button
                            type="button"
                            onClick={() => onReportComment(comment)}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                          >
                            <Flag className="h-3 w-3" />
                            Report
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Add comment form */}
      <form onSubmit={handleAddComment} className="flex items-start gap-2 pt-1">
        <StudentAvatar
          username={currentProfile.username}
          color={currentProfile.avatarColor}
          preset={currentProfile.avatarPreset}
          imageUrl={currentProfile.avatarUrl}
          imageTransform={currentProfile.avatarTransform}
          size="xs"
          className="mt-1 hidden sm:inline-flex"
        />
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
            ref={draftInputRef}
            type="text"
            maxLength={COMMENT_MAX_LENGTH}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setDraftCaret(e.target.selectionStart);
              if (actionError) setActionError(null);
            }}
            onClick={(e) => setDraftCaret(e.currentTarget.selectionStart)}
            onKeyUp={(e) => setDraftCaret(e.currentTarget.selectionStart)}
            onKeyDown={(e) => {
              if (mention.handleKeyDown(e)) return;
            }}
            onBlur={() => {
              window.setTimeout(() => mention.dismiss(), 120);
            }}
            placeholder={
              post.type === 'question'
                ? 'Write an answer… (@ to mention)'
                : 'Write a comment… (@ to mention)'
            }
            aria-label={post.type === 'question' ? 'Write an answer' : 'Write a comment'}
            className="block w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-cobalt-600 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-700 dark:focus:border-cobalt-500 dark:focus:bg-slate-900"
          />
        </div>
        <button
          type="submit"
          disabled={submitting || !draft.trim()}
          className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg bg-cobalt-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-50 shrink-0"
        >
          {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Reply'}
        </button>
      </form>
    </div>
  );
}
