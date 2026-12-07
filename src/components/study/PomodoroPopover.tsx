import { Lock, Pause, Play, RotateCcw, SkipForward, Users, X } from 'lucide-react';
import { formatCountdown } from '../../lib/studyGroupApi';
import {
  POMODORO_PRESETS,
  type PomodoroControlMode,
  type PomodoroPhase,
  type PomodoroState,
} from '../../lib/studyGroupTypes';

type PomodoroPopoverProps = {
  pomodoro: PomodoroState;
  displaySeconds: number;
  canControl: boolean;
  isStaff: boolean;
  onControl: (
    action: 'start' | 'pause' | 'reset' | 'skip' | 'config',
    opts?: {
      phase?: PomodoroPhase;
      focusMin?: number;
      shortMin?: number;
      longMin?: number;
      controlMode?: PomodoroControlMode;
    },
  ) => void;
  onClose: () => void;
};

const PHASE_TABS: { id: PomodoroPhase; label: string }[] = [
  { id: 'focus', label: 'Focus' },
  { id: 'short_break', label: 'Short Break' },
  { id: 'long_break', label: 'Long Break' },
];

export function PomodoroPopover({
  pomodoro,
  displaySeconds,
  canControl,
  isStaff,
  onControl,
  onClose,
}: PomodoroPopoverProps) {
  const focusMin = Math.round(pomodoro.focusSeconds / 60);
  const shortMin = Math.round(pomodoro.shortBreakSeconds / 60);
  const focusedMinutesTotal = Math.round(pomodoro.totalFocusedSeconds / 60);

  return (
    <div
      role="dialog"
      aria-label="Shared Pomodoro timer"
      className="w-80 rounded-xl border border-slate-200 bg-white p-4 shadow-lg dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Shared Pomodoro
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Synced for everyone · {pomodoro.completedFocusCycles} cycles · {focusedMinutesTotal}m
            focused
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Pomodoro controls"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Phase switcher */}
      <div className="mb-3 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
        {PHASE_TABS.map((tab) => {
          const active = pomodoro.phase === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              disabled={!canControl}
              onClick={() => onControl('config', { phase: tab.id })}
              className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                active
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Big synced readout */}
      <div className="mb-3 flex flex-col items-center rounded-lg border border-slate-200/80 bg-slate-50 py-4 dark:border-slate-800 dark:bg-slate-950/60">
        <span className="font-mono text-4xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-white">
          {formatCountdown(displaySeconds)}
        </span>
        <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {pomodoro.running
            ? pomodoro.phase === 'focus'
              ? 'Focus session active'
              : 'Break in progress'
            : 'Paused'}
        </span>
      </div>

      {/* Primary controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!canControl}
          onClick={() => onControl(pomodoro.running ? 'pause' : 'start')}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-cobalt-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pomodoro.running ? (
            <>
              <Pause className="h-3.5 w-3.5" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" />
              <span>Start</span>
            </>
          )}
        </button>
        <button
          type="button"
          disabled={!canControl}
          onClick={() => onControl('reset')}
          title="Reset phase"
          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={!canControl}
          onClick={() => onControl('skip')}
          title="Skip to next phase"
          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <SkipForward className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Presets */}
      <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
        <p className="mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Interval preset
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {POMODORO_PRESETS.map((preset) => {
            const isSelected = focusMin === preset.focusMin && shortMin === preset.shortMin;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={!canControl}
                onClick={() =>
                  onControl('config', {
                    focusMin: preset.focusMin,
                    shortMin: preset.shortMin,
                    longMin: preset.longMin,
                  })
                }
                className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                  isSelected
                    ? 'border-cobalt-600 bg-cobalt-50 text-cobalt-700 dark:border-cobalt-500 dark:bg-cobalt-950/50 dark:text-cobalt-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {preset.focusMin}/{preset.shortMin}
              </button>
            );
          })}
        </div>
      </div>

      {/* Control mode footer */}
      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <span className="inline-flex items-center gap-1">
          {pomodoro.controlMode === 'host_only' ? (
            <>
              <Lock className="h-3 w-3" />
              <span>Host controls timer</span>
            </>
          ) : (
            <>
              <Users className="h-3 w-3" />
              <span>Anyone can control</span>
            </>
          )}
        </span>
        {isStaff && (
          <button
            type="button"
            onClick={() =>
              onControl('config', {
                controlMode: pomodoro.controlMode === 'host_only' ? 'everyone' : 'host_only',
              })
            }
            className="font-medium text-cobalt-600 hover:underline dark:text-cobalt-400"
          >
            Switch to {pomodoro.controlMode === 'host_only' ? 'everyone' : 'host only'}
          </button>
        )}
      </div>
    </div>
  );
}
