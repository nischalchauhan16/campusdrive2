/**
 * =============================================================================
 * CampusDrive — SINGLE SOURCE OF TRUTH for System Parameters (Page 1 Spec)
 * =============================================================================
 * Change any value here and restart/redeploy the server to update behavior
 * across the entire backend API AND frontend UI (exposed via GET /api/config).
 */

export const SYSTEM_PARAMS = Object.freeze({
  // Problem metadata
  PROBLEM_NUMBER: 3,
  APP_NAME: 'CampusDrive',

  // 1. Quota per tenant: 15 MB
  QUOTA_MB: 15,
  QUOTA_BYTES: 15 * 1024 * 1024, // 15,728,640 bytes

  // 2. Share-link expiry: 10 minutes
  SHARE_LINK_EXPIRY_MINUTES: 10,
  SHARE_LINK_EXPIRY_SECONDS: 10 * 60,
  SHARE_LINK_EXPIRY_MS: 10 * 60 * 1000,

  // 3. Versions kept per file: 3 (older versions are deleted automatically)
  MAX_VERSIONS_KEPT: 3,

  // 4. Allowed file types: PDF, PNG, JPG, and DOCX. Anything else is rejected.
  ALLOWED_EXTENSIONS: Object.freeze(['pdf', 'png', 'jpg', 'jpeg', 'docx']),
  ALLOWED_DISPLAY_TYPES: Object.freeze(['PDF', 'PNG', 'JPG', 'DOCX']),
  ALLOWED_MIME_TYPES: Object.freeze([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ]),

  // Mapping from normalized extension to canonical MIME type
  EXTENSION_MIME_MAP: Object.freeze({
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }),

  // Maximum single upload cap matches tenant quota
  MAX_UPLOAD_BYTES: 15 * 1024 * 1024,

  // Role names
  ROLES: Object.freeze({
    OWNER: 'owner',
    MEMBER: 'member',
  }),
});

/**
 * Safe public projection of system parameters sent to the frontend UI.
 */
export function getPublicSystemParams() {
  return {
    appName: SYSTEM_PARAMS.APP_NAME,
    problemNumber: SYSTEM_PARAMS.PROBLEM_NUMBER,
    quotaMB: SYSTEM_PARAMS.QUOTA_MB,
    quotaBytes: SYSTEM_PARAMS.QUOTA_BYTES,
    shareLinkExpiryMinutes: SYSTEM_PARAMS.SHARE_LINK_EXPIRY_MINUTES,
    maxVersionsKept: SYSTEM_PARAMS.MAX_VERSIONS_KEPT,
    allowedTypes: [...SYSTEM_PARAMS.ALLOWED_DISPLAY_TYPES],
    allowedExtensions: [...SYSTEM_PARAMS.ALLOWED_EXTENSIONS],
  };
}
