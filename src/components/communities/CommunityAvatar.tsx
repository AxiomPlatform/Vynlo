import { useEffect, useState } from 'react';
import type { CommunityCategoryId } from '../../lib/communityTypes';
import { getImageTransformStyle, type ImageTransform } from '../../lib/imageTransform';

const CATEGORY_SURFACES: Record<CommunityCategoryId, string> = {
  mathematics: 'bg-cobalt-600 text-white',
  science: 'bg-emerald-600 text-white',
  technology: 'bg-slate-800 text-white dark:bg-slate-700',
  programming: 'bg-indigo-600 text-white',
  languages: 'bg-sky-600 text-white',
  business: 'bg-amber-600 text-white',
  'arts-creativity': 'bg-rose-600 text-white',
  gaming: 'bg-violet-600 text-white',
  'general-discussion': 'bg-cobalt-700 text-white',
  other: 'bg-slate-600 text-white',
};

const BANNER_SURFACES: Record<CommunityCategoryId, string> = {
  mathematics: 'bg-slate-900 dark:bg-slate-950',
  science: 'bg-emerald-950',
  technology: 'bg-slate-900',
  programming: 'bg-indigo-950',
  languages: 'bg-sky-950',
  business: 'bg-stone-900',
  'arts-creativity': 'bg-rose-950',
  gaming: 'bg-violet-950',
  'general-discussion': 'bg-cobalt-950',
  other: 'bg-slate-800',
};

const SIZE_CLASSES = {
  xs: 'h-8 w-8 text-xs rounded-lg',
  sm: 'h-10 w-10 text-sm rounded-xl',
  md: 'h-12 w-12 text-base rounded-xl',
  lg: 'h-16 w-16 text-xl rounded-2xl',
  xl: 'h-20 w-20 text-2xl rounded-2xl',
} as const;

function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'C';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function CommunityAvatar({
  name,
  category,
  avatarUrl,
  avatarTransform,
  size = 'md',
  className = '',
}: {
  name: string;
  category: CommunityCategoryId;
  avatarUrl?: string;
  avatarTransform?: ImageTransform | null;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);

  const showImg = Boolean(avatarUrl && avatarUrl.startsWith('https://') && !failed);
  const surface = CATEGORY_SURFACES[category] ?? CATEGORY_SURFACES.other;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden font-display font-bold tracking-tight select-none ${SIZE_CLASSES[size]} ${showImg ? 'bg-slate-100 dark:bg-slate-800' : surface} ${className}`}
    >
      {showImg ? (
        <img
          src={avatarUrl}
          alt={`${name} icon`}
          onError={() => setFailed(true)}
          loading="lazy"
          referrerPolicy="no-referrer"
          style={getImageTransformStyle(avatarTransform)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{initialsFor(name)}</span>
      )}
    </span>
  );
}

export function CommunityBanner({
  name,
  category,
  bannerUrl,
  bannerTransform,
  heightClass = 'h-36 sm:h-44',
  className = '',
}: {
  name: string;
  category: CommunityCategoryId;
  bannerUrl?: string;
  bannerTransform?: ImageTransform | null;
  heightClass?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [bannerUrl]);

  const showImg = Boolean(bannerUrl && bannerUrl.startsWith('https://') && !failed);
  const surface = BANNER_SURFACES[category] ?? BANNER_SURFACES.other;

  return (
    <div className={`relative w-full overflow-hidden ${heightClass} ${surface} ${className}`}>
      {showImg ? (
        <img
          src={bannerUrl}
          alt={`${name} banner`}
          onError={() => setFailed(true)}
          loading="lazy"
          referrerPolicy="no-referrer"
          style={getImageTransformStyle(bannerTransform)}
          className="h-full w-full object-cover"
        />
      ) : (
        <svg
          aria-hidden="true"
          className="h-full w-full opacity-20"
          viewBox="0 0 1200 260"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <pattern id={`grid-${category}`} width="48" height="48" patternUnits="userSpaceOnUse">
              <path
                d="M 48 0 L 0 0 0 48"
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                className="text-white"
              />
            </pattern>
          </defs>
          <rect width="1200" height="260" fill={`url(#grid-${category})`} />
          <circle cx="960" cy="40" r="180" fill="none" stroke="white" strokeWidth="1.2" />
          <circle cx="220" cy="240" r="140" fill="none" stroke="white" strokeWidth="1.2" />
        </svg>
      )}
    </div>
  );
}
