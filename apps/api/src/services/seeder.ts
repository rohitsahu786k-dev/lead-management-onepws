import argon2 from 'argon2';
import {
  BUSINESS_UNITS,
  LEGACY_OWNERS,
  MARKETERS,
  PRODUCTS,
  SOURCES,
  SYSTEM_ROLE_DEFAULTS,
  generateDemoSeedLeads,
  inrToMinor,
} from '@onepws/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { UserModel } from '../models/User.js';
import { LeadModel } from '../models/Lead.js';
import { RoleDefinitionModel, SystemConfigModel } from '../models/Entities.js';

export const DEMO_ACCOUNTS = [
  { name: 'Admin User', email: 'admin@onepws.com', role: 'Admin' as const, region: 'North India' },
  { name: 'Palash Jain', email: 'marketing@onepws.com', role: 'Marketing' as const, region: 'Other / Unspecified' },
  { name: 'Lead Coordinator', email: 'coordinator@onepws.com', role: 'Coordinator' as const, region: 'North India' },
  { name: 'Anil Prajapat', email: 'anil.prajapat@onepws.com', role: 'Sales' as const, region: 'North India' },
  { name: 'Yashwant Choubisa', email: 'yashwant.choubisa@onepws.com', role: 'Sales' as const, region: 'West India' },
  { name: 'Executive Management', email: 'management@onepws.com', role: 'Management' as const, region: 'Other / Unspecified' },
];

export const DEMO_PASSWORD = 'Onepws@Demo2026';

export async function ensureSystemRoles(): Promise<void> {
  for (const r of SYSTEM_ROLE_DEFAULTS) {
    await RoleDefinitionModel.updateOne(
      { name: r.name },
      {
        $setOnInsert: {
          name: r.name,
          description: r.description,
          isSystem: true,
          scope: r.scope,
          permissions: r.permissions,
          createdBy: 'system',
          updatedBy: 'system',
        },
      },
      { upsert: true }
    );
  }
}

export async function ensureBaselineSeed(forceReset = false): Promise<{
  seededLeads: number;
  seededUsers: number;
}> {
  await ensureSystemRoles();

  if (env.isProd && !forceReset) {
    // Production never seeds demo accounts or demo leads
    const cfg = await SystemConfigModel.findOne({ key: 'default' });
    if (!cfg) {
      await SystemConfigModel.create({
        key: 'default',
        nextLeadSeq: 1,
        sources: [...SOURCES],
        products: [...PRODUCTS],
        slaHours: env.assignmentSlaHours,
        firstResponseSlaHours: env.firstResponseSlaHours,
        staleDays: env.staleLeadDays,
        managerEmail: env.bootstrapAdminEmail,
        senderEmail: env.emailFrom,
      });
    }
    return { seededLeads: 0, seededUsers: 0 };
  }

  if (forceReset) {
    await LeadModel.deleteMany({});
    await SystemConfigModel.deleteMany({});
  }

  const existingLeads = await LeadModel.countDocuments();
  const existingUsers = await UserModel.countDocuments();

  let seededUsers = 0;
  if (existingUsers === 0 || forceReset) {
    const demoPasswordHash = await argon2.hash(DEMO_PASSWORD);
    const demoByName = new Map(DEMO_ACCOUNTS.map((a) => [a.name, a]));

    // Seed primary role demo accounts
    for (const acc of DEMO_ACCOUNTS) {
      await UserModel.updateOne(
        { name: acc.name },
        {
          $setOnInsert: {
            name: acc.name,
            email: acc.email,
            role: acc.role,
            region: acc.region,
            businessUnits: [...BUSINESS_UNITS],
            active: true,
            passwordHash: demoPasswordHash,
          },
        },
        { upsert: true }
      );
      seededUsers++;
    }

    // Seed remaining 38 legacy sales owners
    for (const ownerName of LEGACY_OWNERS) {
      if (demoByName.has(ownerName)) continue;
      await UserModel.updateOne(
        { name: ownerName },
        {
          $setOnInsert: {
            name: ownerName,
            email: '',
            role: 'Sales',
            region: 'Other / Unspecified',
            businessUnits: [...BUSINESS_UNITS],
            active: true,
            passwordHash: demoPasswordHash,
          },
        },
        { upsert: true }
      );
      seededUsers++;
    }

    // Seed remaining marketers
    for (const marketerName of MARKETERS) {
      if (demoByName.has(marketerName)) continue;
      await UserModel.updateOne(
        { name: marketerName },
        {
          $setOnInsert: {
            name: marketerName,
            email: '',
            role: 'Marketing',
            region: 'Other / Unspecified',
            businessUnits: [...BUSINESS_UNITS],
            active: true,
            passwordHash: demoPasswordHash,
          },
        },
        { upsert: true }
      );
      seededUsers++;
    }
  }

  let seededLeads = 0;
  if (existingLeads === 0 && env.demoMode) {
    const users = await UserModel.find().lean();
    const userByName = new Map(users.map((u) => [u.name, u._id]));
    const demoLeads = generateDemoSeedLeads();

    const docs = demoLeads.map((l) => ({
      leadCode: l.leadCode,
      receivedDate: l.receivedDate,
      receivedAtUTC: new Date(`${l.receivedDate}T06:30:00.000Z`),
      enquiryGroup: l.enquiryGroup,
      businessUnit: l.businessUnit,
      source: l.source,
      enteredByName: l.enteredByName,
      enteredById: userByName.get(l.enteredByName) ?? null,
      ownerName: l.ownerName,
      ownerId: userByName.get(l.ownerName) ?? null,
      product: l.product,
      productBucket: l.productBucket,
      companyName: l.companyName,
      normalizedCompanyName: l.companyName.trim().toLowerCase(),
      contactName: l.contactName,
      designation: l.designation,
      email: l.email,
      phone: l.phone,
      normalizedPhone: l.phone.replace(/\D/g, ''),
      subject: l.subject,
      description: l.description,
      forwardingStatus: l.forwardingStatus,
      rejectionRemark: l.rejectionRemark,
      leadStage: l.leadStage,
      closeStatus: l.closeStatus,
      sapEnquiryNo: l.sapEnquiryNo,
      potentialValueMinor: inrToMinor(l.potentialValue),
      stageChangeDate: l.stageChangeDate,
      finalOrderValueMinor: inrToMinor(l.finalOrderValue),
      lossReason: l.lossReason,
      lostRemarks: l.lostRemarks,
      region: l.region,
      country: l.country,
      city: l.city,
      priority: l.priority,
      isDemoSeed: true,
      sourceBatchId: 'demo-seed-v1',
      sourceRowNumber: l.sourceRowNumber,
      createdBy: 'seed',
      updatedBy: 'seed',
    }));

    await LeadModel.insertMany(docs, { ordered: true });
    seededLeads = docs.length;
    logger.info({ seededLeads }, 'Seeded 524 anonymized demo leads');
  }

  await SystemConfigModel.updateOne(
    { key: 'default' },
    {
      $setOnInsert: {
        key: 'default',
        nextLeadSeq: 525,
        ack: true,
        assign: true,
        reminder: true,
        escalate: true,
        slaHours: env.assignmentSlaHours,
        firstResponseSlaHours: env.firstResponseSlaHours,
        staleDays: env.staleLeadDays,
        managerEmail: 'manager@onepws.com',
        senderEmail: env.emailFrom,
        autoAssign: false,
        firstTask: true,
        stale: true,
        autoDeliver: false,
        digest: false,
        sources: [...SOURCES],
        products: [...PRODUCTS],
        digestHistory: [],
      },
    },
    { upsert: true }
  );

  return { seededLeads, seededUsers };
}
