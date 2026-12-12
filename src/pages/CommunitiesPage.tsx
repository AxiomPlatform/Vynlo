import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, X } from 'lucide-react';
import { CommunitiesDirectoryView } from '../components/communities/CommunitiesDirectoryView';
import { CommunitySwitcherDropdown } from '../components/communities/JoinedCommunitiesDropdown';
import { NotificationBellButton } from '../components/notifications/NotificationBellButton';
import { BetaTag } from '../components/BetaTag';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../contexts/AuthContext';

export function CommunitiesPage() {
  const { profile } = useAuth();
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  if (!profile) return null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-[#0D1321]/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/app"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Dashboard</span>
            </Link>
            <span aria-hidden="true" className="h-4 w-px bg-slate-200 dark:bg-slate-800" />
            <Link
              to="/"
              className="hidden items-center gap-1.5 font-display text-lg font-extrabold tracking-[-0.03em] text-slate-950 sm:inline-flex dark:text-slate-50"
            >
              <span>
                vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
              </span>
              <BetaTag size="xs" />
            </Link>
            <CommunitySwitcherDropdown />
          </div>
          <div className="flex items-center gap-1.5">
            <NotificationBellButton />
            <ThemeToggle variant="icon" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {toast && (
          <div
            role="status"
            className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              {toast}
            </span>
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <CommunitiesDirectoryView profile={profile} onToast={setToast} />
      </main>
    </div>
  );
}
