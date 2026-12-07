import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BarChart2,
  HelpCircle,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageSquarePlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { CommunityApiError, createCommunityPostApi } from '../../lib/communityApi';
import {
  COMMUNITY_LIMITS,
  validateCommunityHttpsUrl,
  type CommunityChannel,
  type CommunityPost,
  type CommunityPostType,
} from '../../lib/communityTypes';
import {
  COMPOSER_POST_TYPES,
  POLL_DURATION_OPTIONS,
  type PollDurationId,
} from '../../lib/feedService';
import type { StudentProfile } from '../../lib/profileService';
import { stripFormattingToPlainText } from '../../lib/richText';
import { RichTextEditor } from '../feed/RichTextEditor';

const TYPE_ICONS: Record<CommunityPostType, typeof MessageSquarePlus> = {
  general: MessageSquarePlus,
  question: HelpCircle,
  poll: BarChart2,
  resource: Link2,
};

export function CommunityPostComposerModal({
  open,
  communityId,
  communityName,
  initialType = 'general',
  channels = [],
  initialChannelId,
  viewerIsStaff = false,
  profile,
  onClose,
  onCreated,
}: {
  open: boolean;
  communityId: string;
  communityName: string;
  initialType?: CommunityPostType;
  channels?: CommunityChannel[];
  initialChannelId?: string;
  viewerIsStaff?: boolean;
  profile: StudentProfile;
  onClose: () => void;
  onCreated: (post: CommunityPost) => void;
}) {
  const postableChannels = channels.filter((c) => viewerIsStaff || !c.staffOnly);
  const [type, setType] = useState<CommunityPostType>(initialType);
  const [channelId, setChannelId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [formattedContent, setFormattedContent] = useState('');
  const [whatITried, setWhatITried] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkDescription, setLinkDescription] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [pollDuration, setPollDuration] = useState<PollDurationId>('24h');
  const [tagsRaw, setTagsRaw] = useState('');
  const [showImageField, setShowImageField] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset draft only when the composer opens
  useEffect(() => {
    if (!open) return;
    setType(initialType);
    const preferred =
      (initialChannelId && postableChannels.some((c) => c.id === initialChannelId)
        ? initialChannelId
        : undefined) ??
      postableChannels.find((c) => c.slug === 'general')?.id ??
      postableChannels[0]?.id ??
      '';
    setChannelId(preferred);
    setTitle('');
    setFormattedContent('');
    setWhatITried('');
    setImageUrl('');
    setImageAlt('');
    setLinkUrl('');
    setLinkTitle('');
    setLinkDescription('');
    setPollQuestion('');
    setPollOptions(['', '']);
    setPollAllowMultiple(false);
    setPollDuration('24h');
    setTagsRaw('');
    setShowImageField(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialType, initialChannelId]);

  // Lock body scroll and close on Escape while open
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, submitting]);

  if (!open) return null;

  const activeMeta =
    COMPOSER_POST_TYPES.find((t) => t.id === type) ?? COMPOSER_POST_TYPES[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const plain = stripFormattingToPlainText(formattedContent).trim();
    if (type === 'question' && title.trim().length < 3) {
      setError('Add a clear question title (at least 3 characters).');
      return;
    }
    if (type === 'general' && !plain) {
      setError('Write something before publishing.');
      return;
    }
    if (type === 'question' && !plain) {
      setError('Explain your question so members can help.');
      return;
    }

    let validImageUrl: string | undefined;
    if (imageUrl.trim()) {
      const check = validateCommunityHttpsUrl(imageUrl, { label: 'Image URL' });
      if (!check.valid) {
        setError(check.error!);
        return;
      }
      validImageUrl = check.url;
    }

    let externalLink: { url: string; title?: string; description?: string } | null = null;
    if (type === 'resource' || linkUrl.trim()) {
      const check = validateCommunityHttpsUrl(linkUrl, {
        required: type === 'resource',
        label: 'Resource URL',
      });
      if (!check.valid) {
        setError(check.error!);
        return;
      }
      if (check.url) {
        externalLink = {
          url: check.url,
          title: linkTitle.trim() || undefined,
          description: linkDescription.trim() || undefined,
        };
      }
    }

    let poll: {
      question: string;
      options: string[];
      allowMultiple: boolean;
      closesAt: string | null;
    } | null = null;
    if (type === 'poll') {
      const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (pollQuestion.trim().length < 3) {
        setError('Enter a poll question (at least 3 characters).');
        return;
      }
      if (cleanOpts.length < 2) {
        setError('Add at least 2 poll options.');
        return;
      }
      const dur = POLL_DURATION_OPTIONS.find((d) => d.id === pollDuration);
      poll = {
        question: pollQuestion.trim(),
        options: cleanOpts,
        allowMultiple: pollAllowMultiple,
        closesAt: dur?.ms ? new Date(Date.now() + dur.ms).toISOString() : null,
      };
    }

    const tags = tagsRaw
      .split(/[,\s]+/)
      .map((t) => t.trim().replace(/^#+/, '').toLowerCase())
      .filter(Boolean)
      .slice(0, 6);

    setSubmitting(true);
    try {
      const { post } = await createCommunityPostApi(communityId, profile, {
        type,
        channelId: channelId || undefined,
        title: title.trim() || undefined,
        content: plain || poll?.question || externalLink?.title || '',
        formattedContent: formattedContent.trim() || plain,
        whatITried: type === 'question' ? whatITried.trim() || undefined : undefined,
        imageUrl: validImageUrl,
        imageAlt: validImageUrl ? imageAlt.trim() || undefined : undefined,
        externalLink,
        poll,
        tags,
      });
      onCreated(post);
      onClose();
    } catch (err) {
      setError(
        err instanceof CommunityApiError
          ? err.message
          : 'Could not publish your post right now.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="comm-composer-title"
    >
      <div
        onClick={() => !submitting && onClose()}
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
      />
      <div className="relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_56px_-16px_rgba(15,23,42,0.28)] dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="comm-composer-title"
              className="font-display text-lg font-bold text-slate-950 dark:text-slate-50"
            >
              Post in {communityName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeMeta.description}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close composer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {postableChannels.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-900/50">
                <label
                  htmlFor="comm-post-channel"
                  className="text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Channel
                </label>
                <select
                  id="comm-post-channel"
                  value={channelId}
                  onChange={(e) => setChannelId(e.target.value)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {postableChannels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      #{ch.name}
                      {ch.staffOnly ? ' (staff only)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Post type selector */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {COMPOSER_POST_TYPES.map((opt) => {
                const Icon = TYPE_ICONS[opt.id];
                const active = type === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setType(opt.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                      active
                        ? 'border-cobalt-600 bg-cobalt-50 text-cobalt-800 dark:border-cobalt-500 dark:bg-cobalt-600/20 dark:text-cobalt-200'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{error}</p>
              </div>
            )}

            {/* Title */}
            <div>
              <label
                htmlFor="cpost-title"
                className="text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                Title {type === 'question' ? '*' : <span className="font-normal text-slate-400">(optional)</span>}
              </label>
              <input
                id="cpost-title"
                type="text"
                maxLength={COMMUNITY_LIMITS.postTitleMax}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  type === 'question'
                    ? 'Ask a specific question...'
                    : 'Add an optional headline...'
                }
                className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            {/* Poll fields */}
            {type === 'poll' && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                <div>
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Poll question *
                  </label>
                  <input
                    type="text"
                    maxLength={COMMUNITY_LIMITS.pollQuestionMax}
                    value={pollQuestion}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    placeholder="What should we decide or vote on?"
                    className="mt-1.5 block h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-2">
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={COMMUNITY_LIMITS.pollOptionMax}
                        value={opt}
                        onChange={(e) =>
                          setPollOptions((prev) =>
                            prev.map((item, i) => (i === idx ? e.target.value : item)),
                          )
                        }
                        placeholder={`Option ${idx + 1}`}
                        className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove option"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {pollOptions.length < COMMUNITY_LIMITS.pollMaxOptions && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className="inline-flex items-center gap-1 text-xs font-medium text-cobalt-700 hover:underline dark:text-cobalt-400"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add option
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={pollAllowMultiple}
                      onChange={(e) => setPollAllowMultiple(e.target.checked)}
                      className="accent-cobalt-600"
                    />
                    Allow multiple selections
                  </label>
                  <select
                    value={pollDuration}
                    onChange={(e) => setPollDuration(e.target.value as PollDurationId)}
                    aria-label="Poll duration"
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {POLL_DURATION_OPTIONS.map((d) => (
                      <option key={d.id} value={d.id}>
                        Closes: {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Resource link fields */}
            {type === 'resource' && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                <div>
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    External HTTPS link *
                  </label>
                  <input
                    type="url"
                    required
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://example.org/guide"
                    className="mt-1 block h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <input
                  type="text"
                  maxLength={140}
                  value={linkTitle}
                  onChange={(e) => setLinkTitle(e.target.value)}
                  placeholder="Link title (optional)"
                  className="block h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  maxLength={260}
                  value={linkDescription}
                  onChange={(e) => setLinkDescription(e.target.value)}
                  placeholder="Short note about this resource (optional)"
                  className="block h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            {/* Rich text body (reuses existing RichTextEditor with @mention autocomplete) */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-800 dark:text-slate-200">
                {type === 'poll' ? 'Additional context (optional)' : 'Post body'}
              </label>
              <RichTextEditor
                value={formattedContent}
                onChange={setFormattedContent}
                placeholder={activeMeta.placeholder}
                maxPlainLength={COMMUNITY_LIMITS.postContentMax}
                maxRawLength={COMMUNITY_LIMITS.postFormattedMax}
                minRows={4}
              />
            </div>

            {/* Question: What I tried */}
            {type === 'question' && (
              <div>
                <label
                  htmlFor="cpost-tried"
                  className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  What I&apos;ve tried so far{' '}
                  <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <textarea
                  id="cpost-tried"
                  rows={2}
                  maxLength={COMMUNITY_LIMITS.whatITriedMax}
                  value={whatITried}
                  onChange={(e) => setWhatITried(e.target.value)}
                  placeholder="Share steps, approaches, or errors you ran into..."
                  className="mt-1.5 block w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            {/* Optional external HTTPS image */}
            <div>
              <button
                type="button"
                onClick={() => setShowImageField((s) => !s)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-cobalt-700 dark:text-slate-400 dark:hover:text-cobalt-400"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                {showImageField ? 'Hide image URL' : 'Attach HTTPS image URL (optional)'}
              </button>
              {showImageField && (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="https://example.com/image.png"
                    className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    maxLength={140}
                    value={imageAlt}
                    onChange={(e) => setImageAlt(e.target.value)}
                    placeholder="Alt text description (optional)"
                    className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>

            {/* Tags */}
            <div>
              <label
                htmlFor="cpost-tags"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Tags <span className="text-slate-400">(optional, comma separated, up to 6)</span>
              </label>
              <input
                id="cpost-tags"
                type="text"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="homework, tips, weekend"
                className="mt-1 block h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-200 px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-cobalt-600 px-5 text-xs font-medium text-white hover:bg-cobalt-700 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Publish post
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
