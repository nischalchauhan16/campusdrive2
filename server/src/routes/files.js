import { Router } from 'express';
import crypto from 'node:crypto';
import { SYSTEM_PARAMS } from '../config/systemParams.js';
import { handleUploadMiddleware } from '../middleware/upload.js';
import { validateUploadedFile } from '../utils/fileValidation.js';
import { buildContentDisposition, formatBytes } from '../utils/format.js';
import { analyzePdf } from '../services/pdfSummary.js';

export function createFilesRouter({ db, storage, auth, env }) {
  const router = Router();

  router.use(auth.requireAuth);

  /**
   * GET /api/files
   * Lists only the current tenant's files.
   */
  router.get('/', async (req, res, next) => {
    try {
      const search = String(req.query.search || '');
      const type = String(req.query.type || '');
      const files = await db.listFiles(req.user.tenantId, { search, type });
      return res.json({ files });
    } catch (err) {
      return next(err);
    }
  });

  /**
   * POST /api/files
   * Multipart upload (memoryStorage -> cloud object storage, NEVER server disk).
   * - Validates allowed types (PDF, PNG, JPG, DOCX) + magic bytes
   * - Deduplicates identical content within the tenant via SHA-256
   * - Enforces 15 MB tenant quota with exact byte counts on rejection
   * - Versions existing filenames and keeps only the latest 3 versions
   * - Auto-tags & summarizes PDFs (optional AI bonus)
   */
  router.post('/', handleUploadMiddleware, async (req, res, next) => {
    try {
      const validation = validateUploadedFile(req.file);
      if (!validation.ok) {
        return res.status(validation.status).json({
          error: validation.code || 'INVALID_FILE',
          message: validation.message,
        });
      }

      const { cleanName, extension, mimeType, sizeBytes } = validation;
      const buffer = req.file.buffer;
      const tenantId = req.user.tenantId;

      // Per-tenant SHA-256 hash for bonus deduplication (preserves strict tenant isolation)
      const sha256Hash = crypto.createHash('sha256').update(buffer).digest('hex');
      const existingObject = await db.findStorageObjectByHash(tenantId, sha256Hash);
      const isDeduplicated = Boolean(existingObject);

      // Quota enforcement (reads latest exact usedBytes from storage_objects)
      const quotaBytes = SYSTEM_PARAMS.QUOTA_BYTES;
      const stats = await db.getTenantUsageStats(tenantId);
      const additionalBytes = isDeduplicated ? 0 : sizeBytes;

      if (stats.usedBytes + additionalBytes > quotaBytes) {
        const remainingBytes = Math.max(0, quotaBytes - stats.usedBytes);
        const overageBytes = stats.usedBytes + additionalBytes - quotaBytes;
        return res.status(413).json({
          error: 'QUOTA_EXCEEDED',
          message:
            `Upload rejected: exceeds your ${formatBytes(quotaBytes)} tenant quota. ` +
            `File "${cleanName}" is ${formatBytes(sizeBytes)} (${sizeBytes.toLocaleString()} bytes), ` +
            `used space is ${formatBytes(stats.usedBytes)} (${stats.usedBytes.toLocaleString()} bytes), ` +
            `remaining space is ${formatBytes(remainingBytes)} (${remainingBytes.toLocaleString()} bytes), ` +
            `over quota by ${formatBytes(overageBytes)} (${overageBytes.toLocaleString()} bytes).`,
          quota: {
            quotaBytes,
            usedBytes: stats.usedBytes,
            remainingBytes,
            fileSizeBytes: sizeBytes,
            overageBytes,
          },
        });
      }

      // Upload to REAL cloud object storage only if not already stored for this tenant
      let storageObject = existingObject;
      if (!storageObject) {
        const objectKey = `tenants/${tenantId}/${sha256Hash}.${extension}`;
        await storage.upload({ objectKey, buffer, mimeType });
        storageObject = await db.createStorageObject({
          tenantId,
          sha256Hash,
          objectKey,
          storageProvider: storage.provider,
          mimeType,
          sizeBytes,
        });
      }

      // Optional AI bonus: auto-tags & short summary for PDFs
      let aiMeta = { aiSummary: null, aiTags: [], aiSource: null };
      if (extension === 'pdf') {
        aiMeta = await analyzePdf({ buffer, filename: cleanName, env });
      }

      // Create logical file or increment version if same filename already exists
      let fileRecord = await db.findFileByName(tenantId, cleanName);
      let isNewVersion = false;
      if (!fileRecord) {
        fileRecord = await db.createFile({
          tenantId,
          name: cleanName,
          extension,
          mimeType,
          createdBy: req.user.id,
        });
      } else {
        isNewVersion = true;
      }

      const nextVersionNumber = fileRecord.currentVersion + 1;
      const version = await db.createFileVersion({
        tenantId,
        fileId: fileRecord.id,
        versionNumber: nextVersionNumber,
        storageObjectId: storageObject.id,
        sizeBytes,
        mimeType,
        isDeduplicated,
        aiSummary: aiMeta.aiSummary,
        aiTags: aiMeta.aiTags,
        aiSource: aiMeta.aiSource,
        uploadedBy: req.user.id,
        uploadedByName: req.user.name,
      });

      await db.updateFileCurrentVersion(tenantId, fileRecord.id, nextVersionNumber, mimeType);

      // Keep ONLY the latest 3 versions; delete older versions & unreferenced cloud objects
      const pruned = await db.pruneOldVersions(
        tenantId,
        fileRecord.id,
        SYSTEM_PARAMS.MAX_VERSIONS_KEPT
      );
      for (const obj of pruned.unreferencedObjects) {
        try {
          await storage.remove({ objectKey: obj.objectKey });
        } catch (err) {
          console.error('[Storage cleanup warning]', obj.objectKey, err.message);
        }
      }

      await db.recordUsageSnapshot(tenantId, isNewVersion ? 'upload_version' : 'upload');

      await db.createActivity({
        tenantId,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        action: 'upload',
        fileId: fileRecord.id,
        fileName: cleanName,
        details: {
          versionNumber: nextVersionNumber,
          sizeBytes,
          sizeFormatted: formatBytes(sizeBytes),
          isNewVersion,
          isDeduplicated,
          prunedVersions: pruned.deletedVersions.map((v) => v.versionNumber),
          storageProvider: storage.provider,
        },
      });

      const hydrated = await db.getFileById(tenantId, fileRecord.id);
      const updatedStats = await db.getTenantUsageStats(tenantId);

      return res.status(201).json({
        file: hydrated,
        version,
        deduplicated: isDeduplicated,
        prunedVersions: pruned.deletedVersions,
        usage: {
          usedBytes: updatedStats.usedBytes,
          remainingBytes: Math.max(0, quotaBytes - updatedStats.usedBytes),
          quotaBytes,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  /**
   * GET /api/files/:id
   * File metadata + versions + share links (strictly tenant-isolated).
   */
  router.get('/:id', async (req, res, next) => {
    try {
      const file = await db.getFileById(req.user.tenantId, req.params.id);
      if (!file) {
        return res.status(404).json({
          error: 'NOT_FOUND',
          message: 'File not found in your workspace.',
        });
      }
      const versions = await db.listFileVersions(req.user.tenantId, file.id);
      const shares = await db.listShareLinksForFile(req.user.tenantId, file.id);
      return res.json({ file, versions, shares });
    } catch (err) {
      return next(err);
    }
  });

  /**
   * GET /api/files/:id/download (?versionId=...)
   * Streams file bytes from cloud object storage (strictly tenant-isolated).
   */
  router.get('/:id/download', async (req, res, next) => {
    try {
      const file = await db.getFileById(req.user.tenantId, req.params.id);
      if (!file) {
        return res.status(404).json({
          error: 'NOT_FOUND',
          message: 'File not found in your workspace.',
        });
      }

      const targetVersionId = req.query.versionId ? String(req.query.versionId) : file.latestVersionId;
      const version = await db.getFileVersion(req.user.tenantId, file.id, targetVersionId);
      if (!version || !version.objectKey) {
        return res.status(404).json({
          error: 'VERSION_NOT_FOUND',
          message: 'Requested file version was not found.',
        });
      }

      const buffer = await storage.download({ objectKey: version.objectKey });

      await db.createActivity({
        tenantId: req.user.tenantId,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        action: 'download',
        fileId: file.id,
        fileName: file.name,
        details: { versionNumber: version.versionNumber, via: 'vault' },
      });

      res.setHeader('Content-Type', version.mimeType || file.mimeType);
      res.setHeader('Content-Disposition', buildContentDisposition('attachment', file.name));
      res.setHeader('Content-Length', String(buffer.length));
      return res.send(buffer);
    } catch (err) {
      return next(err);
    }
  });

  /**
   * GET /api/files/:id/preview (?versionId=...)
   * Inline stream for browser PDF & image previews (bonus feature).
   */
  router.get('/:id/preview', async (req, res, next) => {
    try {
      const file = await db.getFileById(req.user.tenantId, req.params.id);
      if (!file) {
        return res.status(404).json({
          error: 'NOT_FOUND',
          message: 'File not found in your workspace.',
        });
      }

      const targetVersionId = req.query.versionId ? String(req.query.versionId) : file.latestVersionId;
      const version = await db.getFileVersion(req.user.tenantId, file.id, targetVersionId);
      if (!version || !version.objectKey) {
        return res.status(404).json({ error: 'VERSION_NOT_FOUND', message: 'Version not found.' });
      }

      const buffer = await storage.download({ objectKey: version.objectKey });
      res.setHeader('Content-Type', version.mimeType || file.mimeType);
      res.setHeader('Content-Disposition', buildContentDisposition('inline', file.name));
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader('Cache-Control', 'private, no-store');
      return res.send(buffer);
    } catch (err) {
      return next(err);
    }
  });

  /**
   * GET /api/files/:id/versions
   */
  router.get('/:id/versions', async (req, res, next) => {
    try {
      const file = await db.getFileById(req.user.tenantId, req.params.id);
      if (!file) {
        return res.status(404).json({ error: 'NOT_FOUND', message: 'File not found in your workspace.' });
      }
      const versions = await db.listFileVersions(req.user.tenantId, file.id);
      return res.json({
        fileId: file.id,
        fileName: file.name,
        maxVersionsKept: SYSTEM_PARAMS.MAX_VERSIONS_KEPT,
        versions,
      });
    } catch (err) {
      return next(err);
    }
  });

  /**
   * POST /api/files/:id/versions/:versionId/restore
   * Restores an older version as the new latest version (reuses its cloud object — zero extra bytes!).
   */
  router.post('/:id/versions/:versionId/restore', async (req, res, next) => {
    try {
      const tenantId = req.user.tenantId;
      const file = await db.getFileById(tenantId, req.params.id);
      if (!file) {
        return res.status(404).json({ error: 'NOT_FOUND', message: 'File not found in your workspace.' });
      }

      const sourceVersion = await db.getFileVersion(tenantId, file.id, req.params.versionId);
      if (!sourceVersion) {
        return res.status(404).json({ error: 'VERSION_NOT_FOUND', message: 'Version not found.' });
      }

      const nextVersionNumber = file.currentVersion + 1;
      const restoredVersion = await db.createFileVersion({
        tenantId,
        fileId: file.id,
        versionNumber: nextVersionNumber,
        storageObjectId: sourceVersion.storageObjectId,
        sizeBytes: sourceVersion.sizeBytes,
        mimeType: sourceVersion.mimeType,
        isDeduplicated: true,
        restoredFromVersion: sourceVersion.versionNumber,
        aiSummary: sourceVersion.aiSummary,
        aiTags: sourceVersion.aiTags,
        aiSource: sourceVersion.aiSource,
        uploadedBy: req.user.id,
        uploadedByName: req.user.name,
      });

      await db.updateFileCurrentVersion(tenantId, file.id, nextVersionNumber, sourceVersion.mimeType);

      const pruned = await db.pruneOldVersions(tenantId, file.id, SYSTEM_PARAMS.MAX_VERSIONS_KEPT);
      for (const obj of pruned.unreferencedObjects) {
        try {
          await storage.remove({ objectKey: obj.objectKey });
        } catch (err) {
          console.error('[Storage cleanup warning]', obj.objectKey, err.message);
        }
      }

      await db.recordUsageSnapshot(tenantId, 'restore');

      await db.createActivity({
        tenantId,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        action: 'restore',
        fileId: file.id,
        fileName: file.name,
        details: {
          restoredFromVersion: sourceVersion.versionNumber,
          newVersionNumber: nextVersionNumber,
          prunedVersions: pruned.deletedVersions.map((v) => v.versionNumber),
        },
      });

      const updatedFile = await db.getFileById(tenantId, file.id);
      const versions = await db.listFileVersions(tenantId, file.id);

      return res.status(200).json({
        file: updatedFile,
        restoredVersion,
        versions,
        prunedVersions: pruned.deletedVersions,
      });
    } catch (err) {
      return next(err);
    }
  });

  /**
   * POST /api/files/:id/share
   * Creates an expiring share link using SYSTEM_PARAMS.SHARE_LINK_EXPIRY_MINUTES (10 min).
   */
  router.post('/:id/share', async (req, res, next) => {
    try {
      const tenantId = req.user.tenantId;
      const file = await db.getFileById(tenantId, req.params.id);
      if (!file) {
        return res.status(404).json({ error: 'NOT_FOUND', message: 'File not found in your workspace.' });
      }

      let versionId = file.latestVersionId;
      if (req.body?.versionId) {
        const v = await db.getFileVersion(tenantId, file.id, String(req.body.versionId));
        if (!v) {
          return res.status(404).json({ error: 'VERSION_NOT_FOUND', message: 'Requested version not found.' });
        }
        versionId = v.id;
      }

      const token = crypto.randomBytes(24).toString('base64url');
      const expiresAt = new Date(Date.now() + SYSTEM_PARAMS.SHARE_LINK_EXPIRY_MS);

      const share = await db.createShareLink({
        tenantId,
        fileId: file.id,
        versionId,
        token,
        createdBy: req.user.id,
        createdByName: req.user.name,
        expiresAt,
      });

      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const shareUrl = `${baseUrl}/s/${token}`;

      await db.createActivity({
        tenantId,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        action: 'share',
        fileId: file.id,
        fileName: file.name,
        details: {
          expiresAt: share.expiresAt,
          expiryMinutes: SYSTEM_PARAMS.SHARE_LINK_EXPIRY_MINUTES,
        },
      });

      return res.status(201).json({
        share: {
          ...share,
          url: shareUrl,
          expiryMinutes: SYSTEM_PARAMS.SHARE_LINK_EXPIRY_MINUTES,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  /**
   * GET /api/files/:id/shares
   */
  router.get('/:id/shares', async (req, res, next) => {
    try {
      const file = await db.getFileById(req.user.tenantId, req.params.id);
      if (!file) {
        return res.status(404).json({ error: 'NOT_FOUND', message: 'File not found in your workspace.' });
      }
      const shares = await db.listShareLinksForFile(req.user.tenantId, file.id);
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      return res.json({
        shares: shares.map((s) => ({
          ...s,
          url: `${baseUrl}/s/${s.token}`,
          expired: new Date(s.expiresAt).getTime() <= Date.now(),
        })),
      });
    } catch (err) {
      return next(err);
    }
  });

  /**
   * DELETE /api/files/:id
   * Deletes the file, all versions, and immediately frees unreferenced cloud object space.
   */
  router.delete('/:id', async (req, res, next) => {
    try {
      const tenantId = req.user.tenantId;
      const result = await db.deleteFile(tenantId, req.params.id);
      if (!result) {
        return res.status(404).json({ error: 'NOT_FOUND', message: 'File not found in your workspace.' });
      }

      let freedBytes = 0;
      for (const obj of result.unreferencedObjects) {
        freedBytes += Number(obj.sizeBytes || 0);
        try {
          await storage.remove({ objectKey: obj.objectKey });
        } catch (err) {
          console.error('[Storage cleanup warning]', obj.objectKey, err.message);
        }
      }

      await db.recordUsageSnapshot(tenantId, 'delete');

      await db.createActivity({
        tenantId,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        action: 'delete',
        fileId: result.file.id,
        fileName: result.file.name,
        details: {
          freedBytes,
          freedFormatted: formatBytes(freedBytes),
          deletedObjects: result.unreferencedObjects.length,
        },
      });

      const updatedStats = await db.getTenantUsageStats(tenantId);
      return res.json({
        deletedFile: result.file,
        freedBytes,
        freedFormatted: formatBytes(freedBytes),
        usage: {
          usedBytes: updatedStats.usedBytes,
          remainingBytes: Math.max(0, SYSTEM_PARAMS.QUOTA_BYTES - updatedStats.usedBytes),
          quotaBytes: SYSTEM_PARAMS.QUOTA_BYTES,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export function createSharesRouter({ db, auth }) {
  const router = Router();
  router.use(auth.requireAuth);

  router.delete('/:shareId', async (req, res, next) => {
    try {
      const revoked = await db.revokeShareLink(req.user.tenantId, req.params.shareId);
      if (!revoked) {
        return res.status(404).json({ error: 'NOT_FOUND', message: 'Active share link not found.' });
      }
      return res.json({ revoked });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
