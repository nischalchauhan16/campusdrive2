import { SYSTEM_PARAMS } from '../config/systemParams.js';
import { sanitizeFilename } from './format.js';

/**
 * Extract normalized lowercase extension without leading dot.
 */
export function getExtension(filename) {
  const clean = sanitizeFilename(filename);
  const idx = clean.lastIndexOf('.');
  if (idx === -1 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase();
}

/**
 * Lightweight magic-byte check to prevent spoofed extensions (e.g. .exe renamed to .pdf).
 */
export function matchesMagicBytes(buffer, ext) {
  if (!buffer || buffer.length < 4) return false;

  // PDF: %PDF
  if (ext === 'pdf') {
    return (
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46
    );
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (ext === 'png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }

  // JPG/JPEG: FF D8 FF
  if (ext === 'jpg' || ext === 'jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  // DOCX (ZIP container): PK 03 04 (or empty/spanned PK 05 06)
  if (ext === 'docx') {
    return (
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      ((buffer[2] === 0x03 && buffer[3] === 0x04) || (buffer[2] === 0x05 && buffer[3] === 0x06))
    );
  }

  return false;
}

/**
 * Validate uploaded file against SYSTEM_PARAMS allowed types (PDF, PNG, JPG, DOCX).
 * Rejects disallowed extensions, MIME types, and spoofed file signatures.
 */
export function validateUploadedFile(file) {
  if (!file) {
    return { ok: false, status: 400, message: 'No file provided. Attach a file under the "file" field.' };
  }

  const originalName = sanitizeFilename(file.originalname);
  const ext = getExtension(originalName);
  const allowedLabel = SYSTEM_PARAMS.ALLOWED_DISPLAY_TYPES.join(', ');

  if (!ext || !SYSTEM_PARAMS.ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      ok: false,
      status: 415,
      code: 'UNSUPPORTED_FILE_TYPE',
      message: `File type ".${ext || 'unknown'}" is not allowed. Accepted types: ${allowedLabel}.`,
    };
  }

  const expectedMime = SYSTEM_PARAMS.EXTENSION_MIME_MAP[ext];
  const reportedMime = (file.mimetype || '').toLowerCase();

  // Accept exact expected MIME or generic octet-stream ONLY if magic bytes match cleanly
  const mimeAllowed =
    SYSTEM_PARAMS.ALLOWED_MIME_TYPES.includes(reportedMime) ||
    reportedMime === 'application/octet-stream' ||
    reportedMime === 'image/jpg' ||
    reportedMime === '';

  if (!mimeAllowed) {
    return {
      ok: false,
      status: 415,
      code: 'UNSUPPORTED_MIME_TYPE',
      message: `MIME type "${reportedMime}" is not allowed. Accepted types: ${allowedLabel}.`,
    };
  }

  if (!file.buffer || file.buffer.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'EMPTY_FILE',
      message: 'Uploaded file is empty (0 bytes).',
    };
  }

  if (!matchesMagicBytes(file.buffer, ext)) {
    return {
      ok: false,
      status: 415,
      code: 'INVALID_FILE_SIGNATURE',
      message: `File content does not match the ".${ext}" format. Only genuine ${allowedLabel} files are accepted.`,
    };
  }

  return {
    ok: true,
    cleanName: originalName,
    extension: ext === 'jpeg' ? 'jpg' : ext,
    mimeType: expectedMime,
    sizeBytes: file.buffer.length,
  };
}
