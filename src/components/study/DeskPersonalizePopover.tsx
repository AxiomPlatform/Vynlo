import { Check, EyeOff, LayoutPanelLeft, NotebookPen, SlidersHorizontal, Type, X } from 'lucide-react';

export type DeskSurfaceId = 'dots' | 'clean' | 'paper' | 'grid';
export type SidebarSizeId = 'cozy' | 'spacious';
export type CardFontId = 'sans' | 'serif';

export type StudyDeskPrefs = {
  surface: DeskSurfaceId;
  sidebarSize: SidebarSizeId;
  cardFont: CardFontId;
  showScratchpad: boolean;
  focusMode: boolean;
};

const STORAGE_KEY = 'vynlo-study-desk-prefs';

export const DEFAULT_DESK_PREFS: StudyDeskPrefs = {
  surface: 'dots',
  sidebarSize: 'cozy',
  cardFont: 'sans',
  showScratchpad: false,
  focusMode: false,
};

export function loadStudyDeskPrefs(): StudyDeskPrefs {
  if (typeof window === 'undefined') return DEFAULT_DESK_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_DESK_PREFS;
    const parsed = JSON.parse(raw) as Partial<StudyDeskPrefs>;
    return {
      surface:
        parsed.surface === 'clean' ||
        parsed.surface === 'dots' ||
        parsed.surface === 'paper' ||
        parsed.surface === 'grid'
          ? parsed.surface
          : DEFAULT_DESK_PREFS.surface,
      sidebarSize:
        parsed.sidebarSize === 'spacious' || parsed.sidebarSize === 'cozy'
          ? parsed.sidebarSize
          : DEFAULT_DESK_PREFS.sidebarSize,
      cardFont:
        parsed.cardFont === 'serif' || parsed.cardFont === 'sans'
          ? parsed.cardFont
          : DEFAULT_DESK_PREFS.cardFont,
      showScratchpad: Boolean(parsed.showScratchpad),
      focusMode: Boolean(parsed.focusMode),
    };
  } catch {
    return DEFAULT_DESK_PREFS;
  }
}

export function saveStudyDeskPrefs(prefs: StudyDeskPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

const SURFACE_OPTIONS: {
  id: DeskSurfaceId;
  label: string;
  previewClass: string;
}[] = [
  { id: 'dots', label: 'Dot Notebook', previewClass: 'vynlo-desk-dots' },
  { id: 'paper', label: 'Warm Paper', previewClass: 'vynlo-desk-paper' },
  { id: 'grid', label: 'Graph Sheet', previewClass: 'vynlo-desk-grid' },
  { id: 'clean', label: 'Clean Slate', previewClass: 'vynlo-desk-clean' },
];

export function DeskPersonalizePopover({
  prefs,
  onChange,
  onClose,
}: {
  prefs: StudyDeskPrefs;
  onChange: (patch: Partial<StudyDeskPrefs>) => void;
  onClose: () => void;
}) {
  return (
    <div className="w-[292px] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-[#0D1321]">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
          <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-white">
            Personalize your desk
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close desk settings"
          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
        Only changes how your view looks — everyone else keeps their own setup.
      </p>

      {/* Desk surface */}
      <div className="mt-3.5">
        <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          Desk surface
        </span>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {SURFACE_OPTIONS.map((opt) => {
            const active = prefs.surface === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ surface: opt.id })}
                className={`group flex items-center gap-2 rounded-xl border p-2 text-left transition-colors ${
                  active
                    ? 'border-cobalt-600 bg-cobalt-50/60 dark:border-cobalt-400 dark:bg-cobalt-950/40'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                }`}
              >
                <span
                  className={`relative h-7 w-7 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 ${opt.previewClass}`}
                >
                  {active && (
                    <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-cobalt-600/15 text-cobalt-700 dark:text-cobalt-300">
                      <Check className="h-3.5 w-3.5" strokeWidth={2.6} />
                    </span>
                  )}
                </span>
                <span className="truncate text-[11px] font-medium text-slate-800 dark:text-slate-100">
                  {opt.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Reading font for flashcards */}
      <div className="mt-4">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          <Type className="h-3 w-3 text-slate-400" />
          Flashcard typography
        </span>
        <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
          {(
            [
              { id: 'sans', label: 'Modern Sans' },
              { id: 'serif', label: 'Study Serif' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onChange({ cardFont: f.id })}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                prefs.cardFont === f.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sidebar width (desktop) */}
      <div className="mt-4 hidden md:block">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          <LayoutPanelLeft className="h-3 w-3 text-slate-400" />
          Chat panel width
        </span>
        <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
          {(
            [
              { id: 'cozy', label: 'Balanced' },
              { id: 'spacious', label: 'Spacious' },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onChange({ sidebarSize: s.id })}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                prefs.sidebarSize === s.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Personal toggles */}
      <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
        <button
          type="button"
          onClick={() => onChange({ showScratchpad: !prefs.showScratchpad })}
          aria-pressed={prefs.showScratchpad}
          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70"
        >
          <span className="inline-flex items-center gap-2">
            <NotebookPen className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
            <span>Private scratchpad</span>
          </span>
          <span
            className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
              prefs.showScratchpad ? 'bg-cobalt-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`h-3 w-3 rounded-full bg-white transition-transform ${
                prefs.showScratchpad ? 'translate-x-3' : 'translate-x-0'
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onChange({ focusMode: !prefs.focusMode })}
          aria-pressed={prefs.focusMode}
          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70"
        >
          <span className="inline-flex items-center gap-2">
            <EyeOff className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
            <span>Quiet focus mode</span>
          </span>
          <span
            className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
              prefs.focusMode ? 'bg-cobalt-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`h-3 w-3 rounded-full bg-white transition-transform ${
                prefs.focusMode ? 'translate-x-3' : 'translate-x-0'
              }`}
            />
          </span>
        </button>
      </div>
    </div>
  );
}
