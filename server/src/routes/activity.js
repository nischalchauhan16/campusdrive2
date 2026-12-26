import { Router } from 'express';

export function createActivityRouter({ db, auth }) {
  const router = Router();
  router.use(auth.requireAuth);

  /**
   * GET /api/activity (?action=upload|download|share|restore|delete&limit=100)
   * Tenant-scoped activity log.
   */
  router.get('/', async (req, res, next) => {
    try {
      const action = String(req.query.action || '');
      const limit = Number(req.query.limit) || 100;
      const activities = await db.listActivities(req.user.tenantId, { action, limit });
      return res.json({ activities });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
