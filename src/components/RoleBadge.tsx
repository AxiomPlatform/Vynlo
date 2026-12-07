import { useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Code2,
  Compass,
  Crown,
  Flame,
  Gem,
  Heart,
  Megaphone,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { CommunityRole } from '../lib/communityTypes';
import { fetchPublicPlatformRoles, getCachedPlatformRole } from '../lib/modApi';
import type { ModeratorRole } from '../lib/modPermissions';

export type CustomRoleBadgeInfo = {
  id?: string;
  name: string;
  color?: string;
  icon?: string;
  description?: string;
};

const CUSTOM_ROLE_ICON_MAP: Record<string, LucideIcon> = {
  award: Award,
  star: Star,
  sparkles: Sparkles,
  shield: Shield,
  crown: Crown,
  zap: Zap,
  flame: Flame,
  gem: Gem,
  book: BookOpen,
  code: Code2,
  heart: Heart,
  megaphone: Megaphone,
  wrench: Wrench,
  compass: Compass,
};

const CUSTOM_ROLE_COLOR_MAP: Record<string, string> = {
  cobalt: 'text-cobalt-600 hover:text-cobalt-700 dark:text-cobalt-400 dark:hover:text-cobalt-300',
  violet: 'text-violet-600 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300',
  emerald: 'text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300',
  amber: 'text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300',
  rose: 'text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300',
  cyan: 'text-cyan-600 hover:text-cyan-700 dark:text-cyan-400 dark:hover:text-cyan-300',
  orange: 'text-orange-600 hover:text-orange-700 dark:text-orange-400 dark:hover:text-orange-300',
  slate: 'text-slate-600 hover:text-slate-800 dark:text-slate-300 dark:hover:text-slate-100',
};

export function getCustomRoleIcon(iconId?: string): LucideIcon {
  if (!iconId) return Award;
  return CUSTOM_ROLE_ICON_MAP[iconId] ?? Award;
}

export function getCustomRoleColorClass(colorId?: string): string {
  if (!colorId) return CUSTOM_ROLE_COLOR_MAP.violet;
  return CUSTOM_ROLE_COLOR_MAP[colorId] ?? CUSTOM_ROLE_COLOR_MAP.violet;
}

/**
 * Lightweight shared hook to resolve a user's official Vynlo platform role
 * from the cached /api/legal/platform-roles endpoint.
 */
export function usePlatformRole(uid?: string | null, explicit?: ModeratorRole | null): ModeratorRole | null {
  const [resolved, setResolved] = useState<ModeratorRole | null>(
    () => explicit ?? getCachedPlatformRole(uid),
  );

  useEffect(() => {
    if (explicit !== undefined) {
      setResolved(explicit);
      return;
    }
    if (!uid) {
      setResolved(null);
      return;
    }
    const cached = getCachedPlatformRole(uid);
    if (cached !== null) {
      setResolved(cached);
    }
    let cancelled = false;
    void fetchPublicPlatformRoles().then((map) => {
      if (!cancelled) {
        setResolved(map[uid] ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [uid, explicit]);

  return explicit !== undefined ? explicit : resolved;
}

type BadgeIconComponent = React.ComponentType<{
  className?: string;
  strokeWidth?: number;
}>;

/**
 * Crisp crossed hammer-and-wrench icon matching Lucide's 24x24 stroke geometry.
 */
function HammerWrenchIcon({
  className = 'h-3.5 w-3.5',
  strokeWidth = 2.2,
}: {
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* Hammer: top-left head to bottom-right handle */}
      <path d="M14.5 14.5 L20 20" />
      <path d="M9.5 9.5 L6.5 6.5" />
      <path d="M4.2 8.8 L8.8 4.2 C9.6 3.4 10.9 3.4 11.7 4.2 L12.5 5 L9.8 7.7 L7.7 9.8 L5 12.5 L4.2 11.7 C3.4 10.9 3.4 9.6 4.2 8.8 Z" />
      {/* Wrench: top-right open jaw to bottom-left handle */}
      <path d="M14.7 6.3 a4.2 4.2 0 0 1 5.4 5.4 L18 9.6 L15.9 10.1 L15.4 12.2 L17.5 14.3 a4.2 4.2 0 0 1 -5.4 -5.4" />
      <path d="M12.2 11.8 L4.6 19.4 a1.6 1.6 0 0 0 2.3 2.3 L14.5 14.1" />
    </svg>
  );
}

type SingleBadgeDef = {
  key: string;
  Icon: BadgeIconComponent;
  label: string;
  subtitle: string;
  colorClass: string;
  description?: string;
};

function SingleRoleIcon({
  badge,
  size,
  className = '',
}: {
  badge: SingleBadgeDef;
  size: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const iconSize =
    size === 'xs' ? 'h-3 w-3' : size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  const btnPad = size === 'xs' ? 'p-0.5' : size === 'md' ? 'p-1' : 'p-0.5';
  const IconComp = badge.Icon;

  return (
    <span ref={containerRef} className={`relative inline-flex items-center align-middle ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-label={badge.label}
        aria-expanded={open}
        title={`${badge.label} — click for details`}
        className={`inline-flex cursor-pointer items-center justify-center rounded-md transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt-500 ${btnPad} ${badge.colorClass}`}
      >
        <IconComp className={iconSize} strokeWidth={2.2} />
      </button>

      {open && (
        <span
          role="tooltip"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className="absolute bottom-full left-1/2 z-50 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-left shadow-lg dark:bg-slate-950"
        >
          <span className="flex items-center gap-1.5 text-[11px] font-semibold leading-tight text-white">
            <IconComp className="h-3 w-3 shrink-0 opacity-90" />
            {badge.label}
          </span>
          <span className="mt-0.5 block text-[10px] leading-tight text-slate-300">
            {badge.description || badge.subtitle}
          </span>
          <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900 dark:border-t-slate-950" />
        </span>
      )}
    </span>
  );
}

/**
 * Icon-only interactive role badge.
 * - Platform staff icons (`owner`, `senior_moderator`, `moderator`, `junior_moderator`) appear across the entire app.
 * - Community roles & custom community roles ONLY appear when `inCommunity` is true.
 * - Clicking an icon opens a compact tooltip displaying the exact role name.
 */
export function RoleBadge({
  uid,
  platformRole,
  communityRole,
  customRole,
  inCommunity = false,
  size = 'sm',
  className = '',
}: {
  uid?: string | null;
  platformRole?: ModeratorRole | null;
  communityRole?: CommunityRole | null;
  customRole?: CustomRoleBadgeInfo | null;
  inCommunity?: boolean;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const effectivePlatform = usePlatformRole(uid, platformRole);

  const badges: SingleBadgeDef[] = [];

  if (effectivePlatform) {
    if (effectivePlatform === 'owner') {
      badges.push({
        key: 'plat-owner',
        Icon: Crown,
        label: 'Platform Owner',
        subtitle: 'Official Vynlo Staff',
        colorClass: 'text-amber-500 hover:text-amber-600 dark:text-amber-400 dark:hover:text-amber-300',
      });
    } else if (effectivePlatform === 'senior_moderator') {
      badges.push({
        key: 'plat-smod',
        Icon: HammerWrenchIcon,
        label: 'Senior Moderator',
        subtitle: 'Official Vynlo Staff',
        colorClass: 'text-cobalt-600 hover:text-cobalt-700 dark:text-cobalt-400 dark:hover:text-cobalt-300',
      });
    } else if (effectivePlatform === 'moderator') {
      badges.push({
        key: 'plat-mod',
        Icon: HammerWrenchIcon,
        label: 'Platform Moderator',
        subtitle: 'Official Vynlo Staff',
        colorClass: 'text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300',
      });
    } else if (effectivePlatform === 'junior_moderator') {
      badges.push({
        key: 'plat-jmod',
        Icon: HammerWrenchIcon,
        label: 'Junior Moderator',
        subtitle: 'Official Vynlo Staff',
        colorClass: 'text-sky-600 hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300',
      });
    }
  }

  // Community roles are strictly hidden outside a community
  if (inCommunity) {
    if (communityRole === 'owner') {
      badges.push({
        key: 'comm-owner',
        Icon: Crown,
        label: 'Community Owner',
        subtitle: 'Community Role',
        colorClass: 'text-amber-600 hover:text-amber-700 dark:text-amber-300 dark:hover:text-amber-200',
      });
    } else if (communityRole === 'admin') {
      badges.push({
        key: 'comm-admin',
        Icon: ShieldCheck,
        label: 'Community Admin',
        subtitle: 'Community Role',
        colorClass: 'text-cyan-600 hover:text-cyan-700 dark:text-cyan-400 dark:hover:text-cyan-300',
      });
    } else if (communityRole === 'moderator') {
      badges.push({
        key: 'comm-mod',
        Icon: HammerWrenchIcon,
        label: 'Community Moderator',
        subtitle: 'Community Role',
        colorClass: 'text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300',
      });
    }

    if (customRole && customRole.name.trim()) {
      badges.push({
        key: `comm-custom-${customRole.id ?? customRole.name}`,
        Icon: getCustomRoleIcon(customRole.icon),
        label: customRole.name.trim(),
        subtitle: 'Custom Community Role',
        description: customRole.description?.trim() || undefined,
        colorClass: getCustomRoleColorClass(customRole.color),
      });
    }
  }

  if (badges.length === 0) return null;

  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`}>
      {badges.map((b) => (
        <SingleRoleIcon key={b.key} badge={b} size={size} />
      ))}
    </span>
  );
}
