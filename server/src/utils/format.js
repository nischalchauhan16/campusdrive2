/**
 * Byte formatting & safe filename utilities.
 */

export function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num === 0) return '0 B';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(2)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export function sanitizeFilename(rawName) {
  if (!rawName || typeof rawName !== 'string') return 'untitled';
  // Strip directory components & control characters while keeping readable names
  const base = rawName.split(/[/\\]/).pop() || 'untitled';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 200) || 'untitled';
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'tenant';
}

export function buildContentDisposition(type, filename) {
  const safeAscii = sanitizeFilename(filename).replace(/[^\x20-\x7E]/g, '_').replace(/"/g, "'");
  const encoded = encodeURIComponent(sanitizeFilename(filename));
  return `${type}; filename="${safeAscii}"; filename*=UTF-8''${encoded}`;
}
