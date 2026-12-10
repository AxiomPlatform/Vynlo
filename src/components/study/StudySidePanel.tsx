import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  HelpCircle,
  MessageSquare,
  Pin,
  Reply,
  Send,
  Shield,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {
  FOCUS_STATUS_META,
  type FocusStatus,
  type PendingKnock,
  type RoomMemberProfile,
  type StudyChatMessage,
} from '../../lib/studyGroupTypes';
import { renderTextWithMentions, textMentionsUsername } from '../../lib/mentionHighlight';
import type { MentionCandidate } from '../../lib/mentionSearch';
import type { AvatarColorId, AvatarPresetId } from '../../lib/validation';
import { MentionSuggestionsPopover, useMentionAutocomplete } from '../MentionAutocomplete';
import { StudentAvatar } from '../StudentAvatar';

const QUICK_EMOJIS = ['👍', '🔥', '💡', '✅', '❓'];

export type SidePanelTab = 'chat' | 'qa' | 'people';

type StudySidePanelProps = {
  messages: StudyChatMessage[];
  members: RoomMemberProfile[];
  pendingKnocks: PendingKnock[];
  typingUsers: string[];
  currentUid: string;
  currentUsername?: string;
  isHost: boolean;
  isStaff: boolean;
  activeTab?: SidePanelTab;
  onTabChange?: (tab: SidePanelTab) => void;
  onSendMessage: (text: string, opts: { replyToId?: string; isQuestion: boolean }) => void;
  onTyping: (typing: boolean) => void;
  onReact: (messageId: string, emoji: string) => void;
  onPin: (messageId: string) => void;
  onToggleAnswered: (messageId: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onUpdateStatus: (focusStatus?: FocusStatus, microGoal?: string) => void;
  onResolveKnock: (targetUid: string, approve: boolean) => void;
  onToggleCohost: (targetUid: string) => void;
  onKickMember: (targetUid: string) => void;
};

export function StudySidePanel({
  messages,
  members,
  pendingKnocks,
  typingUsers,
  currentUid,
  currentUsername,
  isHost,
  isStaff,
  activeTab,
  onTabChange,
  onSendMessage,
  onTyping,
  onReact,
  onPin,
  onToggleAnswered,
  onDeleteMessage,
  onUpdateStatus,
  onResolveKnock,
  onToggleCohost,
  onKickMember,
}: StudySidePanelProps) {
  const [internalTab, setInternalTab] = useState<SidePanelTab>('chat');
  const tab = activeTab ?? internalTab;
  const setTab = (next: SidePanelTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [text, setText] = useState('');
  const [chatCaret, setChatCaret] = useState<number | null>(null);
  const [isQuestion, setIsQuestion] = useState(false);
  const [replyTo, setReplyTo] = useState<StudyChatMessage | null>(null);
  const [goalDraft, setGoalDraft] = useState('');
  const [activeMsgId, setActiveMsgId] = useState<string | null>(null);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  const localMentionCandidates = useMemo<MentionCandidate[]>(
    () =>
      members
        .filter((m) => Boolean(m.username))
        .map((m) => ({
          uid: m.uid,
          username: m.username,
          displayName: m.displayName || undefined,
          avatarColor: m.avatarColor as AvatarColorId | undefined,
          avatarPreset: m.avatarPreset as AvatarPresetId | undefined,
          isLocal: true,
        })),
    [members],
  );

  const mention = useMentionAutocomplete({
    text,
    caret: chatCaret,
    localCandidates: localMentionCandidates,
    excludeUid: currentUid,
    onInsert: (nextText, nextCaret) => {
      if (nextText.length > 1000) return;
      handleTextChange(nextText);
      setChatCaret(nextCaret);
      window.requestAnimationFrame(() => {
        const el = chatInputRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      });
    },
  });

  const me = members.find((m) => m.uid === currentUid);
  const viewerUsername = currentUsername || me?.username || '';

  useEffect(() => {
    setGoalDraft(me?.microGoal ?? '');
  }, [me?.microGoal]);

  useEffect(() => {
    if (tab === 'chat') {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, tab]);

  const handleTextChange = (val: string) => {
    setText(val);
    onTyping(val.trim().length > 0);
    if (typingTimerRef.current !== null) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => onTyping(false), 2200);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    let cleaned = text.trim();
    if (!cleaned) return;
    let questionFlag = isQuestion;
    if (cleaned.startsWith('/q ')) {
      questionFlag = true;
      cleaned = cleaned.slice(3).trim();
    }
    if (!cleaned) return;
    onSendMessage(cleaned, { replyToId: replyTo?.id, isQuestion: questionFlag });
    setText('');
    setChatCaret(null);
    setIsQuestion(false);
    setReplyTo(null);
    onTyping(false);
  };

  const visibleMessages = messages.filter((m) => !m.deleted);
  const qaAndPins = visibleMessages.filter((m) => m.isQuestion || m.isPinned);
  const onlineMembers = members
    .filter((m) => m.online)
    .sort((a, b) => (a.role === 'host' ? -1 : b.role === 'host' ? 1 : a.username.localeCompare(b.username)));
  const offlineMembers = members.filter((m) => !m.online);

  const messageMap = new Map(messages.map((m) => [m.id, m]));

  const renderMessage = (m: StudyChatMessage) => {
    const replied = m.replyToId ? messageMap.get(m.replyToId) : undefined;
    const canDelete = isStaff || m.authorUid === currentUid;
    const canToggleAns = m.isQuestion && (isStaff || m.authorUid === currentUid);
    const time = new Date(m.createdAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    const actionsVisible = activeMsgId === m.id;
    const mentionsViewer = textMentionsUsername(m.text, viewerUsername);
    return (
      <div
        key={m.id}
        onClick={() => setActiveMsgId((prev) => (prev === m.id ? null : m.id))}
        className={`group rounded-lg px-2.5 py-2 transition-colors ${
          m.isPinned
            ? 'border border-amber-200/80 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/20'
            : mentionsViewer
              ? 'border-l-2 border-l-amber-400 bg-amber-50/55 dark:border-l-amber-400/80 dark:bg-amber-500/[0.08]'
              : actionsVisible
                ? 'bg-slate-50 dark:bg-slate-900/70'
                : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
        }`}
      >
        {replied && (
          <div className="mb-1 flex items-center gap-1 border-l-2 border-slate-300 pl-2 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
            <span className="font-medium">@{replied.authorUsername}:</span>
            <span className="truncate">{replied.deleted ? 'Message deleted' : replied.text}</span>
          </div>
        )}

        <div className="flex items-start gap-2">
          <StudentAvatar
            username={m.authorUsername}
            color={(m.authorAvatarColor as AvatarColorId) || 'cobalt'}
            preset={(m.authorAvatarPreset as AvatarPresetId) || 'initials'}
            imageUrl={m.authorAvatarUrl}
            size="xs"
            className="mt-0.5"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {m.authorDisplayName || `@${m.authorUsername}`}
                </span>
                <span className="font-mono text-[10px] text-slate-400 tabular-nums">{time}</span>
                {m.isPinned && (
                  <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                    · Pinned
                  </span>
                )}
                {m.isQuestion && (
                  <span
                    className={`text-[10px] font-semibold ${
                      m.isAnswered
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-cobalt-700 dark:text-cobalt-400'
                    }`}
                  >
                    · {m.isAnswered ? 'Answered' : 'Question'}
                  </span>
                )}
              </div>

              {/* Hover / tap actions */}
              <div
                onClick={(e) => e.stopPropagation()}
                className={`flex shrink-0 items-center gap-0.5 transition-opacity ${
                  actionsVisible
                    ? 'opacity-100'
                    : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(m);
                    setTab('chat');
                  }}
                  title="Reply"
                  className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <Reply className="h-3 w-3" />
                </button>
                {canToggleAns && (
                  <button
                    type="button"
                    onClick={() => onToggleAnswered(m.id)}
                    title={m.isAnswered ? 'Reopen question' : 'Mark answered'}
                    className="rounded p-1 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-950/40"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                  </button>
                )}
                {isStaff && (
                  <button
                    type="button"
                    onClick={() => onPin(m.id)}
                    title={m.isPinned ? 'Unpin' : 'Pin highlight'}
                    className="rounded p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-950/40"
                  >
                    <Pin className="h-3 w-3" />
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => onDeleteMessage(m.id)}
                    title="Delete"
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <p className="mt-0.5 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              {renderTextWithMentions(m.text, viewerUsername, {
                stopPropagation: true,
                keyPrefix: `sg-${m.id}`,
              })}
            </p>

            {/* Reactions row */}
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {Object.entries(m.reactions || {})
                .filter(([, uids]) => uids.length > 0)
                .map(([emoji, uids]) => {
                  const mine = uids.includes(currentUid);
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => onReact(m.id, emoji)}
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] transition-colors ${
                        mine
                          ? 'border-cobalt-500 bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-950/50 dark:text-cobalt-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      <span>{emoji}</span>
                      <span className="font-mono text-[10px] tabular-nums">{uids.length}</span>
                    </button>
                  );
                })}
              <div
                onClick={(e) => e.stopPropagation()}
                className={`inline-flex items-center gap-0.5 transition-opacity ${
                  actionsVisible ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                }`}
              >
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onReact(m.id, emoji)}
                    className="rounded px-1 py-0.5 text-[11px] hover:bg-slate-200/70 dark:hover:bg-slate-800"
                    title={`React ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-white dark:bg-[#0D1321]">
      {/* Segmented header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <div className="grid flex-1 grid-cols-3 gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              tab === 'chat'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Chat</span>
            {visibleMessages.length > 0 && (
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                {visibleMessages.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('qa')}
            className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              tab === 'qa'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>Q&A</span>
            {qaAndPins.length > 0 && (
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                {qaAndPins.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('people')}
            className={`relative inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              tab === 'people'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span className="font-mono text-[11px] tabular-nums">{onlineMembers.length}</span>
            {isStaff && pendingKnocks.length > 0 && (
              <span className="h-2 w-2 rounded-full bg-amber-500" />
            )}
          </button>
        </div>
      </div>

      {/* Chat view */}
      {tab === 'chat' && (
        <>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2.5">
            {visibleMessages.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                Say hi or type <code className="font-mono text-cobalt-600">/q</code> to pin a study
                question.
              </div>
            ) : (
              visibleMessages.map(renderMessage)
            )}
            <div ref={listEndRef} />
          </div>

          {typingUsers.length > 0 && (
            <div className="px-3 pb-1 text-[11px] text-slate-400 italic dark:text-slate-500">
              {typingUsers.slice(0, 2).map((u) => `@${u}`).join(', ')}{' '}
              {typingUsers.length === 1 ? 'is' : 'are'} typing…
            </div>
          )}

          <form
            onSubmit={handleSend}
            className="border-t border-slate-200 p-2.5 dark:border-slate-800"
          >
            {replyTo && (
              <div className="mb-1.5 flex items-center justify-between gap-2 rounded-md bg-slate-100 px-2 py-1 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <span className="truncate">
                  Replying to <strong>@{replyTo.authorUsername}</strong>: {replyTo.text}
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-1.5">
              <button
                type="button"
                onClick={() => setIsQuestion((q) => !q)}
                title="Flag as Q&A question"
                className={`mb-0.5 flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border text-xs transition-colors sm:h-[34px] sm:w-[34px] ${
                  isQuestion
                    ? 'border-cobalt-600 bg-cobalt-50 text-cobalt-700 dark:border-cobalt-500 dark:bg-cobalt-950/50 dark:text-cobalt-300'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <HelpCircle className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              </button>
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
                  localLabel="In room"
                />
                <textarea
                  ref={chatInputRef}
                  rows={1}
                  value={text}
                  maxLength={1000}
                  onChange={(e) => {
                    handleTextChange(e.target.value);
                    setChatCaret(e.target.selectionStart);
                  }}
                  onClick={(e) => setChatCaret(e.currentTarget.selectionStart)}
                  onKeyUp={(e) => setChatCaret(e.currentTarget.selectionStart)}
                  onKeyDown={(e) => {
                    if (mention.handleKeyDown(e)) return;
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend(e);
                    }
                  }}
                  onBlur={() => {
                    window.setTimeout(() => mention.dismiss(), 120);
                  }}
                  placeholder={isQuestion ? 'Ask a study question…' : 'Message the room… (@ to mention)'}
                  className="block max-h-24 min-h-[38px] w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cobalt-500 focus:bg-white focus:outline-none sm:min-h-[34px] sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={!text.trim()}
                aria-label="Send message"
                className="mb-0.5 inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-cobalt-600 text-white hover:bg-cobalt-700 disabled:opacity-45 sm:h-[34px] sm:w-[34px]"
              >
                <Send className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              </button>
            </div>
          </form>
        </>
      )}

      {/* Q&A & Pins view */}
      {tab === 'qa' && (
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {qaAndPins.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Flag questions in chat or pin helpful answers so everyone finds them in the recap.
            </div>
          ) : (
            qaAndPins.map(renderMessage)
          )}
        </div>
      )}

      {/* People & Focus Status view */}
      {tab === 'people' && (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
          {/* My focus status & micro-goal */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/60">
            <p className="mb-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              Your focus status
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(FOCUS_STATUS_META) as FocusStatus[]).map((statusKey) => {
                const meta = FOCUS_STATUS_META[statusKey];
                const active = (me?.focusStatus ?? 'focusing') === statusKey;
                return (
                  <button
                    key={statusKey}
                    type="button"
                    onClick={() => onUpdateStatus(statusKey, undefined)}
                    className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-cobalt-600 bg-white text-slate-900 shadow-xs dark:border-cobalt-500 dark:bg-slate-950 dark:text-white'
                        : 'border-slate-200 text-slate-600 hover:bg-white dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className={meta.toneClass}>{meta.shortLabel}</span>
                  </button>
                );
              })}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateStatus(undefined, goalDraft.trim());
              }}
              className="mt-2.5 flex items-center gap-1.5"
            >
              <input
                type="text"
                value={goalDraft}
                maxLength={80}
                onChange={(e) => setGoalDraft(e.target.value)}
                onBlur={() => {
                  if (goalDraft.trim() !== (me?.microGoal ?? '')) {
                    onUpdateStatus(undefined, goalDraft.trim());
                  }
                }}
                placeholder="Working on… (e.g. Ch. 4 problems)"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </form>
          </div>

          {/* Pending knock requests (Host / Co-host) */}
          {isStaff && pendingKnocks.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                Waiting room ({pendingKnocks.length})
              </p>
              {pendingKnocks.map((k) => (
                <div
                  key={k.uid}
                  className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 dark:border-amber-900/60 dark:bg-amber-950/30"
                >
                  <div className="flex items-center gap-2">
                    <StudentAvatar
                      username={k.username}
                      color={(k.avatarColor as AvatarColorId) || 'cobalt'}
                      preset={(k.avatarPreset as AvatarPresetId) || 'initials'}
                      imageUrl={k.avatarUrl}
                      size="xs"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {k.displayName}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">@{k.username}</p>
                    </div>
                  </div>
                  {k.note && (
                    <p className="mt-1.5 text-[11px] text-slate-700 italic dark:text-slate-300">
                      "{k.note}"
                    </p>
                  )}
                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onResolveKnock(k.uid, true)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3 w-3" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onResolveKnock(k.uid, false)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <X className="h-3 w-3" />
                      <span>Decline</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Online roster */}
          <div>
            <p className="mb-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              In room · {onlineMembers.length}
            </p>
            <ul className="space-y-2">
              {onlineMembers.map((m) => {
                const statusMeta = FOCUS_STATUS_META[m.focusStatus] ?? FOCUS_STATUS_META.focusing;
                const canKick =
                  isStaff &&
                  m.uid !== currentUid &&
                  m.role !== 'host' &&
                  (isHost || m.role !== 'cohost');
                return (
                  <li key={m.uid} className="group flex items-start gap-2.5">
                    <StudentAvatar
                      username={m.username}
                      color={(m.avatarColor as AvatarColorId) || 'cobalt'}
                      preset={(m.avatarPreset as AvatarPresetId) || 'initials'}
                      imageUrl={m.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {m.displayName}
                          {m.uid === currentUid && (
                            <span className="ml-1 font-normal text-slate-400">(you)</span>
                          )}
                        </p>
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100">
                          {isHost && m.uid !== currentUid && (
                            <button
                              type="button"
                              onClick={() => onToggleCohost(m.uid)}
                              title={m.role === 'cohost' ? 'Remove co-host' : 'Make co-host'}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-cobalt-600 dark:hover:bg-slate-800"
                            >
                              <Shield className="h-3 w-3" />
                            </button>
                          )}
                          {canKick && (
                            <button
                              type="button"
                              onClick={() => onKickMember(m.uid)}
                              title="Remove from room"
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                            >
                              <UserMinus className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        <span className={statusMeta.toneClass}>{statusMeta.shortLabel}</span>
                        {m.role !== 'member' && (
                          <span> · {m.role === 'host' ? 'Host' : 'Co-host'}</span>
                        )}
                      </p>
                      {m.microGoal && (
                        <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
                          {m.microGoal}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {offlineMembers.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Away · {offlineMembers.length}
              </p>
              <ul className="space-y-1.5 opacity-60">
                {offlineMembers.map((m) => (
                  <li key={m.uid} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <StudentAvatar
                      username={m.username}
                      color={(m.avatarColor as AvatarColorId) || 'cobalt'}
                      preset={(m.avatarPreset as AvatarPresetId) || 'initials'}
                      imageUrl={m.avatarUrl}
                      size="xs"
                    />
                    <span className="truncate">@{m.username}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
