import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Code2,
  Cpu,
  FlaskConical,
  Gamepad2,
  Languages,
  MessageSquare,
  Palette,
  Plus,
  Sigma,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { ModalContext } from '../data/mockData';
import { COMMUNITY_CATEGORY_MAP, type CommunityCategoryId } from '../lib/communityTypes';

type PublicCommunityCard = {
  id: string;
  name: string;
  username: string;
  description: string;
  category: CommunityCategoryId;
  avatarUrl: string | null;
  memberCount: number;
  postCount: number;
};

type CommunitiesSectionProps = {
  onOpenModal?: (ctx: ModalContext) => void;
};

function getCategoryIcon(category: CommunityCategoryId) {
  switch (category) {
    case 'mathematics':
      return Sigma;
    case 'science':
      return FlaskConical;
    case 'technology':
      return Cpu;
    case 'programming':
      return Code2;
    case 'languages':
      return Languages;
    case 'business':
      return Briefcase;
    case 'arts-creativity':
      return Palette;
    case 'gaming':
      return Gamepad2;
    case 'general-discussion':
      return MessageSquare;
    default:
      return BookOpen;
  }
}

export function CommunitiesSection(_props: CommunitiesSectionProps) {
  const { user } = useAuth();
  const [communities, setCommunities] = useState<PublicCommunityCard[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/communities/public-top?limit=6')
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((data: { items?: PublicCommunityCard[] }) => {
        if (active) {
          setCommunities(Array.isArray(data.items) ? data.items : []);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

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
              Top student communities right now.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-400">
              Ranked by real member count. Move naturally between study subjects and personal
              interests organized around live student conversations.
            </p>
          </div>
          <Link
            to={user ? '/communities' : '/signup'}
            className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-cobalt-700 transition-colors hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
          >
            {user ? 'Browse all communities' : 'Explore communities'}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {!loaded ? (
          <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50"
              />
            ))}
          </div>
        ) : communities.length === 0 ? (
          <div className="mt-12 flex flex-col items-start justify-between gap-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 sm:flex-row sm:items-center dark:border-slate-700 dark:bg-[#090D16]">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-slate-50">
                No public communities yet
              </h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Start the first student space for your subject, campus club, or hobby.
              </p>
            </div>
            <Link
              to={user ? '/communities' : '/signup'}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-cobalt-700"
            >
              <Plus className="h-4 w-4" />
              Create a community
            </Link>
          </div>
        ) : (
          <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {communities.map((community, idx) => {
              const Icon = getCategoryIcon(community.category);
              const catLabel = COMMUNITY_CATEGORY_MAP[community.category]?.label ?? 'Community';
              const targetPath = user ? `/c/${community.username}` : '/signup';

              return (
                <Link
                  key={community.id}
                  to={targetPath}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_12px_28px_-16px_rgba(15,23,42,0.14)] dark:border-slate-800 dark:bg-[#090D16] dark:hover:border-slate-700 dark:hover:shadow-[0_16px_36px_-18px_rgba(0,0,0,0.6)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      {community.avatarUrl ? (
                        <img
                          src={community.avatarUrl}
                          alt={community.name}
                          className="h-11 w-11 rounded-xl border border-slate-200 object-cover dark:border-slate-800"
                        />
                      ) : (
                        <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-cobalt-50 text-cobalt-700 dark:bg-slate-800 dark:text-cobalt-400">
                          <Icon className="h-5 w-5" />
                        </div>
                      )}
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-400 dark:text-slate-500">
                        #{idx + 1}
                      </span>
                    </div>

                    <div className="mt-4 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{catLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">c/{community.username}</span>
                    </div>

                    <h3 className="mt-1.5 font-display text-lg font-semibold tracking-[-0.015em] text-slate-950 dark:text-slate-50">
                      {community.name}
                    </h3>

                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {community.description || 'Active student community on Vynlo.'}
                    </p>
                  </div>

                  <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800/80">
                    <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <Users className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                      <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                        {community.memberCount.toLocaleString()}
                      </span>
                      <span>{community.memberCount === 1 ? 'member' : 'members'}</span>
                      {community.postCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {community.postCount} {community.postCount === 1 ? 'post' : 'posts'}
                          </span>
                        </>
                      )}
                    </div>

                    <span className="inline-flex items-center gap-1 text-sm font-medium text-cobalt-700 transition-colors duration-150 group-hover:text-cobalt-800 dark:text-cobalt-400 dark:group-hover:text-cobalt-300">
                      Visit
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
