import { RARITY_SPECS, type BadgeRarity } from '../../lib/badgeCatalog';

/**
 * Clean geometric diamond rank indicator paired with explicit rarity text.
 * Uses unboxed typography (no pill enclosures) and never signals rarity by colour alone.
 */
export function RarityIndicator({
  rarity,
  muted = false,
  showLabel = true,
}: {
  rarity: BadgeRarity;
  muted?: boolean;
  showLabel?: boolean;
}) {
  const spec = RARITY_SPECS[rarity];
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
        muted ? 'text-slate-400 dark:text-slate-500' : spec.textClass
      }`}
    >
      <span className="inline-flex items-center gap-[3px]" aria-hidden="true">
        {Array.from({ length: spec.pips }).map((_, idx) => (
          <svg key={idx} viewBox="0 0 8 8" width="6" height="6" className="shrink-0">
            <polygon points="4,0.5 7.5,4 4,7.5 0.5,4" fill="currentColor" />
          </svg>
        ))}
      </span>
      {showLabel && <span>{spec.label}</span>}
    </span>
  );
}
