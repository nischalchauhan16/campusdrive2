import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { getPublicSystemParams } from './config/systemParams.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createTenantsRouter } from './routes/tenants.js';
import { createFilesRouter, createSharesRouter } from './routes/files.js';
import { createPublicShareRouter } from './routes/share.js';
import { createActivityRouter } from './routes/activity.js';

export function createApp({ db, storage, env }) {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (
          env.corsOrigins.includes('*') ||
          env.corsOrigins.includes(normalized) ||
          (!env.isProd && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(normalized))
        ) {
          return callback(null, true);
        }
        return callback(new Error(`CORS origin "${origin}" is not allowed.`));
      },
      credentials: true,
      exposedHeaders: ['Content-Disposition', 'Content-Length'],
    })
  );

  app.use(express.json({ limit: '1mb' }));

  const auth = createAuthMiddleware({ db, env });

  // Mandatory root health check
  app.use('/', createHealthRouter({ env }));

  // Read-only system parameters exposed from single config file
  app.get('/api/config', (_req, res) => {
    res.json({
      ...getPublicSystemParams(),
      storageProvider: storage.provider,
      dbProvider: db.provider,
      aiEnabled: Boolean(env.hfApiToken),
    });
  });

  // Public expiring share links: GET /s/:token
  app.use('/s', createPublicShareRouter({ db, storage }));

  // Core REST API
  app.use('/api/auth', createAuthRouter({ db, auth }));
  app.use('/api/tenants', createTenantsRouter({ db, auth }));
  app.use('/api/files', createFilesRouter({ db, storage, auth, env }));
  app.use('/api/shares', createSharesRouter({ db, auth }));
  app.use('/api/activity', createActivityRouter({ db, auth }));

  // Root banner
  app.get('/', (_req, res) => {
    res.json({
      service: 'CampusDrive API',
      problem: env.problemNumber,
      health: '/health',
      config: '/api/config',
    });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
