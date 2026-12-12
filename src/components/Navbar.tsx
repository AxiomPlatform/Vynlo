import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { BetaTag } from './BetaTag';
import { ThemeToggle } from './ThemeToggle';

const NAV_LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'Discover', href: '#how-it-works' },
  { label: 'Communities', href: '#communities' },
  { label: 'Study Groups', href: '#study-groups' },
  { label: 'Events', href: '#events' },
];

export function Navbar() {
  const { user, emailVerified, isOnboardingComplete } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  const dashboardHref = !emailVerified
    ? '/verify-email'
    : isOnboardingComplete
      ? '/app'
      : '/onboarding';

  const handleLogin = () => {
    setMobileOpen(false);
    navigate('/login');
  };

  const handleSignup = () => {
    setMobileOpen(false);
    navigate('/signup');
  };

  return (
    <header
      className={`sticky top-0 z-40 transition-colors duration-200 ${
        scrolled
          ? 'border-b border-slate-200/90 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#0D1321]/95'
          : 'border-b border-transparent bg-[#F8FAFC]/90 backdrop-blur-sm dark:bg-[#090D16]/90'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Brand wordmark */}
        <a
          href="#home"
          className="inline-flex items-center gap-2 font-display text-[1.25rem] font-extrabold tracking-[-0.03em] text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0"
        >
          <span>
            vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
          </span>
          <BetaTag />
        </a>

        {/* Primary navigation */}
        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="border-b-2 border-transparent py-1 text-sm font-medium text-slate-600 transition-colors duration-150 hover:border-cobalt-600/40 hover:text-slate-950 dark:text-slate-400 dark:hover:border-cobalt-400/50 dark:hover:text-slate-50 whitespace-nowrap shrink-0"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Auth actions + Theme toggle */}
        <div className="hidden items-center gap-3 md:flex shrink-0">
          <ThemeToggle variant="icon" />
          {user ? (
            <Link
              to={dashboardHref}
              className="rounded-lg bg-cobalt-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-all duration-150 hover:bg-cobalt-700 active:translate-y-px whitespace-nowrap shrink-0"
            >
              {isOnboardingComplete ? 'Open dashboard' : 'Continue setup'}
            </Link>
          ) : (
            <>
              <button
                type="button"
                onClick={handleLogin}
                className="px-2.5 py-2 text-sm font-medium text-slate-700 transition-colors duration-150 hover:text-slate-950 dark:text-slate-300 dark:hover:text-slate-50 whitespace-nowrap shrink-0"
              >
                Log in
              </button>
              <button
                type="button"
                onClick={handleSignup}
                className="rounded-lg bg-cobalt-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-all duration-150 hover:bg-cobalt-700 active:translate-y-px whitespace-nowrap shrink-0"
              >
                Sign up
              </button>
            </>
          )}
        </div>

        {/* Mobile theme toggle + menu trigger */}
        <div className="flex items-center gap-1.5 md:hidden">
          <ThemeToggle variant="icon" />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile slide-down drawer */}
      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="border-t border-slate-200 bg-white px-4 pt-3 pb-5 shadow-sm dark:border-slate-800 dark:bg-[#0D1321] md:hidden"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col space-y-1">
            {NAV_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center rounded-lg px-3 text-base font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            {user ? (
              <Link
                to={dashboardHref}
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-cobalt-600 px-4 text-sm font-medium text-white transition-colors hover:bg-cobalt-700"
              >
                {isOnboardingComplete ? 'Open dashboard' : 'Continue setup'}
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleLogin}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={handleSignup}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-cobalt-600 px-4 text-sm font-medium text-white transition-colors hover:bg-cobalt-700"
                >
                  Sign up
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
