import { ArrowUpRight, Clock, Plus, TimerOff, Users } from 'lucide-react';
import { formatCountdown, STUDY_GROUPS, type ModalContext } from '../data/mockData';

type StudyGroupsSectionProps = {
  elapsedSeconds: number;
  onOpenModal: (ctx: ModalContext) => void;
};

export function StudyGroupsSection({
  elapsedSeconds,
  onOpenModal,
}: StudyGroupsSectionProps) {
  return (
    <section
      id="study-groups"
      className="border-t border-slate-200/80 bg-white py-20 sm:py-28 dark:border-slate-800/80 dark:bg-[#0D1321]"
    >
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-slate-200 bg-[#F8FAFC] p-6 sm:p-10 lg:p-12 dark:border-slate-800 dark:bg-[#090D16]">
          {/* Header Row */}
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-cobalt-700 dark:text-cobalt-400">
                <span>Temporary study groups</span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 font-normal text-slate-500 dark:text-slate-400">
                  <TimerOff className="h-3.5 w-3.5" />
                  Auto-expiring rooms
                </span>
              </div>
              <h2 className="mt-2 font-display text-[clamp(1.85rem,3.2vw,2.65rem)] font-bold leading-[1.14] tracking-[-0.03em] text-slate-950 dark:text-slate-50">
                Focused rooms that disappear when you&apos;re done.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-400">
                Drop into an active revision session for an hour or two without committing to
                another permanent group chat. When the timer runs out, the room closes cleanly.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                onOpenModal({
                  title: 'Start a temporary study group',
                  category: 'Study groups preview',
                  description:
                    'Choose a subject, set a duration from 30 minutes to 4 hours, and invite peers working on the same topic. The room automatically archives when time is up.',
                  primaryNote: 'Creating live study groups is coming in the full platform.',
                })
              }
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0 self-start lg:self-auto dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800/70"
            >
              <Plus className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
              Create a group
            </button>
          </div>

          {/* 3 Study Group Cards */}
          <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-3">
            {STUDY_GROUPS.map((group) => {
              const remaining = Math.max(0, group.initialSecondsLeft - elapsedSeconds);
              const pct = Math.min(
                100,
                Math.max(4, Math.round((remaining / group.totalDurationSeconds) * 100)),
              );
              const isEndingSoon = remaining < 3000;

              return (
                <article
                  key={group.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_12px_28px_-16px_rgba(15,23,42,0.14)] dark:border-slate-800 dark:bg-[#0D1321] dark:hover:border-slate-700 dark:hover:shadow-[0_16px_36px_-18px_rgba(0,0,0,0.6)]"
                >
                  <div>
                    {/* Clean unboxed metadata */}
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-cobalt-700 dark:text-cobalt-400">{group.subject}</span>
                      <span>Hosted by {group.host}</span>
                    </div>

                    <h3 className="mt-2.5 font-display text-lg font-semibold leading-snug tracking-[-0.015em] text-slate-950 dark:text-slate-50">
                      {group.name}
                    </h3>

                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {group.summary}
                    </p>
                  </div>

                  <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800/80">
                    {/* Countdown row */}
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                        <Clock
                          className={`h-3.5 w-3.5 ${
                            isEndingSoon ? 'text-amber-600 dark:text-amber-400' : 'text-cobalt-600 dark:text-cobalt-400'
                          }`}
                        />
                        Time remaining
                      </span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-slate-950 dark:text-slate-50">
                        {formatCountdown(remaining)}
                      </span>
                    </div>

                    <div
                      className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                      aria-hidden="true"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isEndingSoon ? 'bg-amber-500' : 'bg-cobalt-600 dark:bg-cobalt-400'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    {/* Footer: member count + Join button */}
                    <div className="mt-5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex -space-x-1.5" aria-hidden="true">
                          {group.memberInitials.map((initials) => (
                            <span
                              key={initials}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white bg-slate-100 text-[10px] font-semibold text-slate-700 dark:border-[#0D1321] dark:bg-slate-800 dark:text-slate-200"
                            >
                              {initials}
                            </span>
                          ))}
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400">
                          <Users className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                          <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                            {group.members}/{group.capacity}
                          </span>
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onOpenModal({
                            title: group.name,
                            category: `${group.subject} · ${group.members} of ${group.capacity} members`,
                            description: `${group.summary} This sample room shows a live ticking timer (${formatCountdown(remaining)} remaining).`,
                            primaryNote:
                              'Real-time study room sessions are not active in this homepage preview.',
                          })
                        }
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-cobalt-600 px-4 py-1.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-cobalt-700 whitespace-nowrap shrink-0"
                      >
                        Join
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
            Example groups shown with live demonstration countdowns. Timers illustrate how rooms
            automatically expire.
          </p>
        </div>
      </div>
    </section>
  );
}
