import { useEffect, useState } from 'react';
import { ExternalLink, Globe, PlayCircle } from 'lucide-react';
import { getSafeHttpsHref, type ExternalLinkMeta } from '../../lib/richText';

type LinkPreviewCardProps = {
  link: ExternalLinkMeta;
  compact?: boolean;
};

export function LinkPreviewCard({ link, compact = false }: LinkPreviewCardProps) {
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
  }, [link.thumbnailUrl]);

  const safeHref = getSafeHttpsHref(link.url);
  if (!safeHref) return null;

  const safeThumb = !thumbFailed ? getSafeHttpsHref(link.thumbnailUrl) : null;
  const isYouTube = link.kind === 'youtube';

  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      className="group mt-3 flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-slate-50/70 transition-colors hover:border-cobalt-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-cobalt-500/40 dark:hover:bg-slate-900 sm:flex-row"
    >
      {safeThumb && !compact && (
        <div className="relative h-40 w-full shrink-0 overflow-hidden bg-slate-200 dark:bg-slate-800 sm:h-auto sm:w-44">
          <img
            src={safeThumb}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setThumbFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
          {isYouTube && (
            <span
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center bg-slate-950/25"
            >
              <PlayCircle className="h-9 w-9 text-white drop-shadow" />
            </span>
          )}
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col justify-center p-3.5">
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 truncate font-medium">
            {isYouTube ? (
              <PlayCircle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
            ) : (
              <Globe className="h-3.5 w-3.5 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
            )}
            <span className="truncate">{link.domain}</span>
          </span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover:text-cobalt-600 dark:text-slate-500 dark:group-hover:text-cobalt-400" />
        </div>

        <p className="mt-1 line-clamp-2 font-display text-sm font-semibold leading-snug text-slate-900 group-hover:text-cobalt-700 dark:text-slate-100 dark:group-hover:text-cobalt-300">
          {link.title || link.domain}
        </p>

        {link.description && (
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {link.description}
          </p>
        )}
      </div>
    </a>
  );
}
