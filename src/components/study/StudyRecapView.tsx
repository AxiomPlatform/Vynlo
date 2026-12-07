import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileJson,
  HelpCircle,
  Layers,
  Pin,
  RotateCw,
  Share2,
} from 'lucide-react';
import {
  buildStudyRecapMarkdownClient,
  downloadStudyRecapMarkdown,
  triggerBlobDownload,
} from '../../lib/studyGroupApi';
import type { StudyRoomSnapshot } from '../../lib/studyGroupTypes';
import { SafeMarkdownPreview } from './SafeMarkdownPreview';

type StudyRecapViewProps = {
  snapshot: StudyRoomSnapshot;
};

export function StudyRecapView({ snapshot }: StudyRecapViewProps) {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const recap = snapshot.recap ?? {
    generatedAt: snapshot.archivedAt || new Date().toISOString(),
    endedEarly: false,
    actualDurationMinutes: snapshot.durationMinutes,
    peakParticipants: snapshot.peakParticipants,
    totalFocusedMinutes: Math.round(snapshot.pomodoro.totalFocusedSeconds / 60),
    completedPomodoroCycles: snapshot.pomodoro.completedFocusCycles,
    tasksCompleted: snapshot.tasks.filter((t) => t.completed).length,
    tasksTotal: snapshot.tasks.length,
    questionsAsked: snapshot.messages.filter((m) => !m.deleted && m.isQuestion).length,
    questionsAnswered: snapshot.messages.filter((m) => !m.deleted && m.isQuestion && m.isAnswered)
      .length,
    pinnedCount: snapshot.messages.filter((m) => !m.deleted && m.isPinned).length,
    flashcardsCount: snapshot.flashcards.length,
    pollsCount: snapshot.polls.length,
    whiteboardItemsCount: snapshot.whiteboard.length,
    participants: snapshot.members.map((m) => m.username),
    notesMarkdown: snapshot.notes.content,
    tasks: snapshot.tasks,
    pinnedMessages: snapshot.messages.filter((m) => !m.deleted && m.isPinned),
    qaMessages: snapshot.messages.filter((m) => !m.deleted && m.isQuestion),
    flashcards: snapshot.flashcards,
    polls: snapshot.polls,
  };

  const activeCard = recap.flashcards[cardIndex] ?? null;

  const handleCopySummary = async () => {
    const md = buildStudyRecapMarkdownClient(snapshot.title, snapshot.subject, snapshot.goal, recap);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadMd = async () => {
    setDownloading(true);
    try {
      await downloadStudyRecapMarkdown(snapshot.id, snapshot.title);
    } catch {
      const md = buildStudyRecapMarkdownClient(
        snapshot.title,
        snapshot.subject,
        snapshot.goal,
        recap,
      );
      triggerBlobDownload(md, `${snapshot.id}-recap.md`, 'text/markdown;charset=utf-8');
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadJson = () => {
    const payload = JSON.stringify(
      {
        roomId: snapshot.id,
        title: snapshot.title,
        subject: snapshot.subject,
        goal: snapshot.goal,
        archivedAt: snapshot.archivedAt ?? recap.generatedAt,
        recap,
      },
      null,
      2,
    );
    triggerBlobDownload(payload, `${snapshot.id}-recap.json`, 'application/json;charset=utf-8');
  };

  const handleShareToFeed = () => {
    const summaryText = [
      `Just wrapped up a ${recap.actualDurationMinutes}-minute ${snapshot.subject} study group: "${snapshot.title}".`,
      `Focused Pomodoro: ${recap.totalFocusedMinutes}m (${recap.completedPomodoroCycles} cycles) · Tasks: ${recap.tasksCompleted}/${recap.tasksTotal} · Flashcards: ${recap.flashcardsCount}`,
      snapshot.goal ? `Goal: ${snapshot.goal}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    navigate('/app', {
      state: {
        studyRecapDraft: {
          title: `Study Recap: ${snapshot.title}`,
          body: summaryText,
          subject: snapshot.subject,
        },
      },
    });
  };

  const endedDate = new Date(snapshot.archivedAt || recap.generatedAt).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const stats = [
    { label: 'Duration', value: `${recap.actualDurationMinutes}m` },
    { label: 'Focused Pomodoro', value: `${recap.totalFocusedMinutes}m` },
    { label: 'Peak Students', value: String(recap.peakParticipants) },
    { label: 'Tasks Done', value: `${recap.tasksCompleted}/${recap.tasksTotal}` },
    { label: 'Q&A Answered', value: `${recap.questionsAnswered}/${recap.questionsAsked}` },
    { label: 'Flashcards', value: String(recap.flashcardsCount) },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090E1A] dark:text-slate-100">
      {/* Top bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-[#0D1321]/90">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/app"
            state={{ section: 'study-groups' }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Study Groups</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy summary'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadMd}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>.md</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileJson className="h-3.5 w-3.5" />
              <span>.json</span>
            </button>
            <button
              type="button"
              onClick={handleShareToFeed}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cobalt-700"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share to Feed</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {/* Title & read-only metadata */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
              <Archive className="h-3.5 w-3.5" />
              <span>Archived · Read-only</span>
            </span>
            <span>·</span>
            <span>{snapshot.subject}</span>
            <span>·</span>
            <span>
              {recap.endedEarly ? 'Ended by host' : 'Reached time limit'} · {endedDate}
            </span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
            {snapshot.title}
          </h1>
          {snapshot.goal && (
            <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">{snapshot.goal}</p>
          )}
          {recap.participants.length > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Participants: {recap.participants.map((u) => `@${u}`).join(', ')}
            </p>
          )}
        </section>

        {/* Metrics strip */}
        <section className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-3 sm:divide-y-0 lg:grid-cols-6 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0D1321]">
          {stats.map((st, idx) => (
            <div
              key={st.label}
              className={`p-4 ${idx > 0 ? 'sm:border-l sm:border-slate-200 dark:sm:border-slate-800' : ''}`}
            >
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {st.label}
              </p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums dark:text-white">
                {st.value}
              </p>
            </div>
          ))}
        </section>

        {/* Notes + Tasks */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
            <h2 className="mb-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
              Collaborative Notes
            </h2>
            <SafeMarkdownPreview
              content={recap.notesMarkdown}
              emptyText="No shared notes were written during this session."
            />
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <CheckSquare className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
                <span>Tasks</span>
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {recap.tasksCompleted}/{recap.tasksTotal}
              </span>
            </div>
            {recap.tasks.length === 0 ? (
              <p className="text-xs italic text-slate-400">No tasks added.</p>
            ) : (
              <ul className="space-y-2">
                {recap.tasks.map((t) => (
                  <li key={t.id} className="flex items-start gap-2 text-xs">
                    <span
                      className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] ${
                        t.completed
                          ? 'border-cobalt-600 bg-cobalt-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {t.completed ? '✓' : ''}
                    </span>
                    <span
                      className={
                        t.completed
                          ? 'text-slate-400 line-through dark:text-slate-500'
                          : 'text-slate-800 dark:text-slate-200'
                      }
                    >
                      {t.text}
                      {t.assignee && (
                        <span className="ml-1 text-slate-400">(@{t.assignee})</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Interactive Flashcard Review Deck */}
        {activeCard && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <Layers className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
                <span>Review Flashcards</span>
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {cardIndex + 1} / {recap.flashcards.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="flex min-h-[150px] w-full flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-6 text-center transition-colors hover:border-cobalt-300 dark:border-slate-800 dark:bg-slate-900/60"
            >
              <span className="mb-2 text-[10px] font-semibold tracking-wider text-cobalt-600 uppercase dark:text-cobalt-400">
                {flipped ? 'Answer' : 'Question'}
              </span>
              <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {flipped ? activeCard.back : activeCard.front}
              </p>
              <span className="mt-3 inline-flex items-center gap-1 text-[11px] text-slate-400">
                <RotateCw className="h-3 w-3" />
                <span>Click to flip</span>
              </span>
            </button>
            <div className="mt-3 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFlipped(false);
                  setCardIndex((i) => (i - 1 + recap.flashcards.length) % recap.flashcards.length);
                }}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setFlipped(false);
                  setCardIndex((i) => (i + 1) % recap.flashcards.length);
                }}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* Pinned Highlights & Q&A */}
        {(recap.pinnedMessages.length > 0 || recap.qaMessages.length > 0) && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {recap.pinnedMessages.length > 0 && (
              <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
                <h2 className="mb-3 inline-flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-white">
                  <Pin className="h-4 w-4 text-amber-600" />
                  <span>Pinned Highlights ({recap.pinnedMessages.length})</span>
                </h2>
                <ul className="space-y-2.5 text-xs">
                  {recap.pinnedMessages.map((m) => (
                    <li
                      key={m.id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60"
                    >
                      <p className="font-semibold text-slate-900 dark:text-white">
                        @{m.authorUsername}
                      </p>
                      <p className="mt-0.5 text-slate-700 dark:text-slate-300">{m.text}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {recap.qaMessages.length > 0 && (
              <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
                <h2 className="mb-3 inline-flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-white">
                  <HelpCircle className="h-4 w-4 text-cobalt-600" />
                  <span>Q&A Log ({recap.qaMessages.length})</span>
                </h2>
                <ul className="space-y-2.5 text-xs">
                  {recap.qaMessages.map((q) => (
                    <li
                      key={q.id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60"
                    >
                      <p className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          @{q.authorUsername}
                        </span>
                        <span
                          className={
                            q.isAnswered
                              ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                          }
                        >
                          {q.isAnswered ? 'Answered' : 'Open'}
                        </span>
                      </p>
                      <p className="mt-0.5 text-slate-700 dark:text-slate-300">{q.text}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {/* Poll / Quiz results */}
        {recap.polls.length > 0 && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
            <h2 className="mb-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
              Polls & Quizzes ({recap.polls.length})
            </h2>
            <div className="space-y-4">
              {recap.polls.map((poll) => {
                const voteValues = Object.values(poll.votes);
                const total = voteValues.length;
                return (
                  <div
                    key={poll.id}
                    className="rounded-lg border border-slate-200/80 p-3.5 dark:border-slate-800"
                  >
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {poll.question}
                      <span className="ml-2 font-mono text-[11px] font-normal text-slate-500 tabular-nums">
                        · {total} votes
                      </span>
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {poll.options.map((opt, idx) => {
                        const count = voteValues.filter((v) => v === idx).length;
                        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                        const correct = poll.isQuiz && poll.correctOptionIndex === idx;
                        return (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                          >
                            <span>
                              {opt.text}
                              {correct && (
                                <span className="ml-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                                  ✓ Correct
                                </span>
                              )}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {pct}% ({count})
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
