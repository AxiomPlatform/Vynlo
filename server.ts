import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createApiApp } from './server/app.ts';
import { attachStudyGroupsWebSocket } from './server/studyHub.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = createApiApp();
  const server = http.createServer(app);

  // Attach authenticated real-time WebSocket hub for live Study Groups
  attachStudyGroupsWebSocket(server);

  // Lightweight health check that responds immediately without waiting for Vite
  app.get('/healthz', (_req, res) => {
    res.status(200).send('ok');
  });

  if (!isProd) {
    // Initialize Vite in the background so port 3000 binds immediately on cold boots.
    // Any incoming non-API request smoothly waits until Vite middlewares are ready.
    const viteReady = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR !== 'true',
          watch: process.env.DISABLE_HMR === 'true' ? null : {},
        },
        appType: 'spa',
      }),
    );

    viteReady.catch((err) => {
      console.error('[vynlo] Failed to initialize Vite dev server:', err);
    });

    app.use((req, res, next) => {
      viteReady
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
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

startServer().catch((err) => {
  console.error('[vynlo] Fatal startup error:', err);
  process.exit(1);
});
