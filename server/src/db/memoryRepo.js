import crypto from 'node:crypto';

/**
 * Pure in-memory repository ONLY for automated tests and zero-config local preview.
 * NEVER uses the server's local disk and is explicitly BLOCKED in production (NODE_ENV=production).
 * Mirrors the exact relational behavior and strict tenant_id isolation of postgresRepo.js.
 */
export function createMemoryRepo() {
  const tenants = new Map();
  const users = new Map();
  const storageObjects = new Map();
  const files = new Map();
  const fileVersions = new Map();
  const shareLinks = new Map();
  const activities = [];
  const snapshots = [];

  const uuid = () => crypto.randomUUID();
  const now = () => new Date().toISOString();

  async function init() {}
  async function close() {}

  async function createTenantAndOwner({ name, slug, inviteCode, quotaBytes, ownerName, ownerEmail, passwordHash }) {
    for (const u of users.values()) {
      if (u.email.toLowerCase() === ownerEmail.toLowerCase()) {
        const err = new Error('Email already registered');
        err.code = '23505';
        throw err;
      }
    }
    const tenant = {
      id: uuid(),
      name,
      slug,
      inviteCode,
      quotaBytes: Number(quotaBytes),
      createdAt: now(),
    };
    tenants.set(tenant.id, tenant);

    const user = {
      id: uuid(),
      tenantId: tenant.id,
      name: ownerName,
      email: ownerEmail.toLowerCase(),
      passwordHash,
      role: 'owner',
      createdAt: now(),
    };
    users.set(user.id, user);

    snapshots.push({
      id: uuid(),
      tenantId: tenant.id,
      usedBytes: 0,
      logicalBytes: 0,
      fileCount: 0,
      versionCount: 0,
      reason: 'tenant_created',
      recordedAt: now(),
    });

    return { tenant: { ...tenant }, user: { ...user } };
  }

  async function getTenantById(id) {
    const t = tenants.get(id);
    return t ? { ...t } : null;
  }

  async function getTenantByInviteCode(inviteCode) {
    const target = inviteCode.trim().toUpperCase();
    for (const t of tenants.values()) {
      if (t.inviteCode.toUpperCase() === target) return { ...t };
    }
    return null;
  }

  async function updateTenantInviteCode(tenantId, newCode) {
    const t = tenants.get(tenantId);
    if (!t) return null;
    t.inviteCode = newCode;
    return { ...t };
  }

  async function createMember({ tenantId, name, email, passwordHash }) {
    for (const u of users.values()) {
      if (u.email.toLowerCase() === email.toLowerCase()) {
        const err = new Error('Email already registered');
        err.code = '23505';
        throw err;
      }
    }
    const user = {
      id: uuid(),
      tenantId,
      name,
      email: email.toLowerCase(),
      passwordHash,
      role: 'member',
      createdAt: now(),
    };
    users.set(user.id, user);
    return { ...user };
  }

  async function getUserByEmail(email) {
    const target = email.trim().toLowerCase();
    for (const u of users.values()) {
      if (u.email.toLowerCase() === target) return { ...u };
    }
    return null;
  }

  async function getUserById(id, tenantId) {
    const u = users.get(id);
    if (!u || u.tenantId !== tenantId) return null;
    return { ...u };
  }

  async function listTenantMembers(tenantId) {
    return [...users.values()]
      .filter((u) => u.tenantId === tenantId)
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === 'owner' ? -1 : 1;
        return a.createdAt.localeCompare(b.createdAt);
      })
      .map(({ passwordHash: _, ...rest }) => rest);
  }

  async function deleteMember(tenantId, memberId) {
    const u = users.get(memberId);
    if (!u || u.tenantId !== tenantId || u.role !== 'member') return null;
    users.delete(memberId);
    return { id: u.id, name: u.name, email: u.email };
  }

  async function getTenantUsageStats(tenantId) {
    const objs = [...storageObjects.values()].filter((o) => o.tenantId === tenantId);
    const vers = [...fileVersions.values()].filter((v) => v.tenantId === tenantId);
    const fls = [...files.values()].filter((f) => f.tenantId === tenantId);
    const usedBytes = objs.reduce((sum, o) => sum + Number(o.sizeBytes), 0);
    const logicalBytes = vers.reduce((sum, v) => sum + Number(v.sizeBytes), 0);
    return {
      usedBytes,
      logicalBytes,
      dedupSavedBytes: Math.max(0, logicalBytes - usedBytes),
      dedupCount: vers.filter((v) => v.isDeduplicated).length,
      uniqueObjectCount: objs.length,
      versionCount: vers.length,
      fileCount: fls.length,
    };
  }

  async function recordUsageSnapshot(tenantId, reason) {
    const stats = await getTenantUsageStats(tenantId);
    const snap = {
      id: uuid(),
      tenantId,
      usedBytes: stats.usedBytes,
      logicalBytes: stats.logicalBytes,
      fileCount: stats.fileCount,
      versionCount: stats.versionCount,
      reason,
      recordedAt: now(),
    };
    snapshots.push(snap);
    return { ...snap };
  }

  async function listUsageSnapshots(tenantId, limit = 60) {
    return snapshots
      .filter((s) => s.tenantId === tenantId)
      .slice(-limit)
      .map((s) => ({ ...s }));
  }

  async function findStorageObjectByHash(tenantId, sha256Hash) {
    for (const o of storageObjects.values()) {
      if (o.tenantId === tenantId && o.sha256Hash === sha256Hash) return { ...o };
    }
    return null;
  }

  async function createStorageObject({ tenantId, sha256Hash, objectKey, storageProvider, mimeType, sizeBytes }) {
    const obj = {
      id: uuid(),
      tenantId,
      sha256Hash,
      objectKey,
      storageProvider,
      mimeType,
      sizeBytes: Number(sizeBytes),
      createdAt: now(),
    };
    storageObjects.set(obj.id, obj);
    return { ...obj };
  }

  async function findFileByName(tenantId, name) {
    const target = name.toLowerCase();
    for (const f of files.values()) {
      if (f.tenantId === tenantId && f.name.toLowerCase() === target) return { ...f };
    }
    return null;
  }

  async function createFile({ tenantId, name, extension, mimeType, createdBy }) {
    const file = {
      id: uuid(),
      tenantId,
      name,
      extension,
      mimeType,
      currentVersion: 0,
      createdBy,
      createdAt: now(),
      updatedAt: now(),
    };
    files.set(file.id, file);
    return { ...file };
  }

  async function updateFileCurrentVersion(tenantId, fileId, versionNumber, mimeType) {
    const f = files.get(fileId);
    if (!f || f.tenantId !== tenantId) return null;
    f.currentVersion = versionNumber;
    f.mimeType = mimeType;
    f.updatedAt = now();
    return { ...f };
  }

  function hydrateVersion(v) {
    const obj = storageObjects.get(v.storageObjectId);
    return {
      ...v,
      objectKey: obj?.objectKey || null,
      storageProvider: obj?.storageProvider || null,
      sha256Hash: obj?.sha256Hash || null,
    };
  }

  async function getFileById(tenantId, fileId) {
    const f = files.get(fileId);
    if (!f || f.tenantId !== tenantId) return null;
    const vers = [...fileVersions.values()]
      .filter((v) => v.tenantId === tenantId && v.fileId === fileId)
      .sort((a, b) => b.versionNumber - a.versionNumber);
    const latest = vers.find((v) => v.versionNumber === f.currentVersion) || vers[0] || null;
    const obj = latest ? storageObjects.get(latest.storageObjectId) : null;
    return {
      ...f,
      versionCount: vers.length,
      latestVersionId: latest?.id || null,
      sizeBytes: latest ? Number(latest.sizeBytes) : 0,
      totalVersionsBytes: vers.reduce((sum, v) => sum + Number(v.sizeBytes), 0),
      isDeduplicated: Boolean(latest?.isDeduplicated),
      sha256Hash: obj?.sha256Hash || null,
      objectKey: obj?.objectKey || null,
      storageProvider: obj?.storageProvider || null,
      aiSummary: latest?.aiSummary || null,
      aiTags: latest?.aiTags || [],
      aiSource: latest?.aiSource || null,
      uploadedByName: latest?.uploadedByName || 'Unknown',
    };
  }

  async function listFiles(tenantId, { search = '', type = '' } = {}) {
    const needle = search.trim().toLowerCase();
    const normType = type.trim().toLowerCase() === 'jpeg' ? 'jpg' : type.trim().toLowerCase();
    const results = [];
    for (const f of files.values()) {
      if (f.tenantId !== tenantId) continue;
      if (needle && !f.name.toLowerCase().includes(needle)) continue;
      if (normType && normType !== 'all' && f.extension.toLowerCase() !== normType) continue;
      const hydrated = await getFileById(tenantId, f.id);
      const activeShares = [...shareLinks.values()].filter(
        (s) => s.tenantId === tenantId && s.fileId === f.id && !s.revokedAt && new Date(s.expiresAt).getTime() > Date.now()
      ).length;
      results.push({ ...hydrated, activeShares });
    }
    return results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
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
    const v = {
      id: uuid(),
      tenantId,
      fileId,
      versionNumber: Number(versionNumber),
      storageObjectId,
      sizeBytes: Number(sizeBytes),
      mimeType,
      isDeduplicated: Boolean(isDeduplicated),
      restoredFromVersion: restoredFromVersion ? Number(restoredFromVersion) : null,
      aiSummary,
      aiTags: Array.isArray(aiTags) ? [...aiTags] : [],
      aiSource,
      uploadedBy,
      uploadedByName: uploadedByName || 'Unknown',
      createdAt: now(),
    };
    fileVersions.set(v.id, v);
    return hydrateVersion(v);
  }

  async function listFileVersions(tenantId, fileId) {
    return [...fileVersions.values()]
      .filter((v) => v.tenantId === tenantId && v.fileId === fileId)
      .sort((a, b) => b.versionNumber - a.versionNumber)
      .map(hydrateVersion);
  }

  async function getFileVersion(tenantId, fileId, versionId) {
    const v = fileVersions.get(versionId);
    if (!v || v.tenantId !== tenantId || v.fileId !== fileId) return null;
    return hydrateVersion(v);
  }

  async function pruneOldVersions(tenantId, fileId, maxVersions) {
    const vers = [...fileVersions.values()]
      .filter((v) => v.tenantId === tenantId && v.fileId === fileId)
      .sort((a, b) => b.versionNumber - a.versionNumber);
    const toDelete = vers.slice(maxVersions);
    const deletedVersions = [];
    const candidateObjectIds = new Set();

    for (const v of toDelete) {
      fileVersions.delete(v.id);
      deletedVersions.push({ id: v.id, versionNumber: v.versionNumber });
      candidateObjectIds.add(v.storageObjectId);
    }

    const unreferencedObjects = [];
    for (const objId of candidateObjectIds) {
      const stillReferenced = [...fileVersions.values()].some(
        (v) => v.tenantId === tenantId && v.storageObjectId === objId
      );
      if (!stillReferenced) {
        const obj = storageObjects.get(objId);
        if (obj && obj.tenantId === tenantId) {
          storageObjects.delete(objId);
          unreferencedObjects.push({
            id: obj.id,
            objectKey: obj.objectKey,
            storageProvider: obj.storageProvider,
            sizeBytes: obj.sizeBytes,
          });
        }
      }
    }

    return { deletedVersions, unreferencedObjects };
  }

  async function deleteFile(tenantId, fileId) {
    const f = files.get(fileId);
    if (!f || f.tenantId !== tenantId) return null;

    const vers = [...fileVersions.values()].filter((v) => v.tenantId === tenantId && v.fileId === fileId);
    const candidateObjectIds = new Set(vers.map((v) => v.storageObjectId));

    for (const v of vers) fileVersions.delete(v.id);
    for (const [sid, s] of shareLinks.entries()) {
      if (s.tenantId === tenantId && s.fileId === fileId) shareLinks.delete(sid);
    }
    files.delete(fileId);

    const unreferencedObjects = [];
    for (const objId of candidateObjectIds) {
      const stillReferenced = [...fileVersions.values()].some(
        (v) => v.tenantId === tenantId && v.storageObjectId === objId
      );
      if (!stillReferenced) {
        const obj = storageObjects.get(objId);
        if (obj && obj.tenantId === tenantId) {
          storageObjects.delete(objId);
          unreferencedObjects.push({
            id: obj.id,
            objectKey: obj.objectKey,
            storageProvider: obj.storageProvider,
            sizeBytes: obj.sizeBytes,
          });
        }
      }
    }

    return {
      file: { id: f.id, name: f.name, extension: f.extension, createdBy: f.createdBy },
      unreferencedObjects,
    };
  }

  async function createShareLink({ tenantId, fileId, versionId, token, createdBy, createdByName, expiresAt }) {
    const s = {
      id: uuid(),
      tenantId,
      fileId,
      versionId,
      token,
      createdBy,
      createdByName,
      expiresAt: expiresAt instanceof Date ? expiresAt.toISOString() : expiresAt,
      revokedAt: null,
      downloadCount: 0,
      createdAt: now(),
    };
    shareLinks.set(s.id, s);
    return { ...s };
  }

  async function listShareLinksForFile(tenantId, fileId) {
    return [...shareLinks.values()]
      .filter((s) => s.tenantId === tenantId && s.fileId === fileId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((s) => ({ ...s }));
  }

  async function getShareLinkByToken(token) {
    for (const s of shareLinks.values()) {
      if (s.token !== token) continue;
      const f = files.get(s.fileId);
      if (!f) return null;
      let v = s.versionId ? fileVersions.get(s.versionId) : null;
      if (!v) {
        v = [...fileVersions.values()]
          .filter((item) => item.fileId === f.id)
          .sort((a, b) => b.versionNumber - a.versionNumber)[0] || null;
      }
      const obj = v ? storageObjects.get(v.storageObjectId) : null;
      return {
        ...s,
        fileName: f.name,
        fileExtension: f.extension,
        mimeType: v?.mimeType || f.mimeType,
        versionNumber: v?.versionNumber || null,
        sizeBytes: v ? Number(v.sizeBytes) : 0,
        objectKey: obj?.objectKey || null,
        storageProvider: obj?.storageProvider || null,
      };
    }
    return null;
  }

  async function incrementShareDownload(shareId) {
    const s = shareLinks.get(shareId);
    if (s) s.downloadCount += 1;
  }

  async function revokeShareLink(tenantId, shareId) {
    const s = shareLinks.get(shareId);
    if (!s || s.tenantId !== tenantId || s.revokedAt) return null;
    s.revokedAt = now();
    return { ...s };
  }

  async function createActivity({ tenantId, userId, userName, userRole, action, fileId = null, fileName = null, details = {} }) {
    const entry = {
      id: uuid(),
      tenantId,
      userId: userId || null,
      userName,
      userRole: userRole || 'system',
      action,
      fileId,
      fileName,
      details,
      createdAt: now(),
    };
    activities.push(entry);
    return { ...entry };
  }

  async function listActivities(tenantId, { action = '', limit = 100 } = {}) {
    const normAction = action.trim().toLowerCase();
    return activities
      .filter((a) => a.tenantId === tenantId && (!normAction || normAction === 'all' || a.action.toLowerCase() === normAction))
      .slice(-Math.min(Number(limit) || 100, 250))
      .reverse()
      .map((a) => ({ ...a }));
  }

  return {
    provider: 'memory',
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
