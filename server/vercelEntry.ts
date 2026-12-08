import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from './app.ts';

/**
 * Reconstructs the original /api/... URL when Vercel rewrites /api/:path*
 * to /api/index?__vynlo_path=:path*.
 */
function normalizeVercelApiUrl(req: IncomingMessage): string {
  const rawUrl = req.url || '/api';
  const parsed = new URL(rawUrl, 'http://localhost');

  const forwardedSegments = parsed.searchParams.getAll('__vynlo_path');
  if (forwardedSegments.length > 0) {
    parsed.searchParams.delete('__vynlo_path');
    const joined = forwardedSegments
      .map((s) => s.replace(/^\/+|\/+$/g, ''))
      .filter(Boolean)
      .join('/');
    const qs = parsed.searchParams.toString();
    return `/api${joined ? `/${joined}` : ''}${qs ? `?${qs}` : ''}`;
  }

  // Fallback header some Vercel edge/proxy layers provide
  const origHeader =
    (typeof req.headers['x-vercel-original-url'] === 'string' &&
      req.headers['x-vercel-original-url']) ||
    (typeof req.headers['x-invoke-path'] === 'string' && req.headers['x-invoke-path']) ||
    '';
  if (
    parsed.pathname === '/api/index' &&
    origHeader.startsWith('/api/') &&
    origHeader !== '/api/index'
  ) {
    const origParsed = new URL(origHeader, 'http://localhost');
    const qs = parsed.searchParams.toString() || origParsed.searchParams.toString();
    return `${origParsed.pathname}${qs ? `?${qs}` : ''}`;
  }

  if (parsed.pathname === '/api/index') {
    const qs = parsed.searchParams.toString();
    return `/api${qs ? `?${qs}` : ''}`;
  }

  if (!parsed.pathname.startsWith('/api')) {
    return `/api${parsed.pathname.startsWith('/') ? '' : '/'}${parsed.pathname}${parsed.search}`;
  }

  return `${parsed.pathname}${parsed.search}`;
}

/**
 * Lazily builds the Express API app and returns an async request handler that
 * resolves only after Express finishes writing the HTTP response.
 */
export function createVercelHandler() {
  const app = createApiApp();

  return function handleVercelRequest(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      res.once('finish', done);
      res.once('close', done);
      res.once('error', done);

      try {
        req.url = normalizeVercelApiUrl(req);
        app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
      } catch (err) {
        console.error('[vynlo-vercel-api] Unhandled error:', err);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Internal server error.',
              stage: 'express_dispatch',
            }),
          );
        }
        done();
      }
    });
  };
}

let cachedHandler: ReturnType<typeof createVercelHandler> | null = null;

export default function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!cachedHandler) {
    cachedHandler = createVercelHandler();
  }
  return cachedHandler(req, res);
}
