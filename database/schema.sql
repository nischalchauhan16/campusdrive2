-- =============================================================================
-- CampusDrive · Multi-tenant SaaS File Vault
-- PostgreSQL Schema (compatible with Supabase Postgres & Neon Postgres)
-- =============================================================================

-- Needed for gen_random_uuid() on older Postgres versions (included by default in PG 13+)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Tenants (ABES clubs & departments)
CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(140) NOT NULL UNIQUE,
  invite_code VARCHAR(32) NOT NULL UNIQUE,
  quota_bytes BIGINT NOT NULL DEFAULT 15728640, -- 15 MB default from systemParams.js
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users (scoped to a single tenant; two roles: owner | member)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('owner', 'member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id);

-- 3. Content-addressed cloud object blobs (per-tenant deduplication)
--    Identical files (same sha256_hash) within the SAME tenant are stored once
--    and counted once toward quota. Scoped by tenant_id so tenants can never
--    infer or share each other's files.
CREATE TABLE IF NOT EXISTS storage_objects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sha256_hash CHAR(64) NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  storage_provider VARCHAR(32) NOT NULL,
  mime_type VARCHAR(160) NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, sha256_hash)
);

CREATE INDEX IF NOT EXISTS idx_storage_objects_tenant ON storage_objects(tenant_id);

-- 4. Logical files (unique filename per tenant)
CREATE TABLE IF NOT EXISTS files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  extension VARCHAR(16) NOT NULL,
  mime_type VARCHAR(160) NOT NULL,
  current_version INTEGER NOT NULL DEFAULT 1,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, name)
);

CREATE INDEX IF NOT EXISTS idx_files_tenant ON files(tenant_id);
CREATE INDEX IF NOT EXISTS idx_files_tenant_updated ON files(tenant_id, updated_at DESC);

-- 5. File versions (at most 3 latest versions kept per file)
CREATE TABLE IF NOT EXISTS file_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  file_id UUID NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  storage_object_id UUID NOT NULL REFERENCES storage_objects(id) ON DELETE RESTRICT,
  size_bytes BIGINT NOT NULL,
  mime_type VARCHAR(160) NOT NULL,
  is_deduplicated BOOLEAN NOT NULL DEFAULT FALSE,
  restored_from_version INTEGER,
  ai_summary TEXT,
  ai_tags TEXT[] NOT NULL DEFAULT '{}',
  ai_source VARCHAR(32),
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  uploaded_by_name VARCHAR(120) NOT NULL DEFAULT 'Unknown',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (file_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_file_versions_file ON file_versions(file_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_file_versions_object ON file_versions(storage_object_id);
CREATE INDEX IF NOT EXISTS idx_file_versions_tenant ON file_versions(tenant_id);

-- 6. Expiring public share links (10-minute default from systemParams.js)
CREATE TABLE IF NOT EXISTS share_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  file_id UUID NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  version_id UUID REFERENCES file_versions(id) ON DELETE SET NULL,
  token VARCHAR(128) NOT NULL UNIQUE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by_name VARCHAR(120) NOT NULL DEFAULT 'Unknown',
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  download_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_share_links_token ON share_links(token);
CREATE INDEX IF NOT EXISTS idx_share_links_file ON share_links(file_id);

-- 7. Tenant activity log (upload, download, share, restore, delete, etc.)
CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  user_name VARCHAR(120) NOT NULL,
  user_role VARCHAR(32) NOT NULL DEFAULT 'system',
  action VARCHAR(40) NOT NULL,
  file_id UUID,
  file_name VARCHAR(255),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_tenant_time ON activity_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_tenant_action ON activity_logs(tenant_id, action);

-- 8. Usage snapshots over time (for the bonus storage usage chart)
CREATE TABLE IF NOT EXISTS usage_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  used_bytes BIGINT NOT NULL DEFAULT 0,
  logical_bytes BIGINT NOT NULL DEFAULT 0,
  file_count INTEGER NOT NULL DEFAULT 0,
  version_count INTEGER NOT NULL DEFAULT 0,
  reason VARCHAR(60) NOT NULL DEFAULT 'snapshot',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_usage_snapshots_tenant_time ON usage_snapshots(tenant_id, recorded_at ASC);
