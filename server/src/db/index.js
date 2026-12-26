import { createPostgresRepo } from './postgresRepo.js';
import { createMemoryRepo } from './memoryRepo.js';

export function createDatabase(env) {
  if (env.dbProvider === 'postgres') {
    return createPostgresRepo({
      databaseUrl: env.databaseUrl,
      ssl: env.databaseSsl,
    });
  }

  if (env.dbProvider === 'memory') {
    if (env.isProd) {
      throw new Error('In-memory database is strictly forbidden in production.');
    }
    return createMemoryRepo();
  }

  throw new Error(`Unsupported DB_PROVIDER "${env.dbProvider}". Use "postgres" (Supabase/Neon) or "memory" (dev/test only).`);
}
