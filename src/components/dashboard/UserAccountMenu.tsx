import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronUp, LogOut, Pencil, Settings, Shield, User } from 'lucide-react';
import { checkModEligibility } from '../../lib/modApi';
import type { StudentProfile } from '../../lib/profileService';
import { StudentAvatar } from '../StudentAvatar';

const eligibilityCache = new Map<string, boolean>();

type UserAccountMenuProps = {
  profile: StudentProfile;
  onViewProfile: () => void;
  onEditProfile: () => void;
  onOpenSettings: () => void;
  onLogout: () => Promise<void>;
  placement?: 'top' | 'bottom';
  align?: 'left' | 'right';
  compact?: boolean;
};

export function UserAccountMenu({
  profile,
  onViewProfile,
  onEditProfile,
  onOpenSettings,
  onLogout,
  placement = 'bottom',
  align = 'right',
  compact = false,
}: UserAccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [isModEligible, setIsModEligible] = useState(
    () => eligibilityCache.get(profile.uid) ?? false,
  );
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cached = eligibilityCache.get(profile.uid);
    if (cached !== undefined) {
      setIsModEligible(cached);
      return;
    }
    let cancelled = false;
    checkModEligibility()
      .then((res) => {
        eligibilityCache.set(profile.uid, res.eligible);
        if (!cancelled) setIsModEligible(res.eligible);
      })
      .catch(() => {
        if (!cancelled) setIsModEligible(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile.uid]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleAction = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const handleLogoutClick = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
      setOpen(false);
    }
  };

  const menuPosition =
    placement === 'top'
      ? compact
        ? 'bottom-0 left-full ml-2 w-56'
        : 'bottom-full left-0 mb-2 w-full min-w-[220px]'
      : align === 'left'
        ? 'top-full left-0 mt-2 w-56'
        : 'top-full right-0 mt-2 w-56';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Account menu for @${profile.username}`}
        title={compact ? `@${profile.username}` : undefined}
        className={`flex items-center gap-2.5 rounded-xl transition-colors duration-150 ${
          compact
            ? 'p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800'
            : 'w-full justify-between border border-slate-200/80 bg-slate-50/70 px-2.5 py-2 text-left hover:border-slate-300 hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-slate-700 dark:hover:bg-slate-800/80'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <StudentAvatar
            uid={profile.uid}
            username={profile.username}
            color={profile.avatarColor}
            preset={profile.avatarPreset}
            imageUrl={profile.avatarUrl}
            imageTransform={profile.avatarTransform}
            frame={profile.avatarFrame}
            accentColor={profile.accentColor}
            size="sm"
          />
          {!compact && (
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                {profile.displayName.trim() || `@${profile.username}`}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {profile.displayName.trim() ? `@${profile.username}` : 'Student account'}
              </p>
            </div>
          )}
        </div>
        {!compact && (
          <ChevronUp
            className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 dark:text-slate-500 ${
              open ? '' : 'rotate-180'
            }`}
          />
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account menu"
          className={`absolute z-50 ${menuPosition} overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-[0_16px_36px_-14px_rgba(15,23,42,0.18)] dark:border-slate-800 dark:bg-slate-900 dark:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.65)]`}
        >
          <div className="border-b border-slate-100 px-3.5 py-2 dark:border-slate-800">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              @{profile.username}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Email kept private</p>
          </div>

          <div className="py-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => handleAction(onViewProfile)}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
            >
              <User className="h-4 w-4 text-slate-400 dark:text-slate-500" />
              View profile
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleAction(onEditProfile)}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
            >
              <Pencil className="h-4 w-4 text-slate-400 dark:text-slate-500" />
              Edit profile
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleAction(onOpenSettings)}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
            >
              <Settings className="h-4 w-4 text-slate-400 dark:text-slate-500" />
              Settings
            </button>
            {isModEligible && (
              <Link
                to="/mod"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-sm font-medium text-cobalt-700 transition-colors hover:bg-cobalt-50 dark:text-cobalt-300 dark:hover:bg-cobalt-950/50"
              >
                <Shield className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
                Moderator Console
              </Link>
            )}
          </div>

          <div className="border-t border-slate-100 pt-1 dark:border-slate-800">
            <button
              type="button"
              role="menuitem"
              disabled={loggingOut}
              onClick={() => void handleLogoutClick()}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-60 dark:text-rose-400 dark:hover:bg-rose-950/50"
            >
              <LogOut className="h-4 w-4 text-rose-600 dark:text-rose-400" />
              {loggingOut ? 'Logging out...' : 'Log out'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
