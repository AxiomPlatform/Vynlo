import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from './app.ts';

const app = createApiApp();

/**
 * Vercel Serverless Function handler wrapping Vynlo's Express API app.
 * Normalizes req.url so both preserved (/api/...) and rewritten paths match Express routes.
 */
export default function handler(req: IncomingMessage, res: ServerResponse) {
  const url = req.url || '/api';
  if (!url.startsWith('/api')) {
    req.url = `/api${url.startsWith('/') ? '' : '/'}${url}`;
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
