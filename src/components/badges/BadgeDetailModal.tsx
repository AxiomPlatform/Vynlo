import { useEffect } from 'react';
import { Check, Lock, Star, X } from 'lucide-react';
import {
  CATEGORY_PALETTES,
  RARITY_SPECS,
  type EvaluatedAchievement,
} from '../../lib/badgeCatalog';
import { AchievementBadge } from './AchievementBadge';
import { RarityIndicator } from './RarityPips';

type BadgeDetailModalProps = {
  badge: EvaluatedAchievement | null;
  isOwner: boolean;
  isFeatured: boolean;
  featuring: boolean;
  onToggleFeature: (achievementId: string) => void;
  onClose: () => void;
};

export function BadgeDetailModal({
  badge,
  isOwner,
  isFeatured,
  featuring,
  onToggleFeature,
  onClose,
}: BadgeDetailModalProps) {
  useEffect(() => {
    if (!badge) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [badge, onClose]);

  if (!badge) return null;

  const palette = CATEGORY_PALETTES[badge.category];
  const raritySpec = RARITY_SPECS[badge.rarity];
  const pct = Math.round(badge.progress * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="badge-detail-title"
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_48px_-16px_rgba(15,23,42,0.28)] dark:border-slate-800 dark:bg-[#0D1321] dark:shadow-[0_24px_48px_-16px_rgba(0,0,0,0.8)]">
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close badge details"
          className="absolute right-3.5 top-3.5 z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Specimen stage */}
        <div className="flex flex-col items-center border-b border-slate-100 bg-slate-50/80 px-6 pb-6 pt-9 dark:border-slate-800/80 dark:bg-slate-900/50">
          <div className="transition-transform duration-200 hover:scale-[1.03]">
            <AchievementBadge
              id={badge.id}
              category={badge.category}
              rarity={badge.rarity}
              state={badge.state}
              progress={badge.progress}
              size="showcase"
              animateUnlock={badge.unlocked}
              label={`${badge.title} (${raritySpec.label} ${badge.category} badge, ${
                badge.unlocked ? 'unlocked' : badge.state === 'in_progress' ? 'in progress' : 'locked'
              })`}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className={`font-medium ${badge.unlocked ? palette.textClass : ''}`}>
              {badge.category}
            </span>
            <span aria-hidden="true">·</span>
            <RarityIndicator rarity={badge.rarity} muted={badge.state === 'locked'} />
            {badge.edition && (
              <>
                <span aria-hidden="true">·</span>
                <span>{badge.edition}</span>
              </>
            )}
          </div>

          <h2
            id="badge-detail-title"
            className="mt-1.5 text-center font-display text-xl font-bold tracking-[-0.02em] text-slate-950 dark:text-slate-50"
          >
            {badge.title}
          </h2>
          <p className="mt-1.5 max-w-xs text-center text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {badge.description}
          </p>
        </div>

        {/* Details & Criteria */}
        <div className="space-y-4 p-6">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              How to earn
            </p>
            <p className="mt-1 text-sm text-slate-800 dark:text-slate-200">
              {badge.criteria}
            </p>
          </div>

          {/* Progress meter */}
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                {badge.unlocked ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Unlocked
                  </>
                ) : badge.state === 'in_progress' ? (
                  'In progress'
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                    Locked
                  </>
                )}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                {badge.progressLabel} {!badge.unlocked && `(${pct}%)`}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${
                  badge.unlocked
                    ? palette.barClass
                    : badge.state === 'in_progress'
                      ? palette.barClass
                      : 'bg-slate-400/50'
                }`}
                style={{ width: `${badge.unlocked ? 100 : pct}%` }}
              />
            </div>
          </div>

          {/* Emblem craft specification */}
          <dl className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs dark:border-slate-800/80">
            <div>
              <dt className="text-[11px] text-slate-400 dark:text-slate-500">Silhouette</dt>
              <dd className="mt-0.5 font-medium text-slate-700 dark:text-slate-300">
                {raritySpec.silhouetteLabel}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-400 dark:text-slate-500">Frame finish</dt>
              <dd className="mt-0.5 font-medium text-slate-700 dark:text-slate-300">
                {raritySpec.frameFinishLabel}
              </dd>
            </div>
          </dl>

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800/80">
            {badge.unlocked && isOwner && (
              <button
                type="button"
                onClick={() => onToggleFeature(badge.id)}
                disabled={featuring}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                  isFeatured
                    ? 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                    : 'bg-cobalt-600 text-white hover:bg-cobalt-700'
                }`}
              >
                <Star className={`h-3.5 w-3.5 ${isFeatured ? 'fill-current' : ''}`} />
                {isFeatured ? 'Remove featured' : 'Feature on profile'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
