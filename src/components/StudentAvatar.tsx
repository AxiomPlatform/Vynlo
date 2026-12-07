import { useEffect, useRef, useState } from 'react';
import { Atom, BookOpen, Code2, Compass, Gamepad2, Palette, Star } from 'lucide-react';
import { useThemeOptional } from '../contexts/ThemeContext';
import { getImageTransformStyle, type ImageTransform } from '../lib/imageTransform';
import {
  getProfileAccent,
  getRequiredThemeForFrame,
  type ProfileFrameId,
} from '../lib/profileCosmetics';
import { getSafeHttpsHref } from '../lib/richText';
import {
  AVATAR_COLORS,
  type AvatarColorId,
  type AvatarPresetId,
} from '../lib/validation';

type StudentAvatarProps = {
  username: string;
  /** Optional Firebase UID for exact public cosmetic lookup */
  uid?: string;
  color: AvatarColorId;
  preset: AvatarPresetId;
  imageUrl?: string;
  imageTransform?: ImageTransform | null;
  frame?: ProfileFrameId;
  /** Set true inside frame picker tiles so previews show their literal `frame` prop */
  disableAutoCosmetics?: boolean;
  accentColor?: AvatarColorId;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  className?: string;
};

const SIZE_CLASSES: Record<NonNullable<StudentAvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-20 w-20 text-2xl',
  '2xl': 'h-24 w-24 sm:h-28 sm:w-28 text-3xl',
};

const ICON_SIZES: Record<NonNullable<StudentAvatarProps['size']>, string> = {
  xs: 'h-3.5 w-3.5',
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
  xl: 'h-8 w-8',
  '2xl': 'h-10 w-10',
};

function getInitials(username: string): string {
  const clean = username.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (clean.length >= 2) return clean.slice(0, 2);
  if (clean.length === 1) return clean;
  return 'VN';
}

export function StudentAvatar({
  username,
  uid,
  color,
  preset,
  imageUrl,
  imageTransform,
  frame = 'none',
  disableAutoCosmetics = false,
  accentColor,
  size = 'md',
  className = '',
}: StudentAvatarProps) {
  const themeCtx = useThemeOptional();
  const syncedCosmetic =
    !disableAutoCosmetics && themeCtx
      ? themeCtx.resolveUserCosmetics(uid, username)
      : null;
  const fallbackFrameReq = !disableAutoCosmetics ? getRequiredThemeForFrame(frame) : null;
  const fallbackAllowed =
    !fallbackFrameReq ||
    !themeCtx ||
    themeCtx.themeVisibility[fallbackFrameReq] === 'public';
  const effectiveFrame: ProfileFrameId =
    syncedCosmetic?.avatarFrame ?? (fallbackAllowed ? frame : 'none');

  const palette = AVATAR_COLORS.find((c) => c.id === color) ?? AVATAR_COLORS[0];
  const accent = getProfileAccent(accentColor ?? color);
  const iconCls = ICON_SIZES[size];
  const safeSrc = getSafeHttpsHref(imageUrl);
  const [imgState, setImgState] = useState<'loading' | 'loaded' | 'error'>(
    safeSrc ? 'loading' : 'error',
  );
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!safeSrc) {
      setImgState('error');
      return;
    }
    const img = imgRef.current;
    if (img && img.complete) {
      setImgState(img.naturalWidth > 0 ? 'loaded' : 'error');
      return;
    }
    setImgState('loading');
  }, [safeSrc]);

  const renderGlyph = () => {
    switch (preset) {
      case 'compass':
        return <Compass className={iconCls} />;
      case 'book':
        return <BookOpen className={iconCls} />;
      case 'code':
        return <Code2 className={iconCls} />;
      case 'atom':
        return <Atom className={iconCls} />;
      case 'gamepad':
        return <Gamepad2 className={iconCls} />;
      case 'palette':
        return <Palette className={iconCls} />;
      case 'star':
        return <Star className={iconCls} />;
      case 'initials':
      default:
        return <span>{getInitials(username)}</span>;
    }
  };

  const frameRingClass =
    effectiveFrame === 'classic'
      ? `ring-[3px] ${accent.ringClass} ring-offset-2 ring-offset-white dark:ring-offset-[#0D1321]`
      : effectiveFrame === 'double'
        ? `ring-[3px] ${accent.ringClass} ring-offset-[4px] ring-offset-white dark:ring-offset-[#0D1321] shadow-[0_0_0_2px_rgba(148,163,184,0.35)]`
        : effectiveFrame === 'halo'
          ? `ring-4 ${accent.ringClass} ring-opacity-35 shadow-[0_0_0_6px_rgba(37,99,235,0.14)] dark:shadow-[0_0_0_6px_rgba(96,165,250,0.18)]`
          : effectiveFrame === 'dashed'
            ? `p-[3px] border-2 border-dashed ${accent.borderClass} bg-white dark:bg-[#0D1321]`
            : effectiveFrame === 'badge'
              ? `ring-[3px] ring-slate-900 dark:ring-slate-100 ring-offset-2 ring-offset-white dark:ring-offset-[#0D1321]`
              : '';

  const innerAvatar = (
    <span
      className={`relative z-[1] inline-flex h-full w-full items-center justify-center overflow-hidden rounded-full font-display font-semibold select-none ${palette.bg} ${palette.text}`}
    >
      {(!safeSrc || imgState !== 'loaded') && renderGlyph()}
      {safeSrc && imgState !== 'error' && (
        <img
          key={safeSrc}
          ref={imgRef}
          src={safeSrc}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setImgState('loaded')}
          onError={() => setImgState('error')}
          style={getImageTransformStyle(imageTransform)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
            imgState === 'loaded' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </span>
  );

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${SIZE_CLASSES[size]} ${frameRingClass} ${className}`}
    >
      {innerAvatar}

      {effectiveFrame === 'badge' && (
        <span
          className={`absolute right-0.5 bottom-0.5 z-10 h-3.5 w-3.5 rounded-full border-2 border-white dark:border-[#0D1321] ${accent.swatchClass}`}
        />
      )}

      {/* Animated Sketch Frame */}
      {effectiveFrame === 'sketch' && (
        <>
          <svg
            viewBox="0 0 120 120"
            className="vynlo-sketch-boil pointer-events-none absolute -inset-[14%] z-10 h-[128%] w-[128%] overflow-visible text-stone-900 dark:text-stone-100"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M61 10 C89 9, 111 30, 109 60 C107 90, 88 110, 58 109 C29 108, 10 86, 11 57 C12 28, 33 11, 63 11"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M56 13 C86 11, 107 34, 106 63 C105 89, 82 108, 55 106 C27 104, 13 82, 14 55 C15 30, 36 14, 60 13"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeDasharray="18 6 9 5"
              opacity="0.72"
            />
            <path
              d="M17 85 L22 90 M13 79 L18 84"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity="0.7"
            />
          </svg>
          {/* Orbiting cobalt ink spark */}
          <svg
            viewBox="0 0 120 120"
            className="vynlo-anim-spin-slow pointer-events-none absolute -inset-[16%] z-10 h-[132%] w-[132%] overflow-visible"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M60 4 L62 11 L69 13 L62 15 L60 22 L58 15 L51 13 L58 11 Z"
              fill="#2563EB"
              stroke="#1C1917"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        </>
      )}

      {/* Animated Aurora Halo Frame */}
      {effectiveFrame === 'aurora' && (
        <span
          aria-hidden="true"
          className="vynlo-anim-spin-fast pointer-events-none absolute -inset-[3px] z-0 rounded-full bg-[conic-gradient(from_0deg,#34D399,#22D3EE,#818CF8,#A78BFA,#34D399)] p-[3px] shadow-[0_0_12px_rgba(52,211,153,0.45)]"
        >
          <span className="block h-full w-full rounded-full bg-white dark:bg-[#0D1321]" />
        </span>
      )}

      {/* Animated Kyoto Kintsugi Gold Frame */}
      {effectiveFrame === 'kyoto' && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-[3px] z-0 rounded-full bg-[conic-gradient(from_40deg,#B91C1C,#F59E0B,#FDE68A,#991B1B,#B91C1C)] p-[2.5px] vynlo-anim-spin-rev"
          >
            <span className="block h-full w-full rounded-full bg-white dark:bg-[#1F1713]" />
          </span>
          <span
            aria-hidden="true"
            className="vynlo-anim-spin-slow pointer-events-none absolute -inset-[10%] z-10"
          >
            <span className="absolute left-1/2 top-0 h-2 w-2.5 -translate-x-1/2 rounded-[70%_30%_70%_30%] bg-rose-200 ring-1 ring-rose-700/40" />
          </span>
        </>
      )}

      {/* Animated Retro Terminal Radar Sweep Frame */}
      {effectiveFrame === 'terminal' && (
        <svg
          viewBox="0 0 120 120"
          className="vynlo-anim-spin-fast pointer-events-none absolute -inset-[12%] z-10 h-[124%] w-[124%]"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="60"
            cy="60"
            r="54"
            stroke="#F59E0B"
            strokeWidth="2"
            strokeDasharray="6 6"
            opacity="0.55"
          />
          <path
            d="M60 6 A54 54 0 0 1 114 60"
            stroke="#FBBF24"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <circle cx="114" cy="60" r="3.5" fill="#FEF3C7" />
        </svg>
      )}

      {/* Animated Monochrome Noir Gallery Chrome Frame */}
      {effectiveFrame === 'noir' && (
        <span
          aria-hidden="true"
          className="vynlo-anim-spin-slow pointer-events-none absolute -inset-[3px] z-0 rounded-full bg-[conic-gradient(from_0deg,#171717,#FFFFFF,#525252,#E5E5E5,#171717)] p-[2.5px]"
        >
          <span className="block h-full w-full rounded-full bg-white dark:bg-[#111111]" />
        </span>
      )}

      {/* Animated Oceanic Tidal Ripple Frame */}
      {effectiveFrame === 'oceanic' && (
        <>
          <span
            aria-hidden="true"
            className="vynlo-anim-ripple pointer-events-none absolute -inset-[2px] z-0 rounded-full border-2 border-teal-400/80"
          />
          <span
            aria-hidden="true"
            className="vynlo-anim-ripple-delay pointer-events-none absolute -inset-[2px] z-0 rounded-full border-2 border-cyan-300/70"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-[2px] z-0 rounded-full ring-2 ring-teal-500/80 dark:ring-teal-300/80"
          />
        </>
      )}
    </span>
  );
}
