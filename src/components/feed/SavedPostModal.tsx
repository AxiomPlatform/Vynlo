import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { FeedComment, FeedPost } from '../../lib/feedService';
import type { StudentProfile } from '../../lib/profileService';
import { PostCard } from './PostCard';

type SavedPostModalProps = {
  post: FeedPost | null;
  currentProfile: StudentProfile;
  reacted: boolean;
  saved: boolean;
  votedOptionIds: string[];
  onClose: () => void;
  onToggleReaction: (postId: string) => Promise<void>;
  onToggleSave: (postId: string) => Promise<void>;
  onVotePoll: (postId: string, optionIds: string[]) => Promise<void>;
  onEditPost: (post: FeedPost) => void;
  onPostUpdated: (postId: string, changes: Partial<FeedPost>) => void;
  onPostDeleted: (postId: string) => void;
  onReportPost: (post: FeedPost) => void;
  onReportComment: (comment: FeedComment) => void;
};

export function SavedPostModal({
  post,
  currentProfile,
  reacted,
  saved,
  votedOptionIds,
  onClose,
  onToggleReaction,
  onToggleSave,
  onVotePoll,
  onEditPost,
  onPostUpdated,
  onPostDeleted,
  onReportPost,
  onReportComment,
}: SavedPostModalProps) {
  useEffect(() => {
    if (!post) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [post, onClose]);

  if (!post) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto p-4 sm:py-10"
      role="dialog"
      aria-modal="true"
      aria-label={`Saved post by @${post.authorUsername}`}
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full max-w-2xl rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 shadow-[0_24px_48px_-16px_rgba(15,23,42,0.24)] dark:border-slate-800 dark:bg-[#090D16] dark:shadow-[0_24px_48px_-16px_rgba(0,0,0,0.8)] sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3 px-1">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Saved post · @{post.authorUsername}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved post"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <PostCard
          post={post}
          currentProfile={currentProfile}
          reacted={reacted}
          saved={saved}
          votedOptionIds={votedOptionIds}
          defaultExpandedComments
          onToggleReaction={onToggleReaction}
          onToggleSave={onToggleSave}
          onVotePoll={onVotePoll}
          onEditPost={(p) => {
            onClose();
            onEditPost(p);
          }}
          onPostUpdated={onPostUpdated}
          onPostDeleted={(id) => {
            onPostDeleted(id);
            onClose();
          }}
          onReportPost={onReportPost}
          onReportComment={onReportComment}
        />
      </div>
    </div>
  );
}
