import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Lightbulb,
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
  deskSurfaceClass?: string;
  cardFont?: 'sans' | 'serif';
};

type DeckFilter = 'all' | 'review' | 'mastered';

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
  deskSurfaceClass = 'vynlo-desk-dots',
  cardFont = 'sans',
}: StudyFlashcardsPollsPanelProps) {
  const [composerOpen, setComposerOpen] = useState(false);

  // Flashcards state
  const [deckOrder, setDeckOrder] = useState<string[]>([]);
  const [deckFilter, setDeckFilter] = useState<DeckFilter>('all');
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

  const visibleCards = useMemo(() => {
    if (deckFilter === 'review') return orderedCards.filter((c) => !masteredIds.has(c.id));
    if (deckFilter === 'mastered') return orderedCards.filter((c) => masteredIds.has(c.id));
    return orderedCards;
  }, [orderedCards, deckFilter, masteredIds]);

  useEffect(() => {
    if (cardIndex >= visibleCards.length && visibleCards.length > 0) {
      setCardIndex(visibleCards.length - 1);
    } else if (visibleCards.length === 0 && cardIndex !== 0) {
      setCardIndex(0);
    }
  }, [cardIndex, visibleCards.length]);

  const activeCard = visibleCards[cardIndex] ?? null;

  useEffect(() => {
    if (view !== 'flashcards' || visibleCards.length === 0 || composerOpen) return;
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
        setCardIndex((i) => (i + 1) % visibleCards.length);
      } else if (e.key === 'ArrowLeft') {
        setFlipped(false);
        setShowHint(false);
        setCardIndex((i) => (i - 1 + visibleCards.length) % visibleCards.length);
      } else if ((e.key === 'm' || e.key === 'M') && activeCard) {
        setMasteredIds((prev) => {
          const next = new Set(prev);
          if (next.has(activeCard.id)) next.delete(activeCard.id);
          else next.add(activeCard.id);
          return next;
        });
      } else if ((e.key === 'h' || e.key === 'H') && activeCard?.hint) {
        setShowHint((s) => !s);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, visibleCards.length, composerOpen, activeCard]);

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
    const reviewCount = Math.max(0, orderedCards.length - masteredCount);
    const masteryPct =
      orderedCards.length > 0 ? Math.round((masteredCount / orderedCards.length) * 100) : 0;
    const contributorsCount = new Set(orderedCards.map((c) => c.authorUsername)).size;
    const cardTextFont =
      cardFont === 'serif'
        ? "font-['Fraunces',Georgia,ui-serif,serif]"
        : 'font-display';

    return (
      <section className={`flex h-full min-h-0 flex-col ${deskSurfaceClass}`}>
        {/* Grounded Studio Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/90 bg-white/95 px-4 py-2.5 backdrop-blur-xs dark:border-slate-800 dark:bg-[#0D1321]/95">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div className="flex items-center gap-2 text-xs">
              <Layers className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
              <span className="font-display font-semibold text-slate-900 dark:text-white">
                Shared Deck
              </span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {orderedCards.length} {orderedCards.length === 1 ? 'card' : 'cards'}
                {contributorsCount > 0
                  ? ` · ${contributorsCount} ${contributorsCount === 1 ? 'contributor' : 'contributors'}`
                  : ''}
              </span>
            </div>

            {orderedCards.length > 0 && !composerOpen && (
              <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900">
                {(
                  [
                    { id: 'all', label: `All (${orderedCards.length})` },
                    { id: 'review', label: `Review (${reviewCount})` },
                    { id: 'mastered', label: `Mastered (${masteredCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setDeckFilter(f.id);
                      setCardIndex(0);
                      setFlipped(false);
                      setShowHint(false);
                    }}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      deckFilter === f.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {orderedCards.length > 1 && !composerOpen && (
              <button
                type="button"
                onClick={shuffleDeck}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Shuffle className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Shuffle</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setComposerOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                composerOpen
                  ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  : 'bg-cobalt-600 text-white hover:bg-cobalt-700'
              }`}
            >
              {composerOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{composerOpen ? 'Cancel' : 'Add card'}</span>
            </button>
          </div>
        </div>

        {/* Subtle Mastery Progress Bar across studio top */}
        {orderedCards.length > 0 && (
          <div className="h-1 w-full bg-slate-200/70 dark:bg-slate-800/80" aria-hidden="true">
            <div
              className="h-full bg-emerald-500 transition-all duration-300 dark:bg-emerald-400"
              style={{ width: `${masteryPct}%` }}
            />
          </div>
        )}

        {/* Two-column Studio Body: Tactile Card Stage + Scannable Deck Rail */}
        <div className="flex min-h-0 flex-1 flex-col xl:flex-row overflow-hidden">
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
            {composerOpen ? (
              <form
                onSubmit={handleAddCard}
                className="w-full max-w-lg space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#0D1321]"
              >
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Add a shared flashcard
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Appears instantly in everyone&apos;s deck in this room.
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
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
                    className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Back (answer)
                  </label>
                  <textarea
                    rows={3}
                    required
                    maxLength={500}
                    value={back}
                    onChange={(e) => setBack(e.target.value)}
                    placeholder="e.g. 1 / x (for x > 0)"
                    className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    maxLength={140}
                    value={hint}
                    onChange={(e) => setHint(e.target.value)}
                    placeholder="Hint (optional)"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-900 focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="text"
                    maxLength={32}
                    value={tag}
                    onChange={(e) => setTag(e.target.value)}
                    placeholder="Topic tag (optional)"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-900 focus:border-cobalt-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!front.trim() || !back.trim()}
                  className="w-full rounded-xl bg-cobalt-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700 disabled:opacity-45"
                >
                  Save to shared deck
                </button>
              </form>
            ) : activeCard ? (
              <div className="w-full max-w-xl space-y-5">
                {/* Quiet card progress metadata */}
                <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                      {String(cardIndex + 1).padStart(2, '0')} / {String(visibleCards.length).padStart(2, '0')}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {masteryPct}% mastered
                    </span>
                  </div>
                  <span className="truncate">
                    {activeCard.tag ? `${activeCard.tag} · ` : ''}Added by @{activeCard.authorUsername}
                  </span>
                </div>

                {/* Layered physical index-card stack */}
                <div className="relative pt-1">
                  {visibleCards.length > 2 && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-5 -bottom-3 h-full rounded-2xl border border-slate-200/80 bg-white/70 dark:border-slate-800/80 dark:bg-[#0D1321]/55"
                    />
                  )}
                  {visibleCards.length > 1 && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-2.5 -bottom-1.5 h-full rounded-2xl border border-slate-200 bg-white/90 dark:border-slate-800 dark:bg-[#0D1321]/80"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => setFlipped((f) => !f)}
                    className={`group relative flex min-h-[270px] w-full flex-col justify-between rounded-2xl border bg-white text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt-500 sm:min-h-[300px] dark:bg-[#0D1321] ${
                      flipped
                        ? 'border-cobalt-300 shadow-[0_14px_32px_-20px_rgba(37,99,235,0.28)] dark:border-cobalt-700/80'
                        : 'border-slate-200/95 shadow-[0_12px_28px_-20px_rgba(15,23,42,0.18)] hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                    }`}
                  >
                    {/* Subtle index-card header rule */}
                    <div className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-6 py-3 dark:border-slate-800/80">
                      <span
                        className={`text-[11px] font-semibold tracking-wider uppercase ${
                          flipped
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-cobalt-700 dark:text-cobalt-400'
                        }`}
                      >
                        {flipped ? 'Answer' : 'Question'}
                      </span>
                      {masteredIds.has(activeCard.id) ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                          <Check className="h-3.5 w-3.5" />
                          Mastered
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500">
                          {activeCard.tag || 'Shared card'}
                        </span>
                      )}
                    </div>

                    {/* Card body */}
                    <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center sm:px-10">
                      <p
                        className={`${cardTextFont} text-xl leading-relaxed font-semibold text-slate-900 sm:text-2xl dark:text-white`}
                      >
                        {flipped ? activeCard.back : activeCard.front}
                      </p>
                      {!flipped && activeCard.hint && showHint && (
                        <p className="mt-4 max-w-md rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                          <span className="font-semibold">Hint:</span> {activeCard.hint}
                        </p>
                      )}
                    </div>

                    {/* Footer flip cue */}
                    <div className="flex w-full items-center justify-center border-t border-slate-100/80 px-6 py-2.5 text-[11px] text-slate-400 transition-colors group-hover:text-slate-600 dark:border-slate-800/60 dark:text-slate-500 dark:group-hover:text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <RotateCw className="h-3 w-3" />
                        <span>{flipped ? 'Flip back to question' : 'Click card or press Space to reveal answer'}</span>
                      </span>
                    </div>
                  </button>
                </div>

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setFlipped(false);
                        setShowHint(false);
                        setCardIndex((i) => (i - 1 + visibleCards.length) % visibleCards.length);
                      }}
                      aria-label="Previous card"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlipped((f) => !f)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>Flip</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFlipped(false);
                        setShowHint(false);
                        setCardIndex((i) => (i + 1) % visibleCards.length);
                      }}
                      aria-label="Next card"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    {activeCard.hint && !flipped && (
                      <button
                        type="button"
                        onClick={() => setShowHint((s) => !s)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                          showHint
                            ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Lightbulb className="h-3.5 w-3.5" />
                        <span>{showHint ? 'Hide hint' : 'Hint'}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleMastered(activeCard.id)}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                        masteredIds.has(activeCard.id)
                          ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 dark:border-emerald-500 dark:bg-emerald-600'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-emerald-300 hover:bg-emerald-50/70 hover:text-emerald-800 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/40'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{masteredIds.has(activeCard.id) ? 'Mastered' : 'Got it'}</span>
                    </button>
                    {(isStaff || activeCard.authorUid === currentUid) && (
                      <button
                        type="button"
                        onClick={() => onDeleteCard(activeCard.id)}
                        title="Delete card"
                        aria-label="Delete card"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-transparent text-slate-400 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:hover:border-rose-900 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Quiet keyboard shortcut hint */}
                <p className="hidden text-center text-[11px] text-slate-400 sm:block dark:text-slate-500">
                  Shortcuts: <span className="font-mono text-slate-600 dark:text-slate-300">Space</span> flip
                  {' · '}
                  <span className="font-mono text-slate-600 dark:text-slate-300">← →</span> switch card
                  {' · '}
                  <span className="font-mono text-slate-600 dark:text-slate-300">M</span> mark mastered
                  {activeCard.hint ? (
                    <>
                      {' · '}
                      <span className="font-mono text-slate-600 dark:text-slate-300">H</span> hint
                    </>
                  ) : null}
                </p>
              </div>
            ) : orderedCards.length > 0 ? (
              <div className="max-w-xs rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-[#0D1321]">
                <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
                <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {deckFilter === 'review' ? 'All cards mastered!' : 'No mastered cards yet'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {deckFilter === 'review'
                    ? 'Nice work — switch back to all cards to review again.'
                    : 'Press M or click Got it on cards you know well.'}
                </p>
                <button
                  type="button"
                  onClick={() => setDeckFilter('all')}
                  className="mt-3 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Show all cards
                </button>
              </div>
            ) : (
              <div className="max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs dark:border-slate-800 dark:bg-[#0D1321]">
                <div className="mx-auto mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-cobalt-50 text-cobalt-600 dark:bg-cobalt-950/60 dark:text-cobalt-400">
                  <Layers className="h-5 w-5" />
                </div>
                <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Start the shared deck
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Add key terms, formulas, or exam questions — everyone in the room gets every new
                  card live.
                </p>
                <button
                  type="button"
                  onClick={() => setComposerOpen(true)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add first card</span>
                </button>
              </div>
            )}
          </div>

          {/* Scannable Deck Index Rail (right column on xl+, compact strip below on md/lg) */}
          {orderedCards.length > 0 && !composerOpen && (
            <aside
              aria-label="Deck cards"
              className="flex shrink-0 flex-col border-t border-slate-200/90 bg-white/90 xl:w-[248px] xl:border-t-0 xl:border-l dark:border-slate-800 dark:bg-[#0D1321]/90"
            >
              <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800/80">
                <span className="text-[11px] font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                  Cards in deck
                </span>
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  {masteredCount}/{orderedCards.length}
                </span>
              </div>
              <ul className="flex gap-2 overflow-x-auto p-2.5 xl:flex-1 xl:flex-col xl:gap-1 xl:overflow-x-hidden xl:overflow-y-auto">
                {visibleCards.map((card, idx) => {
                  const isActive = idx === cardIndex;
                  const isMastered = masteredIds.has(card.id);
                  return (
                    <li key={card.id} className="w-44 shrink-0 xl:w-full">
                      <button
                        type="button"
                        onClick={() => {
                          setCardIndex(idx);
                          setFlipped(false);
                          setShowHint(false);
                        }}
                        className={`flex w-full items-start gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                          isActive
                            ? 'border-cobalt-300 bg-cobalt-50/80 text-slate-950 dark:border-cobalt-700 dark:bg-cobalt-950/45 dark:text-white'
                            : 'border-transparent hover:bg-slate-100/80 text-slate-700 dark:text-slate-300 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span
                          className={`mt-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                            isActive
                              ? 'text-cobalt-700 dark:text-cobalt-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium leading-snug">
                            {card.front}
                          </span>
                          <span className="mt-0.5 block truncate text-[10px] text-slate-400 dark:text-slate-500">
                            @{card.authorUsername}
                            {card.tag ? ` · ${card.tag}` : ''}
                          </span>
                        </span>
                        {isMastered && (
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </aside>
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
