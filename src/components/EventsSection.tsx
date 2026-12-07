import { ArrowRight, Calendar, Users } from 'lucide-react';
import { SAMPLE_EVENTS, type ModalContext } from '../data/mockData';

type EventsSectionProps = {
  onOpenModal: (ctx: ModalContext) => void;
};

export function EventsSection({ onOpenModal }: EventsSectionProps) {
  return (
    <section
      id="events"
      className="border-t border-slate-200/80 bg-white py-20 sm:py-28 dark:border-slate-800/80 dark:bg-[#0D1321]"
    >
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-cobalt-700 dark:text-cobalt-400">Community events</p>
            <h2 className="mt-2 font-display text-[clamp(1.85rem,3.2vw,2.65rem)] font-bold leading-[1.14] tracking-[-0.03em] text-slate-950 dark:text-slate-50">
              There&apos;s always something happening.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-400">
              Friendly challenges and group study sessions bring students together across
              communities each week.
            </p>
          </div>
          <p className="text-xs text-slate-500 shrink-0 dark:text-slate-400">
            Illustrative sample events — not live scheduled dates
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-3">
          {SAMPLE_EVENTS.map((event) => (
            <article
              key={event.id}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_12px_28px_-16px_rgba(15,23,42,0.14)] dark:border-slate-800 dark:bg-[#090D16] dark:hover:border-slate-700 dark:hover:shadow-[0_16px_36px_-18px_rgba(0,0,0,0.6)]"
            >
              <div>
                {/* Unboxed metadata row */}
                <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-cobalt-700 dark:text-cobalt-400">{event.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>Sample event</span>
                </div>

                <h3 className="mt-3 font-display text-lg font-semibold leading-snug tracking-[-0.015em] text-slate-950 dark:text-slate-50">
                  {event.title}
                </h3>

                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{event.summary}</p>
              </div>

              <div className="mt-6 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800/80">
                <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <p className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    <span>
                      {event.dateLabel} · {event.timeLabel}
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Users className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    <span className="font-mono tabular-nums">{event.participants}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onOpenModal({
                      title: event.title,
                      category: `Illustrative sample event · ${event.category}`,
                      description: `${event.summary} Example timing: ${event.dateLabel}, ${event.timeLabel}.`,
                      primaryNote:
                        'This is a sample event card showing how Vynlo events will be listed—no RSVP is currently open.',
                    })
                  }
                  className="inline-flex items-center gap-1 pt-1 text-sm font-medium text-cobalt-700 transition-colors hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
                >
                  View sample details
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
