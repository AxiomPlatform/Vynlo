import { useEffect, useMemo, useState } from 'react';
import { Award, Lock, Star } from 'lucide-react';
import {
  BADGE_CATEGORIES,
  BADGE_RARITY_ORDER,
  CATEGORY_PALETTES,
  RARITY_SPECS,
  type BadgeCategory,
  type BadgeState,
  type EvaluatedAchievement,
} from '../../lib/badgeCatalog';
import { AchievementBadge, RaritySilhouetteGlyph } from './AchievementBadge';
import { BadgeDetailModal } from './BadgeDetailModal';
import { RarityIndicator } from './RarityPips';

type StateFilter = 'all' | BadgeState;

type BadgeCollectionProps = {
  profileUid: string;
  achievements: EvaluatedAchievement[];
  featuredAchievementId: string | undefined;
  isOwner: boolean;
  featuringId: string | null;
  accentBorderClass: string;
  accentTextClass: string;
  onFeatureAchievement: (achievementId: string) => void;
};

const SEEN_KEY_PREFIX = 'vynlo-seen-badges-v2:';

function readSeenBadgeIds(uid: string): Set<string> | null {
  try {
    const raw = window.localStorage.getItem(`${SEEN_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : null;
  } catch {
    return null;
  }
}

function writeSeenBadgeIds(uid: string, ids: string[]): void {
  try {
    window.localStorage.setItem(`${SEEN_KEY_PREFIX}${uid}`, JSON.stringify(ids));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function BadgeCollection({
  profileUid,
  achievements,
  featuredAchievementId,
  isOwner,
  featuringId,
  accentBorderClass,
  accentTextClass,
  onFeatureAchievement,
}: BadgeCollectionProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | BadgeCategory>('all');
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [newlyUnlockedIds, setNewlyUnlockedIds] = useState<Set<string>>(new Set());

  const unlockedCount = useMemo(
    () => achievements.filter((a) => a.unlocked).length,
    [achievements],
  );
  const inProgressCount = useMemo(
    () => achievements.filter((a) => a.state === 'in_progress').length,
    [achievements],
  );
  const completionPct = Math.round((unlockedCount / Math.max(1, achievements.length)) * 100);

  // Detect newly unlocked badges once per profile owner session for subtle unlock animation
  useEffect(() => {
    if (!isOwner) return;
    const currentUnlocked = achievements.filter((a) => a.unlocked).map((a) => a.id);
    const seen = readSeenBadgeIds(profileUid);
    if (seen === null) {
      // First visit: record baseline quietly without distracting fireworks
      writeSeenBadgeIds(profileUid, currentUnlocked);
      return;
    }
    const fresh = currentUnlocked.filter((id) => !seen.has(id));
    if (fresh.length > 0) {
      setNewlyUnlockedIds(new Set(fresh));
      writeSeenBadgeIds(profileUid, currentUnlocked);
    }
  }, [achievements, isOwner, profileUid]);

  const filtered = useMemo(() => {
    return achievements.filter((a) => {
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (stateFilter !== 'all' && a.state !== stateFilter) return false;
      return true;
    });
  }, [achievements, categoryFilter, stateFilter]);

  const inspectingBadge = useMemo(
    () => (inspectingId ? achievements.find((a) => a.id === inspectingId) ?? null : null),
    [achievements, inspectingId],
  );

  return (
    <div className="space-y-5">
      {/* Collection Summary Strip */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Badge collection
            </p>
            <p className="mt-0.5 font-display text-lg font-bold tracking-[-0.02em] text-slate-950 dark:text-slate-50">
              <span className="font-mono tabular-nums">{unlockedCount}</span> of{' '}
              <span className="font-mono tabular-nums">{achievements.length}</span> earned
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            {inProgressCount > 0 && (
              <span>
                <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                  {inProgressCount}
                </span>{' '}
                in progress
              </span>
            )}
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
              {completionPct}% complete
            </span>
          </div>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-cobalt-600 transition-[width] duration-300 dark:bg-cobalt-400"
            style={{ width: `${completionPct}%` }}
          />
        </div>

        {/* Category & State Filter Bar */}
        <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800/80">
          <div
            className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0"
            role="tablist"
            aria-label="Filter badges by category"
          >
            {(['all', ...BADGE_CATEGORIES] as const).map((cat) => {
              const active = categoryFilter === cat;
              const count =
                cat === 'all'
                  ? achievements.filter((a) => a.unlocked).length
                  : achievements.filter((a) => a.category === cat && a.unlocked).length;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategoryFilter(cat)}
                  className={`inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <span>{cat === 'all' ? 'All' : cat}</span>
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'opacity-80' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'unlocked', label: 'Unlocked' },
                { id: 'in_progress', label: 'Active' },
                { id: 'locked', label: 'Locked' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStateFilter(opt.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  stateFilter === opt.id
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Badge Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-[#0D1321]">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No badges match this filter
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Try switching categories or showing locked badges to view upcoming milestones.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('all');
              setStateFilter('all');
            }}
            className="mt-4 inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {filtered.map((item) => {
            const isFeatured = featuredAchievementId === item.id && item.unlocked;
            const palette = CATEGORY_PALETTES[item.category];
            const isFresh = newlyUnlockedIds.has(item.id);
            const pct = Math.round(item.progress * 100);

            return (
              <article
                key={item.id}
                className={`group flex items-start gap-4 rounded-2xl border p-4 transition-colors duration-150 ${
                  item.unlocked
                    ? isFeatured
                      ? `${accentBorderClass} bg-white dark:bg-[#0D1321]`
                      : 'border-slate-200/90 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1321] dark:hover:border-slate-700'
                    : item.state === 'in_progress'
                      ? 'border-slate-200/80 bg-white/80 hover:border-slate-300 dark:border-slate-800/90 dark:bg-[#0D1321]/75 dark:hover:border-slate-700'
                      : 'border-slate-200/60 bg-slate-50/70 hover:border-slate-300/80 dark:border-slate-800/60 dark:bg-slate-900/35 dark:hover:border-slate-700/80'
                }`}
              >
                {/* Collectible Enamel Emblem (click to inspect) */}
                <button
                  type="button"
                  onClick={() => setInspectingId(item.id)}
                  aria-label={`Inspect ${item.title} badge`}
                  className="mt-0.5 shrink-0 rounded-xl p-0.5 transition-transform duration-200 hover:scale-[1.06] focus-visible:outline-2"
                >
                  <AchievementBadge
                    id={item.id}
                    category={item.category}
                    rarity={item.rarity}
                    state={item.state}
                    progress={item.progress}
                    size="lg"
                    animateUnlock={isFresh}
                  />
                </button>

                {/* Specimen Metadata */}
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setInspectingId(item.id)}
                      className="min-w-0 text-left"
                    >
                      <h3
                        className={`truncate font-display text-[15px] font-bold tracking-[-0.015em] group-hover:underline ${
                          item.state === 'locked'
                            ? 'text-slate-600 dark:text-slate-400'
                            : 'text-slate-950 dark:text-slate-50'
                        }`}
                      >
                        {item.title}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className={item.unlocked ? `font-medium ${palette.textClass}` : ''}>
                          {item.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <RarityIndicator rarity={item.rarity} muted={item.state === 'locked'} />
                      </div>
                    </button>

                    {item.unlocked && isOwner && (
                      <button
                        type="button"
                        onClick={() => onFeatureAchievement(item.id)}
                        disabled={featuringId === item.id}
                        aria-pressed={isFeatured}
                        className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          isFeatured
                            ? accentTextClass
                            : 'text-slate-400 hover:text-slate-900 dark:text-slate-500 dark:hover:text-slate-100'
                        }`}
                      >
                        <Star className={`h-3 w-3 ${isFeatured ? 'fill-current' : ''}`} />
                        <span>{isFeatured ? 'Featured' : 'Feature'}</span>
                      </button>
                    )}

                    {item.unlocked && !isOwner && isFeatured && (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${accentTextClass}`}
                      >
                        <Award className="h-3 w-3" />
                        Featured
                      </span>
                    )}

                    {item.state === 'locked' && (
                      <Lock
                        className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-600"
                        aria-label="Locked"
                      />
                    )}
                  </div>

                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.description}
                  </p>

                  {/* Criteria / Progress footer */}
                  <div className="mt-3 space-y-1.5">
                    {!item.unlocked && (
                      <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-[width] duration-300 ${
                            item.state === 'in_progress'
                              ? palette.barClass
                              : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate text-slate-500 dark:text-slate-400">
                        {item.unlocked ? item.edition || item.criteria : item.criteria}
                      </span>
                      <span
                        className={`shrink-0 font-mono tabular-nums ${
                          item.unlocked
                            ? 'font-medium text-emerald-700 dark:text-emerald-400'
                            : item.state === 'in_progress'
                              ? 'font-medium text-slate-700 dark:text-slate-200'
                              : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {item.progressLabel}
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Subtle Rarity Silhouette Key */}
      <section
        aria-label="Badge rarity guide"
        className="rounded-2xl border border-slate-200/70 bg-white/60 px-5 py-3.5 dark:border-slate-800/70 dark:bg-[#0D1321]/60"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Rarity silhouettes
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {BADGE_RARITY_ORDER.map((r) => {
              const spec = RARITY_SPECS[r];
              return (
                <div key={r} className="inline-flex items-center gap-1.5 text-[11px]">
                  <RaritySilhouetteGlyph rarity={r} size={18} />
                  <span className={`font-medium ${spec.textClass}`}>{spec.label}</span>
                  <span className="hidden text-slate-400 md:inline dark:text-slate-500">
                    · {spec.silhouetteLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Inspection modal */}
      <BadgeDetailModal
        badge={inspectingBadge}
        isOwner={isOwner}
        isFeatured={Boolean(inspectingBadge && featuredAchievementId === inspectingBadge.id && inspectingBadge.unlocked)}
        featuring={Boolean(inspectingBadge && featuringId === inspectingBadge.id)}
        onToggleFeature={onFeatureAchievement}
        onClose={() => setInspectingId(null)}
      />
    </div>
  );
}
