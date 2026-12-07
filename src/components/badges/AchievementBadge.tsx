import { useId } from 'react';
import {
  CATEGORY_PALETTES,
  RARITY_SPECS,
  type BadgeArtworkId,
  type BadgeCategory,
  type BadgeRarity,
  type BadgeSilhouette,
  type BadgeState,
} from '../../lib/badgeCatalog';
import { BadgeArtwork } from './BadgeArtwork';

export type BadgeSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'showcase';

const SIZE_PX: Record<BadgeSize, number> = {
  xs: 24,
  sm: 32,
  md: 48,
  lg: 68,
  xl: 96,
  showcase: 148,
};

/** Generate a 12-facet fluted sovereign medallion path centered at (60, 60). */
function buildMedallionPath(rOuter: number, rInner: number, lobes = 12): string {
  const pts: string[] = [];
  const total = lobes * 2;
  for (let i = 0; i < total; i++) {
    const angle = (i * Math.PI) / lobes - Math.PI / 2;
    const r = i % 2 === 0 ? rOuter : rInner;
    const x = 60 + r * Math.cos(angle);
    const y = 60 + r * Math.sin(angle);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `${pts.join(' ')} Z`;
}

/** Generate a regular polygon with slightly chamfered vertices. */
function buildPolygonPath(sides: number, radius: number, rotationDeg = 0): string {
  const pts: string[] = [];
  const rot = (rotationDeg * Math.PI) / 180;
  for (let i = 0; i < sides; i++) {
    const angle = (i * 2 * Math.PI) / sides - Math.PI / 2 + rot;
    const x = 60 + radius * Math.cos(angle);
    const y = 60 + radius * Math.sin(angle);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `${pts.join(' ')} Z`;
}

const SILHOUETTE_PATHS: Record<
  BadgeSilhouette,
  { outer: string; mid: string; inner: string }
> = {
  // Common: Classic circular single-bevel seal
  disc: {
    outer: 'M60,8 A52,52 0 1,1 59.99,8 Z',
    mid: 'M60,13.5 A46.5,46.5 0 1,1 59.99,13.5 Z',
    inner: 'M60,17 A43,43 0 1,1 59.99,17 Z',
  },
  // Uncommon: Chamfered shield-cut octagon
  octagon: {
    outer: buildPolygonPath(8, 53.5, 22.5),
    mid: buildPolygonPath(8, 47.5, 22.5),
    inner: buildPolygonPath(8, 43.5, 22.5),
  },
  // Rare: Precision upright hexagonal crest
  hexagon: {
    outer: buildPolygonPath(6, 54.5, 0),
    mid: buildPolygonPath(6, 48, 0),
    inner: buildPolygonPath(6, 43.2, 0),
  },
  // Epic: Architectural kite shield with notched shoulders
  shield: {
    outer:
      'M60,7 L96,17 L105,29 L101,67 C99,85 83,100 60,113 C37,100 21,85 19,67 L15,29 L24,17 Z',
    mid:
      'M60,13 L91,22 L98.5,32 L95,66 C93,81.5 79.5,94.5 60,106 C40.5,94.5 27,81.5 25,66 L21.5,32 L29,22 Z',
    inner:
      'M60,17 L87.5,25 L94,34 L91,65 C89.2,78.5 77,90.5 60,100.8 C43,90.5 30.8,78.5 29,65 L26,34 L32.5,25 Z',
  },
  // Legendary: 12-facet fluted sovereign medallion
  medallion: {
    outer: buildMedallionPath(56, 49.5, 12),
    mid: 'M60,14 A46,46 0 1,1 59.99,14 Z',
    inner: 'M60,18.5 A41.5,41.5 0 1,1 59.99,18.5 Z',
  },
};

export type AchievementBadgeProps = {
  id: BadgeArtworkId;
  category: BadgeCategory;
  rarity: BadgeRarity;
  state?: BadgeState;
  /** Progress ratio from 0 to 1, rendered as a crisp outer arc when state === 'in_progress' */
  progress?: number;
  size?: BadgeSize;
  /** Optional explicit pixel size override */
  px?: number;
  /** Plays the subtle unlock entrance + enamel sheen once */
  animateUnlock?: boolean;
  /** Optional accessible label; defaults to decorative aria-hidden when omitted */
  label?: string;
  className?: string;
};

/**
 * Reusable collectible enamel emblem component.
 * Combines rarity-specific metallic silhouette + category enamel field +
 * original decoupled central vector illustration.
 */
export function AchievementBadge({
  id,
  category,
  rarity,
  state = 'unlocked',
  progress = 0,
  size = 'lg',
  px,
  animateUnlock = false,
  label,
  className = '',
}: AchievementBadgeProps) {
  const uid = useId().replace(/:/g, '');
  const dimension = px ?? SIZE_PX[size];
  const compact = dimension <= 38;
  const palette = CATEGORY_PALETTES[category];
  const spec = RARITY_SPECS[rarity];
  const geom = SILHOUETTE_PATHS[spec.silhouette];

  const isLocked = state === 'locked';
  const isInProgress = state === 'in_progress';
  const isUnlocked = state === 'unlocked';

  // Unique SVG gradient & clip IDs
  const rimGradId = `rim-${uid}`;
  const fieldGradId = `fld-${uid}`;
  const clipInnerId = `clp-${uid}`;
  const sheenClipId = `shn-${uid}`;

  // Metallic rim tones shift to muted pewter when locked
  const rimLight = isLocked ? '#94A3B8' : isInProgress ? '#CBD5E1' : spec.rimLight;
  const rimMid = isLocked ? '#64748B' : isInProgress ? '#94A3B8' : spec.rimMid;
  const rimDark = isLocked ? '#334155' : isInProgress ? '#475569' : spec.rimDark;
  const groove = isLocked ? '#1E293B' : spec.groove;

  // Enamel field tones
  const fieldLight = isLocked ? '#334155' : isInProgress ? '#26354D' : palette.fieldLight;
  const fieldMid = isLocked ? '#253145' : isInProgress ? '#1D293E' : palette.fieldMid;
  const fieldDark = isLocked ? '#182131' : isInProgress ? '#131C2C' : palette.fieldDark;

  // Subtle vertical offset inside kite shield so artwork sits at optical center
  const artTransform =
    spec.silhouette === 'shield' ? 'translate(0, -1.5) scale(0.95) translate(3.15, 3.15)' : undefined;

  // Radial progress indicator for in-progress badges (clean thin arc hugging outer edge)
  const clampedProgress = Math.max(0.05, Math.min(0.98, progress));
  const arcRadius = 57;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const arcDashOffset = arcCircumference * (1 - clampedProgress);

  return (
    <span
      className={`group/badge relative inline-flex shrink-0 items-center justify-center select-none ${
        animateUnlock && isUnlocked ? 'vynlo-badge-unlock' : ''
      } ${className}`}
      style={{ width: dimension, height: dimension }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg
        viewBox="0 0 120 120"
        width={dimension}
        height={dimension}
        className="overflow-visible transition-transform duration-200 ease-out"
        style={{
          filter: isUnlocked && !compact
            ? `drop-shadow(0 4px 10px ${spec.shadowColor})`
            : undefined,
        }}
      >
        <defs>
          {/* Directional satin metallic rim bevel */}
          <linearGradient id={rimGradId} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor={rimLight} />
            <stop offset="48%" stopColor={rimMid} />
            <stop offset="100%" stopColor={rimDark} />
          </linearGradient>

          {/* Subtle satin cloisonné enamel field */}
          <linearGradient id={fieldGradId} x1="20%" y1="8%" x2="82%" y2="94%">
            <stop offset="0%" stopColor={fieldLight} />
            <stop offset="52%" stopColor={fieldMid} />
            <stop offset="100%" stopColor={fieldDark} />
          </linearGradient>

          <clipPath id={clipInnerId}>
            <path d={geom.inner} />
          </clipPath>

          <clipPath id={sheenClipId}>
            <path d={geom.outer} />
          </clipPath>
        </defs>

        {/* Subtle outer progress arc for in-progress badges */}
        {isInProgress && !compact && (
          <g transform="rotate(-90 60 60)">
            <circle
              cx="60"
              cy="60"
              r={arcRadius}
              fill="none"
              stroke="currentColor"
              className="text-slate-300/70 dark:text-slate-700/80"
              strokeWidth="2.4"
            />
            <circle
              cx="60"
              cy="60"
              r={arcRadius}
              fill="none"
              stroke={palette.fieldLight}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeDasharray={arcCircumference}
              strokeDashoffset={arcDashOffset}
            />
          </g>
        )}

        {/* 1. Outer Metallic Rim */}
        <path
          d={geom.outer}
          fill={`url(#${rimGradId})`}
          stroke={groove}
          strokeWidth={compact ? 2.8 : 2}
          strokeLinejoin="round"
        />

        {/* Secondary stepped bevel ring for Uncommon+ */}
        {rarity !== 'common' && (
          <path
            d={geom.mid}
            fill="none"
            stroke={isLocked ? '#475569' : groove}
            strokeWidth={compact ? 1.5 : 1.3}
            opacity={isLocked ? 0.65 : 0.72}
            strokeLinejoin="round"
          />
        )}

        {/* 2. Recessed Enamel Field */}
        <path
          d={geom.inner}
          fill={`url(#${fieldGradId})`}
          stroke={groove}
          strokeWidth={compact ? 2 : 1.8}
          strokeLinejoin="round"
        />

        {/* Inner enamel guilloché, dial ticks & specular depth (clipped inside field) */}
        <g clipPath={`url(#${clipInnerId})`}>
          {/* Soft top-left enamel sheen band (restrained, never neon) */}
          {!isLocked && (
            <path
              d="M6,38 L66,-8 L96,14 L18,74 Z"
              fill="#FFFFFF"
              opacity={isUnlocked ? 0.085 : 0.04}
            />
          )}

          {/* Subtle recessed bottom shadow lip */}
          <path
            d="M0,78 C35,96 85,96 120,78 L120,120 L0,120 Z"
            fill="#020617"
            opacity={isUnlocked ? 0.22 : 0.16}
          />

          {/* Locked dashed engraving border */}
          {isLocked && !compact && (
            <circle
              cx="60"
              cy="60"
              r="37"
              fill="none"
              stroke="#94A3B8"
              strokeWidth="1.2"
              strokeDasharray="3.5 3.5"
              opacity="0.32"
            />
          )}

          {/* Rarity-specific architectural backdrop engraving (hidden at compact sizes) */}
          {!compact && !isLocked && rarity === 'common' && (
            <circle
              cx="60"
              cy="60"
              r="38"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.9"
              opacity="0.14"
            />
          )}

          {!compact && !isLocked && rarity === 'uncommon' && (
            <g stroke="#FFFFFF" fill="none" opacity="0.16">
              <circle cx="60" cy="60" r="37" strokeWidth="1" />
              <circle cx="60" cy="60" r="32" strokeWidth="0.7" strokeDasharray="2 4" />
            </g>
          )}

          {!compact && !isLocked && rarity === 'rare' && (
            <g stroke={spec.ornament} opacity="0.28">
              <circle cx="60" cy="60" r="35.5" fill="none" strokeWidth="0.9" />
              {Array.from({ length: 12 }).map((_, i) => (
                <line
                  key={i}
                  x1="60"
                  y1="20.5"
                  x2="60"
                  y2={i % 3 === 0 ? '26' : '24'}
                  strokeWidth={i % 3 === 0 ? '1.4' : '0.9'}
                  transform={`rotate(${i * 30} 60 60)`}
                />
              ))}
            </g>
          )}

          {!compact && !isLocked && rarity === 'epic' && (
            <g stroke={spec.ornament} fill="none" opacity="0.24">
              <circle cx="60" cy="57" r="34" strokeWidth="0.9" />
              <circle cx="60" cy="57" r="28" strokeWidth="0.8" strokeDasharray="6 3" />
              <line x1="60" y1="16" x2="60" y2="25" strokeWidth="1.4" />
              <line x1="60" y1="90" x2="60" y2="100" strokeWidth="1.4" />
              <path d="M27,42 L35,45 M93,42 L85,45" strokeWidth="1.2" />
            </g>
          )}

          {!compact && !isLocked && rarity === 'legendary' && (
            <g stroke={spec.ornament} opacity="0.28">
              <circle cx="60" cy="60" r="36.5" fill="none" strokeWidth="1.1" />
              <circle cx="60" cy="60" r="32.5" fill="none" strokeWidth="0.7" strokeDasharray="3 3" />
              {Array.from({ length: 16 }).map((_, i) => (
                <line
                  key={i}
                  x1="60"
                  y1="19"
                  x2="60"
                  y2={i % 4 === 0 ? '26' : '22.5'}
                  strokeWidth={i % 4 === 0 ? '1.4' : '0.8'}
                  transform={`rotate(${i * 22.5} 60 60)`}
                />
              ))}
            </g>
          )}

          {/* Subtle top specular arc */}
          {!compact && isUnlocked && (
            <path
              d="M31,27 C46,16 74,16 89,27"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.4"
              strokeLinecap="round"
              opacity="0.28"
            />
          )}
        </g>

        {/* 3. Original Central Vector Illustration */}
        <g transform={artTransform} opacity={isLocked ? 0.56 : isInProgress ? 0.84 : 1}>
          <BadgeArtwork id={id} palette={palette} state={state} />
        </g>

        {/* 4. Rarity Structural Frame Ornaments (distinct silhouette hardware) */}
        {!compact && rarity === 'common' && (
          <line
            x1="54"
            y1="108.5"
            x2="66"
            y2="108.5"
            stroke={groove}
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.45"
          />
        )}

        {!compact && rarity === 'uncommon' && (
          <g fill={isLocked ? '#64748B' : rimLight} stroke={groove} strokeWidth="1.2">
            <circle cx="13.5" cy="60" r="2.4" />
            <circle cx="106.5" cy="60" r="2.4" />
          </g>
        )}

        {!compact && rarity === 'rare' && (
          <g fill={isLocked ? '#64748B' : rimLight} stroke={groove} strokeWidth="1.15">
            {/* 4 geometric shoulder/base pins */}
            <circle cx="17.5" cy="36" r="2.1" />
            <circle cx="102.5" cy="36" r="2.1" />
            <circle cx="17.5" cy="84" r="2.1" />
            <circle cx="102.5" cy="84" r="2.1" />
            {/* Apex crest diamond */}
            <polygon points="60,4 64.5,10 60,15 55.5,10" />
          </g>
        )}

        {!compact && rarity === 'epic' && (
          <g fill={isLocked ? '#64748B' : rimLight} stroke={groove} strokeWidth="1.2">
            {/* Crown apex bar */}
            <polygon points="48,10 60,4.5 72,10 68,15 60,12 52,15" />
            {/* Twin lateral flange clasps */}
            <rect x="13" y="42" width="6.5" height="11" rx="1.6" />
            <rect x="100.5" y="42" width="6.5" height="11" rx="1.6" />
            {/* Lower finial diamond */}
            <polygon points="60,103.5 64,109 60,114.5 56,109" />
          </g>
        )}

        {!compact && rarity === 'legendary' && (
          <g stroke={groove} strokeWidth="1.2" strokeLinejoin="round">
            {/* Apex sovereign keystone diamond */}
            <polygon
              points="60,1.5 66.5,10 60,18 53.5,10"
              fill={isLocked ? '#64748B' : '#FEF3C7'}
            />
            {/* Flanking geometric laurel-blade arcs */}
            <path
              d="M21,93 C12,81 9,67 11,53 L15.5,58 C14.5,69 17.5,80 25,89 Z"
              fill={isLocked ? '#64748B' : rimLight}
            />
            <path
              d="M99,93 C108,81 111,67 109,53 L104.5,58 C105.5,69 102.5,80 95,89 Z"
              fill={isLocked ? '#64748B' : rimLight}
            />
            {/* Three lower 4-point brass stars */}
            {[
              { cx: 48, cy: 105, s: 3.1 },
              { cx: 60, cy: 108.5, s: 4.1 },
              { cx: 72, cy: 105, s: 3.1 },
            ].map((st) => (
              <polygon
                key={st.cx}
                points={`${st.cx},${st.cy - st.s} ${st.cx + st.s * 0.42},${st.cy - st.s * 0.42} ${st.cx + st.s},${st.cy} ${st.cx + st.s * 0.42},${st.cy + st.s * 0.42} ${st.cx},${st.cy + st.s} ${st.cx - st.s * 0.42},${st.cy + st.s * 0.42} ${st.cx - st.s},${st.cy} ${st.cx - st.s * 0.42},${st.cy - st.s * 0.42}`}
                fill={isLocked ? '#64748B' : '#FEF3C7'}
              />
            ))}
          </g>
        )}

        {/* Restrained diagonal enamel sheen sweep on unlock */}
        {animateUnlock && isUnlocked && !compact && (
          <g clipPath={`url(#${sheenClipId})`}>
            <rect
              x="0"
              y="-10"
              width="38"
              height="140"
              fill="#FFFFFF"
              className="vynlo-badge-sheen"
            />
          </g>
        )}
      </svg>
    </span>
  );
}

/**
 * Miniature silhouette glyph used in the subtle Rarity Key reference strip.
 */
export function RaritySilhouetteGlyph({
  rarity,
  size = 20,
}: {
  rarity: BadgeRarity;
  size?: number;
}) {
  const spec = RARITY_SPECS[rarity];
  const geom = SILHOUETTE_PATHS[spec.silhouette];
  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d={geom.outer}
        fill={spec.rimMid}
        fillOpacity="0.22"
        stroke={spec.rimMid}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d={geom.inner}
        fill="none"
        stroke={spec.rimDark}
        strokeOpacity="0.5"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
