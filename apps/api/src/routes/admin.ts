import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import {
  ALL_PERMISSIONS,
  BUSINESS_UNITS,
  DEFAULT_EMAIL_TEMPLATES,
  PERMISSION_GROUPS,
  createUserSchema,
  roleDefinitionSchema,
  sanitizeCsvCell,
  settingsUpdateSchema,
} from '@onepws/shared';
import { env } from '../config/env.js';
import { buildLeadScopeFilter, requireAuth, requirePermission, requireRoles } from '../middleware/auth.js';
import { SessionModel, UserModel } from '../models/User.js';
import { LeadModel } from '../models/Lead.js';
import {
  AuditLogModel,
  CommunicationModel,
  RoleDefinitionModel,
  RoutingRuleModel,
  TaskModel,
} from '../models/Entities.js';
import { getSystemConfig } from '../services/automation.js';
import { recordAudit } from '../services/audit.js';
import { decryptSecret, encryptSecret } from '../services/crypto.js';
import { DEMO_PASSWORD, ensureBaselineSeed, ensureSystemRoles } from '../services/seeder.js';

export const adminRouter = Router();
adminRouter.use(requireAuth);

// =========================================================================
// ROLES & ACCESS CONTROL (RBAC)
// =========================================================================
adminRouter.get('/roles', async (_req, res) => {
  await ensureSystemRoles();
  const [roles, userCounts] = await Promise.all([
    RoleDefinitionModel.find().sort({ isSystem: -1, name: 1 }).lean(),
    UserModel.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
  ]);

  const countMap = new Map(userCounts.map((x) => [x._id, x.count]));
  res.json({
    roles: roles.map((r) => ({
      id: String(r._id),
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      scope: r.scope,
      permissions: r.permissions,
      userCount: countMap.get(r.name) || 0,
      updatedAt: r.updatedAt,
    })),
    allPermissions: ALL_PERMISSIONS,
    permissionGroups: PERMISSION_GROUPS,
  });
});

adminRouter.post('/roles', requirePermission('roles:manage'), async (req, res) => {
  const parsed = roleDefinitionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }

  const d = parsed.data;
  const dup = await RoleDefinitionModel.findOne({ name: new RegExp(`^${d.name}$`, 'i') }).lean();
  if (dup) {
    res.status(409).json({ error: { code: 'DUPLICATE_ROLE', message: 'Role name already exists' } });
    return;
  }

  const role = await RoleDefinitionModel.create({
    name: d.name,
    description: d.description,
    isSystem: false,
    scope: d.scope,
    permissions: Array.from(new Set(d.permissions)),
    createdBy: req.user!.name,
    updatedBy: req.user!.name,
  });

  await recordAudit({
    actor: req.user,
    action: 'Custom role created',
    entityType: 'Role',
    detail: `${role.name} (${role.scope}, ${role.permissions.length} permissions)`,
    requestId: req.requestId,
  });

  res.status(201).json({
    role: {
      id: String(role._id),
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      scope: role.scope,
      permissions: role.permissions,
      userCount: 0,
    },
  });
});

adminRouter.patch('/roles/:id', requirePermission('roles:manage'), async (req, res) => {
  const parsed = roleDefinitionSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }

  const role = await RoleDefinitionModel.findById(req.params.id);
  if (!role) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Role not found' } });
    return;
  }

  if (role.name === 'Admin') {
    res.status(400).json({
      error: { code: 'PROTECTED_ROLE', message: 'The built-in Admin role cannot be restricted or renamed' },
    });
    return;
  }

  const oldName = role.name;
  const d = parsed.data;
  if (d.name !== undefined && !role.isSystem) role.name = d.name;
  if (d.description !== undefined) role.description = d.description;
  if (d.scope !== undefined) role.scope = d.scope;
  if (d.permissions !== undefined) role.permissions = Array.from(new Set(d.permissions));
  role.updatedBy = req.user!.name;
  await role.save();

  if (d.name && d.name !== oldName && !role.isSystem) {
    await UserModel.updateMany({ role: oldName }, { $set: { role: d.name } });
  }

  await recordAudit({
    actor: req.user,
    action: 'Role updated',
    entityType: 'Role',
    detail: `${role.name} (${role.scope}, ${role.permissions.length} permissions)`,
    requestId: req.requestId,
  });

  res.json({
    role: {
      id: String(role._id),
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      scope: role.scope,
      permissions: role.permissions,
    },
  });
});

adminRouter.delete('/roles/:id', requirePermission('roles:manage'), async (req, res) => {
  const role = await RoleDefinitionModel.findById(req.params.id);
  if (!role) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Role not found' } });
    return;
  }
  if (role.isSystem) {
    res.status(400).json({
      error: { code: 'SYSTEM_ROLE', message: 'Built-in system roles cannot be deleted' },
    });
    return;
  }

  const assignedCount = await UserModel.countDocuments({ role: role.name });
  if (assignedCount > 0) {
    res.status(409).json({
      error: {
        code: 'ROLE_IN_USE',
        message: `Cannot delete role '${role.name}' while ${assignedCount} user(s) are assigned to it`,
      },
    });
    return;
  }

  await role.deleteOne();

  await recordAudit({
    actor: req.user,
    action: 'Custom role deleted',
    entityType: 'Role',
    detail: role.name,
    requestId: req.requestId,
  });

  res.json({ ok: true });
});

// =========================================================================
// USERS DIRECTORY & ACCESS MANAGEMENT
// =========================================================================
adminRouter.get('/users', async (_req, res) => {
  await ensureSystemRoles();
  const [users, leadCounts, roles, activeSessions] = await Promise.all([
    UserModel.find().select('+passwordHash +passwordEnc').sort({ role: 1, name: 1 }).lean(),
    LeadModel.aggregate([
      { $match: { archivedAt: null } },
      { $group: { _id: '$ownerName', count: { $sum: 1 } } },
    ]),
    RoleDefinitionModel.find().lean(),
    SessionModel.aggregate([
      { $match: { revokedAt: null, expiresAt: { $gt: new Date() } } },
      { $group: { _id: '$userId', count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = new Map(leadCounts.map((x) => [x._id, x.count]));
  const roleMap = new Map(roles.map((r) => [r.name, r]));
  const sessMap = new Map(activeSessions.map((s) => [String(s._id), s.count]));

  res.json({
    users: users.map((u) => {
      const roleDef = roleMap.get(u.role);
      return {
        id: String(u._id),
        name: u.name,
        email: u.email,
        role: u.role,
        scope: roleDef?.scope || 'own',
        permissions: roleDef?.permissions || [],
        region: u.region,
        businessUnits: u.businessUnits,
        active: u.active,
        onLeave: u.onLeave,
        weight: u.weight,
        assignedLeads: countMap.get(u.name) || 0,
        activeSessions: sessMap.get(String(u._id)) || 0,
        hasPassword: Boolean(u.passwordHash),
        hasStoredCredential: Boolean(u.passwordEnc),
        lastLoginAt: u.lastLoginAt,
        failedLoginAttempts: u.failedLoginAttempts || 0,
        isLocked: Boolean(u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now()),
        lockedUntil: u.lockedUntil || null,
      };
    }),
  });
});

adminRouter.post('/users', requirePermission('users:manage'), async (req, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }
  const d = parsed.data;
  const dup = await UserModel.findOne({ name: new RegExp(`^${d.name}$`, 'i') }).lean();
  if (dup) {
    res.status(409).json({ error: { code: 'DUPLICATE_USER', message: 'User name already exists' } });
    return;
  }
  if (d.email) {
    const dupEmail = await UserModel.findOne({ email: d.email.toLowerCase() }).lean();
    if (dupEmail) {
      res.status(409).json({ error: { code: 'DUPLICATE_EMAIL', message: 'Email address already exists' } });
      return;
    }
  }

  await ensureSystemRoles();
  const roleExists = await RoleDefinitionModel.findOne({ name: d.role }).lean();
  if (!roleExists) {
    res.status(400).json({ error: { code: 'INVALID_ROLE', message: `Role '${d.role}' does not exist` } });
    return;
  }

  const passwordHash = d.password ? await argon2.hash(d.password) : null;
  const passwordEnc = d.password ? encryptSecret(d.password) : null;
  const user = await UserModel.create({
    name: d.name,
    email: (d.email || '').toLowerCase(),
    role: d.role,
    region: d.region,
    businessUnits: d.businessUnits,
    active: d.active,
    onLeave: d.onLeave,
    weight: d.weight,
    passwordHash,
    passwordEnc,
    passwordChangedAt: d.password ? new Date() : null,
  });

  await recordAudit({
    actor: req.user,
    action: 'Team member created',
    entityType: 'User',
    detail: `${user.name} (${user.role})`,
    requestId: req.requestId,
  });

  res.status(201).json({
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      region: user.region,
      active: user.active,
    },
  });
});

adminRouter.patch('/users/:id', requirePermission('users:manage'), async (req, res) => {
  const parsed = createUserSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }
  const user = await UserModel.findById(req.params.id);
  if (!user) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
    return;
  }

  const oldName = user.name;
  const d = parsed.data;
  if (d.role !== undefined) {
    await ensureSystemRoles();
    const roleExists = await RoleDefinitionModel.findOne({ name: d.role }).lean();
    if (!roleExists) {
      res.status(400).json({ error: { code: 'INVALID_ROLE', message: `Role '${d.role}' does not exist` } });
      return;
    }
    user.role = d.role;
  }
  if (d.name !== undefined) user.name = d.name;
  if (d.email !== undefined) user.email = d.email.toLowerCase();
  if (d.region !== undefined) user.region = d.region;
  if (d.businessUnits !== undefined) user.businessUnits = d.businessUnits;
  if (d.active !== undefined) user.active = d.active;
  if (d.onLeave !== undefined) user.onLeave = d.onLeave;
  if (d.weight !== undefined) user.weight = d.weight;
  if (d.password) {
    user.passwordHash = await argon2.hash(d.password);
    user.passwordEnc = encryptSecret(d.password);
    user.passwordChangedAt = new Date();
  }
  await user.save();

  // If disabled or password reset, immediately revoke all active sessions
  if (d.active === false || d.password) {
    await SessionModel.updateMany({ userId: user._id }, { $set: { revokedAt: new Date() } });
  }

  // Cascade rename across leads/tasks/rules
  if (d.name && d.name !== oldName) {
    await Promise.all([
      LeadModel.updateMany({ ownerName: oldName }, { $set: { ownerName: d.name } }),
      LeadModel.updateMany({ enteredByName: oldName }, { $set: { enteredByName: d.name } }),
      TaskModel.updateMany({ ownerName: oldName }, { $set: { ownerName: d.name } }),
      RoutingRuleModel.updateMany({ ownerName: oldName }, { $set: { ownerName: d.name } }),
    ]);
  }

  await recordAudit({
    actor: req.user,
    action: 'Team member updated',
    entityType: 'User',
    detail: `${user.name} (${user.role}, ${user.active ? 'Active' : 'Disabled'})`,
    requestId: req.requestId,
  });

  res.json({
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      region: user.region,
      active: user.active,
    },
  });
});

adminRouter.post('/users/:id/reset-password', requirePermission('users:manage'), async (req, res) => {
  const schema = z.object({
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .regex(/[A-Z]/, 'Must include an uppercase letter')
      .regex(/[a-z]/, 'Must include a lowercase letter')
      .regex(/[0-9]/, 'Must include a number'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }

  const user = await UserModel.findById(req.params.id);
  if (!user) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
    return;
  }

  user.passwordHash = await argon2.hash(parsed.data.password);
  user.passwordEnc = encryptSecret(parsed.data.password);
  user.passwordChangedAt = new Date();
  user.failedLoginAttempts = 0;
  user.lockedUntil = null;
  await user.save();

  await SessionModel.updateMany({ userId: user._id }, { $set: { revokedAt: new Date() } });

  await recordAudit({
    actor: req.user,
    action: 'User password reset by Admin',
    entityType: 'User',
    detail: `${user.name} (${user.email || 'no email'}) — all sessions revoked`,
    requestId: req.requestId,
  });

  res.json({ ok: true });
});

adminRouter.post('/users/:id/reveal-password', requireRoles('Admin'), async (req, res) => {
  const user = await UserModel.findById(req.params.id).select('+passwordHash +passwordEnc');
  if (!user) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
    return;
  }

  let revealed: string | null = null;
  if (user.passwordEnc) {
    revealed = decryptSecret(user.passwordEnc);
  } else if (user.passwordHash) {
    // Check if user still has the initial default password from workbook import
    const isDefault = await argon2.verify(user.passwordHash, DEMO_PASSWORD).catch(() => false);
    if (isDefault) {
      revealed = DEMO_PASSWORD;
      user.passwordEnc = encryptSecret(DEMO_PASSWORD);
      await user.save();
    }
  }

  await recordAudit({
    actor: req.user,
    action: 'Admin viewed user credential',
    entityType: 'User',
    detail: `${user.name} (${user.email || 'no email'})`,
    requestId: req.requestId,
  });

  res.json({
    password: revealed,
    note: revealed
      ? 'Decrypted from AES-256-GCM Admin credential vault (logged in audit trail).'
      : 'Password was set before vault encryption; use Reset Password to assign a new password.',
  });
});

adminRouter.post('/users/:id/revoke-sessions', requirePermission('users:manage'), async (req, res) => {
  const user = await UserModel.findById(req.params.id);
  if (!user) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
    return;
  }
  const result = await SessionModel.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  await recordAudit({
    actor: req.user,
    action: 'Admin force-logged out user',
    entityType: 'User',
    detail: `${user.name} (${result.modifiedCount} session(s) revoked)`,
    requestId: req.requestId,
  });
  res.json({ ok: true, revoked: result.modifiedCount });
});

adminRouter.post('/users/:id/unlock', requirePermission('users:manage'), async (req, res) => {
  const user = await UserModel.findById(req.params.id);
  if (!user) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
    return;
  }

  user.failedLoginAttempts = 0;
  user.lockedUntil = null;
  await user.save();

  await recordAudit({
    actor: req.user,
    action: 'User account unlocked',
    entityType: 'User',
    detail: user.name,
    requestId: req.requestId,
  });

  res.json({ ok: true });
});

adminRouter.delete('/users/:id', requirePermission('users:manage'), async (req, res) => {
  const user = await UserModel.findById(req.params.id);
  if (!user) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
    return;
  }
  if (String(user._id) === req.user!.id) {
    res.status(400).json({ error: { code: 'SELF_DELETE', message: 'You cannot delete your own account' } });
    return;
  }

  const ownedLeads = await LeadModel.countDocuments({
    $or: [{ ownerId: user._id }, { ownerName: user.name }],
  });

  await SessionModel.updateMany({ userId: user._id }, { $set: { revokedAt: new Date() } });

  if (ownedLeads > 0) {
    // Preserve lead history by deactivating instead of hard-deleting
    user.active = false;
    await user.save();
    await recordAudit({
      actor: req.user,
      action: 'Team member deactivated (has leads)',
      entityType: 'User',
      detail: `${user.name} (${ownedLeads} leads preserved)`,
      requestId: req.requestId,
    });
    res.json({ ok: true, mode: 'deactivated', ownedLeads });
    return;
  }

  await user.deleteOne();
  await recordAudit({
    actor: req.user,
    action: 'Team member deleted',
    entityType: 'User',
    detail: user.name,
    requestId: req.requestId,
  });
  res.json({ ok: true, mode: 'deleted' });
});

// =========================================================================
// SETTINGS & MASTERS
// =========================================================================
adminRouter.get('/settings', async (_req, res) => {
  const cfg = await getSystemConfig();
  if (!cfg.businessUnits || cfg.businessUnits.length === 0) {
    cfg.businessUnits = [...BUSINESS_UNITS];
    await cfg.save();
  }
  if (!cfg.emailTemplates || cfg.emailTemplates.length === 0) {
    cfg.emailTemplates = DEFAULT_EMAIL_TEMPLATES.map((t) => ({ ...t }));
    await cfg.save();
  }
  res.json({
    config: cfg,
    demoMode: env.demoMode,
    liveEmailEnabled: Boolean(cfg.liveEmailEnabled || env.liveEmailEnabled),
    liveWhatsAppEnabled: env.liveWhatsAppEnabled,
    liveIntegrationsEnabled: env.liveIntegrationsEnabled,
  });
});

adminRouter.patch('/settings', requirePermission('settings:manage'), async (req, res) => {
  const parsed = settingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }
  const cfg = await getSystemConfig();
  Object.assign(cfg, parsed.data);
  await cfg.save();

  await recordAudit({
    actor: req.user,
    action: 'Automation & email settings saved',
    entityType: 'Settings',
    detail: Object.keys(parsed.data).join(', '),
    requestId: req.requestId,
  });

  res.json({ config: cfg });
});

adminRouter.post('/masters/:type', requirePermission('settings:manage'), async (req, res) => {
  const type = String(req.params.type);
  if (type !== 'sources' && type !== 'products' && type !== 'businessUnits') {
    res
      .status(400)
      .json({ error: { code: 'INVALID_MASTER', message: 'Must be sources, products, or businessUnits' } });
    return;
  }
  const value = String(req.body?.value || '').trim();
  if (!value) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Value is required' } });
    return;
  }
  const cfg = await getSystemConfig();
  const list = (cfg[type] || []) as string[];
  if (list.some((x) => x.toLowerCase() === value.toLowerCase())) {
    res.status(409).json({ error: { code: 'DUPLICATE_VALUE', message: 'Value already exists' } });
    return;
  }
  list.push(value);
  cfg[type] = list;
  await cfg.save();

  await recordAudit({
    actor: req.user,
    action: 'Master value added',
    entityType: 'Master',
    detail: `${type}: ${value}`,
    requestId: req.requestId,
  });

  res.status(201).json({ config: cfg });
});

adminRouter.delete('/masters/:type/:value', requirePermission('settings:manage'), async (req, res) => {
  const type = String(req.params.type);
  if (type !== 'sources' && type !== 'products' && type !== 'businessUnits') {
    res
      .status(400)
      .json({ error: { code: 'INVALID_MASTER', message: 'Must be sources, products, or businessUnits' } });
    return;
  }
  const value = decodeURIComponent(String(req.params.value || '')).trim();
  const cfg = await getSystemConfig();
  const list = (cfg[type] || []) as string[];
  if (type === 'businessUnits' && list.length <= 1) {
    res.status(400).json({ error: { code: 'MIN_REQUIRED', message: 'At least one business unit must remain' } });
    return;
  }
  cfg[type] = list.filter((x) => x.toLowerCase() !== value.toLowerCase());
  await cfg.save();

  await recordAudit({
    actor: req.user,
    action: 'Master value removed',
    entityType: 'Master',
    detail: `${type}: ${value}`,
    requestId: req.requestId,
  });

  res.json({ config: cfg });
});

// =========================================================================
// AUDIT LOG
// =========================================================================
adminRouter.get('/audit', async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  let filter: Record<string, unknown> = {};

  if (req.user!.scope === 'own' || req.user!.role === 'Sales') {
    const scope = buildLeadScopeFilter(req.user!);
    const visibleLeads = await LeadModel.find(scope).select('leadCode').lean();
    filter = { leadCode: { $in: visibleLeads.map((l) => l.leadCode) } };
  }

  let items = await AuditLogModel.find(filter).sort({ createdAt: -1 }).limit(300).lean();
  if (q) {
    items = items.filter((a) =>
      [a.actorName, a.action, a.leadCode, a.detail].some((x) =>
        String(x || '').toLowerCase().includes(q)
      )
    );
  }

  res.json({
    items: items.map((a) => ({ ...a, id: String(a._id) })),
  });
});

adminRouter.get('/audit/export', async (req, res) => {
  let filter: Record<string, unknown> = {};
  if (req.user!.scope === 'own' || req.user!.role === 'Sales') {
    const scope = buildLeadScopeFilter(req.user!);
    const visibleLeads = await LeadModel.find(scope).select('leadCode').lean();
    filter = { leadCode: { $in: visibleLeads.map((l) => l.leadCode) } };
  }
  const items = await AuditLogModel.find(filter).sort({ createdAt: -1 }).limit(1000).lean();
  const rows = [
    ['Date', 'Actor', 'Role', 'Action', 'Lead', 'Details', 'Request ID'],
    ...items.map((a) => [
      a.createdAt.toISOString(),
      a.actorName,
      a.actorRole,
      a.action,
      a.leadCode,
      a.detail,
      a.requestId || '',
    ]),
  ];
  const csv = '\ufeff' + rows.map((r) => r.map(sanitizeCsvCell).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="activity_log.csv"');
  res.send(csv);
});

// =========================================================================
// BACKUP / RESTORE / RESET DEMO
// =========================================================================
adminRouter.get('/backup', requireRoles('Admin'), async (_req, res) => {
  const [leads, tasks, rules, config, communications] = await Promise.all([
    LeadModel.find().lean(),
    TaskModel.find().lean(),
    RoutingRuleModel.find().lean(),
    getSystemConfig(),
    CommunicationModel.find().limit(500).lean(),
  ]);
  res.json({
    exportedAt: new Date().toISOString(),
    version: '1.0',
    leads,
    tasks,
    rules,
    config,
    communications,
  });
});

adminRouter.post('/restore', requireRoles('Admin'), async (req, res) => {
  const { leads, tasks, rules } = req.body || {};
  if (!Array.isArray(leads)) {
    res.status(400).json({ error: { code: 'INVALID_BACKUP', message: 'Backup must include leads array' } });
    return;
  }

  await LeadModel.deleteMany({});
  if (leads.length > 0) {
    await LeadModel.insertMany(leads);
  }
  if (Array.isArray(tasks)) {
    await TaskModel.deleteMany({});
    if (tasks.length > 0) await TaskModel.insertMany(tasks);
  }
  if (Array.isArray(rules)) {
    await RoutingRuleModel.deleteMany({});
    if (rules.length > 0) await RoutingRuleModel.insertMany(rules);
  }

  await recordAudit({
    actor: req.user,
    action: 'Backup restored',
    entityType: 'Admin',
    detail: `${leads.length} leads restored`,
    requestId: req.requestId,
  });

  res.json({ ok: true, restoredLeads: leads.length });
});

adminRouter.post('/reset-demo', requireRoles('Admin'), async (req, res) => {
  if (!env.demoMode || env.isProd) {
    res.status(403).json({
      error: { code: 'DEMO_RESET_DISABLED', message: 'Demo reset is only allowed in dev/demo mode' },
    });
    return;
  }
  await TaskModel.deleteMany({});
  await CommunicationModel.deleteMany({});
  await RoutingRuleModel.deleteMany({});
  const result = await ensureBaselineSeed(true);

  await recordAudit({
    actor: req.user,
    action: 'Demo workspace reset',
    entityType: 'Admin',
    detail: `Restored ${result.seededLeads} baseline enquiries`,
    requestId: req.requestId,
  });

  res.json({ ok: true, ...result });
});
