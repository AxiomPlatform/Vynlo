import {
  ArrowUp,
  Calendar,
  Check,
  Clock,
  Coins,
  Flame,
  HelpCircle,
  LayoutList,
  Palette,
  User,
  Users,
} from 'lucide-react';

const STREAK_DAYS = [
  { day: 'M', active: true },
  { day: 'T', active: true },
  { day: 'W', active: true },
  { day: 'T', active: true },
  { day: 'F', active: true },
  { day: 'S', active: true },
  { day: 'S', active: false },
];

const THEME_SWATCHES = [
  { name: 'Cobalt', color: 'bg-cobalt-600' },
  { name: 'Slate', color: 'bg-slate-800' },
  { name: 'Spruce', color: 'bg-emerald-700' },
  { name: 'Ochre', color: 'bg-amber-600' },
];

export function FeaturesSection() {
  return (
    <section
      id="features"
      className="border-t border-slate-200/80 bg-[#F8FAFC] py-20 sm:py-28 dark:border-slate-800/80 dark:bg-[#090D16]"
    >
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-cobalt-700 dark:text-cobalt-400">Platform features</p>
          <h2 className="mt-2 font-display text-[clamp(1.85rem,3.2vw,2.65rem)] font-bold leading-[1.14] tracking-[-0.03em] text-slate-950 dark:text-slate-50">
            Everything you need to connect and keep learning.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-400">
            Designed to feel light, organized, and personal—combining helpful Q&amp;A, lively
            communities, and low-friction collaboration.
          </p>
        </div>

        {/* Asymmetric 12-column Bento Grid */}
        <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-12">
          {/* 1. Questions and answers (Wide 7-col) */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-[#0D1321]">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-400">
                <HelpCircle className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-slate-950 dark:text-slate-50">
                Questions and answers
              </h3>
              <p className="mt-1.5 max-w-[52ch] text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Post tough problems, upvote clear explanations, and mark the most helpful reply
                so future students find answers right away.
              </p>
            </div>

            <div className="mt-6 rounded-xl bg-slate-50 p-4 dark:bg-slate-900/90">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1 dark:text-emerald-400">
                    <Check className="h-3.5 w-3.5" />
                    Accepted peer answer · Calculus
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                    Use u-substitution whenever you spot a function and its derivative in the
                    same integral.
                  </p>
                </div>
                <div className="flex flex-col items-center rounded-lg bg-white px-2.5 py-1.5 text-xs font-mono font-semibold tabular-nums text-cobalt-700 border border-slate-200/80 shrink-0 dark:border-slate-700 dark:bg-[#0D1321] dark:text-cobalt-400">
                  <ArrowUp className="h-3.5 w-3.5" />
                  28
                </div>
              </div>
            </div>
          </div>

          {/* 2. Student communities (5-col) */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-[#0D1321]">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-400">
                <Users className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-slate-950 dark:text-slate-50">
                Student communities
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Dedicated homes for academic subjects, creative hobbies, gaming squads, and
                student advice.
              </p>
            </div>

            <div className="mt-6 divide-y divide-slate-100 rounded-xl bg-slate-50 px-4 py-1 text-xs dark:divide-slate-800 dark:bg-slate-900/90">
              <div className="flex items-center justify-between py-2.5">
                <span className="font-medium text-slate-800 dark:text-slate-200">Technology</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">22.1k members</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="font-medium text-slate-800 dark:text-slate-200">Mathematics</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">18.4k members</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="font-medium text-slate-800 dark:text-slate-200">Creativity</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">11.3k members</span>
              </div>
            </div>
          </div>

          {/* 3. Temporary study groups (5-col) */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-[#0D1321]">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400">
                <Clock className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-slate-950 dark:text-slate-50">
                Temporary study groups
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Spin up short-lived sessions for assignments and exams that automatically clean
                themselves up when the timer ends.
              </p>
            </div>

            <div className="mt-6 rounded-xl bg-slate-50 p-4 dark:bg-slate-900/90">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-200">Session lifecycle</span>
                <span className="font-mono tabular-nums text-cobalt-700 dark:text-cobalt-400">2h 00m max</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <div>
                  <div className="h-1.5 rounded-full bg-cobalt-600 dark:bg-cobalt-500" />
                  <p className="mt-1.5 font-medium text-slate-700 dark:text-slate-300">Open</p>
                </div>
                <div>
                  <div className="h-1.5 rounded-full bg-cobalt-400" />
                  <p className="mt-1.5 font-medium text-slate-700 dark:text-slate-300">Collaborate</p>
                </div>
                <div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700" />
                  <p className="mt-1.5">Auto-expire</p>
                </div>
              </div>
            </div>
          </div>

          {/* 4. Personalized social feed (Wide 7-col) */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-[#0D1321]">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                <LayoutList className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-slate-950 dark:text-slate-50">
                Personalized social feed
              </h3>
              <p className="mt-1.5 max-w-[52ch] text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                A calm, chronological-friendly stream shaped by the communities you follow—switch
                between discussions, open questions, and recent activity in one click.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-900/90">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Student Life · Discussion</p>
                <p className="mt-1 text-xs font-medium text-slate-900 dark:text-slate-100">
                  How do you reset after a rough mock exam?
                </p>
                <p className="mt-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  31 replies
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-900/90">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Gaming · Weekend thread</p>
                <p className="mt-1 text-xs font-medium text-slate-900 dark:text-slate-100">
                  Co-op indie games that run smoothly on school laptops
                </p>
                <p className="mt-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  46 replies
                </p>
              </div>
            </div>
          </div>

          {/* 5. Profiles and customization (4-col) */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-4 dark:border-slate-800 dark:bg-[#0D1321]">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <User className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-slate-950 dark:text-slate-50">
                Profiles and customization
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Showcase your favorite subjects, bio, helpful answers, and communities in a
                clean student profile.
              </p>
            </div>

            <div className="mt-6 flex items-center gap-3 rounded-xl bg-slate-50 p-3.5 dark:bg-slate-900/90">
              <span
                aria-hidden="true"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cobalt-600 text-xs font-semibold text-white"
              >
                ML
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">Maya Lin</p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  Math · Physics · Digital art
                </p>
              </div>
            </div>
          </div>

          {/* 6. Community events (4-col) */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-4 dark:border-slate-800 dark:bg-[#0D1321]">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-400">
                <Calendar className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-slate-950 dark:text-slate-50">
                Community events
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Join weekend knowledge challenges, subject battles, and collaborative study
                marathons.
              </p>
            </div>

            <div className="mt-6 space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs dark:bg-slate-900/90">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-800 dark:text-slate-200">Math Battle</span>
                <span className="text-slate-500 dark:text-slate-400">Sat · 3:00 PM</span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200/60 pt-2 dark:border-slate-800">
                <span className="font-medium text-slate-800 dark:text-slate-200">Study Marathon</span>
                <span className="text-slate-500 dark:text-slate-400">Sun · 2:00 PM</span>
              </div>
            </div>
          </div>

          {/* 7. Achievements and streaks (4-col) */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-4 dark:border-slate-800 dark:bg-[#0D1321]">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
                <Flame className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-slate-950 dark:text-slate-50">
                Achievements and streaks
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Build steady habits by helping classmates, checking in, and completing study
                sprints.
              </p>
            </div>

            <div className="mt-6 rounded-xl bg-slate-50 p-3.5 dark:bg-slate-900/90">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-200">Weekly check-in</span>
                <span className="font-mono font-semibold tabular-nums text-cobalt-700 dark:text-cobalt-400">
                  6 / 7 days
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-7 gap-1.5">
                {STREAK_DAYS.map((item, idx) => (
                  <div
                    key={`${item.day}-${idx}`}
                    className={`flex h-7 items-center justify-center rounded-md text-[11px] font-medium ${
                      item.active
                        ? 'bg-cobalt-600 text-white'
                        : 'bg-slate-200/80 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {item.day}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 8. Virtual coins and theme shop — Coming soon (Full-width horizontal band) */}
          <div className="flex flex-col justify-between gap-6 rounded-2xl border border-dashed border-slate-300 bg-white/80 p-6 sm:flex-row sm:items-center md:col-span-2 lg:col-span-12 dark:border-slate-700 dark:bg-[#0D1321]/80">
            <div className="flex items-start gap-4">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <Coins className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-cobalt-700 dark:text-cobalt-400">Coming soon</span>
                  <span aria-hidden="true">·</span>
                  <span>Earned through participation, never pay-to-win</span>
                </div>
                <h3 className="mt-1 font-display text-lg font-semibold text-slate-950 dark:text-slate-50">
                  Virtual coins and theme shop
                </h3>
                <p className="mt-1 max-w-[64ch] text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Collect coins by answering questions and completing milestones, then spend
                  them on subtle profile accents, custom banners, and workspace color themes.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 rounded-xl bg-slate-50 px-4 py-3 border border-slate-200/70 dark:border-slate-800 dark:bg-slate-900/90">
              <Palette className="h-4 w-4 text-slate-400 dark:text-slate-500" />
              <div className="flex items-center gap-2">
                {THEME_SWATCHES.map((swatch) => (
                  <span
                    key={swatch.name}
                    title={`${swatch.name} theme preview`}
                    className={`h-5 w-5 rounded-full ${swatch.color} dark:ring-1 dark:ring-white/15`}
                  />
                ))}
              </div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Theme preview</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
