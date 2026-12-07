import { Lock } from 'lucide-react';

/**
 * Blurred mystery overlay displayed to non-owner accounts for the
 * experimental owner-only Sketch theme, frame, font, and profile animation.
 */
export function LockedMysteryOverlay({ compact = false }: { compact?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 rounded-[inherit] bg-slate-100/65 backdrop-blur-[5px] dark:bg-slate-950/70"
    >
      <span
        className={`inline-flex items-center justify-center rounded-lg border border-slate-300/80 bg-white/90 text-slate-700 shadow-xs dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-200 ${
          compact ? 'h-7 w-7' : 'h-8 w-8'
        }`}
      >
        <Lock className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      </span>
      <span
        className={`font-mono font-semibold tracking-wider text-slate-800 dark:text-slate-100 ${
          compact ? 'text-[11px]' : 'text-xs'
        }`}
      >
        [???]
      </span>
    </div>
  );
}
