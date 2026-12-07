import { Bell, BellOff, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { AMBIENT_CHANNELS, type AmbientChannelId } from '../../lib/ambientAudio';

type AmbientMixerPopoverProps = {
  volumes: Record<AmbientChannelId, number>;
  muted: boolean;
  chimeEnabled: boolean;
  onVolumeChange: (id: AmbientChannelId, volume: number) => void;
  onToggleMute: () => void;
  onToggleChime: () => void;
  onResetAll: () => void;
  onClose: () => void;
};

export function AmbientMixerPopover({
  volumes,
  muted,
  chimeEnabled,
  onVolumeChange,
  onToggleMute,
  onToggleChime,
  onResetAll,
  onClose,
}: AmbientMixerPopoverProps) {
  const hasActive = Object.values(volumes).some((v) => v > 0.01);

  return (
    <div
      role="dialog"
      aria-label="Ambient focus sounds"
      className="w-72 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Focus Sounds
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Local audio · only you hear this
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? 'Unmute sounds' : 'Mute sounds'}
            className={`rounded-lg p-1.5 text-xs transition-colors ${
              muted
                ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close focus sounds"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {AMBIENT_CHANNELS.map((ch) => {
          const val = Math.round((volumes[ch.id] ?? 0) * 100);
          return (
            <div key={ch.id} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <label
                  htmlFor={`ambient-${ch.id}`}
                  className="text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  {ch.label}
                </label>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {val}%
                </span>
              </div>
              <input
                id={`ambient-${ch.id}`}
                type="range"
                min={0}
                max={100}
                step={2}
                value={val}
                onChange={(e) => onVolumeChange(ch.id, Number(e.target.value) / 100)}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-cobalt-600 dark:bg-slate-800"
              />
            </div>
          );
        })}
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
        <button
          type="button"
          onClick={onToggleChime}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
            chimeEnabled
              ? 'text-cobalt-700 hover:bg-cobalt-50 dark:text-cobalt-300 dark:hover:bg-cobalt-950/40'
              : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          }`}
        >
          {chimeEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          <span>Timer chime {chimeEnabled ? 'on' : 'off'}</span>
        </button>

        {hasActive && (
          <button
            type="button"
            onClick={onResetAll}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Silence</span>
          </button>
        )}
      </div>
    </div>
  );
}
