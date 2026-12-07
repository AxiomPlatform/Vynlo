import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Lock,
  Plus,
  RotateCw,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import type { StudyFlashcard, StudyPoll } from '../../lib/studyGroupTypes';

type StudyFlashcardsPollsPanelProps = {
  view: 'flashcards' | 'polls';
  flashcards: StudyFlashcard[];
  polls: StudyPoll[];
  currentUid: string;
  isStaff: boolean;
  onAddCard: (input: { front: string; back: string; hint?: string; tag?: string }) => void;
  onDeleteCard: (cardId: string) => void;
  onCreatePoll: (input: {
    question: string;
    options: string[];
    isQuiz: boolean;
    correctOptionIndex: number | null;
  }) => void;
  onVotePoll: (pollId: string, optionIndex: number) => void;
  onClosePoll: (pollId: string) => void;
};

export function StudyFlashcardsPollsPanel({
  view,
  flashcards,
  polls,
  currentUid,
  isStaff,
  onAddCard,
  onDeleteCard,
  onCreatePoll,
  onVotePoll,
  onClosePoll,
}: StudyFlashcardsPollsPanelProps) {
  const [composerOpen, setComposerOpen] = useState(false);

  // Flashcards state
  const [deckOrder, setDeckOrder] = useState<string[]>([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [masteredIds, setMasteredIds] = useState<Set<string>>(() => new Set());
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [hint, setHint] = useState('');
  const [tag, setTag] = useState('');

  // Polls / Quiz state
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [isQuiz, setIsQuiz] = useState(false);
  const [correctIndex, setCorrectIndex] = useState<number>(0);

  useEffect(() => {
    setComposerOpen(false);
  }, [view]);

  useEffect(() => {
    setDeckOrder((prev) => {
      const existingIds = new Set(flashcards.map((c) => c.id));
      const kept = prev.filter((id) => existingIds.has(id));
      const keptSet = new Set(kept);
      const added = flashcards.filter((c) => !keptSet.has(c.id)).map((c) => c.id);
      return [...kept, ...added];
    });
  }, [flashcards]);

  const orderedCards = useMemo(() => {
    const map = new Map(flashcards.map((c) => [c.id, c]));
    return deckOrder.map((id) => map.get(id)).filter((c): c is StudyFlashcard => Boolean(c));
  }, [flashcards, deckOrder]);

  useEffect(() => {
    if (cardIndex >= orderedCards.length && orderedCards.length > 0) {
      setCardIndex(orderedCards.length - 1);
    }
  }, [cardIndex, orderedCards.length]);

  const activeCard = orderedCards[cardIndex] ?? null;

  useEffect(() => {
    if (view !== 'flashcards' || orderedCards.length === 0 || composerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') {
        setFlipped(false);
        setShowHint(false);
        setCardIndex((i) => (i + 1) % orderedCards.length);
      } else if (e.key === 'ArrowLeft') {
        setFlipped(false);
        setShowHint(false);
        setCardIndex((i) => (i - 1 + orderedCards.length) % orderedCards.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, orderedCards.length, composerOpen]);

  const shuffleDeck = () => {
    setDeckOrder((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });
    setCardIndex(0);
    setFlipped(false);
    setShowHint(false);
  };

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    onAddCard({
      front: front.trim(),
      back: back.trim(),
      hint: hint.trim() || undefined,
      tag: tag.trim() || undefined,
    });
    setFront('');
    setBack('');
    setHint('');
    setTag('');
    setComposerOpen(false);
  };

  const toggleMastered = (id: string) => {
    setMasteredIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreatePoll = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || cleanedOpts.length < 2) return;
    onCreatePoll({
      question: question.trim(),
      options: cleanedOpts,
      isQuiz,
      correctOptionIndex: isQuiz ? Math.min(correctIndex, cleanedOpts.length - 1) : null,
    });
    setQuestion('');
    setOptions(['', '']);
    setIsQuiz(false);
    setCorrectIndex(0);
    setComposerOpen(false);
  };

  if (view === 'flashcards') {
    const masteredCount = orderedCards.filter((c) => masteredIds.has(c.id)).length;

    return (
      <section className="flex h-full min-h-0 flex-col bg-white dark:bg-[#0D1321]">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <Layers className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
            <span className="font-medium text-slate-900 dark:text-white">Shared Deck</span>
            <span className="font-mono text-slate-400 tabular-nums">
              {orderedCards.length} cards
              {orderedCards.length > 0 ? ` · ${masteredCount} mastered` : ''}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {orderedCards.length > 1 && !composerOpen && (
              <button
                type="button"
                onClick={shuffleDeck}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Shuffle className="h-3 w-3" />
                <span className="hidden sm:inline">Shuffle</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setComposerOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                composerOpen
                  ? 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200'
                  : 'bg-cobalt-600 text-white hover:bg-cobalt-700'
              }`}
            >
              {composerOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{composerOpen ? 'Cancel' : 'Add card'}</span>
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto p-4 sm:p-6">
          {composerOpen ? (
            <form
              onSubmit={handleAddCard}
              className="w-full max-w-md space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60"
            >
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Add a shared flashcard
              </h3>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Front (question or term)
                </label>
                <textarea
                  autoFocus
                  rows={2}
                  required
                  maxLength={320}
                  value={front}
                  onChange={(e) => setFront(e.target.value)}
                  placeholder="e.g. What is the derivative of ln(x)?"
                  className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-cobalt-500 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Back (answer)
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={500}
                  value={back}
                  onChange={(e) => setBack(e.target.value)}
                  placeholder="e.g. 1 / x (for x > 0)"
                  className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-cobalt-500 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={140}
                  value={hint}
                  onChange={(e) => setHint(e.target.value)}
                  placeholder="Hint (optional)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <input
                  type="text"
                  maxLength={32}
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  placeholder="Tag (optional)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={!front.trim() || !back.trim()}
                className="w-full rounded-lg bg-cobalt-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-45"
              >
                Save to shared deck
              </button>
            </form>
          ) : activeCard ? (
            <div className="w-full max-w-lg space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono tabular-nums">
                  Card {cardIndex + 1} of {orderedCards.length}
                </span>
                <span>
                  {activeCard.tag ? `${activeCard.tag} · ` : ''}by @{activeCard.authorUsername}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="flex min-h-[220px] w-full flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center transition-colors hover:border-cobalt-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-cobalt-700"
              >
                <span className="mb-3 text-[11px] font-semibold tracking-wider text-cobalt-600 uppercase dark:text-cobalt-400">
                  {flipped ? 'Answer' : 'Question'}
                </span>
                <p className="font-display text-lg font-semibold leading-snug text-slate-900 dark:text-white">
                  {flipped ? activeCard.back : activeCard.front}
                </p>
                {!flipped && activeCard.hint && showHint && (
                  <p className="mt-3 text-xs text-slate-500 italic dark:text-slate-400">
                    Hint: {activeCard.hint}
                  </p>
                )}
                <span className="mt-5 inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                  <RotateCw className="h-3 w-3" />
                  <span>Tap or press Space to flip</span>
                </span>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFlipped(false);
                      setShowHint(false);
                      setCardIndex((i) => (i - 1 + orderedCards.length) % orderedCards.length);
                    }}
                    aria-label="Previous card"
                    className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFlipped(false);
                      setShowHint(false);
                      setCardIndex((i) => (i + 1) % orderedCards.length);
                    }}
                    aria-label="Next card"
                    className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  {activeCard.hint && !flipped && (
                    <button
                      type="button"
                      onClick={() => setShowHint((s) => !s)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {showHint ? 'Hide hint' : 'Hint'}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleMastered(activeCard.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      masteredIds.has(activeCard.id)
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{masteredIds.has(activeCard.id) ? 'Mastered' : 'Mark mastered'}</span>
                  </button>
                  {(isStaff || activeCard.authorUid === currentUid) && (
                    <button
                      type="button"
                      onClick={() => onDeleteCard(activeCard.id)}
                      title="Delete card"
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-xs text-center">
              <Layers className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-700" />
              <p className="font-display text-sm font-semibold text-slate-800 dark:text-slate-100">
                No flashcards yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Build a quick revision deck together — everyone sees new cards live.
              </p>
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="mt-3 inline-flex items-center gap-1 rounded-lg bg-cobalt-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cobalt-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add first card</span>
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  // Focused Polls & Quick Quizzes view
  return (
    <section className="flex h-full min-h-0 flex-col bg-white dark:bg-[#0D1321]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <BarChart3 className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
          <span className="font-medium text-slate-900 dark:text-white">Quizzes &amp; Polls</span>
          <span className="font-mono text-slate-400 tabular-nums">{polls.length}</span>
        </div>

        <button
          type="button"
          onClick={() => setComposerOpen((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
            composerOpen
              ? 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200'
              : 'bg-cobalt-600 text-white hover:bg-cobalt-700'
          }`}
        >
          {composerOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          <span>{composerOpen ? 'Cancel' : 'New poll'}</span>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        {composerOpen ? (
          <form
            onSubmit={handleCreatePoll}
            className="mx-auto max-w-md space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Create a quick poll or quiz
            </h3>
            <input
              autoFocus
              type="text"
              required
              maxLength={220}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask the room a question…"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-cobalt-500 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={isQuiz}
                onChange={(e) => setIsQuiz(e.target.checked)}
                className="rounded border-slate-300 accent-cobalt-600"
              />
              <span>Quiz mode (hide correct answer until closed)</span>
            </label>
            <div className="space-y-1.5">
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  {isQuiz && (
                    <input
                      type="radio"
                      name="quiz-correct"
                      checked={correctIndex === idx}
                      onChange={() => setCorrectIndex(idx)}
                      aria-label={`Mark option ${idx + 1} correct`}
                      className="accent-emerald-600"
                    />
                  )}
                  <input
                    type="text"
                    required={idx < 2}
                    maxLength={120}
                    value={opt}
                    onChange={(e) =>
                      setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={`Option ${idx + 1}`}
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setOptions((prev) => prev.filter((_, i) => i !== idx));
                        if (correctIndex >= idx && correctIndex > 0) setCorrectIndex((c) => c - 1);
                      }}
                      aria-label="Remove option"
                      className="rounded p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {options.length < 6 && (
                <button
                  type="button"
                  onClick={() => setOptions((prev) => [...prev, ''])}
                  className="text-xs font-medium text-cobalt-600 hover:underline dark:text-cobalt-400"
                >
                  + Add option
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={
                !question.trim() || options.map((o) => o.trim()).filter(Boolean).length < 2
              }
              className="w-full rounded-lg bg-cobalt-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-45"
            >
              Launch {isQuiz ? 'quiz' : 'poll'}
            </button>
          </form>
        ) : polls.length === 0 ? (
          <div className="py-16 text-center">
            <BarChart3 className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-700" />
            <p className="font-display text-sm font-semibold text-slate-800 dark:text-slate-100">
              No polls or quizzes yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Test everyone&apos;s understanding together with a quick live check-in.
            </p>
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="mt-3 inline-flex items-center gap-1 rounded-lg bg-cobalt-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cobalt-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create poll or quiz</span>
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-3">
            {polls.map((poll) => {
              const voteValues = Object.values(poll.votes);
              const totalVotes = voteValues.length;
              const myVote = poll.votes[currentUid];
              const canClose =
                poll.status === 'open' && (isStaff || poll.authorUid === currentUid);

              return (
                <article
                  key={poll.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/60"
                >
                  <div className="mb-2 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {poll.isQuiz ? 'Quiz' : 'Poll'} · @{poll.authorUsername} ·{' '}
                        <span className="font-mono tabular-nums">{totalVotes} votes</span> ·{' '}
                        <span
                          className={
                            poll.status === 'open'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-500'
                          }
                        >
                          {poll.status === 'open' ? 'Open' : 'Closed'}
                        </span>
                      </p>
                      <h4 className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-white">
                        {poll.question}
                      </h4>
                    </div>
                    {canClose && (
                      <button
                        type="button"
                        onClick={() => onClosePoll(poll.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Lock className="h-3 w-3" />
                        <span>{poll.isQuiz ? 'Close & reveal' : 'Close'}</span>
                      </button>
                    )}
                  </div>

                  <div className="mt-3 space-y-2">
                    {poll.options.map((opt, idx) => {
                      const count = voteValues.filter((v) => v === idx).length;
                      const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                      const isMine = myVote === idx;
                      const isCorrect =
                        poll.status === 'closed' &&
                        poll.isQuiz &&
                        poll.correctOptionIndex === idx;

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={poll.status === 'closed'}
                          onClick={() => onVotePoll(poll.id, idx)}
                          className={`relative w-full overflow-hidden rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                            isCorrect
                              ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                              : isMine
                                ? 'border-cobalt-600 bg-cobalt-50/50 dark:border-cobalt-500 dark:bg-cobalt-950/30'
                                : 'border-slate-200 hover:bg-slate-50 disabled:hover:bg-transparent dark:border-slate-800 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                              isCorrect
                                ? 'bg-emerald-500/20'
                                : isMine
                                  ? 'bg-cobalt-500/15'
                                  : 'bg-slate-200/50 dark:bg-slate-700/40'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                          <span className="relative flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {opt.text}
                              {isCorrect && (
                                <span className="ml-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  ✓ Correct
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                              {pct}% ({count})
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
