import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { SignJWT, jwtVerify } from 'jose';
import { SYSTEM_ROLE_DEFAULTS, type Role } from '@onepws/shared';
import { env } from '../config/env.js';
import { SessionModel, UserModel, type IUser } from '../models/User.js';
import { RoleDefinitionModel } from '../models/Entities.js';

export const SESSION_COOKIE = 'onepws_session';
export const CSRF_COOKIE = 'onepws_csrf';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  scope: 'all' | 'region' | 'own';
  permissions: string[];
  region: string;
  businessUnits: string[];
  active: boolean;
  sessionId: string;
  impersonatedBy?: { id: string; name: string; email: string } | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      requestId?: string;
    }
  }
}

const secretKey = new TextEncoder().encode(env.sessionSecret);
const roleCache = new Map<string, { permissions: string[]; scope: 'all' | 'region' | 'own'; expiresAt: number }>();

export async function resolveRolePermissions(roleName: string): Promise<{
  permissions: string[];
  scope: 'all' | 'region' | 'own';
}> {
  if (env.nodeEnv !== 'test') {
    const cached = roleCache.get(roleName);
    if (cached && cached.expiresAt > Date.now()) {
      return { permissions: cached.permissions, scope: cached.scope };
    }
  }
  const roleDoc = await RoleDefinitionModel.findOne({ name: roleName }).lean();
  let resolved: { permissions: string[]; scope: 'all' | 'region' | 'own' };
  if (roleDoc) {
    resolved = {
      permissions: roleDoc.permissions || [],
      scope: roleDoc.scope || 'own',
    };
  } else {
    const fallback = SYSTEM_ROLE_DEFAULTS.find((r) => r.name === roleName);
    resolved = fallback
      ? { permissions: [...fallback.permissions], scope: fallback.scope }
      : { permissions: ['leads:read'], scope: 'own' };
  }
  if (env.nodeEnv !== 'test') {
    roleCache.set(roleName, { ...resolved, expiresAt: Date.now() + 30_000 });
  }
  return resolved;
}

export async function createSessionCookie(
  res: Response,
  user: IUser,
  req: Request,
  impersonatedBy?: string | null,
  rememberMe = true
): Promise<{ csrfToken: string; sessionId: string }> {
  const sessionId = crypto.randomBytes(24).toString('hex');
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const ttlDays = rememberMe ? 30 : 1;
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

  await SessionModel.create({
    sessionId,
    userId: user._id,
    impersonatedBy: impersonatedBy || null,
    expiresAt,
    userAgent: req.headers['user-agent'] || '',
    ip: req.ip || '',
  });

  const token = await new SignJWT({
    sub: String(user._id),
    sid: sessionId,
    role: user.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${ttlDays}d`)
    .sign(secretKey);

  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });

  res.cookie(CSRF_COOKIE, csrfToken, {
    httpOnly: false,
    secure: env.isProd,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });

  return { csrfToken, sessionId };
}

export async function clearSessionCookie(res: Response, sessionId?: string): Promise<void> {
  if (sessionId) {
    await SessionModel.updateOne({ sessionId }, { $set: { revokedAt: new Date() } });
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.clearCookie(CSRF_COOKIE, { path: '/' });
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      return;
    }

    const { payload } = await jwtVerify(token, secretKey);
    const sid = String(payload.sid || '');
    const sub = String(payload.sub || '');
    if (!sid || !sub) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid session token' } });
      return;
    }

    const [session, user] = await Promise.all([
      SessionModel.findOne({
        sessionId: sid,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }).lean(),
      UserModel.findById(sub).lean(),
    ]);

    if (!session) {
      res.status(401).json({ error: { code: 'SESSION_REVOKED', message: 'Session expired or revoked' } });
      return;
    }

    if (!user || !user.active) {
      res.status(403).json({
        error: { code: 'ACCOUNT_DISABLED', message: 'User account is disabled or missing' },
      });
      return;
    }

    const { permissions, scope } = await resolveRolePermissions(user.role);

    let impersonatorInfo: { id: string; name: string; email: string } | null = null;
    if (session.impersonatedBy) {
      const imp = await UserModel.findById(session.impersonatedBy).lean();
      if (imp && imp.active && imp.role === 'Admin') {
        impersonatorInfo = { id: String(imp._id), name: imp.name, email: imp.email };
      }
    }

    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      scope,
      permissions,
      region: user.region,
      businessUnits: user.businessUnits || [],
      active: user.active,
      sessionId: sid,
      impersonatedBy: impersonatorInfo,
    };

    next();
  } catch {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired session' } });
  }
}

export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    next();
    return;
  }
  // Webhooks use HMAC signatures rather than browser cookies
  if (req.path.startsWith('/webhooks/')) {
    next();
    return;
  }
  // Login & OIDC callbacks establish new sessions
  if (req.path === '/auth/login' || req.path === '/auth/google/callback') {
    next();
    return;
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.headers['x-csrf-token'];
  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    res.status(403).json({
      error: { code: 'CSRF_MISMATCH', message: 'Missing or invalid CSRF token' },
    });
    return;
  }
  next();
}

export function requireRoles(...allowed: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      return;
    }
    if (!allowed.includes(req.user.role)) {
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: `Role '${req.user.role}' is not authorized for this action`,
        },
      });
      return;
    }
    next();
  };
}

/**
 * Checks granular RBAC permissions loaded from RoleDefinitionModel.
 * Admin always passes; custom roles pass if they hold ANY of the listed permissions.
 */
export function requirePermission(...requiredPerms: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      return;
    }
    if (req.user.role === 'Admin') {
      next();
      return;
    }
    const hasAny = requiredPerms.some((p) => req.user!.permissions.includes(p));
    if (!hasAny) {
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: `Role '${req.user.role}' lacks required permission (${requiredPerms.join(' or ')})`,
        },
      });
      return;
    }
    next();
  };
}

/**
 * Builds MongoDB resource-level scope filter for leads so 'own'-scoped roles
 * (like Sales or custom rep roles) can NEVER access other owners' records.
 */
export function buildLeadScopeFilter(user: AuthUser): Record<string, unknown> {
  const base: Record<string, unknown> = { archivedAt: null };
  if (user.scope === 'own' || user.role === 'Sales') {
    return {
      ...base,
      $or: [{ ownerId: user.id }, { ownerName: user.name }],
    };
  }
  if (
    (user.scope === 'region' || user.role === 'RegionalManager') &&
    user.region &&
    user.region !== 'Other / Unspecified'
  ) {
    return { ...base, region: user.region };
  }
  return base;
}

export function canUserAccessLead(
  user: AuthUser,
  lead: { ownerName?: string; ownerId?: unknown; region?: string }
): boolean {
  if (user.scope === 'own' || user.role === 'Sales') {
    return String(lead.ownerId || '') === user.id || lead.ownerName === user.name;
  }
  if (
    (user.scope === 'region' || user.role === 'RegionalManager') &&
    user.region &&
    user.region !== 'Other / Unspecified'
  ) {
    return lead.region === user.region;
  }
  return true;
}
