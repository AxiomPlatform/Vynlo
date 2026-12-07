import {
  ArrowRight,
  Coffee,
  Cpu,
  FlaskConical,
  Gamepad2,
  Palette,
  Sigma,
} from 'lucide-react';
import { COMMUNITIES, type CommunityItem, type ModalContext } from '../data/mockData';

type CommunitiesSectionProps = {
  onOpenModal: (ctx: ModalContext) => void;
};

const ICON_MAP: Record<CommunityItem['iconKey'], typeof Sigma> = {
  math: Sigma,
  science: FlaskConical,
  tech: Cpu,
  gaming: Gamepad2,
  creativity: Palette,
  life: Coffee,
};

export function CommunitiesSection({ onOpenModal }: CommunitiesSectionProps) {
  return (
    <section
      id="communities"
      className="border-t border-slate-200/80 bg-white py-20 sm:py-28 dark:border-slate-800/80 dark:bg-[#0D1321]"
    >
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-cobalt-700 dark:text-cobalt-400">Communities</p>
            <h2 className="mt-2 font-display text-[clamp(1.85rem,3.2vw,2.65rem)] font-bold leading-[1.14] tracking-[-0.03em] text-slate-950 dark:text-slate-50">
              Find your corner of the community.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-400">
              Move naturally between study subjects and personal interests. Every space is
              organized around real student conversations.
            </p>
          </div>
          <p className="text-xs text-slate-400 shrink-0 dark:text-slate-500">
            Demonstration member counts
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {COMMUNITIES.map((community) => {
            const Icon = ICON_MAP[community.iconKey];
            return (
              <div
                key={community.id}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_12px_28px_-16px_rgba(15,23,42,0.14)] dark:border-slate-800 dark:bg-[#090D16] dark:hover:border-slate-700 dark:hover:shadow-[0_16px_36px_-18px_rgba(0,0,0,0.6)]"
              >
                <div>
                  <div
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${community.iconBg} ${community.iconColor} dark:bg-slate-800 dark:text-cobalt-400`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>

                  <h3 className="mt-5 font-display text-lg font-semibold tracking-[-0.015em] text-slate-950 dark:text-slate-50">
                    {community.name}
                  </h3>

                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {community.description}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800/80">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                      {community.memberCount}
                    </span>{' '}
                    members
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onOpenModal({
                        title: `${community.name} community`,
                        category: `${community.memberCount} demo members · ${community.weeklyPosts}`,
                        description: community.description,
                        primaryNote:
                          'Dedicated community feeds will open once full platform navigation launches.',
                      })
                    }
                    className="inline-flex items-center gap-1 text-sm font-medium text-cobalt-700 transition-colors duration-150 hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
                  >
                    Explore
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
