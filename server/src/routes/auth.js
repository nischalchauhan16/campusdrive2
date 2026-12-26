import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { SYSTEM_PARAMS } from '../config/systemParams.js';
import { slugify } from '../utils/format.js';

function generateInviteCode() {
  const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `ABES-${raw}`;
}

function publicUser(user) {
  return {
    id: user.id,
    tenantId: user.tenantId,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function publicTenant(tenant) {
  return {
    id: tenant.id,
    name: tenant.name,
    slug: tenant.slug,
    inviteCode: tenant.inviteCode,
    quotaBytes: tenant.quotaBytes,
    createdAt: tenant.createdAt,
  };
}

export function createAuthRouter({ db, auth }) {
  const router = Router();

  // Create a new tenant (club/department) and become its owner
  router.post('/register-tenant', async (req, res, next) => {
    try {
      const tenantName = String(req.body?.tenantName || '').trim();
      const name = String(req.body?.name || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (tenantName.length < 2) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Organization / club name must be at least 2 characters.',
        });
      }
      if (name.length < 2) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Full name must be at least 2 characters.',
        });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Please provide a valid email address.',
        });
      }
      if (password.length < 6) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Password must be at least 6 characters.',
        });
      }

      const existing = await db.getUserByEmail(email);
      if (existing) {
        return res.status(409).json({
          error: 'EMAIL_EXISTS',
          message: 'An account with this email already exists. Please sign in instead.',
        });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const slug = `${slugify(tenantName)}-${crypto.randomBytes(2).toString('hex')}`;
      const inviteCode = generateInviteCode();

      const { tenant, user } = await db.createTenantAndOwner({
        name: tenantName,
        slug,
        inviteCode,
        quotaBytes: SYSTEM_PARAMS.QUOTA_BYTES,
        ownerName: name,
        ownerEmail: email,
        passwordHash,
      });

      await db.createActivity({
        tenantId: tenant.id,
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        action: 'tenant_created',
        details: { tenantName: tenant.name },
      });

      const token = auth.signToken(user);

      return res.status(201).json({
        token,
        user: publicUser(user),
        tenant: publicTenant(tenant),
      });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({
          error: 'DUPLICATE_ENTRY',
          message: 'Email or tenant identifier already exists.',
        });
      }
      return next(err);
    }
  });

  // Join an existing tenant using an invite code (assigned role: member)
  router.post('/join-tenant', async (req, res, next) => {
    try {
      const inviteCode = String(req.body?.inviteCode || '').trim().toUpperCase();
      const name = String(req.body?.name || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!inviteCode) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Invite code is required to join a workspace.',
        });
      }
      if (name.length < 2) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Full name must be at least 2 characters.',
        });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Please provide a valid email address.',
        });
      }
      if (password.length < 6) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Password must be at least 6 characters.',
        });
      }

      const tenant = await db.getTenantByInviteCode(inviteCode);
      if (!tenant) {
        return res.status(404).json({
          error: 'INVALID_INVITE_CODE',
          message: `No workspace found matching invite code "${inviteCode}".`,
        });
      }

      const existing = await db.getUserByEmail(email);
      if (existing) {
        return res.status(409).json({
          error: 'EMAIL_EXISTS',
          message: 'An account with this email already exists.',
        });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const user = await db.createMember({
        tenantId: tenant.id,
        name,
        email,
        passwordHash,
      });

      await db.createActivity({
        tenantId: tenant.id,
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        action: 'member_joined',
        details: { email: user.email },
      });

      const token = auth.signToken(user);

      // Members do not receive the invite code management powers
      return res.status(201).json({
        token,
        user: publicUser(user),
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          quotaBytes: tenant.quotaBytes,
          createdAt: tenant.createdAt,
        },
      });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({
          error: 'EMAIL_EXISTS',
          message: 'An account with this email already exists.',
        });
      }
      return next(err);
    }
  });

  // Sign in to existing account
  router.post('/login', async (req, res, next) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!email || !password) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Email and password are required.',
        });
      }

      const user = await db.getUserByEmail(email);
      if (!user) {
        return res.status(401).json({
          error: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
        });
      }

      const ok = await bcrypt.compare(password, user.passwordHash);
      if (!ok) {
        return res.status(401).json({
          error: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
        });
      }

      const tenant = await db.getTenantById(user.tenantId);
      const token = auth.signToken(user);

      return res.json({
        token,
        user: publicUser(user),
        tenant:
          user.role === SYSTEM_PARAMS.ROLES.OWNER
            ? publicTenant(tenant)
            : {
                id: tenant.id,
                name: tenant.name,
                slug: tenant.slug,
                quotaBytes: tenant.quotaBytes,
                createdAt: tenant.createdAt,
              },
      });
    } catch (err) {
      return next(err);
    }
  });

  // Current authenticated user & tenant profile
  router.get('/me', auth.requireAuth, async (req, res, next) => {
    try {
      const tenant = await db.getTenantById(req.user.tenantId);
      if (!tenant) {
        return res.status(404).json({ error: 'NOT_FOUND', message: 'Tenant not found.' });
      }
      return res.json({
        user: req.user,
        tenant:
          req.user.role === SYSTEM_PARAMS.ROLES.OWNER
            ? publicTenant(tenant)
            : {
                id: tenant.id,
                name: tenant.name,
                slug: tenant.slug,
                quotaBytes: tenant.quotaBytes,
                createdAt: tenant.createdAt,
              },
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
