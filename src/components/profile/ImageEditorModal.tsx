import { useEffect, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import {
  AlertTriangle,
  Check,
  FlipHorizontal2,
  FlipVertical2,
  ImageOff,
  Loader2,
  Move,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEFAULT_IMAGE_TRANSFORM,
  getImageTransformStyle,
  IMAGE_RECOMMENDED_SIZES,
  isDefaultImageTransform,
  sanitizeImageTransform,
  type ImageRotation,
  type ImageTransform,
} from '../../lib/imageTransform';
import { getSafeHttpsHref } from '../../lib/richText';

type ImageEditorModalProps = {
  open: boolean;
  mode: 'avatar' | 'banner';
  imageUrl: string;
  initialTransform?: ImageTransform | null;
  onApply: (transform: ImageTransform) => void;
  onCancel: () => void;
  onRemoveImage?: () => void;
};

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundTo(val: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(val * f) / f;
}

/**
 * Interactive pop-up modal to trim (drag/pan), zoom, flip, and rotate external
 * HTTPS profile pictures and banners before saving. Uses non-destructive CSS
 * transforms so it works reliably with any external HTTPS host without CORS issues.
 */
export function ImageEditorModal({
  open,
  mode,
  imageUrl,
  initialTransform,
  onApply,
  onCancel,
  onRemoveImage,
}: ImageEditorModalProps) {
  const safeSrc = getSafeHttpsHref(imageUrl);
  const spec = IMAGE_RECOMMENDED_SIZES[mode];

  const [draft, setDraft] = useState<ImageTransform>(() =>
    sanitizeImageTransform(initialTransform),
  );
  const [imgStatus, setImgStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragOriginRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
    startX: number;
    startY: number;
  } | null>(null);

  // Sync draft state whenever the modal opens or target URL changes
  useEffect(() => {
    if (!open) return;
    setDraft(sanitizeImageTransform(initialTransform));
    setDimensions(null);
    if (!safeSrc) {
      setImgStatus('error');
      return;
    }
    const img = imgRef.current;
    if (img && img.complete) {
      if (img.naturalWidth > 0) {
        setImgStatus('loaded');
        setDimensions({ width: img.naturalWidth, height: img.naturalHeight });
      } else {
        setImgStatus('error');
      }
    } else {
      setImgStatus('loading');
    }
  }, [open, safeSrc, initialTransform]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  const isAvatar = mode === 'avatar';

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (imgStatus !== 'loaded') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragOriginRef.current = {
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      startX: draft.x,
      startY: draft.y,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    const stage = stageRef.current;
    if (!origin || origin.pointerId !== e.pointerId || !stage) return;

    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxPx = e.clientX - origin.clientX;
    const dyPx = e.clientY - origin.clientY;

    // Sensitivity tuned so dragging right moves the image right under the cursor
    const sensitivity = 100 / Math.max(0.85, draft.zoom * 0.65);
    const deltaX = (-dxPx / rect.width) * sensitivity * (draft.flipX ? -1 : 1);
    const deltaY = (-dyPx / rect.height) * sensitivity * (draft.flipY ? -1 : 1);

    setDraft((prev) => ({
      ...prev,
      x: roundTo(clamp(origin.startX + deltaX, -50, 50), 1),
      y: roundTo(clamp(origin.startY + deltaY, -50, 50), 1),
    }));
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (dragOriginRef.current?.pointerId === e.pointerId) {
      dragOriginRef.current = null;
      setDragging(false);
    }
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (imgStatus !== 'loaded') return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.1 : -0.1;
    setDraft((prev) => ({
      ...prev,
      zoom: roundTo(clamp(prev.zoom + step, 1, 3), 2),
    }));
  };

  const stepZoom = (delta: number) => {
    setDraft((prev) => ({
      ...prev,
      zoom: roundTo(clamp(prev.zoom + delta, 1, 3), 2),
    }));
  };

  const rotateClockwise = () => {
    setDraft((prev) => ({
      ...prev,
      rotate: (((prev.rotate + 90) % 360) as ImageRotation),
    }));
  };

  const isLowRes =
    dimensions !== null &&
    (dimensions.width < spec.minWidth || dimensions.height < spec.minHeight);

  const isBannerVerticalRotate =
    !isAvatar && (draft.rotate === 90 || draft.rotate === 270);

  const imgStyle = getImageTransformStyle(draft);
  const canReset = !isDefaultImageTransform(draft);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-editor-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0D1321]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800/80">
          <div>
            <h2
              id="image-editor-title"
              className="font-display text-base font-bold tracking-[-0.01em] text-slate-950 dark:text-slate-50"
            >
              Edit {spec.label.toLowerCase()}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {spec.summary}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close image editor"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto px-5 py-5">
          {/* Crop / Trim Stage */}
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200/80 bg-slate-950/95 p-5 dark:border-slate-800">
            <div
              ref={stageRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              className={`relative select-none overflow-hidden bg-slate-900 touch-none ${
                imgStatus === 'loaded'
                  ? dragging
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : 'cursor-default'
              } ${
                isAvatar
                  ? 'h-56 w-56 rounded-full ring-2 ring-white/85 shadow-[0_0_0_999px_rgba(2,6,23,0.45)] sm:h-64 sm:w-64'
                  : 'aspect-[3/1] w-full rounded-xl ring-2 ring-white/85'
              }`}
            >
              {safeSrc && imgStatus !== 'error' && (
                <img
                  key={safeSrc}
                  ref={imgRef}
                  src={safeSrc}
                  alt={`${spec.label} crop preview`}
                  draggable={false}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onLoad={(e) => {
                    const el = e.currentTarget;
                    setImgStatus('loaded');
                    if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                      setDimensions({ width: el.naturalWidth, height: el.naturalHeight });
                    }
                  }}
                  onError={() => {
                    setImgStatus('error');
                    setDimensions(null);
                  }}
                  style={imgStyle}
                  className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
                    imgStatus === 'loaded' ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              )}

              {/* Subtle rule-of-thirds trim guide */}
              {imgStatus === 'loaded' && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
                    dragging ? 'opacity-80' : 'opacity-25'
                  }`}
                >
                  <div className="absolute inset-y-0 left-1/3 w-px bg-white/70" />
                  <div className="absolute inset-y-0 left-2/3 w-px bg-white/70" />
                  <div className="absolute inset-x-0 top-1/3 h-px bg-white/70" />
                  <div className="absolute inset-x-0 top-2/3 h-px bg-white/70" />
                </div>
              )}

              {imgStatus === 'loading' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
                  <Loader2 className="h-5 w-5 animate-spin text-cobalt-400" />
                  <span>Loading image...</span>
                </div>
              )}

              {imgStatus === 'error' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-xs text-slate-300">
                  <ImageOff className="h-6 w-6 text-rose-400" />
                  <span className="font-medium text-white">Image could not be loaded</span>
                  <span className="text-[11px] text-slate-400">
                    Check that the HTTPS link points directly to a public PNG, JPG, or WebP file.
                  </span>
                </div>
              )}
            </div>

            {/* Stage footer metadata */}
            <div className="mt-3.5 flex w-full flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Move className="h-3.5 w-3.5 text-slate-500" />
                Drag to trim &amp; reposition · Scroll to zoom
              </span>
              {dimensions && (
                <span className="font-mono tabular-nums text-slate-300">
                  Image: {dimensions.width} × {dimensions.height} px
                </span>
              )}
            </div>
          </div>

          {/* Helpful advisories */}
          {isLowRes && dimensions && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                This image ({dimensions.width} × {dimensions.height} px) is smaller than the
                recommended {spec.recommendedWidth} × {spec.recommendedHeight} px and may appear
                soft.
              </span>
            </div>
          )}

          {isBannerVerticalRotate && (
            <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
              Tip: Sideways banner rotations work best when zoomed in to fill the wide 3:1 frame.
            </p>
          )}

          {/* Controls */}
          <div className="mt-5 space-y-4">
            {/* Zoom slider */}
            <div>
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="image-editor-zoom"
                  className="font-medium text-slate-700 dark:text-slate-200"
                >
                  Zoom &amp; trim
                </label>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {Math.round(draft.zoom * 100)}%
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => stepZoom(-0.15)}
                  disabled={imgStatus !== 'loaded' || draft.zoom <= 1}
                  aria-label="Zoom out"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <input
                  id="image-editor-zoom"
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={draft.zoom}
                  disabled={imgStatus !== 'loaded'}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      zoom: roundTo(clamp(Number(e.target.value), 1, 3), 2),
                    }))
                  }
                  className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-200 accent-cobalt-600 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-slate-700"
                />
                <button
                  type="button"
                  onClick={() => stepZoom(0.15)}
                  disabled={imgStatus !== 'loaded' || draft.zoom >= 3}
                  aria-label="Zoom in"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Flip / Rotate / Reset actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={imgStatus !== 'loaded'}
                  aria-pressed={draft.flipX}
                  onClick={() => setDraft((prev) => ({ ...prev, flipX: !prev.flipX }))}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors disabled:opacity-40 ${
                    draft.flipX
                      ? 'border-cobalt-600 bg-cobalt-50 text-cobalt-700 dark:border-cobalt-500 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  Flip H
                </button>
                <button
                  type="button"
                  disabled={imgStatus !== 'loaded'}
                  aria-pressed={draft.flipY}
                  onClick={() => setDraft((prev) => ({ ...prev, flipY: !prev.flipY }))}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors disabled:opacity-40 ${
                    draft.flipY
                      ? 'border-cobalt-600 bg-cobalt-50 text-cobalt-700 dark:border-cobalt-500 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <FlipVertical2 className="h-3.5 w-3.5" />
                  Flip V
                </button>
                <button
                  type="button"
                  disabled={imgStatus !== 'loaded'}
                  onClick={rotateClockwise}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors disabled:opacity-40 ${
                    draft.rotate !== 0
                      ? 'border-cobalt-600 bg-cobalt-50 text-cobalt-700 dark:border-cobalt-500 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Rotate{draft.rotate !== 0 ? ` (${draft.rotate}°)` : ''}
                </button>
              </div>

              <button
                type="button"
                disabled={!canReset}
                onClick={() => setDraft({ ...DEFAULT_IMAGE_TRANSFORM })}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800/80 dark:bg-slate-900/50">
          {onRemoveImage ? (
            <button
              type="button"
              onClick={onRemoveImage}
              className="text-xs font-medium text-rose-600 hover:text-rose-700 dark:text-rose-400"
            >
              Remove image
            </button>
          ) : (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {spec.recommendedWidth} × {spec.recommendedHeight} px · {spec.aspectLabel}
            </span>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onApply(sanitizeImageTransform(draft))}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-cobalt-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700"
            >
              <Check className="h-3.5 w-3.5" />
              Apply image
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
