import { Router } from 'express';
import { buildContentDisposition } from '../utils/format.js';

function wantsHtml(req) {
  const accept = req.headers.accept || '';
  return accept.includes('text/html') && !accept.includes('application/json');
}

function renderStatusHtml({ status, title, message }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} · CampusDrive</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; background: #f8fafc; color: #0f172a; display: grid; place-items: center; min-height: 100vh; padding: 24px; }
    .card { max-width: 460px; width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 32px; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.06); }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; }
    h1 { margin: 16px 0 8px; font-size: 22px; }
    p { margin: 0; color: #475569; line-height: 1.55; font-size: 14px; }
    .foot { margin-top: 24px; font-size: 12px; color: #94a3b8; border-top: 1px solid #f1f5f9; padding-top: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">HTTP ${status}</span>
    <h1>${title}</h1>
    <p>${message}</p>
    <div class="foot">CampusDrive · Secure Multi-tenant File Vault</div>
  </div>
</body>
</html>`;
}

export function createPublicShareRouter({ db, storage }) {
  const router = Router();

  /**
   * GET /s/:token
   * Public expiring download endpoint.
   * Returns HTTP 410 Gone with a clear message once expired or revoked.
   */
  router.get('/:token', async (req, res, next) => {
    try {
      const share = await db.getShareLinkByToken(req.params.token);
      if (!share) {
        const message = 'This share link does not exist or the file was deleted.';
        if (wantsHtml(req)) {
          return res.status(404).type('html').send(renderStatusHtml({ status: 404, title: 'Link not found', message }));
        }
        return res.status(404).json({ error: 'SHARE_NOT_FOUND', message });
      }

      if (share.revokedAt) {
        const message = 'This share link has been revoked by the workspace owner or member.';
        if (wantsHtml(req)) {
          return res.status(410).type('html').send(renderStatusHtml({ status: 410, title: 'Link revoked', message }));
        }
        return res.status(410).json({ error: 'SHARE_REVOKED', message });
      }

      const expiresMs = new Date(share.expiresAt).getTime();
      if (Date.now() > expiresMs) {
        const message = `This share link expired on ${new Date(share.expiresAt).toUTCString()}. Ask the file owner for a new link.`;
        if (wantsHtml(req)) {
          return res.status(410).type('html').send(renderStatusHtml({ status: 410, title: 'Share link expired', message }));
        }
        return res.status(410).json({
          error: 'SHARE_LINK_EXPIRED',
          message,
          expiredAt: share.expiresAt,
        });
      }

      if (!share.objectKey) {
        const message = 'The file version referenced by this link is no longer available.';
        if (wantsHtml(req)) {
          return res.status(410).type('html').send(renderStatusHtml({ status: 410, title: 'File unavailable', message }));
        }
        return res.status(410).json({ error: 'VERSION_UNAVAILABLE', message });
      }

      const buffer = await storage.download({ objectKey: share.objectKey });
      await db.incrementShareDownload(share.id);

      await db.createActivity({
        tenantId: share.tenantId,
        userId: null,
        userName: 'Public share link',
        userRole: 'guest',
        action: 'download',
        fileId: share.fileId,
        fileName: share.fileName,
        details: { versionNumber: share.versionNumber, via: 'share_link', shareId: share.id },
      });

      res.setHeader('Content-Type', share.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', buildContentDisposition('attachment', share.fileName));
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader('Cache-Control', 'no-store');
      return res.send(buffer);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
