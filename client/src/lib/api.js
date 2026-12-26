const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const TOKEN_KEY = 'campusdrive_token';

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = { ...(options.headers || {}) };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!(options.body instanceof FormData) && options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json() : null;

  if (!res.ok) {
    throw new ApiError(
      data?.message || `Request failed with HTTP ${res.status}`,
      res.status,
      data
    );
  }

  return data;
}

async function fetchBlob(path) {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    let message = `Failed to load file (HTTP ${res.status})`;
    try {
      const json = await res.json();
      if (json?.message) message = json.message;
    } catch {
      // ignore non-json
    }
    throw new ApiError(message, res.status, null);
  }
  return res.blob();
}

export const api = {
  getConfig: () => request('/api/config'),
  registerTenant: (payload) =>
    request('/api/auth/register-tenant', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  joinTenant: (payload) =>
    request('/api/auth/join-tenant', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => request('/api/auth/me'),

  getUsage: (tenantId) => request(`/api/tenants/${tenantId}/usage`),
  getMembers: () => request('/api/tenants/members'),
  regenerateInviteCode: () =>
    request('/api/tenants/invite-code/regenerate', { method: 'POST' }),
  removeMember: (memberId) =>
    request(`/api/tenants/members/${memberId}`, { method: 'DELETE' }),

  listFiles: ({ search = '', type = '' } = {}) => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (type && type !== 'all') params.set('type', type);
    const qs = params.toString();
    return request(`/api/files${qs ? `?${qs}` : ''}`);
  },
  uploadFile: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/api/files', { method: 'POST', body: form });
  },
  getFile: (fileId) => request(`/api/files/${fileId}`),
  deleteFile: (fileId) => request(`/api/files/${fileId}`, { method: 'DELETE' }),
  getVersions: (fileId) => request(`/api/files/${fileId}/versions`),
  restoreVersion: (fileId, versionId) =>
    request(`/api/files/${fileId}/versions/${versionId}/restore`, { method: 'POST' }),

  createShareLink: (fileId, versionId) =>
    request(`/api/files/${fileId}/share`, {
      method: 'POST',
      body: JSON.stringify(versionId ? { versionId } : {}),
    }),
  listShares: (fileId) => request(`/api/files/${fileId}/shares`),
  revokeShareLink: (shareId) =>
    request(`/api/shares/${shareId}`, { method: 'DELETE' }),

  getActivity: ({ action = '', limit = 100 } = {}) => {
    const params = new URLSearchParams();
    if (action && action !== 'all') params.set('action', action);
    if (limit) params.set('limit', String(limit));
    return request(`/api/activity?${params.toString()}`);
  },

  downloadFileBlob: (fileId, versionId) =>
    fetchBlob(`/api/files/${fileId}/download${versionId ? `?versionId=${encodeURIComponent(versionId)}` : ''}`),
  previewFileBlob: (fileId, versionId) =>
    fetchBlob(`/api/files/${fileId}/preview${versionId ? `?versionId=${encodeURIComponent(versionId)}` : ''}`),
};

export async function triggerBrowserDownload(fileId, fileName, versionId) {
  const blob = await api.downloadFileBlob(fileId, versionId);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
