import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createMemoryRepo } from '../src/db/memoryRepo.js';
import { createObjectStorage } from '../src/services/storage.js';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { SYSTEM_PARAMS } from '../src/config/systemParams.js';

function makeEnv(overrides = {}) {
  return {
    nodeEnv: 'test',
    isProd: false,
    port: 0,
    rollNo: '2300320100147',
    problemNumber: 3,
    commit: 'abc1234',
    jwtSecret: 'test-jwt-secret-key-for-campusdrive',
    jwtExpiresIn: '1h',
    frontendUrl: 'http://localhost:5173',
    corsOrigins: ['http://localhost:5173'],
    dbProvider: 'memory',
    storageProvider: 'memory',
    hfApiToken: '',
    hfSummaryModel: 'facebook/bart-large-cnn',
    ...overrides,
  };
}

function makePdfBuffer(label = 'hello', targetSize = 0) {
  const header = Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${label}\n`);
  const footer = Buffer.from('\n%%EOF\n');
  if (targetSize <= header.length + footer.length) {
    return Buffer.concat([header, footer]);
  }
  const pad = Buffer.alloc(targetSize - header.length - footer.length, 0x20);
  return Buffer.concat([header, pad, footer]);
}

function makePngBuffer(byte = 0x01) {
  return Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, byte, byte, 0x00, 0x00]);
}

function makeJpgBuffer(byte = 0x02) {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, byte, byte]);
}

function makeDocxBuffer(label = 'docx') {
  return Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(`-content-${label}`)]);
}

async function createTestServer() {
  const env = makeEnv();
  const db = createMemoryRepo();
  await db.init();
  const storage = createObjectStorage(env);
  const app = createApp({ db, storage, env });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    db,
    storage,
    env,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function uploadFile(baseUrl, token, filename, buffer, mimeType) {
  const form = new FormData();
  const blob = new Blob([buffer], { type: mimeType });
  form.append('file', blob, filename);
  return fetch(`${baseUrl}/api/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
}

test('GET /health returns exact required JSON and /api/config reflects page 1 params', async () => {
  const ctx = await createTestServer();
  try {
    const hRes = await fetch(`${ctx.baseUrl}/health`);
    assert.equal(hRes.status, 200);
    const hJson = await hRes.json();
    assert.deepEqual(hJson, {
      roll_no: '2300320100147',
      problem: 3,
      commit: 'abc1234',
    });

    const cRes = await fetch(`${ctx.baseUrl}/api/config`);
    assert.equal(cRes.status, 200);
    const cJson = await cRes.json();
    assert.equal(cJson.quotaMB, 15);
    assert.equal(cJson.quotaBytes, 15 * 1024 * 1024);
    assert.equal(cJson.shareLinkExpiryMinutes, 10);
    assert.equal(cJson.maxVersionsKept, 3);
    assert.deepEqual(cJson.allowedTypes, ['PDF', 'PNG', 'JPG', 'DOCX']);
  } finally {
    await ctx.close();
  }
});

test('Full multi-tenant lifecycle: signup, invite join, RBAC, isolation, types, quota, versioning, dedup, share expiry, activity', async () => {
  const ctx = await createTestServer();
  try {
    // 1. Register Tenant A (Owner)
    const regA = await fetch(`${ctx.baseUrl}/api/auth/register-tenant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenantName: 'ABES ACM Club',
        name: 'Aarav Sharma',
        email: 'aarav@abes.ac.in',
        password: 'password123',
      }),
    });
    assert.equal(regA.status, 201);
    const tenantAData = await regA.json();
    assert.equal(tenantAData.user.role, 'owner');
    assert.ok(tenantAData.tenant.inviteCode.startsWith('ABES-'));

    // 2. Join Tenant A as Member with invite code
    const badJoin = await fetch(`${ctx.baseUrl}/api/auth/join-tenant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: 'ABES-INVALID',
        name: 'Wrong',
        email: 'wrong@abes.ac.in',
        password: 'password123',
      }),
    });
    assert.equal(badJoin.status, 404);

    const joinA = await fetch(`${ctx.baseUrl}/api/auth/join-tenant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: tenantAData.tenant.inviteCode,
        name: 'Riya Verma',
        email: 'riya@abes.ac.in',
        password: 'password123',
      }),
    });
    assert.equal(joinA.status, 201);
    const memberAData = await joinA.json();
    assert.equal(memberAData.user.role, 'member');

    // Member cannot regenerate invite code
    const forbiddenRegen = await fetch(`${ctx.baseUrl}/api/tenants/invite-code/regenerate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${memberAData.token}` },
    });
    assert.equal(forbiddenRegen.status, 403);

    // Owner can regenerate invite code
    const ownerRegen = await fetch(`${ctx.baseUrl}/api/tenants/invite-code/regenerate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tenantAData.token}` },
    });
    assert.equal(ownerRegen.status, 200);

    // 3. Register Tenant B (Owner)
    const regB = await fetch(`${ctx.baseUrl}/api/auth/register-tenant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenantName: 'ABES Robotics Club',
        name: 'Kabir Mehta',
        email: 'kabir@abes.ac.in',
        password: 'password123',
      }),
    });
    assert.equal(regB.status, 201);
    const tenantBData = await regB.json();

    // 4. Allowed & disallowed file types (including spoofed PDF)
    const badTxt = await uploadFile(
      ctx.baseUrl,
      tenantAData.token,
      'notes.txt',
      Buffer.from('plain text'),
      'text/plain'
    );
    assert.equal(badTxt.status, 415);

    const badExe = await uploadFile(
      ctx.baseUrl,
      tenantAData.token,
      'malware.exe',
      Buffer.from('MZ12345'),
      'application/octet-stream'
    );
    assert.equal(badExe.status, 415);

    const spoofPdf = await uploadFile(
      ctx.baseUrl,
      tenantAData.token,
      'fake.pdf',
      Buffer.from('not really a pdf at all'),
      'application/pdf'
    );
    assert.equal(spoofPdf.status, 415);

    const okPng = await uploadFile(ctx.baseUrl, tenantAData.token, 'poster.png', makePngBuffer(), 'image/png');
    assert.equal(okPng.status, 201);

    const okJpg = await uploadFile(ctx.baseUrl, tenantAData.token, 'photo.jpg', makeJpgBuffer(), 'image/jpeg');
    assert.equal(okJpg.status, 201);

    const okDocx = await uploadFile(
      ctx.baseUrl,
      tenantAData.token,
      'minutes.docx',
      makeDocxBuffer('v1'),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    assert.equal(okDocx.status, 201);

    const pngId = (await okPng.json()).file.id;

    // 5. Strict tenant isolation
    const listB = await (
      await fetch(`${ctx.baseUrl}/api/files`, {
        headers: { Authorization: `Bearer ${tenantBData.token}` },
      })
    ).json();
    assert.equal(listB.files.length, 0);

    for (const [method, path] of [
      ['GET', `/api/files/${pngId}`],
      ['GET', `/api/files/${pngId}/download`],
      ['GET', `/api/files/${pngId}/preview`],
      ['POST', `/api/files/${pngId}/share`],
      ['DELETE', `/api/files/${pngId}`],
    ]) {
      const r = await fetch(`${ctx.baseUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${tenantBData.token}` },
      });
      assert.equal(r.status, 404, `Tenant B must not access ${method} ${path}`);
    }

    const crossUsage = await fetch(`${ctx.baseUrl}/api/tenants/${tenantAData.tenant.id}/usage`, {
      headers: { Authorization: `Bearer ${tenantBData.token}` },
    });
    assert.equal(crossUsage.status, 403);

    // 6. Versioning: upload 4 distinct versions of report.pdf -> keep only v2, v3, v4
    const v1Buf = makePdfBuffer('version-1', 1000);
    const v2Buf = makePdfBuffer('version-2', 2000);
    const v3Buf = makePdfBuffer('version-3', 3000);
    const v4Buf = makePdfBuffer('version-4', 4000);

    const r1 = await (await uploadFile(ctx.baseUrl, tenantAData.token, 'report.pdf', v1Buf, 'application/pdf')).json();
    const fileId = r1.file.id;
    const v1ObjectKey = r1.version.objectKey;
    assert.equal(r1.version.versionNumber, 1);

    const r2 = await (await uploadFile(ctx.baseUrl, tenantAData.token, 'report.pdf', v2Buf, 'application/pdf')).json();
    const v2Id = r2.version.id;
    assert.equal(r2.version.versionNumber, 2);

    const r3 = await (await uploadFile(ctx.baseUrl, tenantAData.token, 'report.pdf', v3Buf, 'application/pdf')).json();
    assert.equal(r3.version.versionNumber, 3);

    const r4 = await (await uploadFile(ctx.baseUrl, tenantAData.token, 'report.pdf', v4Buf, 'application/pdf')).json();
    assert.equal(r4.version.versionNumber, 4);
    assert.deepEqual(
      r4.prunedVersions.map((v) => v.versionNumber),
      [1]
    );
    // v1's unreferenced blob MUST be removed from object storage!
    assert.equal(ctx.storage._has(v1ObjectKey), false);

    const versList = await (
      await fetch(`${ctx.baseUrl}/api/files/${fileId}/versions`, {
        headers: { Authorization: `Bearer ${tenantAData.token}` },
      })
    ).json();
    assert.deepEqual(
      versList.versions.map((v) => v.versionNumber),
      [4, 3, 2]
    );

    // Restore v2 -> creates v5 and keeps [5, 4, 3]
    const restoreRes = await fetch(`${ctx.baseUrl}/api/files/${fileId}/versions/${v2Id}/restore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tenantAData.token}` },
    });
    assert.equal(restoreRes.status, 200);
    const restoreJson = await restoreRes.json();
    assert.equal(restoreJson.restoredVersion.versionNumber, 5);
    assert.equal(restoreJson.restoredVersion.restoredFromVersion, 2);
    assert.deepEqual(
      restoreJson.versions.map((v) => v.versionNumber),
      [5, 4, 3]
    );

    // Verify preview returns inline header and restored v2 bytes
    const prevRes = await fetch(`${ctx.baseUrl}/api/files/${fileId}/preview`, {
      headers: { Authorization: `Bearer ${tenantAData.token}` },
    });
    assert.equal(prevRes.status, 200);
    assert.ok(prevRes.headers.get('content-disposition').startsWith('inline;'));
    assert.equal((await prevRes.arrayBuffer()).byteLength, 2000);

    // 7. Deduplication: upload identical v4Buf under a NEW filename -> 0 extra bytes counted!
    const beforeDedup = await (
      await fetch(`${ctx.baseUrl}/api/tenants/${tenantAData.tenant.id}/usage`, {
        headers: { Authorization: `Bearer ${tenantAData.token}` },
      })
    ).json();

    const dedupRes = await uploadFile(ctx.baseUrl, tenantAData.token, 'report-copy.pdf', v4Buf, 'application/pdf');
    assert.equal(dedupRes.status, 201);
    const dedupJson = await dedupRes.json();
    assert.equal(dedupJson.deduplicated, true);

    const afterDedup = await (
      await fetch(`${ctx.baseUrl}/api/tenants/${tenantAData.tenant.id}/usage`, {
        headers: { Authorization: `Bearer ${tenantAData.token}` },
      })
    ).json();
    assert.equal(afterDedup.usedBytes, beforeDedup.usedBytes);
    assert.ok(afterDedup.dedupSavedBytes >= 4000);

    // Identical content in Tenant B must be stored independently (no cross-tenant dedup leak)
    const tenantBDedup = await (
      await uploadFile(ctx.baseUrl, tenantBData.token, 'b-report.pdf', v4Buf, 'application/pdf')
    ).json();
    assert.equal(tenantBDedup.deduplicated, false);

    // 8. Quota rejection with exact numbers & immediate space freeing on delete
    const bigBuf = makePdfBuffer('big-file', SYSTEM_PARAMS.QUOTA_BYTES - 1024);
    const hugeUpload = await uploadFile(ctx.baseUrl, tenantAData.token, 'too-big.pdf', bigBuf, 'application/pdf');
    assert.equal(hugeUpload.status, 413);
    const hugeJson = await hugeUpload.json();
    assert.equal(hugeJson.error, 'QUOTA_EXCEEDED');
    assert.ok(hugeJson.quota.overageBytes > 0);
    assert.ok(hugeJson.quota.usedBytes === afterDedup.usedBytes);
    assert.ok(hugeJson.quota.remainingBytes === SYSTEM_PARAMS.QUOTA_BYTES - afterDedup.usedBytes);
    assert.match(hugeJson.message, /bytes/);

    // Upload a valid 10 MB file in Tenant B, then delete and verify space freed immediately
    const tenMB = makePdfBuffer('ten-mb', 10 * 1024 * 1024);
    const bBig = await uploadFile(ctx.baseUrl, tenantBData.token, 'ten-mb.pdf', tenMB, 'application/pdf');
    assert.equal(bBig.status, 201);
    const bBigId = (await bBig.json()).file.id;

    // Another 6 MB file should cross 15 MB quota
    const sixMB = makePdfBuffer('six-mb', 6 * 1024 * 1024);
    const bCross = await uploadFile(ctx.baseUrl, tenantBData.token, 'six-mb.pdf', sixMB, 'application/pdf');
    assert.equal(bCross.status, 413);

    // Deleting ten-mb.pdf frees 10 MB at once
    const delRes = await fetch(`${ctx.baseUrl}/api/files/${bBigId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tenantBData.token}` },
    });
    assert.equal(delRes.status, 200);
    const delJson = await delRes.json();
    assert.equal(delJson.freedBytes, 10 * 1024 * 1024);

    // Now six-mb.pdf succeeds!
    const bRetry = await uploadFile(ctx.baseUrl, tenantBData.token, 'six-mb.pdf', sixMB, 'application/pdf');
    assert.equal(bRetry.status, 201);

    // 9. Expiring share links (10 min expiry -> 410 after expiry)
    const shareRes = await fetch(`${ctx.baseUrl}/api/files/${fileId}/share`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tenantAData.token}` },
    });
    assert.equal(shareRes.status, 201);
    const shareJson = await shareRes.json();
    assert.equal(shareJson.share.expiryMinutes, 10);

    // Works before expiry
    const pubDownload = await fetch(`${ctx.baseUrl}/s/${shareJson.share.token}`);
    assert.equal(pubDownload.status, 200);
    assert.equal((await pubDownload.arrayBuffer()).byteLength, 2000);

    // Force-expire the share link in DB via a new expired share record
    const expiredToken = 'expired-test-token-12345';
    await ctx.db.createShareLink({
      tenantId: tenantAData.tenant.id,
      fileId,
      versionId: restoreJson.restoredVersion.id,
      token: expiredToken,
      createdBy: tenantAData.user.id,
      createdByName: tenantAData.user.name,
      expiresAt: new Date(Date.now() - 60_000),
    });
    const expRes = await fetch(`${ctx.baseUrl}/s/${expiredToken}`);
    assert.equal(expRes.status, 410);
    const expJson = await expRes.json();
    assert.equal(expJson.error, 'SHARE_LINK_EXPIRED');

    // Revoking active share link also returns 410
    const revRes = await fetch(`${ctx.baseUrl}/api/shares/${shareJson.share.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tenantAData.token}` },
    });
    assert.equal(revRes.status, 200);
    const afterRevRes = await fetch(`${ctx.baseUrl}/s/${shareJson.share.token}`);
    assert.equal(afterRevRes.status, 410);

    // 10. Activity log contains upload, download, share, restore, delete
    const actA = await (
      await fetch(`${ctx.baseUrl}/api/activity`, {
        headers: { Authorization: `Bearer ${tenantAData.token}` },
      })
    ).json();
    const actionsA = new Set(actA.activities.map((a) => a.action));
    for (const expected of ['upload', 'download', 'share', 'restore']) {
      assert.ok(actionsA.has(expected), `Missing activity action: ${expected}`);
    }

    const actB = await (
      await fetch(`${ctx.baseUrl}/api/activity?action=delete`, {
        headers: { Authorization: `Bearer ${tenantBData.token}` },
      })
    ).json();
    assert.ok(actB.activities.length >= 1);
    assert.ok(actB.activities.every((a) => a.action === 'delete'));

    // 11. Usage snapshots exist for bonus time-series chart
    assert.ok(afterDedup.history.length >= 5);
  } finally {
    await ctx.close();
  }
});

test('Production safety guard rejects memory DB or memory storage', () => {
  const prevEnv = process.env.NODE_ENV;
  const prevDb = process.env.DB_PROVIDER;
  const prevStorage = process.env.STORAGE_PROVIDER;
  try {
    process.env.NODE_ENV = 'production';
    process.env.DB_PROVIDER = 'memory';
    process.env.STORAGE_PROVIDER = 'memory';
    assert.throws(() => loadEnv(), /not allowed in production/);
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevDb === undefined) delete process.env.DB_PROVIDER;
    else process.env.DB_PROVIDER = prevDb;
    if (prevStorage === undefined) delete process.env.STORAGE_PROVIDER;
    else process.env.STORAGE_PROVIDER = prevStorage;
  }
});
