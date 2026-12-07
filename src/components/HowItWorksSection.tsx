import { useState } from 'react';
import {
  Check,
  Clock,
  Cpu,
  FlaskConical,
  Gamepad2,
  MessageSquare,
  Palette,
  Send,
  TimerOff,
  Users,
} from 'lucide-react';
import type { ModalContext } from '../data/mockData';

type HowItWorksSectionProps = {
  onOpenModal: (ctx: ModalContext) => void;
};

type DurationOption = {
  id: '45m' | '2h' | '4h';
  label: string;
  expiryText: string;
  idealFor: string;
};

const DURATION_OPTIONS: DurationOption[] = [
  {
    id: '45m',
    label: '45 min',
    expiryText: 'Closes automatically in 45 minutes',
    idealFor: 'Quick homework check-in',
  },
  {
    id: '2h',
    label: '2 hours',
    expiryText: 'Closes automatically in 2 hours',
    idealFor: 'Chapter revision & problem sets',
  },
  {
    id: '4h',
    label: '4 hours',
    expiryText: 'Closes automatically in 4 hours',
    idealFor: 'Weekend exam prep session',
  },
];

const SAMPLE_INTERESTS = [
  {
    id: 'tech',
    name: 'Technology',
    meta: '22.1k members · Coding & builds',
    icon: Cpu,
    defaultJoined: true,
  },
  {
    id: 'science',
    name: 'Science',
    meta: '14.8k members · Labs & revision',
    icon: FlaskConical,
    defaultJoined: true,
  },
  {
    id: 'creativity',
    name: 'Creativity',
    meta: '11.3k members · Art, writing & audio',
    icon: Palette,
    defaultJoined: false,
  },
  {
    id: 'gaming',
    name: 'Gaming',
    meta: '16.7k members · Co-op & reviews',
    icon: Gamepad2,
    defaultJoined: false,
  },
];

export function HowItWorksSection({ onOpenModal }: HowItWorksSectionProps) {
  const [joinedSpaces, setJoinedSpaces] = useState<Record<string, boolean>>({
    tech: true,
    science: true,
    creativity: false,
    gaming: false,
  });
  const [selectedDuration, setSelectedDuration] = useState<DurationOption['id']>('2h');

  const activeDuration =
    DURATION_OPTIONS.find((d) => d.id === selectedDuration) ?? DURATION_OPTIONS[1];

  const toggleSpace = (id: string) => {
    setJoinedSpaces((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section
      id="how-it-works"
      className="border-t border-slate-200/80 bg-[#F8FAFC] py-20 sm:py-28 dark:border-slate-800/80 dark:bg-[#090D16]"
    >
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-cobalt-700 dark:text-cobalt-400">How Vynlo works</p>
          <h2 className="mt-2 font-display text-[clamp(1.85rem,3.2vw,2.65rem)] font-bold leading-[1.14] tracking-[-0.03em] text-slate-950 dark:text-slate-50">
            Built for how students actually talk, ask, and study.
          </h2>
        </div>

        <div className="mt-16 space-y-20 sm:space-y-28">
          {/* 01. Share what's on your mind */}
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-5">
              <p className="font-mono text-xs font-medium text-slate-400 dark:text-slate-500">01</p>
              <h3 className="mt-2 font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 sm:text-3xl dark:text-slate-50">
                Share what&apos;s on your mind
              </h3>
              <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-400">
                Students can create discussions, ask questions, share experiences and start
                conversations. Keep study help clear with marked answers while still leaving
                room for casual threads.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                  Structured questions with helpful answer highlights
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                  Readable threads without chaotic chat scrollback
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                  Share thoughts across subjects or everyday student life
                </li>
              </ul>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                <div className="flex items-center justify-between text-xs text-slate-500 pb-3.5 border-b border-slate-100 dark:border-slate-800/80 dark:text-slate-400">
                  <span className="font-medium text-slate-900 dark:text-slate-100">New discussion draft</span>
                  <span>Posting to Science · Question</span>
                </div>

                <div className="mt-4">
                  <p className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Best way to remember the difference between mitosis and meiosis?
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    I always mix up when crossing over happens during review quizzes. Any
                    simple diagrams or memory tricks that actually stick?
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800/80">
                  <span className="text-xs text-slate-400 dark:text-slate-500">Draft preview · 2 peer replies below</span>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenModal({
                        title: 'Publish a discussion',
                        category: 'Composer preview',
                        description:
                          'Share questions, reflections, and quick tips in any community you follow. Mark replies as helpful so other students can learn from them too.',
                        primaryNote: 'Publishing is disabled in this homepage preview.',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cobalt-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-cobalt-700"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Post question
                  </button>
                </div>

                {/* Compact reply thread underneath */}
                <div className="mt-5 space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-900/90">
                  <div className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-100 text-[11px] font-semibold text-sky-800 dark:bg-sky-500/15 dark:text-sky-300"
                    >
                      AM
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">Amara Mensah</span> · 4m ago
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        Think &ldquo;mitosis makes my toes&rdquo; (identical body cells) and
                        &ldquo;meiosis mixes&rdquo; (crossing over happens right at Prophase I).
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 pl-9 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                      <Check className="h-3 w-3" />
                      Marked helpful
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="h-3 w-3" />
                      12 agreed
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 02. Find people who understand */}
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="order-2 lg:order-1 lg:col-span-7">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 dark:border-slate-800/80">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Suggested communities</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click to preview joining spaces in your feed
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {Object.values(joinedSpaces).filter(Boolean).length} / 4 joined
                  </span>
                </div>

                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {SAMPLE_INTERESTS.map((item) => {
                    const Icon = item.icon;
                    const isJoined = Boolean(joinedSpaces[item.id]);
                    return (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-4 py-3.5 last:pb-0"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-cobalt-400">
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {item.name}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{item.meta}</p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleSpace(item.id)}
                          aria-pressed={isJoined}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                            isJoined
                              ? 'bg-cobalt-50 text-cobalt-700 hover:bg-cobalt-100 dark:bg-cobalt-600/15 dark:text-cobalt-400 dark:hover:bg-cobalt-600/25'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                          }`}
                        >
                          {isJoined ? 'Joined' : 'Join'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>

            <div className="order-1 lg:order-2 lg:col-span-5">
              <p className="font-mono text-xs font-medium text-slate-400 dark:text-slate-500">02</p>
              <h3 className="mt-2 font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 sm:text-3xl dark:text-slate-50">
                Find people who understand
              </h3>
              <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-400">
                Discover communities and connect with people who share your interests. Whether
                you are debugging your first script or looking for evening study accountability,
                your feed adapts to the spaces you choose.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                  Subject rooms and hobby spaces side by side
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                  Follow and unfollow communities anytime
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                  No noisy algorithms drowning out smaller groups
                </li>
              </ul>
            </div>
          </div>

          {/* 03. Study together, temporarily */}
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-5">
              <p className="font-mono text-xs font-medium text-slate-400 dark:text-slate-500">03</p>
              <h3 className="mt-2 font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 sm:text-3xl dark:text-slate-50">
                Study together, temporarily
              </h3>
              <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-400">
                Create temporary study groups for homework, revision and collaborative learning.
                Groups automatically expire after their selected duration—so you never collect
                dozens of dead servers or silent group chats.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                  Set a clear topic and duration before starting
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                  Shared countdown keeps everyone on track
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                  Rooms close neatly when the session ends
                </li>
              </ul>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1321]">
                <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 dark:border-slate-800/80">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Create temporary study group
                  </p>
                  <span className="text-xs text-slate-400 dark:text-slate-500">Auto-expire enabled</span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Group topic</p>
                    <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                      Chemistry – Balancing Equations
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Subject space</p>
                    <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                      Science
                    </p>
                  </div>
                </div>

                <div className="mt-5">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Session duration</p>
                  <div
                    role="radiogroup"
                    aria-label="Preview study group duration"
                    className="mt-2 grid grid-cols-3 gap-2 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
                  >
                    {DURATION_OPTIONS.map((opt) => {
                      const active = opt.id === selectedDuration;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setSelectedDuration(opt.id)}
                          className={`rounded-md px-3 py-2 text-xs font-medium transition-colors duration-150 ${
                            active
                              ? 'bg-white text-cobalt-700 shadow-xs dark:bg-[#0D1321] dark:text-cobalt-400'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-5 flex flex-col gap-3 rounded-xl bg-cobalt-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:bg-cobalt-600/12">
                  <div className="space-y-1">
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-cobalt-900 dark:text-cobalt-300">
                      <Clock className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
                      {activeDuration.expiryText}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{activeDuration.idealFor}</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                      Up to 12
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <TimerOff className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                      Self-cleaning
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
