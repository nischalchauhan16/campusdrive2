import pg from 'pg';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function mapTenant(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    inviteCode: row.invite_code,
    quotaBytes: Number(row.quota_bytes),
    createdAt: row.created_at,
  };
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    createdAt: row.created_at,
  };
}

function mapVersion(row) {
  if (!row) return null;
  return {
    id: row.id,
    tenantId: row.tenant_id,
    fileId: row.file_id,
    versionNumber: Number(row.version_number),
    storageObjectId: row.storage_object_id,
    objectKey: row.object_key,
    storageProvider: row.storage_provider,
    sha256Hash: row.sha256_hash,
    sizeBytes: Number(row.size_bytes),
    mimeType: row.mime_type,
    isDeduplicated: Boolean(row.is_deduplicated),
    restoredFromVersion: row.restored_from_version ? Number(row.restored_from_version) : null,
    aiSummary: row.ai_summary || null,
    aiTags: Array.isArray(row.ai_tags) ? row.ai_tags : [],
    aiSource: row.ai_source || null,
    uploadedBy: row.uploaded_by,
    uploadedByName: row.uploaded_by_name,
    createdAt: row.created_at,
  };
}

function mapShare(row) {
  if (!row) return null;
  return {
    id: row.id,
    tenantId: row.tenant_id,
    fileId: row.file_id,
    versionId: row.version_id,
    token: row.token,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    downloadCount: Number(row.download_count),
    createdAt: row.created_at,
  };
}

export function createPostgresRepo({ databaseUrl, ssl }) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required when DB_PROVIDER=postgres.');
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: ssl ? { rejectUnauthorized: false } : false,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  async function init() {
    // Run idempotent schema creation on startup so fresh Supabase/Neon DBs work immediately
    const schemaPath = path.resolve(__dirname, '../../../database/schema.sql');
    try {
      const sql = await fs.readFile(schemaPath, 'utf8');
      await pool.query(sql);
    } catch (err) {
      // Surface real DB errors clearly
      throw new Error(`Failed to initialize PostgreSQL schema: ${err.message}`);
    }
  }

  async function createTenantAndOwner({ name, slug, inviteCode, quotaBytes, ownerName, ownerEmail, passwordHash }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const tenantRes = await client.query(
        `INSERT INTO tenants (name, slug, invite_code, quota_bytes)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [name, slug, inviteCode, quotaBytes]
      );
      const tenant = mapTenant(tenantRes.rows[0]);

      const userRes = await client.query(
        `INSERT INTO users (tenant_id, name, email, password_hash, role)
         VALUES ($1, $2, $3, $4, 'owner')
         RETURNING *`,
        [tenant.id, ownerName, ownerEmail.toLowerCase(), passwordHash]
      );
      const user = mapUser(userRes.rows[0]);

      await client.query(
        `INSERT INTO usage_snapshots (tenant_id, used_bytes, logical_bytes, file_count, version_count, reason)
         VALUES ($1, 0, 0, 0, 0, 'tenant_created')`,
        [tenant.id]
      );

      await client.query('COMMIT');
      return { tenant, user };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async function getTenantById(id) {
    const res = await pool.query(`SELECT * FROM tenants WHERE id = $1`, [id]);
    return mapTenant(res.rows[0]);
  }

  async function getTenantByInviteCode(inviteCode) {
    const res = await pool.query(
      `SELECT * FROM tenants WHERE UPPER(invite_code) = UPPER($1)`,
      [inviteCode.trim()]
    );
    return mapTenant(res.rows[0]);
  }

  async function updateTenantInviteCode(tenantId, newCode) {
    const res = await pool.query(
      `UPDATE tenants SET invite_code = $1 WHERE id = $2 RETURNING *`,
      [newCode, tenantId]
    );
    return mapTenant(res.rows[0]);
  }

  async function createMember({ tenantId, name, email, passwordHash }) {
    const res = await pool.query(
      `INSERT INTO users (tenant_id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, 'member')
       RETURNING *`,
      [tenantId, name, email.toLowerCase(), passwordHash]
    );
    return mapUser(res.rows[0]);
  }

  async function getUserByEmail(email) {
    const res = await pool.query(`SELECT * FROM users WHERE LOWER(email) = LOWER($1)`, [email.trim()]);
    return mapUser(res.rows[0]);
  }

  async function getUserById(id, tenantId) {
    const res = await pool.query(
      `SELECT * FROM users WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId]
    );
    return mapUser(res.rows[0]);
  }

  async function listTenantMembers(tenantId) {
    const res = await pool.query(
      `SELECT id, tenant_id, name, email, role, created_at
       FROM users
       WHERE tenant_id = $1
       ORDER BY CASE WHEN role = 'owner' THEN 0 ELSE 1 END, created_at ASC`,
      [tenantId]
    );
    return res.rows.map((r) => ({
      id: r.id,
      tenantId: r.tenant_id,
      name: r.name,
      email: r.email,
      role: r.role,
      createdAt: r.created_at,
    }));
  }

  async function deleteMember(tenantId, memberId) {
    const res = await pool.query(
      `DELETE FROM users
       WHERE id = $1 AND tenant_id = $2 AND role = 'member'
       RETURNING id, name, email`,
      [memberId, tenantId]
    );
    return res.rows[0] || null;
  }

  async function getTenantUsageStats(tenantId) {
    const res = await pool.query(
      `SELECT
         COALESCE((SELECT SUM(size_bytes) FROM storage_objects WHERE tenant_id = $1), 0) AS used_bytes,
         COALESCE((SELECT COUNT(*) FROM storage_objects WHERE tenant_id = $1), 0) AS unique_object_count,
         COALESCE((SELECT SUM(size_bytes) FROM file_versions WHERE tenant_id = $1), 0) AS logical_bytes,
         COALESCE((SELECT COUNT(*) FROM file_versions WHERE tenant_id = $1), 0) AS version_count,
         COALESCE((SELECT COUNT(*) FROM files WHERE tenant_id = $1), 0) AS file_count,
         COALESCE((SELECT COUNT(*) FROM file_versions WHERE tenant_id = $1 AND is_deduplicated = TRUE), 0) AS dedup_count`,
      [tenantId]
    );
    const row = res.rows[0];
    const usedBytes = Number(row.used_bytes);
    const logicalBytes = Number(row.logical_bytes);
    return {
      usedBytes,
      logicalBytes,
      dedupSavedBytes: Math.max(0, logicalBytes - usedBytes),
      dedupCount: Number(row.dedup_count),
      uniqueObjectCount: Number(row.unique_object_count),
      versionCount: Number(row.version_count),
      fileCount: Number(row.file_count),
    };
  }

  async function recordUsageSnapshot(tenantId, reason) {
    const stats = await getTenantUsageStats(tenantId);
    const res = await pool.query(
      `INSERT INTO usage_snapshots (tenant_id, used_bytes, logical_bytes, file_count, version_count, reason)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [tenantId, stats.usedBytes, stats.logicalBytes, stats.fileCount, stats.versionCount, reason]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      usedBytes: Number(r.used_bytes),
      logicalBytes: Number(r.logical_bytes),
      fileCount: Number(r.file_count),
      versionCount: Number(r.version_count),
      reason: r.reason,
      recordedAt: r.recorded_at,
    };
  }

  async function listUsageSnapshots(tenantId, limit = 60) {
    const res = await pool.query(
      `SELECT * FROM (
         SELECT id, used_bytes, logical_bytes, file_count, version_count, reason, recorded_at
         FROM usage_snapshots
         WHERE tenant_id = $1
         ORDER BY recorded_at DESC
         LIMIT $2
       ) sub
       ORDER BY recorded_at ASC`,
      [tenantId, limit]
    );
    return res.rows.map((r) => ({
      id: r.id,
      usedBytes: Number(r.used_bytes),
      logicalBytes: Number(r.logical_bytes),
      fileCount: Number(r.file_count),
      versionCount: Number(r.version_count),
      reason: r.reason,
      recordedAt: r.recorded_at,
    }));
  }

  async function findStorageObjectByHash(tenantId, sha256Hash) {
    const res = await pool.query(
      `SELECT * FROM storage_objects WHERE tenant_id = $1 AND sha256_hash = $2`,
      [tenantId, sha256Hash]
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      tenantId: r.tenant_id,
      sha256Hash: r.sha256_hash,
      objectKey: r.object_key,
      storageProvider: r.storage_provider,
      mimeType: r.mime_type,
      sizeBytes: Number(r.size_bytes),
      createdAt: r.created_at,
    };
  }

  async function createStorageObject({ tenantId, sha256Hash, objectKey, storageProvider, mimeType, sizeBytes }) {
    const res = await pool.query(
      `INSERT INTO storage_objects (tenant_id, sha256_hash, object_key, storage_provider, mime_type, size_bytes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [tenantId, sha256Hash, objectKey, storageProvider, mimeType, sizeBytes]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      tenantId: r.tenant_id,
      sha256Hash: r.sha256_hash,
      objectKey: r.object_key,
      storageProvider: r.storage_provider,
      mimeType: r.mime_type,
      sizeBytes: Number(r.size_bytes),
      createdAt: r.created_at,
    };
  }

  async function findFileByName(tenantId, name) {
    const res = await pool.query(
      `SELECT * FROM files WHERE tenant_id = $1 AND LOWER(name) = LOWER($2)`,
      [tenantId, name]
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      tenantId: r.tenant_id,
      name: r.name,
      extension: r.extension,
      mimeType: r.mime_type,
      currentVersion: Number(r.current_version),
      createdBy: r.created_by,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  async function createFile({ tenantId, name, extension, mimeType, createdBy }) {
    const res = await pool.query(
      `INSERT INTO files (tenant_id, name, extension, mime_type, current_version, created_by)
       VALUES ($1, $2, $3, $4, 0, $5)
       RETURNING *`,
      [tenantId, name, extension, mimeType, createdBy]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      tenantId: r.tenant_id,
      name: r.name,
      extension: r.extension,
      mimeType: r.mime_type,
      currentVersion: Number(r.current_version),
      createdBy: r.created_by,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  async function updateFileCurrentVersion(tenantId, fileId, versionNumber, mimeType) {
    const res = await pool.query(
      `UPDATE files
       SET current_version = $1, mime_type = $2, updated_at = NOW()
       WHERE id = $3 AND tenant_id = $4
       RETURNING *`,
      [versionNumber, mimeType, fileId, tenantId]
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      tenantId: r.tenant_id,
      name: r.name,
      extension: r.extension,
      mimeType: r.mime_type,
      currentVersion: Number(r.current_version),
      createdBy: r.created_by,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  async function getFileById(tenantId, fileId) {
    const res = await pool.query(
      `SELECT f.*,
              fv.id AS latest_version_id,
              fv.size_bytes AS latest_size_bytes,
              fv.is_deduplicated AS latest_is_deduplicated,
              fv.ai_summary AS latest_ai_summary,
              fv.ai_tags AS latest_ai_tags,
              fv.ai_source AS latest_ai_source,
              fv.uploaded_by_name AS latest_uploaded_by_name,
              so.sha256_hash AS latest_sha256_hash,
              so.object_key AS latest_object_key,
              so.storage_provider AS latest_storage_provider,
              (SELECT COUNT(*) FROM file_versions v WHERE v.file_id = f.id AND v.tenant_id = $1) AS version_count,
              (SELECT COALESCE(SUM(v.size_bytes), 0) FROM file_versions v WHERE v.file_id = f.id AND v.tenant_id = $1) AS total_versions_bytes
       FROM files f
       LEFT JOIN file_versions fv
         ON fv.file_id = f.id AND fv.tenant_id = $1 AND fv.version_number = f.current_version
       LEFT JOIN storage_objects so
         ON so.id = fv.storage_object_id
       WHERE f.id = $2 AND f.tenant_id = $1`,
      [tenantId, fileId]
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      tenantId: r.tenant_id,
      name: r.name,
      extension: r.extension,
      mimeType: r.mime_type,
      currentVersion: Number(r.current_version),
      versionCount: Number(r.version_count),
      latestVersionId: r.latest_version_id,
      sizeBytes: Number(r.latest_size_bytes || 0),
      totalVersionsBytes: Number(r.total_versions_bytes || 0),
      isDeduplicated: Boolean(r.latest_is_deduplicated),
      sha256Hash: r.latest_sha256_hash || null,
      objectKey: r.latest_object_key || null,
      storageProvider: r.latest_storage_provider || null,
      aiSummary: r.latest_ai_summary || null,
      aiTags: Array.isArray(r.latest_ai_tags) ? r.latest_ai_tags : [],
      aiSource: r.latest_ai_source || null,
      uploadedByName: r.latest_uploaded_by_name || 'Unknown',
      createdBy: r.created_by,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  async function listFiles(tenantId, { search = '', type = '' } = {}) {
    const conditions = ['f.tenant_id = $1'];
    const params = [tenantId];

    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      conditions.push(`f.name ILIKE $${params.length}`);
    }
    if (type.trim() && type.toLowerCase() !== 'all') {
      const normalized = type.toLowerCase() === 'jpeg' ? 'jpg' : type.toLowerCase();
      params.push(normalized);
      conditions.push(`LOWER(f.extension) = $${params.length}`);
    }

    const res = await pool.query(
      `SELECT f.*,
              fv.id AS latest_version_id,
              fv.size_bytes AS latest_size_bytes,
              fv.is_deduplicated AS latest_is_deduplicated,
              fv.ai_summary AS latest_ai_summary,
              fv.ai_tags AS latest_ai_tags,
              fv.ai_source AS latest_ai_source,
              fv.uploaded_by_name AS latest_uploaded_by_name,
              so.sha256_hash AS latest_sha256_hash,
              (SELECT COUNT(*) FROM file_versions v WHERE v.file_id = f.id AND v.tenant_id = $1) AS version_count,
              (SELECT COALESCE(SUM(v.size_bytes), 0) FROM file_versions v WHERE v.file_id = f.id AND v.tenant_id = $1) AS total_versions_bytes,
              (SELECT COUNT(*) FROM share_links s WHERE s.file_id = f.id AND s.tenant_id = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()) AS active_shares
       FROM files f
       LEFT JOIN file_versions fv
         ON fv.file_id = f.id AND fv.tenant_id = $1 AND fv.version_number = f.current_version
       LEFT JOIN storage_objects so
         ON so.id = fv.storage_object_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY f.updated_at DESC`,
      params
    );

    return res.rows.map((r) => ({
      id: r.id,
      tenantId: r.tenant_id,
      name: r.name,
      extension: r.extension,
      mimeType: r.mime_type,
      currentVersion: Number(r.current_version),
      versionCount: Number(r.version_count),
      latestVersionId: r.latest_version_id,
      sizeBytes: Number(r.latest_size_bytes || 0),
      totalVersionsBytes: Number(r.total_versions_bytes || 0),
      isDeduplicated: Boolean(r.latest_is_deduplicated),
      sha256Hash: r.latest_sha256_hash || null,
      aiSummary: r.latest_ai_summary || null,
      aiTags: Array.isArray(r.latest_ai_tags) ? r.latest_ai_tags : [],
      aiSource: r.latest_ai_source || null,
      uploadedByName: r.latest_uploaded_by_name || 'Unknown',
      activeShares: Number(r.active_shares || 0),
      createdBy: r.created_by,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async function createFileVersion({
    tenantId,
    fileId,
    versionNumber,
    storageObjectId,
    sizeBytes,
    mimeType,
    isDeduplicated = false,
    restoredFromVersion = null,
    aiSummary = null,
    aiTags = [],
    aiSource = null,
    uploadedBy,
    uploadedByName,
  }) {
    const res = await pool.query(
      `INSERT INTO file_versions
         (tenant_id, file_id, version_number, storage_object_id, size_bytes, mime_type,
          is_deduplicated, restored_from_version, ai_summary, ai_tags, ai_source, uploaded_by, uploaded_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        tenantId,
        fileId,
        versionNumber,
        storageObjectId,
        sizeBytes,
        mimeType,
        isDeduplicated,
        restoredFromVersion,
        aiSummary,
        aiTags,
        aiSource,
        uploadedBy,
        uploadedByName,
      ]
    );
    const vId = res.rows[0].id;
    return getFileVersion(tenantId, fileId, vId);
  }

  async function listFileVersions(tenantId, fileId) {
    const res = await pool.query(
      `SELECT fv.*, so.object_key, so.storage_provider, so.sha256_hash
       FROM file_versions fv
       JOIN storage_objects so ON so.id = fv.storage_object_id
       WHERE fv.tenant_id = $1 AND fv.file_id = $2
       ORDER BY fv.version_number DESC`,
      [tenantId, fileId]
    );
    return res.rows.map(mapVersion);
  }

  async function getFileVersion(tenantId, fileId, versionId) {
    const res = await pool.query(
      `SELECT fv.*, so.object_key, so.storage_provider, so.sha256_hash
       FROM file_versions fv
       JOIN storage_objects so ON so.id = fv.storage_object_id
       WHERE fv.tenant_id = $1 AND fv.file_id = $2 AND fv.id = $3`,
      [tenantId, fileId, versionId]
    );
    return mapVersion(res.rows[0]);
  }

  async function pruneOldVersions(tenantId, fileId, maxVersions) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const versionsRes = await client.query(
        `SELECT id, version_number, storage_object_id
         FROM file_versions
         WHERE tenant_id = $1 AND file_id = $2
         ORDER BY version_number DESC`,
        [tenantId, fileId]
      );

      const toDelete = versionsRes.rows.slice(maxVersions);
      const deletedVersions = [];
      const candidateObjectIds = new Set();

      for (const v of toDelete) {
        await client.query(`DELETE FROM file_versions WHERE id = $1 AND tenant_id = $2`, [v.id, tenantId]);
        deletedVersions.push({ id: v.id, versionNumber: Number(v.version_number) });
        candidateObjectIds.add(v.storage_object_id);
      }

      const unreferencedObjects = [];
      for (const objId of candidateObjectIds) {
        const refRes = await client.query(
          `SELECT COUNT(*) AS cnt FROM file_versions WHERE tenant_id = $1 AND storage_object_id = $2`,
          [tenantId, objId]
        );
        if (Number(refRes.rows[0].cnt) === 0) {
          const delObj = await client.query(
            `DELETE FROM storage_objects WHERE id = $1 AND tenant_id = $2 RETURNING *`,
            [objId, tenantId]
          );
          if (delObj.rows[0]) {
            unreferencedObjects.push({
              id: delObj.rows[0].id,
              objectKey: delObj.rows[0].object_key,
              storageProvider: delObj.rows[0].storage_provider,
              sizeBytes: Number(delObj.rows[0].size_bytes),
            });
          }
        }
      }

      await client.query('COMMIT');
      return { deletedVersions, unreferencedObjects };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async function deleteFile(tenantId, fileId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const fileRes = await client.query(
        `SELECT * FROM files WHERE id = $1 AND tenant_id = $2`,
        [fileId, tenantId]
      );
      const file = fileRes.rows[0];
      if (!file) {
        await client.query('ROLLBACK');
        return null;
      }

      const objRes = await client.query(
        `SELECT DISTINCT storage_object_id FROM file_versions WHERE tenant_id = $1 AND file_id = $2`,
        [tenantId, fileId]
      );
      const candidateObjectIds = objRes.rows.map((r) => r.storage_object_id);

      await client.query(`DELETE FROM files WHERE id = $1 AND tenant_id = $2`, [fileId, tenantId]);

      const unreferencedObjects = [];
      for (const objId of candidateObjectIds) {
        const refRes = await client.query(
          `SELECT COUNT(*) AS cnt FROM file_versions WHERE tenant_id = $1 AND storage_object_id = $2`,
          [tenantId, objId]
        );
        if (Number(refRes.rows[0].cnt) === 0) {
          const delObj = await client.query(
            `DELETE FROM storage_objects WHERE id = $1 AND tenant_id = $2 RETURNING *`,
            [objId, tenantId]
          );
          if (delObj.rows[0]) {
            unreferencedObjects.push({
              id: delObj.rows[0].id,
              objectKey: delObj.rows[0].object_key,
              storageProvider: delObj.rows[0].storage_provider,
              sizeBytes: Number(delObj.rows[0].size_bytes),
            });
          }
        }
      }

      await client.query('COMMIT');
      return {
        file: {
          id: file.id,
          name: file.name,
          extension: file.extension,
          createdBy: file.created_by,
        },
        unreferencedObjects,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async function createShareLink({ tenantId, fileId, versionId, token, createdBy, createdByName, expiresAt }) {
    const res = await pool.query(
      `INSERT INTO share_links (tenant_id, file_id, version_id, token, created_by, created_by_name, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [tenantId, fileId, versionId, token, createdBy, createdByName, expiresAt]
    );
    return mapShare(res.rows[0]);
  }

  async function listShareLinksForFile(tenantId, fileId) {
    const res = await pool.query(
      `SELECT * FROM share_links
       WHERE tenant_id = $1 AND file_id = $2
       ORDER BY created_at DESC`,
      [tenantId, fileId]
    );
    return res.rows.map(mapShare);
  }

  async function getShareLinkByToken(token) {
    const res = await pool.query(
      `SELECT sl.*,
              f.name AS file_name,
              f.extension AS file_extension,
              f.mime_type AS file_mime_type,
              fv.version_number,
              fv.size_bytes,
              fv.mime_type AS version_mime_type,
              so.object_key,
              so.storage_provider
       FROM share_links sl
       JOIN files f ON f.id = sl.file_id
       LEFT JOIN file_versions fv ON fv.id = COALESCE(
         sl.version_id,
         (SELECT id FROM file_versions v2 WHERE v2.file_id = f.id ORDER BY v2.version_number DESC LIMIT 1)
       )
       LEFT JOIN storage_objects so ON so.id = fv.storage_object_id
       WHERE sl.token = $1`,
      [token]
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      ...mapShare(r),
      fileName: r.file_name,
      fileExtension: r.file_extension,
      mimeType: r.version_mime_type || r.file_mime_type,
      versionNumber: r.version_number ? Number(r.version_number) : null,
      sizeBytes: Number(r.size_bytes || 0),
      objectKey: r.object_key || null,
      storageProvider: r.storage_provider || null,
    };
  }

  async function incrementShareDownload(shareId) {
    await pool.query(
      `UPDATE share_links SET download_count = download_count + 1 WHERE id = $1`,
      [shareId]
    );
  }

  async function revokeShareLink(tenantId, shareId) {
    const res = await pool.query(
      `UPDATE share_links SET revoked_at = NOW()
       WHERE id = $1 AND tenant_id = $2 AND revoked_at IS NULL
       RETURNING *`,
      [shareId, tenantId]
    );
    return mapShare(res.rows[0]);
  }

  async function createActivity({ tenantId, userId, userName, userRole, action, fileId = null, fileName = null, details = {} }) {
    const res = await pool.query(
      `INSERT INTO activity_logs (tenant_id, user_id, user_name, user_role, action, file_id, file_name, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       RETURNING *`,
      [tenantId, userId || null, userName, userRole || 'system', action, fileId, fileName, JSON.stringify(details)]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      tenantId: r.tenant_id,
      userId: r.user_id,
      userName: r.user_name,
      userRole: r.user_role,
      action: r.action,
      fileId: r.file_id,
      fileName: r.file_name,
      details: r.details || {},
      createdAt: r.created_at,
    };
  }

  async function listActivities(tenantId, { action = '', limit = 100 } = {}) {
    const params = [tenantId];
    let filterSql = '';
    if (action.trim() && action.toLowerCase() !== 'all') {
      params.push(action.trim().toLowerCase());
      filterSql = `AND LOWER(action) = $${params.length}`;
    }
    params.push(Math.min(Number(limit) || 100, 250));

    const res = await pool.query(
      `SELECT * FROM activity_logs
       WHERE tenant_id = $1 ${filterSql}
       ORDER BY created_at DESC
       LIMIT $${params.length}`,
      params
    );
    return res.rows.map((r) => ({
      id: r.id,
      tenantId: r.tenant_id,
      userId: r.user_id,
      userName: r.user_name,
      userRole: r.user_role,
      action: r.action,
      fileId: r.file_id,
      fileName: r.file_name,
      details: r.details || {},
      createdAt: r.created_at,
    }));
  }

  async function close() {
    await pool.end();
  }

  return {
    provider: 'postgres',
    init,
    close,
    createTenantAndOwner,
    getTenantById,
    getTenantByInviteCode,
    updateTenantInviteCode,
    createMember,
    getUserByEmail,
    getUserById,
    listTenantMembers,
    deleteMember,
    getTenantUsageStats,
    recordUsageSnapshot,
    listUsageSnapshots,
    findStorageObjectByHash,
    createStorageObject,
    findFileByName,
    createFile,
    updateFileCurrentVersion,
    getFileById,
    listFiles,
    createFileVersion,
    listFileVersions,
    getFileVersion,
    pruneOldVersions,
    deleteFile,
    createShareLink,
    listShareLinksForFile,
    getShareLinkByToken,
    incrementShareDownload,
    revokeShareLink,
    createActivity,
    listActivities,
  };
}
