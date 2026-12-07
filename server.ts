import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createCommunitiesRouter } from './server/communityRoutes.ts';
import { createModRouter } from './server/modRoutes.ts';
import { createLegalRouter } from './server/legalRoutes.ts';
import { createNotificationsRouter } from './server/notificationRoutes.ts';
import { createShowcaseRouter } from './server/showcaseRoutes.ts';
import { attachStudyGroupsWebSocket, createStudyGroupsRouter } from './server/studyHub.ts';
import { createThemesRouter } from './server/themeRoutes.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  // Trust Cloud Run / reverse-proxy headers (X-Forwarded-Host, X-Forwarded-Proto)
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

  // Trusted backend APIs (no wildcard CORS)
  app.use('/api/communities', createCommunitiesRouter());
  app.use('/api/mod', createModRouter());
  app.use('/api/notifications', createNotificationsRouter());
  app.use('/api/showcase', createShowcaseRouter());
  app.use('/api/study-groups', createStudyGroupsRouter());
  app.use('/api/themes', createThemesRouter());
  app.use('/api/legal', createLegalRouter());

  // Attach authenticated real-time WebSocket hub for live Study Groups
  attachStudyGroupsWebSocket(server);

  // Return JSON 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexPath = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(500).send('Application build not found. Run npm run build first.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[vynlo] Server listening on http://0.0.0.0:${PORT} (${isProd ? 'prod' : 'dev'})`);
  });
}

void startServer();
