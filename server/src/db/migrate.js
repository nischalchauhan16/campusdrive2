import { loadEnv } from '../config/env.js';
import { createDatabase } from './index.js';

async function main() {
  const env = loadEnv();
  if (env.dbProvider !== 'postgres') {
    console.error('Set DB_PROVIDER=postgres and DATABASE_URL to run migrations.');
    process.exit(1);
  }
  const db = createDatabase(env);
  await db.init();
  console.log('Database schema migrated successfully.');
  await db.close();
}

main().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
