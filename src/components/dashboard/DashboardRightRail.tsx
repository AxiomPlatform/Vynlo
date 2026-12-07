import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, Clock, Plus, Users } from 'lucide-react';
import {
  COMMUNITIES,
  SAMPLE_EVENTS,
  type ModalContext,
} from '../../data/mockData';
import { fetchStudyRooms, formatCountdown } from '../../lib/studyGroupApi';
import type { StudyRoomSummary } from '../../lib/studyGroupTypes';
import type { InterestOption } from '../../lib/validation';
import type { DashboardSection } from './DashboardSidebar';

type DashboardRightRailProps = {
  userInterests: InterestOption[];
  elapsedSeconds: number;
  joinedCommunityIds: Record<string, boolean>;
  onToggleJoinCommunity: (id: string) => void;
  onNavigateSection: (section: DashboardSection) => void;
  onSelectTopicFilter?: (topic: string) => void;
  onOpenModal: (ctx: ModalContext) => void;
};

export function DashboardRightRail({
  userInterests,
  elapsedSeconds,
  joinedCommunityIds,
  onToggleJoinCommunity,
  onNavigateSection,
  onSelectTopicFilter,
  onOpenModal,
}: DashboardRightRailProps) {
  const [liveRooms, setLiveRooms] = useState<StudyRoomSummary[]>([]);
  const [roomsLoaded, setRoomsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetchStudyRooms();
        if (active) {
          setLiveRooms(res.livePublic.slice(0, 2));
          setRoomsLoaded(true);
        }
      } catch {
        if (active) setRoomsLoaded(true);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const nowMs = Date.now() + elapsedSeconds * 0; // re-evaluated each second via elapsedSeconds prop

  const recommended = [...COMMUNITIES]
    .sort((a, b) => {
      const aMatch = userInterests.includes(a.name as InterestOption) ? 1 : 0;
      const bMatch = userInterests.includes(b.name as InterestOption) ? 1 : 0;
      return bMatch - aMatch;
    })
    .slice(0, 4);

  return (
    <aside
      aria-label="Recommendations and upcoming activity"
      className="hidden xl:block xl:w-[300px] xl:shrink-0 xl:sticky xl:top-[76px] space-y-4"
    >
      {/* Your tracked interests (quick filter links) */}
      {userInterests.length > 0 && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[13.5px] font-semibold text-slate-950 dark:text-slate-100">
              Your topics
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('edit-profile')}
              className="text-xs font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
            >
              Edit
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {userInterests.map((interest) => (
              <button
                key={interest}
                type="button"
                onClick={() =>
                  onSelectTopicFilter
                    ? onSelectTopicFilter(interest)
                    : onNavigateSection('discover')
                }
                className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-cobalt-300 hover:bg-cobalt-50 hover:text-cobalt-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-cobalt-500/40 dark:hover:bg-cobalt-600/15 dark:hover:text-cobalt-300 whitespace-nowrap"
              >
                {interest}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Recommended Communities */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[13.5px] font-semibold text-slate-950 dark:text-slate-100">
            Communities
          </h2>
          <button
            type="button"
            onClick={() => onNavigateSection('communities')}
            className="text-xs font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
          >
            All
          </button>
        </div>
        <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
          Tailored to your interests · Preview
        </p>

        <ul className="mt-3.5 divide-y divide-slate-100 dark:divide-slate-800/80">
          {recommended.map((community) => {
            const joined = Boolean(joinedCommunityIds[community.id]);
            const matchesInterest = userInterests.includes(community.name as InterestOption);
            return (
              <li
                key={community.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-slate-900 dark:text-slate-100">
                    {community.name}
                  </p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">{community.memberCount}</span> members
                    {matchesInterest ? ' · Match' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleJoinCommunity(community.id)}
                  aria-pressed={joined}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    joined
                      ? 'bg-cobalt-50 text-cobalt-700 hover:bg-cobalt-100 dark:bg-cobalt-600/15 dark:text-cobalt-300 dark:hover:bg-cobalt-600/25'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {joined ? 'Joined' : 'Join'}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Active Temporary Study Groups — hairline divided (no nested cards) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[13.5px] font-semibold text-slate-950 dark:text-slate-100">
            Active study groups
          </h2>
          <button
            type="button"
            onClick={() => onNavigateSection('study-groups')}
            className="text-xs font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
          >
            See all
          </button>
        </div>
        <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
          Live rooms · 2h max auto-archive
        </p>

        <div className="mt-3.5 divide-y divide-slate-100 dark:divide-slate-800/80">
          {!roomsLoaded ? (
            <div className="h-16 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
          ) : liveRooms.length === 0 ? (
            <div className="space-y-2 py-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No public study rooms live right now.
              </p>
              <button
                type="button"
                onClick={() => onNavigateSection('study-groups')}
                className="inline-flex items-center gap-1 text-xs font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Start a room
              </button>
            </div>
          ) : (
            liveRooms.map((room) => {
              const totalSec = room.durationMinutes * 60;
              const remaining = Math.max(
                0,
                Math.floor((new Date(room.expiresAt).getTime() - nowMs) / 1000),
              );
              const pct = Math.min(
                100,
                Math.max(4, Math.round((remaining / totalSec) * 100)),
              );
              return (
                <div key={room.id} className="py-3.5 first:pt-0 last:pb-0">
                  <p className="text-[11px] font-medium text-cobalt-700 dark:text-cobalt-400">
                    {room.subject}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold leading-snug text-slate-900 dark:text-slate-100">
                    {room.title}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3 text-cobalt-600 dark:text-cobalt-400" />
                      <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                        {formatCountdown(remaining)}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" />
                      <span className="font-mono tabular-nums">
                        {room.onlineCount}/{room.capacity}
                      </span>
                    </span>
                  </div>
                  <div
                    className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full bg-cobalt-600 dark:bg-cobalt-500 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <Link
                    to={`/study/${room.id}`}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
                  >
                    {room.lockMode === 'host_approval' ? 'Knock to join' : 'Join room'}
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Upcoming Community Events */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[13.5px] font-semibold text-slate-950 dark:text-slate-100">
            Upcoming events
          </h2>
          <button
            type="button"
            onClick={() => onNavigateSection('events')}
            className="text-xs font-medium text-cobalt-700 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
          >
            Browse
          </button>
        </div>
        <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
          Illustrative sample events
        </p>

        <ul className="mt-3.5 divide-y divide-slate-100 dark:divide-slate-800/80">
          {SAMPLE_EVENTS.map((evt) => (
            <li key={evt.id} className="py-2.5 first:pt-0 last:pb-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {evt.title}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <Calendar className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-500" />
                <span className="truncate">{evt.dateLabel}</span>
              </p>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
