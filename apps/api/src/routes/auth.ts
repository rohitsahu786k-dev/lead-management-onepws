import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import { changePasswordSchema } from '@onepws/shared';
import { env } from '../config/env.js';
import { SessionModel, UserModel } from '../models/User.js';
import {
  clearSessionCookie,
  createSessionCookie,
  requireAuth,
  resolveRolePermissions,
  CSRF_COOKIE,
} from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';
import { encryptSecret } from '../services/crypto.js';
import { DEMO_ACCOUNTS } from '../services/seeder.js';

export const authRouter = Router();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  rememberMe: z.boolean().optional().default(true),
});

authRouter.get('/config', (_req, res) => {
  res.json({
    authMode: env.authMode,
    googleEnabled: Boolean(env.googleClientId && env.googleClientSecret),
    localAuthEnabled: env.enableLocalAuth,
    demoMode: env.demoMode,
    demoAccounts: env.demoMode
      ? DEMO_ACCOUNTS.map((a) => ({ name: a.name, email: a.email, role: a.role }))
      : [],
  });
});

authRouter.post('/login', async (req, res) => {
  if (!env.enableLocalAuth) {
    res.status(403).json({
      error: {
        code: 'LOCAL_AUTH_DISABLED',
        message: 'Local password authentication is disabled. Use Google Workspace SSO.',
      },
    });
    return;
  }

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }

  const user = await UserModel.findOne({ email: parsed.data.email.toLowerCase() }).select(
    '+passwordHash'
  );
  if (!user || !user.passwordHash) {
    res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
    return;
  }
  if (!user.active) {
    res.status(403).json({ error: { code: 'ACCOUNT_DISABLED', message: 'Account is disabled' } });
    return;
  }

  // Enforce brute-force lockout
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const minsLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    res.status(423).json({
      error: {
        code: 'ACCOUNT_LOCKED',
        message: `Account temporarily locked due to repeated failed sign-in attempts. Try again in ${minsLeft} minute(s) or ask an Admin to unlock.`,
      },
    });
    return;
  }

  const valid = await argon2.verify(user.passwordHash, parsed.data.password);
  if (!valid) {
    const attempts = (user.failedLoginAttempts || 0) + 1;
    user.failedLoginAttempts = attempts;
    if (attempts >= MAX_FAILED_ATTEMPTS) {
      user.lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
    }
    await user.save();

    await recordAudit({
      actor: { name: user.name, id: String(user._id), role: user.role },
      action: attempts >= MAX_FAILED_ATTEMPTS ? 'Account locked (failed logins)' : 'Failed sign-in attempt',
      entityType: 'Auth',
      detail: `Attempt ${attempts}/${MAX_FAILED_ATTEMPTS}`,
      requestId: req.requestId,
    });

    res.status(attempts >= MAX_FAILED_ATTEMPTS ? 423 : 401).json({
      error: {
        code: attempts >= MAX_FAILED_ATTEMPTS ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
        message:
          attempts >= MAX_FAILED_ATTEMPTS
            ? `Account locked for ${LOCKOUT_MINUTES} minutes after ${MAX_FAILED_ATTEMPTS} failed attempts.`
            : 'Invalid email or password',
      },
    });
    return;
  }

  user.failedLoginAttempts = 0;
  user.lockedUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  const { permissions, scope } = await resolveRolePermissions(user.role);
  const { csrfToken } = await createSessionCookie(res, user, req, null, parsed.data.rememberMe);
  await recordAudit({
    actor: { name: user.name, id: String(user._id), role: user.role },
    action: 'User signed in',
    entityType: 'Auth',
    detail: 'Local password login',
    requestId: req.requestId,
  });

  res.json({
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      scope,
      permissions,
      region: user.region,
      businessUnits: user.businessUnits,
    },
    csrfToken,
  });
});

authRouter.get('/google', (_req, res) => {
  if (!env.googleClientId || !env.googleClientSecret) {
    res.status(503).json({
      error: {
        code: 'GOOGLE_OIDC_NOT_CONFIGURED',
        message:
          'Google Workspace OIDC credentials are not yet configured. See docs/INTEGRATION_SETUP.md.',
      },
    });
    return;
  }
  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: env.googleRedirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

authRouter.get('/google/callback', async (_req, res) => {
  if (!env.googleClientId || !env.googleClientSecret) {
    res.status(503).json({
      error: { code: 'GOOGLE_OIDC_NOT_CONFIGURED', message: 'Google OIDC not configured' },
    });
    return;
  }
  res.redirect(`${env.appBaseUrl}/login?oidc=configured`);
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({
    user: req.user,
    csrfToken: req.cookies?.[CSRF_COOKIE] || '',
    demoMode: env.demoMode,
  });
});

authRouter.post('/change-password', requireAuth, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }

  const user = await UserModel.findById(req.user!.id).select('+passwordHash');
  if (!user || !user.passwordHash) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
    return;
  }

  const valid = await argon2.verify(user.passwordHash, parsed.data.currentPassword);
  if (!valid) {
    res.status(401).json({ error: { code: 'INVALID_PASSWORD', message: 'Current password is incorrect' } });
    return;
  }

  user.passwordHash = await argon2.hash(parsed.data.newPassword);
  user.passwordEnc = encryptSecret(parsed.data.newPassword);
  user.passwordChangedAt = new Date();
  await user.save();

  // Revoke all other active sessions on password change
  await SessionModel.updateMany(
    { userId: user._id, sessionId: { $ne: req.user!.sessionId }, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  await recordAudit({
    actor: req.user,
    action: 'Password changed',
    entityType: 'Auth',
    detail: 'User updated own password; other sessions revoked',
    requestId: req.requestId,
  });

  res.json({ ok: true, message: 'Password updated successfully' });
});

authRouter.get('/sessions', requireAuth, async (req, res) => {
  const sessions = await SessionModel.find({
    userId: req.user!.id,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    sessions: sessions.map((s) => ({
      sessionId: s.sessionId,
      current: s.sessionId === req.user!.sessionId,
      userAgent: s.userAgent || 'Unknown device',
      ip: s.ip || '',
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
    })),
  });
});

authRouter.delete('/sessions/:sessionId', requireAuth, async (req, res) => {
  const sid = String(req.params.sessionId);
  await SessionModel.updateOne(
    { sessionId: sid, userId: req.user!.id },
    { $set: { revokedAt: new Date() } }
  );
  if (sid === req.user!.sessionId) {
    await clearSessionCookie(res, sid);
  }
  await recordAudit({
    actor: req.user,
    action: 'Session revoked',
    entityType: 'Auth',
    detail: `Revoked session ${sid.slice(0, 8)}...`,
    requestId: req.requestId,
  });
  res.json({ ok: true });
});

authRouter.post('/logout-all', requireAuth, async (req, res) => {
  await SessionModel.updateMany(
    { userId: req.user!.id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  await clearSessionCookie(res, req.user!.sessionId);
  await recordAudit({
    actor: req.user,
    action: 'Signed out all devices',
    entityType: 'Auth',
    requestId: req.requestId,
  });
  res.json({ ok: true });
});

// Admin account switch (server-side impersonation — strictly Admin only & audited)
authRouter.post('/impersonate', requireAuth, async (req, res) => {
  const realAdminId = req.user!.impersonatedBy?.id || (req.user!.role === 'Admin' ? req.user!.id : null);
  if (!realAdminId) {
    res.status(403).json({
      error: { code: 'FORBIDDEN', message: 'Only Admin accounts can switch into another user account' },
    });
    return;
  }

  const targetUserId = String(req.body?.userId || '').trim();
  if (!targetUserId) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'userId is required' } });
    return;
  }

  const target = await UserModel.findById(targetUserId);
  if (!target || !target.active) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Target active user not found' } });
    return;
  }

  // Revoke current session and create new session as target user
  await SessionModel.updateOne({ sessionId: req.user!.sessionId }, { $set: { revokedAt: new Date() } });
  const isReturningSelf = String(target._id) === realAdminId;
  const { csrfToken } = await createSessionCookie(
    res,
    target,
    req,
    isReturningSelf ? null : realAdminId
  );

  const { permissions, scope } = await resolveRolePermissions(target.role);

  await recordAudit({
    actor: req.user,
    action: isReturningSelf ? 'Returned to Admin account' : 'Admin switched into user account',
    entityType: 'Auth',
    detail: `Target: ${target.name} (${target.role})`,
    requestId: req.requestId,
  });

  res.json({
    user: {
      id: String(target._id),
      name: target.name,
      email: target.email,
      role: target.role,
      scope,
      permissions,
      region: target.region,
      businessUnits: target.businessUnits,
    },
    csrfToken,
  });
});

authRouter.post('/stop-impersonate', requireAuth, async (req, res) => {
  if (!req.user?.impersonatedBy?.id) {
    res.status(400).json({ error: { code: 'NOT_IMPERSONATING', message: 'Not currently impersonating' } });
    return;
  }
  const adminUser = await UserModel.findById(req.user.impersonatedBy.id);
  if (!adminUser || !adminUser.active) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Original Admin account unavailable' } });
    return;
  }

  await SessionModel.updateOne({ sessionId: req.user.sessionId }, { $set: { revokedAt: new Date() } });
  const { csrfToken } = await createSessionCookie(res, adminUser, req, null);
  const { permissions, scope } = await resolveRolePermissions(adminUser.role);

  await recordAudit({
    actor: { id: String(adminUser._id), name: adminUser.name, role: adminUser.role },
    action: 'Stopped account switch (returned to Admin)',
    entityType: 'Auth',
    detail: `Left ${req.user.name} (${req.user.role})`,
    requestId: req.requestId,
  });

  res.json({
    user: {
      id: String(adminUser._id),
      name: adminUser.name,
      email: adminUser.email,
      role: adminUser.role,
      scope,
      permissions,
      region: adminUser.region,
      businessUnits: adminUser.businessUnits,
    },
    csrfToken,
  });
});

authRouter.post('/logout', requireAuth, async (req, res) => {
  await clearSessionCookie(res, req.user?.sessionId);
  await recordAudit({
    actor: req.user,
    action: 'User signed out',
    entityType: 'Auth',
    requestId: req.requestId,
  });
  res.json({ ok: true });
});
