import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROTOCOL_VERSION } from './src/multiplayer/types';
import { MultiplayerServer } from './server/MultiplayerServer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  const allowedOrigins: string[] = [];
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    allowedOrigins.push(process.env.APP_URL.trim());
  }
  if (process.env.MULTIPLAYER_CORS_ORIGINS) {
    for (const o of process.env.MULTIPLAYER_CORS_ORIGINS.split(',')) {
      const trimmed = o.trim();
      if (trimmed) allowedOrigins.push(trimmed);
    }
  }
  if (allowedOrigins.length > 0) {
    allowedOrigins.push(`http://localhost:${port}`, `http://127.0.0.1:${port}`);
  }

  const httpServer = http.createServer(app);
  const mpServer = new MultiplayerServer(httpServer, { allowedOrigins });

  app.get('/api/health', (_req, res) => {
    const stats = mpServer.getStats();
    res.json({
      ok: true,
      status: 'healthy',
      protocolVersion: PROTOCOL_VERSION,
      uptimeSec: Math.round(process.uptime()),
      activeRooms: stats.activeRooms,
      connectedPlayers: stats.connectedPlayers,
      timestamp: Date.now(),
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  await new Promise<void>((resolve) => {
    httpServer.listen(port, '0.0.0.0', () => {
      console.log(`Drift Race Nepal server listening on http://0.0.0.0:${port}`);
      resolve();
    });
  });

  const shutdown = async () => {
    await mpServer.close();
    httpServer.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

startServer().catch((err) => {
  console.error('Failed to start Drift Race Nepal server:', err);
  process.exit(1);
});
