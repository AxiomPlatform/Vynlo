import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { BetaTag } from './BetaTag';
import { ThemeToggle } from './ThemeToggle';

type AuthLayoutProps = {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg';
};

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'md',
}: AuthLayoutProps) {
  const widthClass =
    maxWidth === 'lg'
      ? 'max-w-xl'
      : maxWidth === 'sm'
        ? 'max-w-sm'
        : 'max-w-[460px]';

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-[#0F172A] dark:bg-[#090D16] dark:text-slate-100">
      {/* Compact top bar */}
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur-sm dark:border-slate-800 dark:bg-[#0D1321]/90">
        <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-display text-[1.25rem] font-extrabold tracking-[-0.03em] text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0"
          >
            <span>
              vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
            </span>
            <BetaTag />
          </Link>

          <div className="flex items-center gap-3">
            <ThemeToggle variant="icon" />
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to home
            </Link>
          </div>
        </div>
      </header>

      {/* Main centered card */}
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-6 sm:py-16">
        <div className={`w-full ${widthClass}`}>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_16px_40px_-24px_rgba(15,23,42,0.14)] dark:border-slate-800 dark:bg-[#0D1321] dark:shadow-[0_18px_44px_-24px_rgba(0,0,0,0.7)] sm:p-8">
            <div className="mb-6">
              <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-slate-950 dark:text-slate-50">
                {title}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {subtitle}
              </p>
            </div>

            {children}
          </div>

          {footer && (
            <div className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
              {footer}
            </div>
          )}

          <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-slate-400 dark:text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            Student privacy first — we never ask for your school name, phone, or exact location.
          </p>
        </div>
      </main>
    </div>
  );
}
