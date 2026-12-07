// Pure TypeScript URL validation, link preview metadata helpers,
// rich-text AST parser (zero raw HTML injection), and tag sanitization.

export const MAX_URL_LENGTH = 500;
export const MAX_TAGS_PER_POST = 6;
export const MAX_TAG_LENGTH = 24;

export type ExternalLinkMeta = {
  url: string;
  domain: string;
  title: string;
  description: string;
  thumbnailUrl?: string;
  kind?: 'youtube' | 'article' | 'website';
};

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^\[::1\]$/,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /\.local$/i,
  /\.internal$/i,
];

function isPrivateOrUnsafeHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host || !host.includes('.')) return true;
  return PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(host));
}

/**
 * Strictly validates that a user-supplied URL is a safe public HTTPS URL.
 * Blocks javascript:, data:, http:, credentials in URL, and private/loopback hosts.
 */
export function validateHttpsUrl(raw: string): { valid: true; url: string; domain: string } | { valid: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a URL starting with https://.' };
  }
  if (trimmed.length > MAX_URL_LENGTH) {
    return { valid: false, error: `URLs must be ${MAX_URL_LENGTH} characters or fewer.` };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a valid URL (for example, https://example.org).' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only secure HTTPS links (https://) are allowed.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URLs cannot contain embedded credentials.' };
  }
  if (isPrivateOrUnsafeHost(parsed.hostname)) {
    return { valid: false, error: 'Local or private network URLs are not allowed.' };
  }

  const normalized = parsed.toString();
  if (normalized.length > MAX_URL_LENGTH) {
    return { valid: false, error: `URLs must be ${MAX_URL_LENGTH} characters or fewer.` };
  }

  const domain = parsed.hostname.replace(/^www\./i, '');
  return { valid: true, url: normalized, domain };
}

/**
 * Strict check returning a safe HTTPS href or null (used during rendering).
 */
export function getSafeHttpsHref(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const result = validateHttpsUrl(raw);
  return result.valid ? result.url : null;
}

/**
 * Validates an external image URL: HTTPS only, public host, blocks SVG and non-image schemes.
 */
export function validateExternalImageUrl(
  raw: string,
): { valid: true; url: string; domain: string } | { valid: false; error: string } {
  const base = validateHttpsUrl(raw);
  if (!base.valid) return base;

  try {
    const parsed = new URL(base.url);
    const pathLower = parsed.pathname.toLowerCase();
    if (pathLower.endsWith('.svg') || pathLower.endsWith('.svgz')) {
      return { valid: false, error: 'SVG images are not allowed for security reasons.' };
    }
    if (
      pathLower.endsWith('.html') ||
      pathLower.endsWith('.htm') ||
      pathLower.endsWith('.js') ||
      pathLower.endsWith('.php') ||
      pathLower.endsWith('.pdf')
    ) {
      return { valid: false, error: 'This link does not look like a direct image URL.' };
    }
  } catch {
    return { valid: false, error: 'Enter a valid HTTPS image URL.' };
  }

  return base;
}

/**
 * Extracts a strictly validated 11-character YouTube video ID if applicable.
 */
export function extractYouTubeVideoId(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    let candidate = '';

    if (host === 'youtu.be') {
      candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        candidate = parsed.searchParams.get('v') ?? '';
      } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/')) {
        candidate = parsed.pathname.split('/')[2] ?? '';
      }
    }

    return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

function humanizeUrlTitle(urlStr: string, domain: string): string {
  try {
    const parsed = new URL(urlStr);
    const segments = parsed.pathname
      .split('/')
      .filter((s) => s.length > 0 && !/^\d+$/.test(s));
    const last = segments[segments.length - 1];
    if (!last) return domain;
    const cleaned = decodeURIComponent(last)
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    if (!cleaned || cleaned.length < 3) return domain;
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).slice(0, 90);
  } catch {
    return domain;
  }
}

const KNOWN_EDU_DOMAINS: Record<string, string> = {
  'khanacademy.org': 'Khan Academy educational resource',
  'developer.mozilla.org': 'MDN Web Docs reference',
  'en.wikipedia.org': 'Wikipedia encyclopedia article',
  'github.com': 'GitHub repository or guide',
  'coursera.org': 'Coursera course resource',
  'edx.org': 'edX learning resource',
  'mit.edu': 'MIT academic resource',
  'ocw.mit.edu': 'MIT OpenCourseWare',
  'desmos.com': 'Desmos interactive graphing tool',
  'wolframalpha.com': 'Wolfram Alpha computational tool',
  'arxiv.org': 'arXiv research paper',
  'quizlet.com': 'Quizlet study set',
  'brilliant.org': 'Brilliant interactive lesson',
  'docs.python.org': 'Python official documentation',
  'react.dev': 'React official documentation',
};

const NOEMBED_ALLOWED_HOSTS = new Set([
  'youtube.com',
  'm.youtube.com',
  'youtu.be',
  'vimeo.com',
  'codepen.io',
  'gist.github.com',
  'flickr.com',
  'soundcloud.com',
]);

/**
 * Builds a clean link preview using only safe public endpoints (Wikipedia REST API
 * or Noembed for allowlisted media hosts) with a graceful fallback to domain + path metadata.
 * Zero paid APIs and zero untrusted scraping.
 */
export async function generateLinkPreview(rawUrl: string): Promise<ExternalLinkMeta> {
  const checked = validateHttpsUrl(rawUrl);
  if (!checked.valid) {
    throw new Error(checked.error);
  }

  const { url, domain } = checked;
  const ytId = extractYouTubeVideoId(url);
  const fallback: ExternalLinkMeta = {
    url,
    domain,
    title: ytId ? 'YouTube video' : humanizeUrlTitle(url, domain),
    description:
      KNOWN_EDU_DOMAINS[domain] ??
      (ytId ? 'Watch this video on YouTube.' : `External resource on ${domain}`),
    ...(ytId ? { thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`, kind: 'youtube' as const } : { kind: 'website' as const }),
  };

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3500);

  try {
    // 1. Wikipedia REST summary API (native CORS support, fast & reliable)
    if (domain.endsWith('.wikipedia.org')) {
      const parsed = new URL(url);
      if (parsed.pathname.startsWith('/wiki/')) {
        const pageTitle = parsed.pathname.slice('/wiki/'.length).split('#')[0];
        if (pageTitle && !pageTitle.includes(':')) {
          const res = await fetch(
            `https://${parsed.hostname}/api/rest_v1/page/summary/${encodeURIComponent(decodeURIComponent(pageTitle))}`,
            { signal: controller.signal },
          );
          if (res.ok) {
            const data = (await res.json()) as {
              title?: string;
              extract?: string;
              thumbnail?: { source?: string };
            };
            const thumb = data.thumbnail?.source ? getSafeHttpsHref(data.thumbnail.source) : null;
            return {
              url,
              domain,
              title: (data.title ?? fallback.title).slice(0, 140),
              description: (data.extract ?? fallback.description).slice(0, 260),
              ...(thumb ? { thumbnailUrl: thumb } : {}),
              kind: 'article',
            };
          }
        }
      }
    }

    // 2. Allowlisted video/oEmbed hosts via public Noembed JSON
    if (NOEMBED_ALLOWED_HOSTS.has(domain)) {
      const res = await fetch(
        `https://noembed.com/embed?url=${encodeURIComponent(url)}`,
        { signal: controller.signal },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          title?: string;
          author_name?: string;
          provider_name?: string;
          thumbnail_url?: string;
          error?: string;
        };
        if (!data.error && data.title) {
          const thumb = data.thumbnail_url ? getSafeHttpsHref(data.thumbnail_url) : fallback.thumbnailUrl;
          const byline = data.author_name
            ? `${data.provider_name ?? domain} · by ${data.author_name}`
            : fallback.description;
          return {
            url,
            domain,
            title: String(data.title).trim().slice(0, 140),
            description: String(byline).trim().slice(0, 260),
            ...(thumb ? { thumbnailUrl: thumb } : {}),
            kind: ytId ? 'youtube' : 'website',
          };
        }
      }
    }
  } catch {
    // Graceful fallback when CORS, offline, or aborted
  } finally {
    window.clearTimeout(timeout);
  }

  return fallback;
}

/**
 * Sanitizes a single topic tag to lowercase alphanumeric + hyphens/spaces.
 */
export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9\- ]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, MAX_TAG_LENGTH);
}

export function sanitizeTagList(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    const clean = normalizeTag(t);
    if (clean.length >= 2 && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= MAX_TAGS_PER_POST) break;
    }
  }
  return out;
}

/**
 * Strips safe formatting markers to compute true visible character length
 * and store clean searchable plain text alongside formattedContent.
 */
export function stripFormattingToPlainText(markup: string): string {
  return markup
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/^[-*]\s+/gm, '• ')
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\r\n/g, '\n')
    .trim();
}

// ---------------------------------------------------------------------------
// Safe Pure-TypeScript AST Parser (no HTML, no innerHTML, no regex-HTML hacks)
// ---------------------------------------------------------------------------

export type InlineNode =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: InlineNode[] }
  | { type: 'italic'; children: InlineNode[] }
  | { type: 'underline'; children: InlineNode[] }
  | { type: 'link'; label: string; href: string };

export type BlockNode =
  | { type: 'heading'; level: 2 | 3; children: InlineNode[] }
  | { type: 'ul'; items: InlineNode[][] }
  | { type: 'ol'; items: InlineNode[][] }
  | { type: 'paragraph'; lines: InlineNode[][] };

const INLINE_TOKEN_RE =
  /\[([^\]]{1,120})\]\((https:\/\/[^)\s]{4,500})\)|\*\*([^*\n]{1,500})\*\*|__([^_\n]{1,500})__|\*([^*\n]{1,500})\*/g;

export function parseInlineNodes(input: string, depth = 0): InlineNode[] {
  if (!input || depth > 3) {
    return input ? [{ type: 'text', text: input }] : [];
  }

  const nodes: InlineNode[] = [];
  let lastIndex = 0;
  const re = new RegExp(INLINE_TOKEN_RE.source, 'g');
  let match: RegExpExecArray | null;

  while ((match = re.exec(input)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: 'text', text: input.slice(lastIndex, match.index) });
    }

    if (match[1] !== undefined && match[2] !== undefined) {
      const safeHref = getSafeHttpsHref(match[2]);
      if (safeHref) {
        nodes.push({ type: 'link', label: match[1], href: safeHref });
      } else {
        nodes.push({ type: 'text', text: match[0] });
      }
    } else if (match[3] !== undefined) {
      nodes.push({ type: 'bold', children: parseInlineNodes(match[3], depth + 1) });
    } else if (match[4] !== undefined) {
      nodes.push({ type: 'underline', children: parseInlineNodes(match[4], depth + 1) });
    } else if (match[5] !== undefined) {
      nodes.push({ type: 'italic', children: parseInlineNodes(match[5], depth + 1) });
    }

    lastIndex = re.lastIndex;
  }

  if (lastIndex < input.length) {
    nodes.push({ type: 'text', text: input.slice(lastIndex) });
  }

  return nodes;
}

export function parseRichBlocks(source: string): BlockNode[] {
  const normalized = source.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: BlockNode[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Heading: ## or ###
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length <= 2 ? 2 : 3;
      blocks.push({
        type: 'heading',
        level,
        children: parseInlineNodes(headingMatch[2].trim()),
      });
      i++;
      continue;
    }

    // Bulleted list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: InlineNode[][] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        const itemText = lines[i].trim().replace(/^[-*]\s+/, '');
        items.push(parseInlineNodes(itemText));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Numbered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: InlineNode[][] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const itemText = lines[i].trim().replace(/^\d+\.\s+/, '');
        items.push(parseInlineNodes(itemText));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Regular paragraph (group contiguous non-special lines)
    const paraLines: InlineNode[][] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(parseInlineNodes(lines[i]));
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: paraLines });
    }
  }

  return blocks;
}
