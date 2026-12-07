import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Clock, Plus, TimerOff, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatCountdown, type ModalContext } from '../data/mockData';

type PublicLiveStudyRoom = {
  id: string;
  title: string;
  subject: string;
  goal: string;
  hostUsername: string;
  onlineCount: number;
  capacity: number;
  durationMinutes: number;
  expiresAt: string;
  createdAt: string;
};

type StudyGroupsSectionProps = {
  elapsedSeconds: number;
  onOpenModal?: (ctx: ModalContext) => void;
};

export function StudyGroupsSection({ elapsedSeconds }: StudyGroupsSectionProps) {
  const { user } = useAuth();
  const [rooms, setRooms] = useState<PublicLiveStudyRoom[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetch('/api/study-groups/public-live?limit=3')
        .then((res) => (res.ok ? res.json() : { items: [] }))
        .then((data: { items?: PublicLiveStudyRoom[] }) => {
          if (active) {
            setRooms(Array.isArray(data.items) ? data.items : []);
            setLoaded(true);
          }
        })
        .catch(() => {
          if (active) setLoaded(true);
        });
    };
    load();
    const timer = window.setInterval(load, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Re-evaluate remaining seconds as elapsedSeconds ticks
  const nowMs = Date.now() + elapsedSeconds * 0;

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
                Drop into a live revision session with shared flashcards, notes, whiteboard, and a
                synced Pomodoro timer. When time runs out, the room archives cleanly with a recap.
              </p>
            </div>

            <Link
              to={user ? '/app' : '/signup'}
              state={user ? { section: 'study-groups' } : undefined}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0 self-start lg:self-auto dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800/70"
            >
              <Plus className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
              Create a group
            </Link>
          </div>

          {/* Live Study Group Cards */}
          {!loaded ? (
            <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1321]"
                />
              ))}
            </div>
          ) : rooms.length === 0 ? (
            <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-dashed border-slate-300 bg-white p-8 sm:flex-row sm:items-center dark:border-slate-700 dark:bg-[#0D1321]">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-950 dark:text-slate-50">
                  No public study rooms live at this moment
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Open a focused room for 30 minutes up to 2 hours and invite classmates to join you.
                </p>
              </div>
              <Link
                to={user ? '/app' : '/signup'}
                state={user ? { section: 'study-groups' } : undefined}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Start a live room
              </Link>
            </div>
          ) : (
            <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-3">
              {rooms.map((room) => {
                const totalDurationSeconds = Math.max(60, room.durationMinutes * 60);
                const remaining = Math.max(
                  0,
                  Math.floor((new Date(room.expiresAt).getTime() - nowMs) / 1000),
                );
                const pct = Math.min(
                  100,
                  Math.max(4, Math.round((remaining / totalDurationSeconds) * 100)),
                );
                const isEndingSoon = remaining < 900;

                return (
                  <article
                    key={room.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_12px_28px_-16px_rgba(15,23,42,0.14)] dark:border-slate-800 dark:bg-[#0D1321] dark:hover:border-slate-700 dark:hover:shadow-[0_16px_36px_-18px_rgba(0,0,0,0.6)]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-cobalt-700 dark:text-cobalt-400">
                          {room.subject}
                        </span>
                        <span className="truncate">@{room.hostUsername}</span>
                      </div>

                      <h3 className="mt-2.5 font-display text-lg font-semibold leading-snug tracking-[-0.015em] text-slate-950 dark:text-slate-50">
                        {room.title}
                      </h3>

                      <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        {room.goal || 'Live focused study session with shared notes, whiteboard, and flashcards.'}
                      </p>
                    </div>

                    <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800/80">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                          <Clock
                            className={`h-3.5 w-3.5 ${
                              isEndingSoon
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-cobalt-600 dark:text-cobalt-400'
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

                      <div className="mt-5 flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                          <Users className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                          <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                            {room.onlineCount}/{room.capacity}
                          </span>
                          <span>active</span>
                        </span>

                        <Link
                          to={user ? `/study/${room.id}` : '/signup'}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-cobalt-600 px-4 py-1.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-cobalt-700 whitespace-nowrap shrink-0"
                        >
                          Join
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
