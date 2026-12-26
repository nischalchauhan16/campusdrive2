import multer from 'multer';
import { SYSTEM_PARAMS } from '../config/systemParams.js';
import { formatBytes } from '../utils/format.js';

/**
 * Multer configured STRICTLY with memoryStorage().
 * Uploaded file bytes stay in memory buffers and go straight to cloud object storage —
 * NEVER written to the server's local disk.
 */
export const uploadSingleFile = multer({
  storage: multer.memoryStorage(),
  limits: {
    // Allow slightly over quota so our route can return the exact quota-rejection message
    fileSize: Math.max(SYSTEM_PARAMS.MAX_UPLOAD_BYTES * 2, 30 * 1024 * 1024),
    files: 1,
  },
}).single('file');

export function handleUploadMiddleware(req, res, next) {
  uploadSingleFile(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: 'FILE_TOO_LARGE',
          message: `Uploaded file exceeds the maximum allowed upload size (${formatBytes(SYSTEM_PARAMS.QUOTA_BYTES)} tenant quota).`,
        });
      }
      return res.status(400).json({
        error: 'UPLOAD_ERROR',
        message: err.message,
      });
    }
    return next(err);
  });
}
