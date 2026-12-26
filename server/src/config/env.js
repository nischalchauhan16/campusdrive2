import dotenv from 'dotenv';
import { execSync } from 'node:child_process';
import { SYSTEM_PARAMS } from './systemParams.js';

dotenv.config();

function detectGitCommit() {
  const fromEnv =
    process.env.GIT_COMMIT ||
    process.env.RENDER_GIT_COMMIT ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    '';

  if (fromEnv.trim()) {
    return fromEnv.trim().slice(0, 7);
  }

  try {
    return execSync('git rev-parse --short HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim()
      .slice(0, 7);
  } catch {
    return 'local';
  }
}

export function loadEnv() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';

  const dbProvider = (process.env.DB_PROVIDER || (process.env.DATABASE_URL ? 'postgres' : 'memory')).toLowerCase();
  const storageProvider = (
    process.env.STORAGE_PROVIDER ||
    (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
      ? 'supabase'
      : process.env.CLOUDINARY_CLOUD_NAME
        ? 'cloudinary'
        : 'memory')
  ).toLowerCase();

  // Safety guard: never allow in-memory DB or storage in production
  if (isProd && dbProvider === 'memory') {
    throw new Error('DB_PROVIDER=memory is not allowed in production. Configure DATABASE_URL for Supabase/Neon Postgres.');
  }
  if (isProd && storageProvider === 'memory') {
    throw new Error(
      'STORAGE_PROVIDER=memory is not allowed in production. Configure Supabase Storage or Cloudinary object storage.'
    );
  }

  const jwtSecret = process.env.JWT_SECRET || (isProd ? '' : 'campusdrive-dev-secret-change-in-production');
  if (isProd && !jwtSecret) {
    throw new Error('JWT_SECRET environment variable is required in production.');
  }

  const corsRaw = [process.env.FRONTEND_URL, process.env.CORS_ORIGINS]
    .filter(Boolean)
    .join(',');

  const corsOrigins = corsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      if (s === '*') return s;
      try {
        return new URL(s).origin;
      } catch {
        return s.replace(/\/+$/, '');
      }
    });

  return {
    nodeEnv,
    isProd,
    port: Number(process.env.PORT) || 4000,
    rollNo: (process.env.ROLL_NO || '2300320100XXX').trim(),
    problemNumber: Number(process.env.PROBLEM_NUMBER) || SYSTEM_PARAMS.PROBLEM_NUMBER,
    commit: detectGitCommit(),
    jwtSecret,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
    frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, ''),
    corsOrigins: corsOrigins.length > 0 ? corsOrigins : ['http://localhost:5173', 'http://127.0.0.1:5173'],

    dbProvider,
    databaseUrl: process.env.DATABASE_URL || '',
    databaseSsl: process.env.DATABASE_SSL !== 'false',

    storageProvider,
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    supabaseBucket: process.env.SUPABASE_STORAGE_BUCKET || 'campusdrive-files',

    cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || '',
    cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || '',
    cloudinaryFolder: process.env.CLOUDINARY_FOLDER || 'campusdrive',

    hfApiToken: process.env.HF_API_TOKEN || '',
    hfSummaryModel: process.env.HF_SUMMARY_MODEL || 'facebook/bart-large-cnn',
  };
}
