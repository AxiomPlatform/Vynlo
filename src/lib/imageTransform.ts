import type { CSSProperties } from 'react';

export type ImageRotation = 0 | 90 | 180 | 270;

export type ImageTransform = {
  /** Horizontal focal offset (-50 = left edge, 0 = center, 50 = right edge) */
  x: number;
  /** Vertical focal offset (-50 = top edge, 0 = center, 50 = bottom edge) */
  y: number;
  /** Zoom scale factor (1.0 to 3.0) */
  zoom: number;
  /** Clockwise rotation in 90-degree increments */
  rotate: ImageRotation;
  /** Mirror horizontally */
  flipX: boolean;
  /** Mirror vertically */
  flipY: boolean;
};

export const DEFAULT_IMAGE_TRANSFORM: ImageTransform = {
  x: 0,
  y: 0,
  zoom: 1,
  rotate: 0,
  flipX: false,
  flipY: false,
};

export type ImagePresetSpec = {
  label: string;
  recommendedWidth: number;
  recommendedHeight: number;
  aspectLabel: string;
  minWidth: number;
  minHeight: number;
  summary: string;
};

export const IMAGE_RECOMMENDED_SIZES: Record<'avatar' | 'banner', ImagePresetSpec> = {
  avatar: {
    label: 'Profile picture',
    recommendedWidth: 400,
    recommendedHeight: 400,
    aspectLabel: '1:1 square',
    minWidth: 160,
    minHeight: 160,
    summary: 'Recommended: 400 × 400 px (1:1 square, PNG/JPG/WebP)',
  },
  banner: {
    label: 'Profile banner',
    recommendedWidth: 1500,
    recommendedHeight: 500,
    aspectLabel: '3:1 wide',
    minWidth: 600,
    minHeight: 200,
    summary: 'Recommended: 1500 × 500 px (3:1 wide, PNG/JPG/WebP)',
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function sanitizeImageTransform(raw: unknown): ImageTransform {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_IMAGE_TRANSFORM };
  }
  const obj = raw as Record<string, unknown>;
  const x =
    typeof obj.x === 'number' && Number.isFinite(obj.x)
      ? roundTo(clamp(obj.x, -50, 50), 1)
      : 0;
  const y =
    typeof obj.y === 'number' && Number.isFinite(obj.y)
      ? roundTo(clamp(obj.y, -50, 50), 1)
      : 0;
  const zoom =
    typeof obj.zoom === 'number' && Number.isFinite(obj.zoom)
      ? roundTo(clamp(obj.zoom, 1, 3), 2)
      : 1;
  const rawRotate = obj.rotate;
  const rotate: ImageRotation =
    rawRotate === 90 || rawRotate === 180 || rawRotate === 270 ? rawRotate : 0;

  return {
    x,
    y,
    zoom,
    rotate,
    flipX: obj.flipX === true,
    flipY: obj.flipY === true,
  };
}

export function isDefaultImageTransform(t?: ImageTransform | null): boolean {
  if (!t) return true;
  return (
    t.x === 0 &&
    t.y === 0 &&
    t.zoom === 1 &&
    t.rotate === 0 &&
    !t.flipX &&
    !t.flipY
  );
}

export function areImageTransformsEqual(
  a?: ImageTransform | null,
  b?: ImageTransform | null,
): boolean {
  const sa = sanitizeImageTransform(a);
  const sb = sanitizeImageTransform(b);
  return (
    sa.x === sb.x &&
    sa.y === sb.y &&
    sa.zoom === sb.zoom &&
    sa.rotate === sb.rotate &&
    sa.flipX === sb.flipX &&
    sa.flipY === sb.flipY
  );
}

/**
 * Produces gap-free CSS styling for an `object-cover` <img> inside an
 * overflow-hidden container. Works identically at every display size.
 */
export function getImageTransformStyle(transform?: ImageTransform | null): CSSProperties {
  const t = sanitizeImageTransform(transform);
  if (isDefaultImageTransform(t)) {
    return {};
  }

  // Max safe translation when scaled above 1x so edges never expose empty space
  const overhang = ((t.zoom - 1) / 2) * 100;
  const tx = roundTo((-t.x / 50) * overhang, 2);
  const ty = roundTo((-t.y / 50) * overhang, 2);
  const sx = t.flipX ? -1 : 1;
  const sy = t.flipY ? -1 : 1;

  return {
    objectPosition: `${roundTo(50 + t.x, 1)}% ${roundTo(50 + t.y, 1)}%`,
    transform: `translate(${tx}%, ${ty}%) scale(${t.zoom}) scaleX(${sx}) scaleY(${sy}) rotate(${t.rotate}deg)`,
    transformOrigin: 'center center',
  };
}

/**
 * Short human-readable summary of active image edits for the Edit Profile card.
 */
export function describeImageTransform(transform?: ImageTransform | null): string | null {
  const t = sanitizeImageTransform(transform);
  if (isDefaultImageTransform(t)) return null;
  const parts: string[] = [];
  if (t.zoom > 1) parts.push(`${t.zoom.toFixed(1)}× zoom`);
  if (t.x !== 0 || t.y !== 0) parts.push('Trimmed');
  if (t.flipX) parts.push('Flipped H');
  if (t.flipY) parts.push('Flipped V');
  if (t.rotate !== 0) parts.push(`Rotated ${t.rotate}°`);
  return parts.join(' · ');
}
