import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useThemeOptional } from '../contexts/ThemeContext';
import type { AppThemeId } from '../lib/appThemes';

type BarPhase = 'idle' | 'loading' | 'finishing';

let activeLoaders = 0;
let pulseSeq = 0;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function startTopLoader() {
  activeLoaders += 1;
  notifyListeners();
}

export function stopTopLoader() {
  activeLoaders = Math.max(0, activeLoaders - 1);
  notifyListeners();
}

export function pulseTopLoader() {
  pulseSeq += 1;
  notifyListeners();
}

function useExternalLoaderSignal() {
  const [state, setState] = useState(() => ({ count: activeLoaders, pulse: pulseSeq }));

  useEffect(() => {
    const onChange = () => setState({ count: activeLoaders, pulse: pulseSeq });
    listeners.add(onChange);
    onChange();
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  return state;
}

/**
 * Renders the theme-specific social-media progress line & leading-edge accent.
 * Shared by both the global viewport top bar and compact inline loaders.
 */
export function ThemeProgressLine({
  themeId,
  phase,
  runKey,
}: {
  themeId: AppThemeId;
  phase: 'loading' | 'finishing' | 'indeterminate';
  runKey: number;
}) {
  switch (themeId) {
    /* 1. OXFORD PAPER — Fountain-pen double-rule with gliding ink-nib diamond */
    case 'editorial':
      return (
        <div className="relative h-[5px] w-full overflow-hidden">
          <div
            key={runKey}
            data-phase={phase}
            className="vynlo-topbar-fill relative h-full w-full"
          >
            <div className="vynlo-bar-editorial h-[2.5px] w-full" />
            <div className="mt-[1px] h-[1px] w-full bg-[#9A3412]/55 dark:bg-[#FB923C]/55" />
            <span
              aria-hidden="true"
              className="absolute -right-[3px] top-0 h-[5px] w-[5px] rotate-45 bg-[#7C2D12] shadow-xs dark:bg-[#FDBA74]"
            />
          </div>
        </div>
      );

    /* 2. CONSERVATORY — Growing botanical vine with tiny sprouting leaf tip */
    case 'botanical':
      return (
        <div className="relative h-[6px] w-full overflow-hidden">
          <div
            key={runKey}
            data-phase={phase}
            className="vynlo-topbar-fill relative h-[3px] w-full"
          >
            <div className="vynlo-bar-botanical relative h-full w-full overflow-hidden rounded-r-full">
              <div className="vynlo-bar-botanical-dots h-full w-[calc(100%+32px)]" />
            </div>
            <svg
              viewBox="0 0 12 8"
              aria-hidden="true"
              className="absolute -right-1.5 -top-[1.5px] h-2 w-3 text-[#15803D] drop-shadow-xs dark:text-[#34D399]"
            >
              <path
                d="M1 4 C4 0.5, 8.5 0.5, 11 4 C8.5 7.5, 4 7.5, 1 4 Z"
                fill="currentColor"
              />
            </svg>
          </div>
        </div>
      );

    /* 3. DRAFTING GRID — Architectural ruler with millimeter tick marks & crosshair tip */
    case 'blueprint':
      return (
        <div className="relative h-[7px] w-full overflow-hidden">
          <div
            key={runKey}
            data-phase={phase}
            className="vynlo-topbar-fill relative h-full w-full"
          >
            <div className="vynlo-bar-blueprint h-[2.5px] w-full" />
            <div className="vynlo-bar-blueprint-ticks h-[4px] w-full" />
            <span
              aria-hidden="true"
              className="absolute -right-[2px] top-0 h-[6px] w-[3px] bg-[#0EA5E9] shadow-[0_0_8px_rgba(14,165,233,0.9)] dark:bg-[#BAE6FD]"
            />
          </div>
        </div>
      );

    /* 4. SKETCH — Hand-drawn wobbly ink scribble with highlighter wash & pencil nib */
    case 'sketch':
      return (
        <div className="relative h-[9px] w-full overflow-hidden">
          <div
            key={runKey}
            data-phase={phase}
            className="vynlo-topbar-fill relative h-full w-full"
          >
            {/* Soft yellow highlighter wash beneath ink */}
            <div className="absolute inset-x-0 top-[1px] h-[4px] bg-amber-300/65 dark:bg-amber-400/35" />
            {/* Repeating wobbly hand-drawn graphite stroke */}
            <svg
              aria-hidden="true"
              className="vynlo-bar-wave-slide absolute left-0 top-0 h-[8px] w-[calc(100%+48px)] text-stone-900 dark:text-stone-100"
              preserveAspectRatio="none"
            >
              <defs>
                <pattern
                  id="vynlo-sketch-line"
                  width="48"
                  height="8"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M0 3.2 Q 6 1.2, 12 3.6 T 24 2.8 T 36 4.1 T 48 3.2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                  />
                </pattern>
              </defs>
              <rect width="100%" height="8" fill="url(#vynlo-sketch-line)" />
            </svg>
            {/* Tiny pencil nib at leading edge */}
            <svg
              viewBox="0 0 12 10"
              aria-hidden="true"
              className="absolute -right-1 top-0 h-[9px] w-[11px] text-stone-900 dark:text-stone-100"
            >
              <polygon points="0,2 8,0.5 11.5,4.2 8,8 0,6.5" fill="currentColor" />
              <polygon points="8.2,2.5 11.5,4.2 8.2,6" fill="#F59E0B" />
            </svg>
          </div>
        </div>
      );

    /* 5. AURORA OBSERVATORY — Luminous polar emerald-to-violet ribbon with starlight head */
    case 'aurora':
      return (
        <div className="relative h-[4px] w-full overflow-hidden">
          <div
            key={runKey}
            data-phase={phase}
            className="vynlo-topbar-fill relative h-[3.5px] w-full"
          >
            <div className="vynlo-bar-aurora h-full w-full rounded-r-full" />
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-[1px] h-[5.5px] w-[10px] rounded-full bg-white shadow-[0_0_12px_#34D399,0_0_18px_#818CF8]"
            />
          </div>
        </div>
      );

    /* 6. KYOTO STUDIO — Vermilion ink stroke with drifting gold-leaf flecks & sakura seal tip */
    case 'terracotta':
      return (
        <div className="relative h-[5px] w-full overflow-hidden">
          <div
            key={runKey}
            data-phase={phase}
            className="vynlo-topbar-fill relative h-[3.5px] w-full"
          >
            <div className="vynlo-bar-terracotta relative h-full w-full overflow-hidden rounded-r-full">
              <div className="vynlo-bar-terracotta-gold h-full w-[calc(100%+32px)]" />
            </div>
            <span
              aria-hidden="true"
              className="absolute -right-[2px] -top-[0.5px] h-[4.5px] w-[4.5px] rounded-[1px] bg-[#DC2626] ring-1 ring-amber-200 dark:bg-[#FCA5A5]"
            />
          </div>
        </div>
      );

    /* 7. RETRO TERMINAL — Segmented amber-phosphor CRT LED blocks + blinking cursor */
    case 'synthwave':
      return (
        <div className="relative h-[5px] w-full overflow-hidden bg-amber-950/10 dark:bg-amber-400/10">
          <div
            key={runKey}
            data-phase={phase}
            className="vynlo-topbar-fill relative h-full w-full"
          >
            <div className="vynlo-bar-synthwave h-full w-full" />
            <span
              aria-hidden="true"
              className="vynlo-bar-cursor absolute right-0 top-0 h-full w-[7px] bg-amber-300 shadow-[0_0_10px_#FBBF24]"
            />
          </div>
        </div>
      );

    /* 8. MONOCHROME NOIR — High-contrast cinema film-strip with spotlight gleam */
    case 'noir':
      return (
        <div className="relative h-[4.5px] w-full overflow-hidden">
          <div
            key={runKey}
            data-phase={phase}
            className="vynlo-topbar-fill relative h-full w-full"
          >
            <div className="vynlo-bar-noir relative h-full w-full">
              <div className="vynlo-bar-noir-sprockets absolute inset-x-0 bottom-[1px] h-[1.25px] w-full" />
            </div>
            <span
              aria-hidden="true"
              className="absolute right-0 top-0 h-full w-[2px] bg-white dark:bg-neutral-950"
            />
          </div>
        </div>
      );

    /* 9. DEEP PELAGIC — Animated bioluminescent sine-wave ribbon & glowing sea-foam pearl */
    case 'oceanic':
      return (
        <div className="relative h-[8px] w-full overflow-hidden">
          <div
            key={runKey}
            data-phase={phase}
            className="vynlo-topbar-fill relative h-full w-full"
          >
            <svg
              aria-hidden="true"
              className="vynlo-bar-wave-slide absolute left-0 top-0 h-[8px] w-[calc(100%+48px)] text-[#0F766E] dark:text-[#2DD4BF]"
              preserveAspectRatio="none"
            >
              <defs>
                <pattern
                  id="vynlo-ocean-wave"
                  width="48"
                  height="8"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M0 4 C 8 0.5, 16 0.5, 24 4 C 32 7.5, 40 7.5, 48 4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                </pattern>
              </defs>
              <rect width="100%" height="8" fill="url(#vynlo-ocean-wave)" />
            </svg>
            <span
              aria-hidden="true"
              className="absolute -right-[2px] top-[1.5px] h-[5px] w-[5px] rounded-full bg-teal-200 shadow-[0_0_10px_#2DD4BF] dark:bg-white"
            />
          </div>
        </div>
      );

    /* 0. VYNLO CLASSIC — Sleek social-media cobalt shimmer line with comet tip */
    case 'default':
    default:
      return (
        <div className="relative h-[3px] w-full overflow-hidden">
          <div
            key={runKey}
            data-phase={phase}
            className="vynlo-topbar-fill relative h-full w-full"
          >
            <div className="vynlo-bar-default h-full w-full rounded-r-full" />
            <span
              aria-hidden="true"
              className="absolute right-0 top-0 h-full w-6 rounded-r-full bg-gradient-to-r from-transparent to-sky-200/95 shadow-[0_0_10px_rgba(56,189,248,0.85)]"
            />
          </div>
        </div>
      );
  }
}

/**
 * Global social-media-style top progress bar.
 * Automatically animates on route transitions, auth bootstrap, active loaders,
 * and theme switches (so users immediately enjoy each theme's unique style).
 */
export function TopProgressBar() {
  const location = useLocation();
  const { authReady } = useAuth();
  const themeCtx = useThemeOptional();
  const external = useExternalLoaderSignal();

  const activeTheme: AppThemeId =
    !themeCtx || themeCtx.isHomepage ? 'default' : themeCtx.appTheme;

  const isBusy = !authReady || external.count > 0;

  const [phase, setPhase] = useState<BarPhase>(isBusy ? 'loading' : 'idle');
  const [visible, setVisible] = useState<boolean>(isBusy);
  const [runKey, setRunKey] = useState<number>(1);

  const prevRouteRef = useRef(`${location.pathname}${location.search}`);
  const prevThemeRef = useRef<AppThemeId>(activeTheme);
  const prevPulseRef = useRef<number>(external.pulse);
  const finishTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  const triggerFinish = () => {
    clearTimers();
    setPhase('finishing');
    hideTimerRef.current = window.setTimeout(() => {
      setVisible(false);
      setPhase('idle');
    }, 340);
  };

  const triggerBriefSweep = (durationMs = 360) => {
    clearTimers();
    setRunKey((k) => k + 1);
    setVisible(true);
    setPhase('loading');
    finishTimerRef.current = window.setTimeout(() => {
      if (activeLoaders === 0) {
        triggerFinish();
      }
    }, durationMs);
  };

  // Drive from auth readiness + mounted <VynloLoader /> guards
  useEffect(() => {
    if (isBusy) {
      clearTimers();
      if (phase !== 'loading') {
        setRunKey((k) => k + 1);
      }
      setVisible(true);
      setPhase('loading');
    } else if (visible && phase === 'loading') {
      finishTimerRef.current = window.setTimeout(() => {
        triggerFinish();
      }, 140);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBusy]);

  // Brief social-media sweep on every route change
  useEffect(() => {
    const nextRoute = `${location.pathname}${location.search}`;
    if (nextRoute !== prevRouteRef.current) {
      prevRouteRef.current = nextRoute;
      if (!isBusy) {
        triggerBriefSweep(340);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  // Showcase the newly equipped theme's loading bar style immediately on theme switch
  useEffect(() => {
    if (activeTheme !== prevThemeRef.current) {
      prevThemeRef.current = activeTheme;
      if (!isBusy) {
        triggerBriefSweep(520);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTheme]);

  // Support imperative pulseTopLoader() calls
  useEffect(() => {
    if (external.pulse !== prevPulseRef.current) {
      prevPulseRef.current = external.pulse;
      if (!isBusy) {
        triggerBriefSweep(420);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [external.pulse]);

  useEffect(() => () => clearTimers(), []);

  if (!visible || phase === 'idle') return null;

  return (
    <div
      role="progressbar"
      aria-label="Page loading"
      aria-busy={phase === 'loading'}
      className={`pointer-events-none fixed inset-x-0 top-0 z-[100] transition-opacity duration-200 ${
        phase === 'finishing' ? 'opacity-0 delay-150' : 'opacity-100'
      }`}
    >
      <ThemeProgressLine themeId={activeTheme} phase={phase} runKey={runKey} />
    </div>
  );
}

/**
 * Lightweight drop-in replacement for the old full-screen monogram spinner.
 * Keeps the global social-media top progress bar active without a blocking splash card.
 */
export function VynloLoader({
  label = 'Loading...',
  compact = false,
}: {
  label?: string;
  compact?: boolean;
}) {
  const themeCtx = useThemeOptional();
  const activeTheme: AppThemeId =
    !themeCtx || themeCtx.isHomepage ? 'default' : themeCtx.appTheme;

  useEffect(() => {
    if (compact) return;
    startTopLoader();
    return () => {
      stopTopLoader();
    };
  }, [compact]);

  if (compact) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="w-full py-3"
      >
        <div className="mx-auto w-full max-w-xs overflow-hidden rounded-full bg-slate-200/60 dark:bg-slate-800/70">
          <ThemeProgressLine themeId={activeTheme} phase="indeterminate" runKey={1} />
        </div>
        {label && <span className="sr-only">{label}</span>}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen w-full"
    >
      <span className="sr-only">{label}</span>
    </div>
  );
}
