import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

const MENTION_REGEX = /(^|[^a-zA-Z0-9_@])@([a-zA-Z0-9._-]{2,24})(?=$|[^a-zA-Z0-9_-])/g;

function normalizeHandle(username?: string | null): string {
  return (username ?? '').trim().replace(/^@+/, '').toLowerCase();
}

/**
 * Returns true if `text` contains an `@username` mention targeting `username`
 * (case-insensitive, whole handle match).
 */
export function textMentionsUsername(
  text: string | null | undefined,
  username?: string | null,
): boolean {
  if (!text) return false;
  const target = normalizeHandle(username);
  if (target.length < 2) return false;

  const regex = new RegExp(MENTION_REGEX.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const cleanHandle = match[2].replace(/[._-]+$/, '').toLowerCase();
    if (cleanHandle === target) {
      return true;
    }
  }
  return false;
}

/**
 * Renders inline plain text with clickable `@username` mentions. When `currentUsername`
 * is mentioned, renders a subtle thin/light amber highlight chip so the mention stands out.
 */
export function renderTextWithMentions(
  text: string,
  currentUsername?: string | null,
  options?: { stopPropagation?: boolean; keyPrefix?: string },
): ReactNode[] {
  if (!text) return [];
  const target = normalizeHandle(currentUsername);
  const stopProp = Boolean(options?.stopPropagation);
  const prefixKey = options?.keyPrefix ?? 'm';

  const parts: ReactNode[] = [];
  const regex = new RegExp(MENTION_REGEX.source, 'g');
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const [full, prefix, rawHandle] = match;
    const handle = rawHandle.replace(/\.+$/, '');
    const trailingDots = rawHandle.slice(handle.length);

    if (handle.length < 2) {
      continue;
    }

    const mentionStart = match.index + prefix.length;
    if (mentionStart > lastIndex) {
      parts.push(text.slice(lastIndex, mentionStart));
    }

    const isSelfMention = target.length >= 2 && handle.toLowerCase() === target;

    parts.push(
      <Link
        key={`${prefixKey}-${mentionStart}-${handle}`}
        to={`/u/${encodeURIComponent(handle.toLowerCase())}`}
        onClick={stopProp ? (e) => e.stopPropagation() : undefined}
        className={
          isSelfMention
            ? 'inline rounded px-1 py-px font-semibold bg-amber-100/80 text-amber-950 ring-1 ring-amber-300/70 transition-colors hover:bg-amber-200/80 dark:bg-amber-400/15 dark:text-amber-200 dark:ring-amber-400/35 dark:hover:bg-amber-400/25'
            : 'font-medium text-cobalt-700 hover:underline dark:text-cobalt-400'
        }
      >
        @{handle}
      </Link>,
    );

    if (trailingDots) {
      parts.push(trailingDots);
    }

    lastIndex = match.index + full.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : [text];
}
