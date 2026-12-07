import { useEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { getSafeHttpsHref } from '../../lib/richText';

type ExternalImageCardProps = {
  imageUrl: string;
  alt?: string;
  onLoadStatusChange?: (status: 'loading' | 'loaded' | 'error') => void;
};

export function ExternalImageCard({
  imageUrl,
  alt = 'Shared external image',
  onLoadStatusChange,
}: ExternalImageCardProps) {
  const safeSrc = getSafeHttpsHref(imageUrl);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const imgRef = useRef<HTMLImageElement | null>(null);
  const callbackRef = useRef(onLoadStatusChange);
  callbackRef.current = onLoadStatusChange;

  useEffect(() => {
    if (!safeSrc) return;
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

  if (!safeSrc) return null;

  let domain = '';
  try {
    domain = new URL(safeSrc).hostname.replace(/^www\./i, '');
  } catch {
    return null;
  }

  if (status === 'error') {
    return (
      <div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-200/90 bg-slate-50 px-4 py-5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
        <ImageOff className="h-5 w-5 shrink-0 text-slate-400 dark:text-slate-500" />
        <div className="min-w-0">
          <p className="font-medium text-slate-700 dark:text-slate-300">
            External image could not be loaded
          </p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
            Source: {domain}
          </p>
        </div>
      </div>
    );
  }

  return (
    <figure className="mt-3 overflow-hidden rounded-xl border border-slate-200/90 bg-slate-100/60 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="relative max-h-[420px] w-full overflow-hidden">
        {status === 'loading' && (
          <div className="h-48 w-full animate-pulse bg-slate-200/70 dark:bg-slate-800" />
        )}
        <img
          key={safeSrc}
          ref={imgRef}
          src={safeSrc}
          alt={alt}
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
          className={`max-h-[420px] w-full bg-slate-50 object-contain transition-opacity duration-200 dark:bg-slate-950/60 ${
            status === 'loaded'
              ? 'relative opacity-100'
              : 'pointer-events-none absolute inset-0 h-full opacity-0'
          }`}
        />
      </div>
      <figcaption className="border-t border-slate-200/60 px-3 py-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
        External image · {domain}
      </figcaption>
    </figure>
  );
}
