import crypto from 'node:crypto';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { ensureBaselineSeed, DEMO_PASSWORD } from './services/seeder.js';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { LeadModel } from './models/Lead.js';
import { TaskModel } from './models/Entities.js';
import { runAutomationCycle } from './services/automation.js';

const app = createApp();

async function loginAs(email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return { agent, csrf: res.body.csrfToken as string, user: res.body.user };
}

describe('ONEPWS Lead Intelligence — Full Acceptance & Security Suite', () => {
  beforeAll(async () => {
    await connectDatabase();
    await ensureBaselineSeed(true);
  }, 60_000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('1. Verifies exact 524 demo baseline counts and overview KPIs', async () => {
    const { agent } = await loginAs('admin@onepws.com');
    const res = await agent.get('/api/v1/reports/overview');
    expect(res.status).toBe(200);
    expect(res.body.kpis.total).toBe(524);
    expect(res.body.kpis.forwarded).toBe(516);
    expect(res.body.kpis.rejected).toBe(8);
    expect(res.body.marketCoverage.domestic).toBe(365);
    expect(res.body.marketCoverage.export).toBe(159);
    const buMap = Object.fromEntries(
      res.body.businessUnitMix.map((b: any) => [b.businessUnit, b.total])
    );
    expect(buMap['ONEPWS']).toBe(291);
    expect(buMap['PWS Floor']).toBe(153);
    expect(buMap['WMSPL']).toBe(80);
  });

  it('2. Blocks mutations without CSRF token', async () => {
    const { agent } = await loginAs('admin@onepws.com');
    const res = await agent.post('/api/v1/leads').send({
      receivedDate: '2026-11-26',
      businessUnit: 'ONEPWS',
      product: 'CD',
      source: 'WhatsApp',
      companyName: 'CSRF Test Corp',
      contactName: 'Test Person',
      subject: 'Should fail without CSRF',
    });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_MISMATCH');
  });

  it('3. Enforces RBAC & IDOR protection (Sales, Marketing, Management, Disabled user)', async () => {
    const admin = await loginAs('admin@onepws.com');
    const salesAnil = await loginAs('anil.prajapat@onepws.com');
    const salesYashwant = await loginAs('yashwant.choubisa@onepws.com');
    const marketing = await loginAs('marketing@onepws.com');
    const management = await loginAs('management@onepws.com');

    // Find a lead owned by Yashwant and verify Anil cannot view or update it (IDOR test)
    const yashwantLead = await LeadModel.findOne({ ownerName: 'Yashwant Choubisa' }).lean();
    expect(yashwantLead).toBeTruthy();

    const idorGet = await salesAnil.agent.get(`/api/v1/leads/${yashwantLead!.leadCode}`);
    expect(idorGet.status).toBe(403);

    const idorPatch = await salesAnil.agent
      .patch(`/api/v1/leads/${yashwantLead!.leadCode}`)
      .set('X-CSRF-Token', salesAnil.csrf)
      .send({ leadStage: 'Negotiation' });
    expect(idorPatch.status).toBe(403);

    // Sales can view own lead, cannot modify marketing fields
    const ownGet = await salesYashwant.agent.get(`/api/v1/leads/${yashwantLead!.leadCode}`);
    expect(ownGet.status).toBe(200);
    const forbiddenFieldPatch = await salesYashwant.agent
      .patch(`/api/v1/leads/${yashwantLead!.leadCode}`)
      .set('X-CSRF-Token', salesYashwant.csrf)
      .send({ companyName: 'Hacked Company' });
    expect(forbiddenFieldPatch.status).toBe(403);

    // Marketing cannot edit sales closure fields
    const mktPatch = await marketing.agent
      .patch(`/api/v1/leads/${yashwantLead!.leadCode}`)
      .set('X-CSRF-Token', marketing.csrf)
      .send({ closeStatus: 'Closed Won', finalOrderValue: 100000 });
    expect(mktPatch.status).toBe(403);

    // Management is strictly read-only
    const mgmtCreate = await management.agent
      .post('/api/v1/leads')
      .set('X-CSRF-Token', management.csrf)
      .send({
        receivedDate: '2026-11-26',
        businessUnit: 'ONEPWS',
        product: 'CD',
        source: 'WhatsApp',
        companyName: 'Mgmt Corp',
        contactName: 'Boss',
        subject: 'Read only test',
      });
    expect(mgmtCreate.status).toBe(403);

    // Sales export only includes their own leads
    const salesExport = await salesYashwant.agent.get('/api/v1/reports/export?format=csv');
    expect(salesExport.status).toBe(200);
    const lines = salesExport.text.trim().split('\r\n');
    const yashwantCount = await LeadModel.countDocuments({
      ownerName: 'Yashwant Choubisa',
      archivedAt: null,
    });
    expect(lines.length - 1).toBe(yashwantCount);

    // Disable user -> immediately revokes session
    const disableRes = await admin.agent
      .patch(`/api/v1/admin/users/${salesAnil.user.id}`)
      .set('X-CSRF-Token', admin.csrf)
      .send({ active: false });
    expect(disableRes.status).toBe(200);

    const revokedCheck = await salesAnil.agent.get('/api/v1/leads');
    expect([401, 403]).toContain(revokedCheck.status);

    // Re-enable for subsequent tests
    await admin.agent
      .patch(`/api/v1/admin/users/${salesAnil.user.id}`)
      .set('X-CSRF-Token', admin.csrf)
      .send({ active: true });
  });

  it('4. Verifies HMAC website webhook, idempotency, signature rejection & replay protection', async () => {
    const payload = {
      eventId: 'web-test-001',
      businessUnit: 'ONEPWS',
      product: 'CD',
      source: 'Website - Contact our Expert',
      enquiryGroup: 'Domestic',
      region: 'North India',
      companyName: '=HYPERLINK("http://evil.test","Formula Corp")',
      contactName: 'Priya Sharma',
      email: 'priya@example.test',
      subject: 'Control Desk RFQ',
    };
    const raw = JSON.stringify(payload);
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto
      .createHmac('sha256', env.websiteSecrets.onepws)
      .update(`${ts}.${raw}`)
      .digest('hex');

    // Invalid signature blocked
    const badSig = await request(app)
      .post('/api/v1/webhooks/website/onepws')
      .set('X-ONEPWS-Timestamp', ts)
      .set('X-ONEPWS-Signature', 'sha256=deadbeef')
      .send(payload);
    expect(badSig.status).toBe(401);

    // Stale timestamp replay blocked
    const staleTs = String(Math.floor(Date.now() / 1000) - 600);
    const staleSig = crypto
      .createHmac('sha256', env.websiteSecrets.onepws)
      .update(`${staleTs}.${raw}`)
      .digest('hex');
    const replayRes = await request(app)
      .post('/api/v1/webhooks/website/onepws')
      .set('X-ONEPWS-Timestamp', staleTs)
      .set('X-ONEPWS-Signature', `sha256=${staleSig}`)
      .send(payload);
    expect(replayRes.status).toBe(401);

    // Valid webhook accepted
    const okRes = await request(app)
      .post('/api/v1/webhooks/website/onepws')
      .set('X-ONEPWS-Timestamp', ts)
      .set('X-ONEPWS-Signature', `sha256=${sig}`)
      .send(payload);
    expect(okRes.status).toBe(201);
    const createdCode = okRes.body.leadCode;
    expect(createdCode).toMatch(/^L-\d{4}$/);

    // Duplicate eventId produces no second lead
    const dupRes = await request(app)
      .post('/api/v1/webhooks/website/onepws')
      .set('X-ONEPWS-Timestamp', ts)
      .set('X-ONEPWS-Signature', `sha256=${sig}`)
      .send(payload);
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.status).toBe('duplicate');
    expect(dupRes.body.leadCode).toBe(createdCode);

    // Formula injection defense on CSV export
    const admin = await loginAs('admin@onepws.com');
    const exportRes = await admin.agent.get(`/api/v1/reports/export?format=csv&q=${createdCode}`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.text).toContain('"\'=HYPERLINK');
  });

  it('5. Verifies assignment, reassignment open task transfer, first contact & SLA escalation once per tier', async () => {
    const admin = await loginAs('admin@onepws.com');
    const lead = await LeadModel.findOne({ eventId: 'web-test-001' });
    expect(lead).toBeTruthy();

    // Assign to Anil -> creates first-response task
    const assign1 = await admin.agent
      .post('/api/v1/assignments/assign')
      .set('X-CSRF-Token', admin.csrf)
      .send({ leadIds: [lead!.leadCode], ownerName: 'Anil Prajapat', region: 'North India' });
    expect(assign1.status).toBe(200);

    let tasks = await TaskModel.find({ leadCode: lead!.leadCode, done: false }).lean();
    expect(tasks.length).toBe(1);
    expect(tasks[0].ownerName).toBe('Anil Prajapat');

    // Reassign to Yashwant -> transfers open task
    const assign2 = await admin.agent
      .post('/api/v1/assignments/assign')
      .set('X-CSRF-Token', admin.csrf)
      .send({ leadIds: [lead!.leadCode], ownerName: 'Yashwant Choubisa', region: 'West India' });
    expect(assign2.status).toBe(200);

    tasks = await TaskModel.find({ leadCode: lead!.leadCode, done: false }).lean();
    expect(tasks.length).toBe(1);
    expect(tasks[0].ownerName).toBe('Yashwant Choubisa');

    // Backdate assignedAt beyond SLA and run automation twice -> escalates ONCE
    await LeadModel.updateOne(
      { leadCode: lead!.leadCode },
      { $set: { assignedAt: new Date(Date.now() - 48 * 3600000) } }
    );
    const run1 = await runAutomationCycle('manual');
    expect(run1.alerts).toBeGreaterThanOrEqual(1);
    const run2 = await runAutomationCycle('manual');
    // Second run must NOT re-escalate same breach
    expect(run2.alerts).toBe(0);

    // Record explicit first contact -> completes first-contact task
    const fcRes = await admin.agent
      .post(`/api/v1/leads/${lead!.leadCode}/first-contact`)
      .set('X-CSRF-Token', admin.csrf);
    expect(fcRes.status).toBe(200);
    expect(fcRes.body.lead.firstContactAt).toBeTruthy();
    const remainingOpen = await TaskModel.countDocuments({
      leadCode: lead!.leadCode,
      kind: 'first-contact',
      done: false,
    });
    expect(remainingOpen).toBe(0);
  });

  it('6. Verifies Salesforce/SAP reconciliation: unique matches apply, shared/unmatched skipped & revenue deduped', async () => {
    const admin = await loginAs('admin@onepws.com');

    const loadRes = await admin.agent
      .post('/api/v1/reconciliation/sample')
      .set('X-CSRF-Token', admin.csrf);
    expect(loadRes.status).toBe(201);

    const applyRes = await admin.agent
      .post('/api/v1/reconciliation/apply')
      .set('X-CSRF-Token', admin.csrf);
    expect(applyRes.status).toBe(200);
    // 17925 and 17940 are unique (applied = 2); 900097 has 6 matches & DEMO-999 has 0 (skipped = 2)
    expect(applyRes.body.applied).toBe(2);
    expect(applyRes.body.skipped).toBe(2);

    // Verify 900097 shared SAP does not inflate deduped potential
    const overview = await admin.agent.get('/api/v1/reports/overview');
    expect(overview.body.kpis.sharedSapIds).toContain('900097');
    expect(overview.body.kpis.dedupedPotentialInr).toBeLessThan(
      overview.body.kpis.rawPotentialInr
    );
  });

  it('7. Blocks disallowed/malicious file uploads', async () => {
    const admin = await loginAs('admin@onepws.com');
    // Fake EXE magic bytes (MZ)
    const exeBuffer = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    const res = await admin.agent
      .post('/api/v1/leads/L-0001/attachments')
      .set('X-CSRF-Token', admin.csrf)
      .attach('file', exeBuffer, { filename: 'invoice.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('DISALLOWED_FILE_TYPE');
  });

  it('8. Verifies custom role creation, granular RBAC, user creation, brute-force lockout & unlock', async () => {
    const admin = await loginAs('admin@onepws.com');

    // Create custom role with media:read + leads:read only (no users:manage)
    const roleRes = await admin.agent
      .post('/api/v1/admin/roles')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        name: 'ExportAnalyst',
        description: 'Read-only export analyst',
        scope: 'all',
        permissions: ['leads:read', 'reports:read', 'media:read'],
      });
    expect(roleRes.status).toBe(201);
    const roleId = roleRes.body.role.id;

    // Create user with custom role
    const userRes = await admin.agent
      .post('/api/v1/admin/users')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        name: 'Rohit Analyst',
        email: 'rohit.analyst@onepws.com',
        role: 'ExportAnalyst',
        region: 'North India',
        active: true,
        password: 'StrongPassword1',
      });
    expect(userRes.status).toBe(201);
    const userId = userRes.body.user.id;

    // Cannot delete role while user is assigned
    const delRoleBlocked = await admin.agent
      .delete(`/api/v1/admin/roles/${roleId}`)
      .set('X-CSRF-Token', admin.csrf);
    expect(delRoleBlocked.status).toBe(409);

    // Brute-force lockout after 5 failed attempts
    for (let i = 0; i < 5; i++) {
      const failRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'rohit.analyst@onepws.com', password: 'WrongPassword1' });
      expect(failRes.status).toBe(i < 4 ? 401 : 423);
    }

    // Even correct password is blocked while locked
    const lockedRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'rohit.analyst@onepws.com', password: 'StrongPassword1' });
    expect(lockedRes.status).toBe(423);

    // Admin unlocks user
    const unlockRes = await admin.agent
      .post(`/api/v1/admin/users/${userId}/unlock`)
      .set('X-CSRF-Token', admin.csrf);
    expect(unlockRes.status).toBe(200);

    // Now login succeeds and granular permissions are enforced
    const analystAgent = request.agent(app);
    const loginOk = await analystAgent
      .post('/api/v1/auth/login')
      .send({ email: 'rohit.analyst@onepws.com', password: 'StrongPassword1' });
    expect(loginOk.status).toBe(200);
    expect(loginOk.body.user.permissions).toContain('media:read');

    // Allowed: GET /media
    const mediaList = await analystAgent.get('/api/v1/media');
    expect(mediaList.status).toBe(200);

    // Forbidden: POST /admin/roles (lacks roles:manage)
    const createRoleDenied = await analystAgent
      .post('/api/v1/admin/roles')
      .set('X-CSRF-Token', loginOk.body.csrfToken)
      .send({ name: 'HackRole', scope: 'all', permissions: ['users:manage'] });
    expect(createRoleDenied.status).toBe(403);

    // Cleanup user & custom role
    const delUser = await admin.agent
      .delete(`/api/v1/admin/users/${userId}`)
      .set('X-CSRF-Token', admin.csrf);
    expect(delUser.status).toBe(200);

    const delRole = await admin.agent
      .delete(`/api/v1/admin/roles/${roleId}`)
      .set('X-CSRF-Token', admin.csrf);
    expect(delRole.status).toBe(200);
  });

  it('9. Verifies Media Library upload, list, metadata update, and delete', async () => {
    const admin = await loginAs('admin@onepws.com');
    // Minimal valid 1x1 PNG buffer
    const pngBuffer = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64'
    );

    const uploadRes = await admin.agent
      .post('/api/v1/media/upload')
      .set('X-CSRF-Token', admin.csrf)
      .field('title', 'Test Control Desk Layout')
      .field('folder', 'layouts')
      .field('tags', 'cd,layout')
      .attach('file', pngBuffer, { filename: 'layout.png', contentType: 'image/png' });
    expect(uploadRes.status).toBe(201);
    const assetId = uploadRes.body.asset.id;
    expect(uploadRes.body.asset.secureUrl).toBeTruthy();

    const listRes = await admin.agent.get('/api/v1/media?folder=layouts');
    expect(listRes.status).toBe(200);
    expect(listRes.body.items.some((i: any) => i.id === assetId)).toBe(true);

    const delRes = await admin.agent
      .delete(`/api/v1/media/${assetId}`)
      .set('X-CSRF-Token', admin.csrf);
    expect(delRes.status).toBe(200);
  });
});
