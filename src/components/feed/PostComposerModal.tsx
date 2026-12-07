import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  AlertCircle,
  BarChart2,
  Bookmark,
  Check,
  CheckCircle2,
  Eye,
  FileText,
  Hash,
  HelpCircle,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  COMPOSER_POST_TYPES,
  createPost,
  deleteDraft,
  formatRelativeTime,
  getPostTypeLabel,
  POLL_DURATION_OPTIONS,
  POLL_MAX_OPTIONS,
  POLL_MIN_OPTIONS,
  POLL_OPTION_MAX_LENGTH,
  POLL_QUESTION_MAX_LENGTH,
  POST_FORMATTED_MAX_LENGTH,
  POST_MAX_LENGTH,
  POST_TITLE_MAX_LENGTH,
  saveDraft,
  updatePost,
  WHAT_I_TRIED_MAX_LENGTH,
  type ComposerPostType,
  type FeedPost,
  type PollDurationId,
  type PostDraft,
  type PostPoll,
  type PostTopic,
  type PostType,
} from '../../lib/feedService';
import type { StudentProfile } from '../../lib/profileService';
import {
  generateLinkPreview,
  MAX_TAG_LENGTH,
  MAX_TAGS_PER_POST,
  normalizeTag,
  stripFormattingToPlainText,
  validateExternalImageUrl,
  validateHttpsUrl,
  type ExternalLinkMeta,
} from '../../lib/richText';
import { ALLOWED_INTERESTS } from '../../lib/validation';
import { StudentAvatar } from '../StudentAvatar';
import { ExternalImageCard } from './ExternalImageCard';
import { LinkPreviewCard } from './LinkPreviewCard';
import { PollWidget } from './PollWidget';
import { RichTextEditor } from './RichTextEditor';
import { RichTextRenderer } from './RichTextRenderer';

type ModalTab = 'write' | 'preview' | 'drafts';

type PostComposerModalProps = {
  open: boolean;
  profile: StudentProfile;
  initialType: ComposerPostType;
  initialTab?: ModalTab;
  editingPost?: FeedPost | null;
  drafts: PostDraft[];
  draftsLoading: boolean;
  onDraftsChanged: (nextDrafts: PostDraft[]) => void;
  onRefreshDrafts: () => Promise<void>;
  onClose: () => void;
  onPostCreated: (post: FeedPost) => void;
  onPostUpdated: (postId: string, changes: Partial<FeedPost>) => void;
};

const TYPE_ICONS: Record<ComposerPostType, typeof MessageSquarePlus> = {
  general: MessageSquarePlus,
  question: HelpCircle,
  poll: BarChart2,
  resource: Link2,
};

function serializeComposerState(state: {
  postType: ComposerPostType;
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
}): string {
  return JSON.stringify(state);
}

export function PostComposerModal({
  open,
  profile,
  initialType,
  initialTab = 'write',
  editingPost = null,
  drafts,
  draftsLoading,
  onDraftsChanged,
  onRefreshDrafts,
  onClose,
  onPostCreated,
  onPostUpdated,
}: PostComposerModalProps) {
  const isEditing = Boolean(editingPost);

  const [tab, setTab] = useState<ModalTab>('write');
  const [activeDraftId, setActiveDraftId] = useState<string | undefined>(undefined);

  // Core post fields
  const [postType, setPostType] = useState<ComposerPostType>('general');
  const [topic, setTopic] = useState<PostTopic>('');
  const [title, setTitle] = useState('');
  const [formattedContent, setFormattedContent] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [whatITried, setWhatITried] = useState('');

  // Optional external link state
  const [showLinkSection, setShowLinkSection] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [externalLink, setExternalLink] = useState<ExternalLinkMeta | null>(null);
  const [fetchingPreview, setFetchingPreview] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Optional external image state
  const [showImageSection, setShowImageSection] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageLoadStatus, setImageLoadStatus] = useState<'loading' | 'loaded' | 'error'>('loaded');

  // Poll builder state (always shown for type === 'poll', optional for type === 'general')
  const [includePoll, setIncludePoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [pollDuration, setPollDuration] = useState<PollDurationId>('24h');

  // Lifecycle & feedback state
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  const [publishingDraftId, setPublishingDraftId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const lastSavedSnapshotRef = useRef<string>('');
  const autosaveTimerRef = useRef<number | null>(null);

  const resetFormTo = useCallback(
    (seed: {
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
      draftId?: string;
    }) => {
      setPostType(seed.type);
      setTopic(seed.topic);
      setTitle(seed.title);
      setFormattedContent(seed.formattedContent);
      setTags(seed.tags);
      setTagInput('');
      setWhatITried(seed.whatITried);
      setExternalLink(seed.externalLink);
      setLinkUrlInput(seed.externalLink?.url ?? '');
      setShowLinkSection(Boolean(seed.externalLink) || seed.type === 'resource');
      setLinkError(null);
      setImageUrl(seed.imageUrl);
      setImageUrlInput(seed.imageUrl);
      setShowImageSection(Boolean(seed.imageUrl));
      setImageError(null);
      setIncludePoll(seed.includePoll);
      setPollQuestion(seed.pollQuestion);
      setPollOptions(seed.pollOptions.length >= 2 ? seed.pollOptions : ['', '']);
      setPollAllowMultiple(seed.pollAllowMultiple);
      setPollDuration(seed.pollDuration);
      setActiveDraftId(seed.draftId);
      setError(null);
      setAutosaveStatus('idle');
      setConfirmDiscardOpen(false);
      lastSavedSnapshotRef.current = serializeComposerState({
        postType: seed.type,
        topic: seed.topic,
        title: seed.title,
        formattedContent: seed.formattedContent,
        tags: seed.tags,
        whatITried: seed.whatITried,
        externalLink: seed.externalLink,
        imageUrl: seed.imageUrl,
        includePoll: seed.includePoll,
        pollQuestion: seed.pollQuestion,
        pollOptions: seed.pollOptions.length >= 2 ? seed.pollOptions : ['', ''],
        pollAllowMultiple: seed.pollAllowMultiple,
        pollDuration: seed.pollDuration,
      });
    },
    [],
  );

  // Initialize modal whenever opened
  useEffect(() => {
    if (!open) return;

    if (editingPost) {
      const mappedType: ComposerPostType =
        editingPost.type === 'question' ||
        editingPost.type === 'poll' ||
        editingPost.type === 'resource'
          ? editingPost.type
          : 'general';
      resetFormTo({
        type: mappedType,
        topic: editingPost.topic,
        title: editingPost.title,
        formattedContent: editingPost.formattedContent || editingPost.content,
        tags: editingPost.tags,
        whatITried: editingPost.whatITried,
        externalLink: editingPost.externalLink,
        imageUrl: editingPost.imageUrl,
        includePoll: Boolean(editingPost.poll),
        pollQuestion: editingPost.poll?.question ?? '',
        pollOptions: editingPost.poll ? editingPost.poll.options.map((o) => o.text) : ['', ''],
        pollAllowMultiple: editingPost.poll?.allowMultiple ?? false,
        pollDuration: 'none',
      });
      setTab('write');
    } else {
      resetFormTo({
        type: initialType,
        topic: '',
        title: '',
        formattedContent: '',
        tags: [],
        whatITried: '',
        externalLink: null,
        imageUrl: '',
        includePoll: initialType === 'poll',
        pollQuestion: '',
        pollOptions: ['', ''],
        pollAllowMultiple: false,
        pollDuration: '24h',
      });
      setTab(initialTab);
      if (initialTab === 'drafts') {
        void onRefreshDrafts();
      }
    }
  }, [open, editingPost, initialType, initialTab, resetFormTo, onRefreshDrafts]);

  // Body scroll lock
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const currentSnapshot = useMemo(
    () =>
      serializeComposerState({
        postType,
        topic,
        title,
        formattedContent,
        tags,
        whatITried,
        externalLink,
        imageUrl,
        includePoll,
        pollQuestion,
        pollOptions,
        pollAllowMultiple,
        pollDuration,
      }),
    [
      postType,
      topic,
      title,
      formattedContent,
      tags,
      whatITried,
      externalLink,
      imageUrl,
      includePoll,
      pollQuestion,
      pollOptions,
      pollAllowMultiple,
      pollDuration,
    ],
  );

  const hasMeaningfulContent = useMemo(() => {
    return (
      title.trim().length > 0 ||
      formattedContent.trim().length > 0 ||
      whatITried.trim().length > 0 ||
      tags.length > 0 ||
      Boolean(externalLink) ||
      imageUrl.trim().length > 0 ||
      pollQuestion.trim().length > 0 ||
      pollOptions.some((o) => o.trim().length > 0)
    );
  }, [title, formattedContent, whatITried, tags, externalLink, imageUrl, pollQuestion, pollOptions]);

  const isDirty = open && currentSnapshot !== lastSavedSnapshotRef.current;

  const persistDraft = useCallback(
    async (silent: boolean): Promise<PostDraft | null> => {
      if (isEditing || !hasMeaningfulContent) return null;
      if (silent) {
        setAutosaveStatus('saving');
      } else {
        setSavingDraft(true);
        setError(null);
      }

      try {
        const saved = await saveDraft(profile.uid, {
          id: activeDraftId,
          type: postType,
          topic,
          title,
          formattedContent,
          tags,
          whatITried,
          externalLink,
          imageUrl:
            imageUrl ||
            (imageUrlInput.trim() && validateExternalImageUrl(imageUrlInput.trim()).valid
              ? imageUrlInput.trim()
              : ''),
          includePoll: postType === 'poll' || includePoll,
          pollQuestion,
          pollOptions,
          pollAllowMultiple,
          pollDuration,
        });

        setActiveDraftId(saved.id);
        lastSavedSnapshotRef.current = currentSnapshot;
        setAutosaveStatus('saved');

        const exists = drafts.some((d) => d.id === saved.id);
        const nextList = exists
          ? [saved, ...drafts.filter((d) => d.id !== saved.id)]
          : [saved, ...drafts];
        onDraftsChanged(nextList);
        return saved;
      } catch {
        setAutosaveStatus('error');
        if (!silent) {
          setError(
            'Could not save draft. Ensure the updated Firestore security rules are published.',
          );
        }
        return null;
      } finally {
        if (!silent) setSavingDraft(false);
      }
    },
    [
      isEditing,
      hasMeaningfulContent,
      profile.uid,
      activeDraftId,
      postType,
      topic,
      title,
      formattedContent,
      tags,
      whatITried,
      externalLink,
      imageUrl,
      imageUrlInput,
      includePoll,
      pollQuestion,
      pollOptions,
      pollAllowMultiple,
      pollDuration,
      currentSnapshot,
      drafts,
      onDraftsChanged,
    ],
  );

  // Debounced autosave (6 seconds idle after meaningful edits; never auto-publishes)
  useEffect(() => {
    if (!open || isEditing || !isDirty || !hasMeaningfulContent || submitting || savingDraft) {
      return;
    }
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      void persistDraft(true);
    }, 6000);

    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, [open, isEditing, isDirty, hasMeaningfulContent, submitting, savingDraft, persistDraft]);

  const requestClose = useCallback(() => {
    if (submitting || savingDraft) return;
    if (isDirty && hasMeaningfulContent) {
      setConfirmDiscardOpen(true);
    } else {
      onClose();
    }
  }, [submitting, savingDraft, isDirty, hasMeaningfulContent, onClose]);

  // Escape key closes cleanly (with unsaved guard)
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDiscardOpen) {
          setConfirmDiscardOpen(false);
        } else {
          requestClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, confirmDiscardOpen, requestClose]);

  const pollActive = postType === 'poll' || (postType === 'general' && includePoll);

  // Preview poll data builder (must run before early return to preserve hook order)
  const previewPoll: PostPoll | null = useMemo(() => {
    if (isEditing && editingPost?.poll) return editingPost.poll;
    if (!pollActive) return null;
    const durationOpt = POLL_DURATION_OPTIONS.find((d) => d.id === pollDuration);
    const closesAt =
      durationOpt && durationOpt.ms !== null
        ? Timestamp.fromMillis(Date.now() + durationOpt.ms)
        : null;
    const opts = pollOptions
      .map((t, idx) => ({ id: `opt_${idx}`, text: t.trim() || `Option ${idx + 1}`, votes: 0 }))
      .slice(0, POLL_MAX_OPTIONS);
    return {
      question: pollQuestion.trim() || 'Your poll question will appear here',
      options: opts,
      allowMultiple: pollAllowMultiple,
      totalVoters: 0,
      closesAt,
    };
  }, [isEditing, editingPost, pollActive, pollDuration, pollOptions, pollQuestion, pollAllowMultiple]);

  if (!open) return null;

  const activeTypeMeta =
    COMPOSER_POST_TYPES.find((t) => t.id === postType) ?? COMPOSER_POST_TYPES[0];
  const plainBodyLen = stripFormattingToPlainText(formattedContent).length;

  const handleSelectPostType = (nextType: ComposerPostType) => {
    if (isEditing && editingPost?.poll && nextType !== 'poll' && nextType !== 'general') {
      return;
    }
    setPostType(nextType);
    setError(null);
    if (nextType === 'resource') setShowLinkSection(true);
    if (nextType === 'poll') setIncludePoll(true);
  };

  // Tags helpers
  const addTagFromInput = (raw: string) => {
    const clean = normalizeTag(raw);
    if (!clean || clean.length < 2) return;
    if (tags.includes(clean) || tags.length >= MAX_TAGS_PER_POST) {
      setTagInput('');
      return;
    }
    setTags((prev) => [...prev, clean]);
    setTagInput('');
  };

  const handleTagKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === 'Tab') {
      if (tagInput.trim()) {
        e.preventDefault();
        addTagFromInput(tagInput);
      }
    } else if (e.key === 'Backspace' && !tagInput && tags.length > 0) {
      setTags((prev) => prev.slice(0, -1));
    }
  };

  // Link preview fetch
  const handleFetchLinkPreview = async () => {
    setLinkError(null);
    const checked = validateHttpsUrl(linkUrlInput);
    if (!checked.valid) {
      setLinkError(checked.error);
      return;
    }
    setFetchingPreview(true);
    try {
      const meta = await generateLinkPreview(checked.url);
      setExternalLink(meta);
      setLinkUrlInput(meta.url);
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Could not validate this URL.');
    } finally {
      setFetchingPreview(false);
    }
  };

  // External image URL apply
  const handleApplyImageUrl = () => {
    setImageError(null);
    const trimmed = imageUrlInput.trim();
    if (!trimmed) {
      setImageUrl('');
      return;
    }
    const checked = validateExternalImageUrl(trimmed);
    if (!checked.valid) {
      setImageError(checked.error);
      return;
    }
    setImageUrl(checked.url);
    setImageUrlInput(checked.url);
  };

  // Poll options editing
  const updatePollOption = (idx: number, val: string) => {
    setPollOptions((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const addPollOption = () => {
    if (pollOptions.length >= POLL_MAX_OPTIONS) return;
    setPollOptions((prev) => [...prev, '']);
  };

  const removePollOption = (idx: number) => {
    if (pollOptions.length <= POLL_MIN_OPTIONS) return;
    setPollOptions((prev) => prev.filter((_, i) => i !== idx));
  };

  // Validate form before publishing
  const validateBeforePublish = (): string | null => {
    if (plainBodyLen > POST_MAX_LENGTH) {
      return `Post text must be ${POST_MAX_LENGTH} characters or fewer.`;
    }
    if (formattedContent.length > POST_FORMATTED_MAX_LENGTH) {
      return 'Formatted content exceeds maximum allowed length.';
    }

    if (postType === 'question') {
      if (title.trim().length < 5) {
        return 'Add a clear question title (at least 5 characters).';
      }
      if (!topic) {
        return 'Select a subject or category for your question.';
      }
      if (plainBodyLen === 0) {
        return 'Add a detailed explanation for your question.';
      }
    }

    if (postType === 'general' && plainBodyLen === 0 && !pollActive) {
      return 'Write something before publishing your post.';
    }

    if (postType === 'resource') {
      if (!externalLink && !linkUrlInput.trim()) {
        return 'Add an HTTPS link for your resource post.';
      }
      if (!externalLink && linkUrlInput.trim()) {
        const checked = validateHttpsUrl(linkUrlInput);
        if (!checked.valid) return checked.error;
      }
    }

    if (!isEditing && pollActive) {
      if (pollQuestion.trim().length < 3) {
        return 'Enter a poll question (at least 3 characters).';
      }
      const nonEmpty = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (nonEmpty.length < POLL_MIN_OPTIONS) {
        return `Add at least ${POLL_MIN_OPTIONS} answer options for your poll.`;
      }
      const lowerSet = new Set(nonEmpty.map((o) => o.toLowerCase()));
      if (lowerSet.size !== nonEmpty.length) {
        return 'Poll answer options must be unique.';
      }
    }

    if (imageUrl) {
      const imgCheck = validateExternalImageUrl(imageUrl);
      if (!imgCheck.valid) return imgCheck.error;
    }

    return null;
  };

  const handlePublish = async () => {
    if (submitting) return;
    setError(null);

    // If user typed a valid link URL without clicking "Attach/Preview", build it automatically
    let resolvedLink = externalLink;
    if (!resolvedLink && linkUrlInput.trim() && (postType === 'resource' || showLinkSection)) {
      const checked = validateHttpsUrl(linkUrlInput);
      if (!checked.valid) {
        setLinkError(checked.error);
        setError(checked.error);
        return;
      }
      resolvedLink = {
        url: checked.url,
        domain: checked.domain,
        title: checked.domain,
        description: '',
        kind: 'website',
      };
    }

    // If user typed/pasted an image URL without clicking "Preview image", validate and attach it automatically
    let resolvedImageUrl = imageUrl;
    if (showImageSection && imageUrlInput.trim() && imageUrlInput.trim() !== imageUrl) {
      const imgCheck = validateExternalImageUrl(imageUrlInput);
      if (!imgCheck.valid) {
        setImageError(imgCheck.error);
        setError(imgCheck.error);
        setTab('write');
        return;
      }
      resolvedImageUrl = imgCheck.url;
      setImageUrl(imgCheck.url);
      setImageUrlInput(imgCheck.url);
    }

    const validationError = validateBeforePublish();
    if (validationError) {
      setError(validationError);
      setTab('write');
      return;
    }

    setSubmitting(true);
    try {
      if (isEditing && editingPost) {
        const nextType: PostType =
          editingPost.type === 'study' && postType === 'general' ? 'study' : postType;
        const changes = await updatePost(
          editingPost.id,
          editingPost.acceptedCommentId,
          {
            type: nextType,
            topic,
            title: postType === 'question' ? title : '',
            formattedContent,
            tags,
            whatITried: postType === 'question' ? whatITried : '',
            externalLink: resolvedLink,
            imageUrl: resolvedImageUrl,
          },
          editingPost.poll?.question,
        );
        onPostUpdated(editingPost.id, changes);
        onClose();
      } else {
        const created = await createPost(profile, {
          type: postType,
          topic,
          title: postType === 'question' ? title : '',
          formattedContent,
          tags,
          whatITried: postType === 'question' ? whatITried : '',
          externalLink: resolvedLink,
          imageUrl: resolvedImageUrl,
          poll: pollActive
            ? {
                question: pollQuestion,
                options: pollOptions,
                allowMultiple: pollAllowMultiple,
                duration: pollDuration,
              }
            : null,
        });

        // Clean up the draft if this post was published from a saved draft
        if (activeDraftId) {
          try {
            await deleteDraft(profile.uid, activeDraftId);
            onDraftsChanged(drafts.filter((d) => d.id !== activeDraftId));
          } catch {
            // Non-fatal: post is already published
          }
        }

        onPostCreated(created);
        onClose();
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      if (rawMsg.includes('Missing or insufficient permissions')) {
        setError(
          'Permission denied while publishing. Publish the updated firestore.rules in your Firebase Console and ensure your email is verified.',
        );
      } else {
        setError(rawMsg || 'Could not publish right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Draft list actions
  const loadDraftIntoEditor = (draft: PostDraft, targetTab: 'write' | 'preview') => {
    resetFormTo({
      type: draft.type,
      topic: draft.topic,
      title: draft.title,
      formattedContent: draft.formattedContent,
      tags: draft.tags,
      whatITried: draft.whatITried,
      externalLink: draft.externalLink,
      imageUrl: draft.imageUrl,
      includePoll: draft.includePoll,
      pollQuestion: draft.pollQuestion,
      pollOptions: draft.pollOptions,
      pollAllowMultiple: draft.pollAllowMultiple,
      pollDuration: draft.pollDuration,
      draftId: draft.id,
    });
    setTab(targetTab);
  };

  const handleDeleteDraft = async (draftId: string) => {
    if (deletingDraftId) return;
    setDeletingDraftId(draftId);
    try {
      await deleteDraft(profile.uid, draftId);
      onDraftsChanged(drafts.filter((d) => d.id !== draftId));
      if (activeDraftId === draftId) setActiveDraftId(undefined);
    } catch {
      setError('Could not delete draft. Please try again.');
    } finally {
      setDeletingDraftId(null);
    }
  };

  const handlePublishDraftDirect = async (draft: PostDraft) => {
    if (publishingDraftId || submitting) return;
    setPublishingDraftId(draft.id);
    setError(null);
    try {
      const created = await createPost(profile, {
        type: draft.type,
        topic: draft.topic,
        title: draft.type === 'question' ? draft.title : '',
        formattedContent: draft.formattedContent,
        tags: draft.tags,
        whatITried: draft.type === 'question' ? draft.whatITried : '',
        externalLink: draft.externalLink,
        imageUrl: draft.imageUrl,
        poll:
          draft.type === 'poll' || (draft.type === 'general' && draft.includePoll)
            ? {
                question: draft.pollQuestion,
                options: draft.pollOptions,
                allowMultiple: draft.pollAllowMultiple,
                duration: draft.pollDuration,
              }
            : null,
      });
      await deleteDraft(profile.uid, draft.id).catch(() => undefined);
      onDraftsChanged(drafts.filter((d) => d.id !== draft.id));
      onPostCreated(created);
      onClose();
    } catch (err) {
      // Load into editor so student can immediately fix the missing required field
      loadDraftIntoEditor(draft, 'write');
      setError(
        err instanceof Error
          ? err.message
          : 'Complete the required fields before publishing this draft.',
      );
    } finally {
      setPublishingDraftId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit post' : 'Create a post'}
    >
      {/* Backdrop */}
      <div
        onClick={requestClose}
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
      />

      {/* Modal Panel */}
      <div className="relative z-10 flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-[0_28px_64px_-20px_rgba(15,23,42,0.32)] dark:border-slate-800 dark:bg-[#0D1321] dark:shadow-[0_28px_64px_-20px_rgba(0,0,0,0.85)] sm:max-h-[90dvh] sm:rounded-2xl">
        {/* Top Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 dark:border-slate-800 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <StudentAvatar
              username={profile.username}
              color={profile.avatarColor}
              preset={profile.avatarPreset}
              imageUrl={profile.avatarUrl}
              imageTransform={profile.avatarTransform}
              size="sm"
              className="shrink-0"
            />
            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-bold text-slate-950 dark:text-slate-50">
                {isEditing ? 'Edit post' : 'Create post'}
              </h2>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                Posting as <span className="font-medium text-slate-700 dark:text-slate-300">@{profile.username}</span>
                {!isEditing && autosaveStatus === 'saving' && ' · Saving draft...'}
                {!isEditing && autosaveStatus === 'saved' && ' · Draft saved'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Mode Switcher: Write | Preview | Drafts */}
            <div
              role="tablist"
              aria-label="Composer mode"
              className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'write'}
                onClick={() => setTab('write')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  tab === 'write'
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Pencil className="h-3 w-3" />
                <span className="hidden xs:inline">Write</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'preview'}
                onClick={() => setTab('preview')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  tab === 'preview'
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span className="hidden xs:inline">Preview</span>
              </button>
              {!isEditing && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'drafts'}
                  onClick={() => {
                    setTab('drafts');
                    void onRefreshDrafts();
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    tab === 'drafts'
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <FileText className="h-3 w-3" />
                  <span className="hidden sm:inline">Drafts</span>
                  {drafts.length > 0 && (
                    <span className="font-mono text-[10px] tabular-nums text-cobalt-700 dark:text-cobalt-400">
                      {drafts.length}
                    </span>
                  )}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={requestClose}
              aria-label="Close composer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Unsaved Changes Warning Bar */}
        {confirmDiscardOpen && (
          <div
            role="alertdialog"
            aria-label="Unsaved changes"
            className="flex flex-col justify-between gap-2.5 border-b border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200 sm:flex-row sm:items-center sm:px-6"
          >
            <p className="font-medium">
              You have unsaved changes. {isEditing ? 'Discard your edits?' : 'Save as a private draft before closing?'}
            </p>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(false)}
                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Keep editing
              </button>
              {!isEditing && (
                <button
                  type="button"
                  onClick={async () => {
                    const saved = await persistDraft(false);
                    if (saved) onClose();
                  }}
                  disabled={savingDraft}
                  className="inline-flex items-center gap-1 rounded-lg bg-cobalt-600 px-2.5 py-1.5 font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
                >
                  {savingDraft && <Loader2 className="h-3 w-3 animate-spin" />}
                  Save draft
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-rose-600 px-2.5 py-1.5 font-medium text-white hover:bg-rose-700"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
              <p className="flex-1">{error}</p>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className="text-rose-500 hover:text-rose-800 dark:hover:text-rose-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* WRITE TAB */}
          {tab === 'write' && (
            <div className="space-y-4">
              {/* Post Type Selector */}
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                  Post type
                </p>
                <div
                  role="radiogroup"
                  aria-label="Select post type"
                  className="grid grid-cols-2 gap-2 sm:grid-cols-4"
                >
                  {COMPOSER_POST_TYPES.map((opt) => {
                    const Icon = TYPE_ICONS[opt.id];
                    const active = postType === opt.id;
                    const lockedOut =
                      isEditing &&
                      Boolean(editingPost?.poll) &&
                      opt.id !== 'poll' &&
                      opt.id !== 'general';
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={lockedOut}
                        onClick={() => handleSelectPostType(opt.id)}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                          active
                            ? 'border-cobalt-600 bg-cobalt-50/80 text-cobalt-800 dark:border-cobalt-500 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-900'
                        } disabled:cursor-not-allowed disabled:opacity-45`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? 'text-cobalt-600 dark:text-cobalt-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {activeTypeMeta.description}
                </p>
              </div>

              {/* Subject / Category */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="composer-topic"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Subject / category{' '}
                    {postType === 'question' ? (
                      <span className="text-rose-600 dark:text-rose-400">*</span>
                    ) : (
                      <span className="font-normal text-slate-400 dark:text-slate-500">(optional)</span>
                    )}
                  </label>
                  <select
                    id="composer-topic"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value as PostTopic)}
                    className="block h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:border-slate-300 focus:border-cobalt-600 focus:outline-none dark:border-slate-700/90 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600 dark:focus:border-cobalt-500"
                  >
                    <option value="">
                      {postType === 'question' ? 'Select a subject...' : 'No subject selected'}
                    </option>
                    {ALLOWED_INTERESTS.map((interest) => (
                      <option key={interest} value={interest}>
                        {interest}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Custom Topic Tags Input */}
                <div>
                  <label
                    htmlFor="composer-tags"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Topic tags{' '}
                    <span className="font-normal text-slate-400 dark:text-slate-500">
                      ({tags.length}/{MAX_TAGS_PER_POST})
                    </span>
                  </label>
                  <div className="relative flex items-center">
                    <Hash className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                    <input
                      id="composer-tags"
                      type="text"
                      value={tagInput}
                      maxLength={MAX_TAG_LENGTH}
                      disabled={tags.length >= MAX_TAGS_PER_POST}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={handleTagKeyDown}
                      onBlur={() => {
                        if (tagInput.trim()) addTagFromInput(tagInput);
                      }}
                      placeholder={
                        tags.length >= MAX_TAGS_PER_POST
                          ? 'Maximum tags reached'
                          : 'Add tag & press Enter'
                      }
                      className="block h-10 w-full rounded-xl border border-slate-200 bg-white pr-14 pl-8 text-xs text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-cobalt-600 focus:outline-none disabled:opacity-55 dark:border-slate-700/90 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cobalt-500"
                    />
                    {tagInput.trim().length >= 2 && (
                      <button
                        type="button"
                        onClick={() => addTagFromInput(tagInput)}
                        className="absolute right-1.5 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        Add
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
                    >
                      <span className="text-slate-400 dark:text-slate-500">#</span>
                      {tag}
                      <button
                        type="button"
                        onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                        aria-label={`Remove tag ${tag}`}
                        className="ml-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Question Title (for Question posts) */}
              {postType === 'question' && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="composer-title"
                      className="text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Question title <span className="text-rose-600 dark:text-rose-400">*</span>
                    </label>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                      {title.length}/{POST_TITLE_MAX_LENGTH}
                    </span>
                  </div>
                  <input
                    id="composer-title"
                    type="text"
                    maxLength={POST_TITLE_MAX_LENGTH}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., How do you decide when to use integration by parts vs. u-substitution?"
                    className="block h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-950 placeholder:font-normal placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-cobalt-600 focus:outline-none dark:border-slate-700/90 dark:bg-slate-900 dark:text-slate-50 dark:placeholder:text-slate-500 dark:focus:border-cobalt-500"
                  />
                </div>
              )}

              {/* Resource Link Section (Primary position for Resource posts) */}
              {postType === 'resource' && (
                <LinkInputBlock
                  required
                  linkUrlInput={linkUrlInput}
                  externalLink={externalLink}
                  fetchingPreview={fetchingPreview}
                  linkError={linkError}
                  onUrlChange={(val) => {
                    setLinkUrlInput(val);
                    if (linkError) setLinkError(null);
                  }}
                  onFetchPreview={() => void handleFetchLinkPreview()}
                  onUpdateLinkMeta={(patch) =>
                    setExternalLink((prev) => (prev ? { ...prev, ...patch } : prev))
                  }
                  onRemoveLink={() => {
                    setExternalLink(null);
                    setLinkUrlInput('');
                    setLinkError(null);
                  }}
                />
              )}

              {/* Poll Builder (Primary position for Poll posts) */}
              {pollActive && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                  <div className="flex items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <BarChart2 className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
                      {postType === 'poll' ? 'Poll setup' : 'Attached poll'}
                    </p>
                    {!isEditing && postType === 'general' && (
                      <button
                        type="button"
                        onClick={() => setIncludePoll(false)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                      >
                        <X className="h-3 w-3" />
                        Remove poll
                      </button>
                    )}
                  </div>

                  {isEditing && editingPost?.poll ? (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      Poll questions and options are locked after publishing so voting results stay fair and accurate.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-3">
                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <label
                            htmlFor="composer-poll-question"
                            className="text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Poll question <span className="text-rose-600 dark:text-rose-400">*</span>
                          </label>
                          <span className="font-mono text-[11px] tabular-nums text-slate-400">
                            {pollQuestion.length}/{POLL_QUESTION_MAX_LENGTH}
                          </span>
                        </div>
                        <input
                          id="composer-poll-question"
                          type="text"
                          maxLength={POLL_QUESTION_MAX_LENGTH}
                          value={pollQuestion}
                          onChange={(e) => setPollQuestion(e.target.value)}
                          placeholder="What would you like to ask students?"
                          className="block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-950 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-50 dark:placeholder:text-slate-500"
                        />
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          Answer options ({POLL_MIN_OPTIONS}–{POLL_MAX_OPTIONS})
                        </p>
                        {pollOptions.map((opt, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <span className="w-5 text-center font-mono text-[11px] text-slate-400">
                              {idx + 1}.
                            </span>
                            <input
                              type="text"
                              maxLength={POLL_OPTION_MAX_LENGTH}
                              value={opt}
                              onChange={(e) => updatePollOption(idx, e.target.value)}
                              placeholder={`Option ${idx + 1}`}
                              aria-label={`Poll option ${idx + 1}`}
                              className="block h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100 dark:placeholder:text-slate-500"
                            />
                            {pollOptions.length > POLL_MIN_OPTIONS && (
                              <button
                                type="button"
                                onClick={() => removePollOption(idx)}
                                aria-label={`Remove option ${idx + 1}`}
                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-rose-600 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}

                        {pollOptions.length < POLL_MAX_OPTIONS && (
                          <button
                            type="button"
                            onClick={addPollOption}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-cobalt-400 hover:text-cobalt-700 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-cobalt-500 dark:hover:text-cobalt-400"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add option
                          </button>
                        )}
                      </div>

                      <div className="flex flex-col gap-3 border-t border-slate-200/80 pt-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={pollAllowMultiple}
                            onChange={(e) => setPollAllowMultiple(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-cobalt-600 focus:ring-cobalt-500 dark:border-slate-600 dark:bg-slate-900"
                          />
                          Allow multiple answers
                        </label>

                        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                          <span>Closes after:</span>
                          <select
                            value={pollDuration}
                            onChange={(e) => setPollDuration(e.target.value as PollDurationId)}
                            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200"
                          >
                            {POLL_DURATION_OPTIONS.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Rich Text Editor */}
              <div>
                <label
                  htmlFor="composer-rich-body"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {postType === 'question'
                    ? 'Detailed explanation'
                    : postType === 'poll'
                      ? 'Context or background'
                      : postType === 'resource'
                        ? 'Why is this resource useful?'
                        : 'Post content'}{' '}
                  {postType === 'question' || (postType === 'general' && !pollActive) ? (
                    <span className="text-rose-600 dark:text-rose-400">*</span>
                  ) : (
                    <span className="font-normal text-slate-400 dark:text-slate-500">(optional)</span>
                  )}
                </label>
                <RichTextEditor
                  id="composer-rich-body"
                  value={formattedContent}
                  onChange={setFormattedContent}
                  placeholder={activeTypeMeta.placeholder}
                  maxPlainLength={POST_MAX_LENGTH}
                  maxRawLength={POST_FORMATTED_MAX_LENGTH}
                  minRows={postType === 'poll' ? 3 : 5}
                  autoFocus={!isEditing && postType === 'general'}
                />
              </div>

              {/* "What I've tried" section (Question posts only) */}
              {postType === 'question' && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="composer-tried"
                      className="text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      What I&apos;ve tried{' '}
                      <span className="font-normal text-slate-400 dark:text-slate-500">(optional)</span>
                    </label>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {whatITried.length}/{WHAT_I_TRIED_MAX_LENGTH}
                    </span>
                  </div>
                  <textarea
                    id="composer-tried"
                    rows={3}
                    maxLength={WHAT_I_TRIED_MAX_LENGTH}
                    value={whatITried}
                    onChange={(e) => setWhatITried(e.target.value)}
                    placeholder="Share your attempts, steps taken, or where you got stuck..."
                    className="block w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-cobalt-600 focus:outline-none dark:border-slate-700/90 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cobalt-500"
                  />
                </div>
              )}

              {/* Optional Attachment Toggles */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {postType !== 'resource' && !showLinkSection && (
                  <button
                    type="button"
                    onClick={() => setShowLinkSection(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Link2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Add link
                  </button>
                )}

                {!showImageSection && (
                  <button
                    type="button"
                    onClick={() => setShowImageSection(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    Add image URL
                  </button>
                )}

                {!isEditing && postType === 'general' && !includePoll && (
                  <button
                    type="button"
                    onClick={() => setIncludePoll(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <BarChart2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    Add poll
                  </button>
                )}
              </div>

              {/* Optional Link Section (non-Resource posts) */}
              {postType !== 'resource' && showLinkSection && (
                <LinkInputBlock
                  required={false}
                  linkUrlInput={linkUrlInput}
                  externalLink={externalLink}
                  fetchingPreview={fetchingPreview}
                  linkError={linkError}
                  onUrlChange={(val) => {
                    setLinkUrlInput(val);
                    if (linkError) setLinkError(null);
                  }}
                  onFetchPreview={() => void handleFetchLinkPreview()}
                  onUpdateLinkMeta={(patch) =>
                    setExternalLink((prev) => (prev ? { ...prev, ...patch } : prev))
                  }
                  onRemoveLink={() => {
                    setExternalLink(null);
                    setLinkUrlInput('');
                    setLinkError(null);
                    setShowLinkSection(false);
                  }}
                />
              )}

              {/* Optional External Image URL Section */}
              {showImageSection && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                  <div className="flex items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <ImageIcon className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                      External image URL (HTTPS only)
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setImageUrl('');
                        setImageUrlInput('');
                        setImageError(null);
                        setShowImageSection(false);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                    >
                      <X className="h-3 w-3" />
                      Remove
                    </button>
                  </div>

                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                    <input
                      type="url"
                      value={imageUrlInput}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setImageUrlInput(nextVal);
                        if (imageError) setImageError(null);
                        if (!nextVal.trim()) {
                          setImageUrl('');
                        }
                      }}
                      onBlur={() => {
                        if (imageUrlInput.trim() && imageUrlInput.trim() !== imageUrl) {
                          handleApplyImageUrl();
                        }
                      }}
                      onPaste={(e) => {
                        const pasted = e.clipboardData.getData('text').trim();
                        if (!pasted) return;
                        const checked = validateExternalImageUrl(pasted);
                        if (checked.valid) {
                          e.preventDefault();
                          setImageError(null);
                          setImageUrl(checked.url);
                          setImageUrlInput(checked.url);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyImageUrl();
                        }
                      }}
                      placeholder="https://images.example.org/diagram.png"
                      aria-label="External image HTTPS URL"
                      className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100 dark:placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={handleApplyImageUrl}
                      className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Preview image
                    </button>
                  </div>

                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Images are linked directly over HTTPS and not uploaded to Vynlo storage. SVG files are blocked.
                  </p>

                  {imageError && (
                    <p className="mt-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-400">
                      {imageError}
                    </p>
                  )}

                  {imageUrl && (
                    <>
                      <ExternalImageCard
                        imageUrl={imageUrl}
                        onLoadStatusChange={setImageLoadStatus}
                      />
                      {imageLoadStatus === 'error' && (
                        <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                          We couldn&apos;t load that image. Double-check that it is a direct public image URL, or remove it.
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* PREVIEW TAB */}
          {tab === 'preview' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <p>Live feed preview — this is how your post will appear to students.</p>
                <button
                  type="button"
                  onClick={() => setTab('write')}
                  className="font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
                >
                  Back to editing
                </button>
              </div>

              <article
                className={`rounded-2xl border p-5 ${
                  postType === 'question'
                    ? 'border-cobalt-200/90 bg-cobalt-50/20 dark:border-cobalt-500/30 dark:bg-cobalt-950/15'
                    : 'border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#0D1321]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <StudentAvatar
                    username={profile.username}
                    color={profile.avatarColor}
                    preset={profile.avatarPreset}
                    imageUrl={profile.avatarUrl}
                    imageTransform={profile.avatarTransform}
                    size="sm"
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        @{profile.username}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Just now</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          postType === 'question'
                            ? 'font-medium text-cobalt-700 dark:text-cobalt-400'
                            : postType === 'poll'
                              ? 'font-medium text-indigo-700 dark:text-indigo-400'
                              : postType === 'resource'
                                ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {getPostTypeLabel(postType)}
                      </span>
                      {topic && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {topic}
                          </span>
                        </>
                      )}
                      {postType === 'question' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                            <HelpCircle className="h-3.5 w-3.5" />
                            Unanswered
                          </span>
                        </>
                      )}
                    </div>

                    {postType === 'question' && (
                      <h3 className="mt-2 font-display text-lg font-bold leading-snug tracking-[-0.015em] text-slate-950 dark:text-slate-50">
                        {title.trim() || 'Your question title will appear here'}
                      </h3>
                    )}

                    {formattedContent.trim() ? (
                      <RichTextRenderer content={formattedContent} className="mt-2" />
                    ) : (
                      !previewPoll &&
                      !externalLink && (
                        <p className="mt-2 text-sm italic text-slate-400 dark:text-slate-500">
                          Nothing written yet. Switch back to Write to add your post content.
                        </p>
                      )
                    )}

                    {postType === 'question' && whatITried.trim() && (
                      <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/90 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-900/70">
                        <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          What I&apos;ve tried
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {whatITried}
                        </p>
                      </div>
                    )}

                    {previewPoll && (
                      <PollWidget
                        poll={previewPoll}
                        isAuthor
                        votedOptionIds={[]}
                        previewMode
                      />
                    )}

                    {imageUrl && <ExternalImageCard imageUrl={imageUrl} />}

                    {externalLink && <LinkPreviewCard link={externalLink} />}

                    {tags.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        {tags.map((tag) => (
                          <span key={tag} className="font-medium text-cobalt-700 dark:text-cobalt-400">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Disabled static action bar for realistic preview */}
                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-400 dark:border-slate-800/80 dark:text-slate-500">
                      <div className="flex items-center gap-4">
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          0 Helpful
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MessageSquare className="h-3.5 w-3.5" />
                          0 {postType === 'question' ? 'Answers' : 'Comments'}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5">
                        <Bookmark className="h-3.5 w-3.5" />
                        Save
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          )}

          {/* DRAFTS TAB */}
          {tab === 'drafts' && !isEditing && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-slate-50">
                    Private drafts
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Only visible to your account. Drafts are never published automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onRefreshDrafts()}
                  disabled={draftsLoading}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`h-3 w-3 ${draftsLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {draftsLoading ? (
                <div className="flex items-center justify-center py-12 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-cobalt-600 dark:text-cobalt-400" />
                  Loading drafts...
                </div>
              ) : drafts.length === 0 ? (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900/50">
                  <FileText className="mx-auto h-7 w-7 text-slate-400 dark:text-slate-500" />
                  <p className="mt-2.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                    No saved drafts yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Start writing a post and click Save draft (or pause for a few seconds to autosave).
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('write')}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-cobalt-700"
                  >
                    Start writing
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/90 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50">
                  {drafts.map((draft) => {
                    const snippet =
                      draft.title.trim() ||
                      draft.pollQuestion.trim() ||
                      stripFormattingToPlainText(draft.formattedContent) ||
                      draft.externalLink?.title ||
                      'Untitled draft';
                    const isActive = activeDraftId === draft.id;
                    return (
                      <li key={draft.id} className="p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-cobalt-700 dark:text-cobalt-400">
                              {getPostTypeLabel(draft.type)}
                            </span>
                            {draft.topic && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{draft.topic}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>Updated {formatRelativeTime(draft.updatedAt)}</span>
                            {isActive && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                  Open
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <p className="mt-1.5 line-clamp-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                          {snippet}
                        </p>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => loadDraftIntoEditor(draft, 'write')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3 w-3" />
                            Continue editing
                          </button>
                          <button
                            type="button"
                            onClick={() => loadDraftIntoEditor(draft, 'preview')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Eye className="h-3 w-3" />
                            Preview
                          </button>
                          <button
                            type="button"
                            disabled={publishingDraftId === draft.id}
                            onClick={() => void handlePublishDraftDirect(draft)}
                            className="inline-flex items-center gap-1 rounded-lg bg-cobalt-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
                          >
                            {publishingDraftId === draft.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Send className="h-3 w-3" />
                            )}
                            Publish
                          </button>
                          <button
                            type="button"
                            disabled={deletingDraftId === draft.id}
                            onClick={() => void handleDeleteDraft(draft.id)}
                            className="ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                          >
                            {deletingDraftId === draft.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3" />
                            )}
                            Delete
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60 sm:px-6">
          <div className="flex items-center gap-2">
            {!isEditing && tab !== 'drafts' && (
              <button
                type="button"
                disabled={savingDraft || submitting || !hasMeaningfulContent}
                onClick={() => void persistDraft(false)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {savingDraft ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>{savingDraft ? 'Saving...' : 'Save draft'}</span>
              </button>
            )}
            {autosaveStatus === 'saved' && !isDirty && !isEditing && tab !== 'drafts' && (
              <span className="hidden items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 sm:inline-flex">
                <Check className="h-3 w-3" />
                Saved privately
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={requestClose}
              disabled={submitting}
              className="inline-flex min-h-[38px] items-center rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              Cancel
            </button>
            {tab !== 'drafts' && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handlePublish()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {isEditing ? 'Saving...' : 'Publishing...'}
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    {isEditing ? 'Save changes' : 'Publish post'}
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Internal Sub-component: HTTPS Link Preview Input Block
// ---------------------------------------------------------------------------

type LinkInputBlockProps = {
  required: boolean;
  linkUrlInput: string;
  externalLink: ExternalLinkMeta | null;
  fetchingPreview: boolean;
  linkError: string | null;
  onUrlChange: (value: string) => void;
  onFetchPreview: () => void;
  onUpdateLinkMeta: (patch: Partial<ExternalLinkMeta>) => void;
  onRemoveLink: () => void;
};

function LinkInputBlock({
  required,
  linkUrlInput,
  externalLink,
  fetchingPreview,
  linkError,
  onUrlChange,
  onFetchPreview,
  onUpdateLinkMeta,
  onRemoveLink,
}: LinkInputBlockProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
          <Link2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          External HTTPS resource{' '}
          {required && <span className="text-rose-600 dark:text-rose-400">*</span>}
        </p>
        {(!required || externalLink) && (
          <button
            type="button"
            onClick={onRemoveLink}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
          >
            <X className="h-3 w-3" />
            {required ? 'Clear' : 'Remove'}
          </button>
        )}
      </div>

      <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
        <input
          type="url"
          value={linkUrlInput}
          onChange={(e) => onUrlChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onFetchPreview();
            }
          }}
          placeholder="https://www.khanacademy.org/... or YouTube link"
          aria-label="External resource HTTPS URL"
          className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100 dark:placeholder:text-slate-500"
        />
        <button
          type="button"
          disabled={fetchingPreview || !linkUrlInput.trim()}
          onClick={onFetchPreview}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-45 dark:bg-slate-700 dark:hover:bg-slate-600"
        >
          {fetchingPreview ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading...
            </>
          ) : (
            'Generate preview'
          )}
        </button>
      </div>

      {linkError && (
        <p className="mt-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-400">
          {linkError}
        </p>
      )}

      {externalLink && (
        <div className="mt-3 space-y-2.5">
          <LinkPreviewCard link={externalLink} />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              maxLength={140}
              value={externalLink.title}
              onChange={(e) => onUpdateLinkMeta({ title: e.target.value })}
              placeholder="Custom link title"
              aria-label="Link preview title"
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200"
            />
            <input
              type="text"
              maxLength={260}
              value={externalLink.description}
              onChange={(e) => onUpdateLinkMeta({ description: e.target.value })}
              placeholder="Short description (optional)"
              aria-label="Link preview description"
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200"
            />
          </div>
        </div>
      )}
    </div>
  );
}
