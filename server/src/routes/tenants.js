import { Router } from 'express';
import crypto from 'node:crypto';
import { SYSTEM_PARAMS } from '../config/systemParams.js';
import { formatBytes } from '../utils/format.js';

export function createTenantsRouter({ db, auth }) {
  const router = Router();

  router.use(auth.requireAuth);

  /**
   * GET /api/tenants/:id/usage
   * Strictly enforces tenant isolation: users can only query their OWN tenantId.
   */
  router.get('/:id/usage', async (req, res, next) => {
    try {
      const requestedTenantId = req.params.id;
      if (requestedTenantId !== req.user.tenantId) {
        return res.status(403).json({
          error: 'TENANT_ISOLATION_VIOLATION',
          message: 'Access denied: you cannot view usage for another tenant.',
        });
      }

      const tenant = await db.getTenantById(req.user.tenantId);
      if (!tenant) {
        return res.status(404).json({ error: 'NOT_FOUND', message: 'Tenant not found.' });
      }

      const stats = await db.getTenantUsageStats(req.user.tenantId);
      const quotaBytes = SYSTEM_PARAMS.QUOTA_BYTES;
      const remainingBytes = Math.max(0, quotaBytes - stats.usedBytes);
      const usedPercent = quotaBytes > 0 ? Math.min(100, Number(((stats.usedBytes / quotaBytes) * 100).toFixed(2))) : 0;
      const history = await db.listUsageSnapshots(req.user.tenantId, 60);

      return res.json({
        tenantId: tenant.id,
        tenantName: tenant.name,
        quotaBytes,
        quotaFormatted: formatBytes(quotaBytes),
        usedBytes: stats.usedBytes,
        usedFormatted: formatBytes(stats.usedBytes),
        remainingBytes,
        remainingFormatted: formatBytes(remainingBytes),
        usedPercent,
        logicalBytes: stats.logicalBytes,
        logicalFormatted: formatBytes(stats.logicalBytes),
        dedupSavedBytes: stats.dedupSavedBytes,
        dedupSavedFormatted: formatBytes(stats.dedupSavedBytes),
        dedupCount: stats.dedupCount,
        fileCount: stats.fileCount,
        versionCount: stats.versionCount,
        uniqueObjectCount: stats.uniqueObjectCount,
        maxVersionsKept: SYSTEM_PARAMS.MAX_VERSIONS_KEPT,
        history,
      });
    } catch (err) {
      return next(err);
    }
  });

  // List members in the authenticated user's tenant
  router.get('/members', async (req, res, next) => {
    try {
      const members = await db.listTenantMembers(req.user.tenantId);
      return res.json({ members });
    } catch (err) {
      return next(err);
    }
  });

  // Regenerate tenant invite code (owner only)
  router.post('/invite-code/regenerate', auth.requireRole(SYSTEM_PARAMS.ROLES.OWNER), async (req, res, next) => {
    try {
      const newCode = `ABES-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const updated = await db.updateTenantInviteCode(req.user.tenantId, newCode);

      await db.createActivity({
        tenantId: req.user.tenantId,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        action: 'invite_regenerated',
        details: {},
      });

      return res.json({ inviteCode: updated.inviteCode });
    } catch (err) {
      return next(err);
    }
  });

  // Remove a member from the tenant (owner only)
  router.delete('/members/:memberId', auth.requireRole(SYSTEM_PARAMS.ROLES.OWNER), async (req, res, next) => {
    try {
      const removed = await db.deleteMember(req.user.tenantId, req.params.memberId);
      if (!removed) {
        return res.status(404).json({
          error: 'NOT_FOUND',
          message: 'Member not found (owners cannot remove themselves).',
        });
      }

      await db.createActivity({
        tenantId: req.user.tenantId,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        action: 'member_removed',
        details: { removedEmail: removed.email, removedName: removed.name },
      });

      return res.json({ removed });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
