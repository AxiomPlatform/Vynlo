import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUp,
  Check,
  Clock,
  Compass,
  Cpu,
  FlaskConical,
  Home,
  MessageSquare,
  Search,
  Sigma,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  formatCountdown,
  HERO_ACTIVITY_ITEMS,
  HERO_FEED_POSTS,
  type ModalContext,
} from '../data/mockData';
import { BetaTag } from './BetaTag';

type HeroSectionProps = {
  elapsedSeconds: number;
  onOpenModal: (ctx: ModalContext) => void;
};

type FeedTab = 'all' | 'question' | 'activity';

const SIDEBAR_SPACES = [
  { id: 'all', label: 'All spaces', icon: Home },
  { id: 'mathematics', label: 'Mathematics', icon: Sigma },
  { id: 'science', label: 'Science', icon: FlaskConical },
  { id: 'technology', label: 'Technology', icon: Cpu },
  { id: 'student-life', label: 'Student Life', icon: Compass },
];

export function HeroSection({ elapsedSeconds, onOpenModal }: HeroSectionProps) {
  const [activeTab, setActiveTab] = useState<FeedTab>('all');
  const [selectedSpace, setSelectedSpace] = useState<string>('all');
  const [upvotedIds, setUpvotedIds] = useState<Record<string, boolean>>({});

  const filteredPosts = HERO_FEED_POSTS.filter((post) => {
    const matchesSpace = selectedSpace === 'all' || post.communityId === selectedSpace;
    const matchesTab =
      activeTab === 'all' ||
      (activeTab === 'question' && post.category === 'question') ||
      (activeTab === 'activity' && (post.category === 'activity' || post.category === 'discussion'));
    return matchesSpace && matchesTab;
  });

  const toggleUpvote = (id: string) => {
    setUpvotedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Hero featured study group countdown (starts at 1h 23m 45s)
  const heroGroupTotal = 7200;
  const heroGroupRemaining = Math.max(0, 5025 - elapsedSeconds);
  const heroGroupPct = Math.round((heroGroupRemaining / heroGroupTotal) * 100);

  return (
    <section
      id="home"
      className="relative overflow-x-clip bg-[#F8FAFC] pt-14 pb-20 sm:pt-20 sm:pb-28 dark:bg-[#090D16]"
    >
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        {/* Centered Hero Copy */}
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-sm font-medium text-cobalt-700 tracking-[-0.01em] dark:text-cobalt-400">
            A dedicated social platform built for student life
          </p>

          <h1 className="mt-4 font-display text-[clamp(2.4rem,5vw,4rem)] font-bold leading-[1.08] tracking-[-0.035em] text-slate-950 dark:text-slate-50">
            Your people. Your space. Your community.
          </h1>

          <p className="mx-auto mt-5 max-w-[60ch] text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-400">
            Meet students, share what&apos;s on your mind, find answers and build connections
            that make learning and student life better.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              to="/signup"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-cobalt-600 px-6 py-2.5 text-sm font-medium text-white shadow-xs transition-all duration-150 hover:bg-cobalt-700 active:translate-y-px sm:w-auto whitespace-nowrap shrink-0"
            >
              Join the community
              <ArrowRight className="h-4 w-4" />
            </Link>

            <a
              href="#communities"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-slate-200 bg-white px-6 py-2.5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 sm:w-auto whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800/70"
            >
              Explore communities
            </a>
          </div>
        </div>

        {/* Wide Interactive Product Preview Window */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="mt-14 sm:mt-16"
        >
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_20px_50px_-24px_rgba(15,23,42,0.16)] dark:border-slate-800 dark:bg-[#0D1321] dark:shadow-[0_24px_60px_-24px_rgba(0,0,0,0.75)]">
            {/* Subtle App Window Top Bar */}
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50/80 px-4 py-3 sm:px-5 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="flex items-center gap-4 min-w-0">
                <div className="hidden sm:flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                </div>
                <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold tracking-[-0.02em] text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-100">
                  <span>
                    vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
                  </span>
                  <BetaTag size="xs" />
                </span>
                <span className="hidden md:inline text-xs text-slate-400 dark:text-slate-600" aria-hidden="true">
                  /
                </span>
                <span className="hidden md:inline truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                  {selectedSpace === 'all'
                    ? 'Home feed'
                    : SIDEBAR_SPACES.find((s) => s.id === selectedSpace)?.label}
                </span>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-400 w-44 sm:w-64 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-500">
                <Search className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                <span className="truncate">Search questions, topics...</span>
              </div>

              <div className="hidden sm:flex items-center gap-2.5 shrink-0">
                <span className="text-xs text-slate-500 dark:text-slate-400">Interactive preview</span>
                <span
                  aria-hidden="true"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-cobalt-600 text-[11px] font-semibold text-white"
                >
                  YN
                </span>
              </div>
            </div>

            {/* 3-Column Miniature Interface */}
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left Sidebar: Communities */}
              <aside
                aria-label="Preview community spaces"
                className="border-b border-slate-100 bg-slate-50/40 p-4 lg:col-span-3 lg:border-r lg:border-b-0 dark:border-slate-800/80 dark:bg-slate-900/35"
              >
                <p className="px-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">Spaces</p>
                <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
                  {SIDEBAR_SPACES.map((space) => {
                    const Icon = space.icon;
                    const active = selectedSpace === space.id;
                    return (
                      <button
                        key={space.id}
                        type="button"
                        onClick={() => setSelectedSpace(space.id)}
                        className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-400'
                            : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-cobalt-600 dark:text-cobalt-400' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        <span>{space.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-6 hidden border-t border-slate-200/70 pt-4 px-2.5 lg:block dark:border-slate-800/80">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Your week</p>
                  <div className="mt-2.5 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex items-center justify-between">
                      <span>Helpful answers</span>
                      <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">6</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Study sprints</span>
                      <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">4</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Active streak</span>
                      <span className="font-mono font-medium tabular-nums text-cobalt-700 dark:text-cobalt-400">
                        9 days
                      </span>
                    </div>
                  </div>
                </div>
              </aside>

              {/* Center Feed */}
              <div className="p-4 sm:p-5 lg:col-span-6 lg:border-r lg:border-slate-100 dark:lg:border-slate-800/80">
                {/* Interactive Segmented Control */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                  <div
                    role="tablist"
                    aria-label="Filter preview feed"
                    className="inline-flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
                  >
                    {(
                      [
                        { id: 'all', label: 'All posts' },
                        { id: 'question', label: 'Questions' },
                        { id: 'activity', label: 'Discussions' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                          activeTab === tab.id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0D1321] dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onOpenModal({
                        title: 'Start a discussion',
                        category: 'Feed preview',
                        description:
                          'Ask a question, attach equations or notes, or start a casual conversation inside any student community.',
                        primaryNote: 'Posting is disabled in this static homepage preview.',
                      })
                    }
                    className="text-xs font-medium text-cobalt-700 hover:text-cobalt-800 transition-colors whitespace-nowrap shrink-0 dark:text-cobalt-400 dark:hover:text-cobalt-300"
                  >
                    + New post
                  </button>
                </div>

                {/* Feed Items */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredPosts.length === 0 ? (
                    <div className="py-10 text-center">
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        No sample posts match this space and tab.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSpace('all');
                          setActiveTab('all');
                        }}
                        className="mt-2 text-xs font-medium text-cobalt-600 hover:text-cobalt-700 dark:text-cobalt-400 dark:hover:text-cobalt-300"
                      >
                        Reset preview filter
                      </button>
                    </div>
                  ) : (
                    filteredPosts.slice(0, 3).map((post) => {
                      const upvoted = Boolean(upvotedIds[post.id]);
                      const displayCount = post.helpfulCount + (upvoted ? 1 : 0);

                      return (
                        <article key={post.id} className="py-4 first:pt-4 last:pb-1">
                          <div className="flex items-start gap-3">
                            <span
                              aria-hidden="true"
                              className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${post.avatarBg} ${post.avatarText} dark:bg-slate-800 dark:text-cobalt-400`}
                            >
                              {post.initials}
                            </span>

                            <div className="min-w-0 flex-1">
                              {/* Unboxed metadata row */}
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                                <span className="font-medium text-slate-800 dark:text-slate-200">{post.author}</span>
                                <span aria-hidden="true">·</span>
                                <span className="text-cobalt-700 font-medium dark:text-cobalt-400">
                                  {post.communityName}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{post.timestamp}</span>
                                {post.isSolved && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                      <Check className="h-3 w-3" />
                                      Answered
                                    </span>
                                  </>
                                )}
                              </div>

                              <h2 className="mt-1 font-display text-[15px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
                                {post.title}
                              </h2>

                              <p className="mt-1 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                                {post.excerpt}
                              </p>

                              {/* Highlighted Helpful Answer (clean surface contrast, no nested bordered card clutter or left accent bar) */}
                              {post.topAnswer && (
                                <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-700 dark:bg-slate-900/90 dark:text-slate-300">
                                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                                    {post.topAnswer.author}
                                  </span>
                                  <span className="mx-1.5 text-slate-400 dark:text-slate-600" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-slate-500 dark:text-slate-400">Top answer</span>
                                  <p className="mt-1 text-slate-600 dark:text-slate-300">{post.topAnswer.text}</p>
                                </div>
                              )}

                              {/* Quiet interactive row */}
                              <div className="mt-3 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                                <button
                                  type="button"
                                  onClick={() => toggleUpvote(post.id)}
                                  aria-pressed={upvoted}
                                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors duration-150 ${
                                    upvoted
                                      ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-400'
                                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                                  }`}
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                  <span className="font-mono tabular-nums">{displayCount}</span>
                                  <span className="hidden sm:inline">helpful</span>
                                </button>

                                <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                  <MessageSquare className="h-3.5 w-3.5" />
                                  <span className="font-mono tabular-nums">{post.replyCount}</span>
                                  <span>replies</span>
                                </span>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column: Live Temporary Study Group & Community Activity */}
              <aside
                aria-label="Active study group and community activity"
                className="flex flex-col justify-between gap-6 border-t border-slate-100 bg-slate-50/40 p-4 sm:p-5 lg:col-span-3 lg:border-t-0 dark:border-slate-800/80 dark:bg-slate-900/35"
              >
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Temporary study group</p>
                  <div className="mt-2.5 rounded-xl bg-white p-3.5 border border-slate-200/80 dark:border-slate-800 dark:bg-[#0D1321]">
                    <p className="text-xs font-medium text-cobalt-700 dark:text-cobalt-400">Mathematics</p>
                    <h3 className="mt-1 font-display text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                      Grade 9 Mathematics – Algebra
                    </h3>

                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        <Clock className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
                        Expires in
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCountdown(heroGroupRemaining)}
                      </span>
                    </div>

                    <div
                      className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full rounded-full bg-cobalt-600 transition-all duration-500 dark:bg-cobalt-400"
                        style={{ width: `${heroGroupPct}%` }}
                      />
                    </div>

                    <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        <span className="font-mono tabular-nums">7 / 12</span> joined
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenModal({
                            title: 'Grade 9 Mathematics – Algebra',
                            category: 'Temporary study group preview',
                            description:
                              'Temporary study groups stay open for their chosen session length and automatically expire afterward so spaces stay fresh and focused.',
                            primaryNote: 'Live room joining will be available in the full platform.',
                          })
                        }
                        className="font-medium text-cobalt-600 hover:text-cobalt-700 transition-colors dark:text-cobalt-400 dark:hover:text-cobalt-300"
                      >
                        Join room
                      </button>
                    </div>
                  </div>

                  {/* Community Activity */}
                  <div className="mt-6">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Community activity</p>
                    <ul className="mt-2.5 divide-y divide-slate-200/60 dark:divide-slate-800/80">
                      {HERO_ACTIVITY_ITEMS.map((item) => (
                        <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                          <p className="text-xs leading-snug text-slate-700 dark:text-slate-300">{item.text}</p>
                          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">{item.time}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-400 border-t border-slate-200/60 pt-3 dark:border-slate-800/80 dark:text-slate-500">
                  Illustrative interface showing sample posts and a ticking room timer.
                </p>
              </aside>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
