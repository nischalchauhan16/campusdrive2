import { loadEnv } from './config/env.js';
import { createDatabase } from './db/index.js';
import { createObjectStorage } from './services/storage.js';
import { createApp } from './app.js';

async function start() {
  const env = loadEnv();
  const db = createDatabase(env);
  await db.init();

  const storage = createObjectStorage(env);
  const app = createApp({ db, storage, env });

  const server = app.listen(env.port, () => {
    console.log(
      `CampusDrive API listening on http://localhost:${env.port} ` +
        `(env=${env.nodeEnv}, db=${db.provider}, storage=${storage.provider}, commit=${env.commit})`
    );
  });

  const shutdown = async () => {
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Failed to start CampusDrive API:', err);
  process.exit(1);
});
