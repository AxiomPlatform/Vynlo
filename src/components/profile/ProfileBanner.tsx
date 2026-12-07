import { useEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { getImageTransformStyle, type ImageTransform } from '../../lib/imageTransform';
import { getProfileAccent } from '../../lib/profileCosmetics';
import { getSafeHttpsHref } from '../../lib/richText';
import type { AvatarColorId } from '../../lib/validation';

type ProfileBannerProps = {
  bannerUrl?: string;
  bannerTransform?: ImageTransform | null;
  accentColor?: AvatarColorId;
  heightClass?: string;
  roundedClass?: string;
  onLoadStatusChange?: (status: 'empty' | 'loading' | 'loaded' | 'error') => void;
};

/**
 * Responsive profile banner with HTTPS external image support, smooth loading,
 * graceful broken-image fallback, and a refined accent-tinted default banner.
 */
export function ProfileBanner({
  bannerUrl,
  bannerTransform,
  accentColor = 'cobalt',
  heightClass = 'h-36 sm:h-44 md:h-48',
  roundedClass = 'rounded-t-2xl',
  onLoadStatusChange,
}: ProfileBannerProps) {
  const accent = getProfileAccent(accentColor);
  const safeSrc = getSafeHttpsHref(bannerUrl);
  const [status, setStatus] = useState<'empty' | 'loading' | 'loaded' | 'error'>(
    safeSrc ? 'loading' : 'empty',
  );
  const imgRef = useRef<HTMLImageElement | null>(null);
  const callbackRef = useRef(onLoadStatusChange);
  callbackRef.current = onLoadStatusChange;

  useEffect(() => {
    if (!safeSrc) {
      setStatus('empty');
      callbackRef.current?.('empty');
      return;
    }
    const img = imgRef.current;
    if (img && img.complete) {
      const next = img.naturalWidth > 0 ? 'loaded' : 'error';
      setStatus(next);
      callbackRef.current?.(next);
      return;
    }
    setStatus('loading');
    callbackRef.current?.('loading');
  }, [safeSrc]);

  return (
    <div
      className={`relative w-full overflow-hidden bg-gradient-to-br ${accent.bannerGradient} ${heightClass} ${roundedClass}`}
    >
      {/* Subtle geometric texture for default banner */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          backgroundImage: `radial-gradient(${accent.bannerPatternColor} 1.25px, transparent 1.25px)`,
          backgroundSize: '20px 20px',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white/10 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 left-1/4 h-44 w-44 rounded-full bg-black/15 blur-2xl"
      />

      {safeSrc && status !== 'error' && (
        <img
          key={safeSrc}
          ref={imgRef}
          src={safeSrc}
          alt="Student profile banner"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => {
            setStatus('loaded');
            callbackRef.current?.('loaded');
          }}
          onError={() => {
            setStatus('error');
            callbackRef.current?.('error');
          }}
          style={getImageTransformStyle(bannerTransform)}
          className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-300 ${
            status === 'loaded' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Subtle legibility gradient at the bottom edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-slate-950/30 to-transparent"
      />

      {status === 'loading' && safeSrc && (
        <div className="pointer-events-none absolute right-3 bottom-3 rounded-md bg-slate-950/45 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
          Loading banner...
        </div>
      )}

      {status === 'error' && safeSrc && (
        <div className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-md bg-slate-950/55 px-2.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur-sm">
          <ImageOff className="h-3.5 w-3.5" />
          Using default banner
        </div>
      )}
    </div>
  );
}
