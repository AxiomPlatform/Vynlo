import express, { type Express } from 'express';
import { createCommunitiesRouter } from './communityRoutes.ts';
import { createFeedbackRouter } from './feedbackRoutes.ts';
import { createLegalRouter } from './legalRoutes.ts';
import { createModRouter } from './modRoutes.ts';
import { createNotificationsRouter } from './notificationRoutes.ts';
import { createShowcaseRouter } from './showcaseRoutes.ts';
import { createStudyGroupsRouter } from './studyHub.ts';
import { createThemesRouter } from './themeRoutes.ts';

/**
 * Builds the Express application with all /api/* routes and security headers.
 * Shared between the standalone Node server (server.ts) and Vercel serverless (api/index.ts).
 */
export function createApiApp(): Express {
  const app = express();

  // Trust Cloud Run / Vercel / reverse-proxy headers (X-Forwarded-Host, X-Forwarded-Proto)
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Strict JSON body limit to prevent payload bloat
  app.use(express.json({ limit: '128kb' }));

  // Baseline security headers (omit X-Frame-Options so AI Studio preview iframe works cleanly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Lightweight health endpoint for verifying live API routing
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true, runtime: process.env.VERCEL ? 'vercel' : 'node' });
  });

  // Trusted backend APIs (no wildcard CORS)
  app.use('/api/communities', createCommunitiesRouter());
  app.use('/api/mod', createModRouter());
  app.use('/api/notifications', createNotificationsRouter());
  app.use('/api/showcase', createShowcaseRouter());
  app.use('/api/study-groups', createStudyGroupsRouter());
  app.use('/api/themes', createThemesRouter());
  app.use('/api/legal', createLegalRouter());
  app.use('/api/feedback', createFeedbackRouter());

  // Return JSON 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  return app;
}
