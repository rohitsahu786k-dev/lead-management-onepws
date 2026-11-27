import { z } from 'zod';
import {
  BUSINESS_UNITS,
  CLOSE_STATUSES,
  ENQUIRY_GROUPS,
  FORWARDING_STATUSES,
  PRIORITIES,
  REGIONS,
  ROLES,
} from './constants.js';

export const createLeadSchema = z.object({
  receivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  businessUnit: z.string().trim().min(1).max(80),
  product: z.string().min(1).max(120),
  source: z.string().min(1).max(120),
  enquiryGroup: z.enum(ENQUIRY_GROUPS).default('Domestic'),
  region: z.string().min(1).max(100).default('Other / Unspecified'),
  country: z.string().max(100).optional().default(''),
  state: z.string().max(100).optional().default(''),
  city: z.string().max(100).optional().default(''),
  enteredByName: z.string().min(1).max(120).optional(),
  priority: z.enum(PRIORITIES).default('Normal'),
  companyName: z.string().min(1).max(200),
  contactName: z.string().min(1).max(150),
  designation: z.string().max(120).optional().default(''),
  email: z
    .string()
    .trim()
    .email('Invalid email')
    .or(z.literal(''))
    .optional()
    .default(''),
  phone: z.string().max(40).optional().default(''),
  subject: z.string().min(1).max(300),
  description: z.string().max(5000).optional().default(''),
  ownerName: z.string().max(120).optional().default(''),
  forwardingStatus: z.enum(FORWARDING_STATUSES).optional().default('Pending'),
  rejectionRemark: z.string().max(2000).optional().default(''),
  leadStage: z.string().max(120).optional().default('New'),
  closeStatus: z.enum(CLOSE_STATUSES).nullable().optional().default(null),
  sapEnquiryNo: z.string().max(80).optional().default(''),
  potentialValue: z.number().min(0).optional().default(0),
  stageChangeDate: z.string().max(40).optional().default(''),
  finalOrderValue: z.number().min(0).optional().default(0),
  lossReason: z.string().max(120).optional().default(''),
  lostRemarks: z.string().max(2000).optional().default(''),
  nextFollowUpDate: z.string().max(20).optional().default(''),
  eventId: z.string().max(120).optional(),
  utmSource: z.string().max(120).optional(),
  utmMedium: z.string().max(120).optional(),
  utmCampaign: z.string().max(120).optional(),
  utmTerm: z.string().max(120).optional(),
  utmContent: z.string().max(120).optional(),
  landingPage: z.string().max(500).optional(),
  clickId: z.string().max(150).optional(),
  consentStatus: z.enum(['granted', 'unknown', 'opted_out']).optional().default('unknown'),
  forceDuplicate: z.boolean().optional().default(false),
});

export const updateLeadSchema = createLeadSchema.partial().extend({
  version: z.number().int().optional(),
  reopenReason: z.string().max(500).optional(),
});

export const assignLeadsSchema = z.object({
  leadIds: z.array(z.string().min(1)).min(1).max(200),
  ownerName: z.string().min(1).max(120),
  region: z.string().min(1).max(100).optional(),
  note: z.string().max(1000).optional().default(''),
});

export const createTaskSchema = z.object({
  leadId: z.string().min(1),
  title: z.string().min(1).max(200),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ownerName: z.string().min(1).max(120),
  priority: z.enum(PRIORITIES).default('Normal'),
  kind: z.enum(['follow-up', 'first-contact', 'proposal', 'call', 'meeting']).default('follow-up'),
});

export const createUserSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().trim().email().or(z.literal('')).optional().default(''),
  role: z.string().min(1).max(60),
  region: z.string().default('Other / Unspecified'),
  businessUnits: z.array(z.string().trim().min(1).max(80)).optional().default(['ONEPWS', 'PWS Floor', 'WMSPL']),
  active: z.boolean().default(true),
  onLeave: z.boolean().optional().default(false),
  weight: z.number().int().min(1).max(10).optional().default(1),
  password: z.string().min(8).max(128).optional(),
});

export const roleDefinitionSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().max(300).optional().default(''),
  scope: z.enum(['all', 'region', 'own']).default('all'),
  permissions: z.array(z.string().min(1)).default([]),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Must contain an uppercase letter')
    .regex(/[a-z]/, 'Must contain a lowercase letter')
    .regex(/[0-9]/, 'Must contain a number'),
});

export const routingRuleSchema = z.object({
  name: z.string().max(120).optional().default(''),
  businessUnit: z.string().trim().max(80).optional().default(''),
  product: z.string().max(120).optional().default(''),
  enquiryGroup: z.enum(ENQUIRY_GROUPS).or(z.literal('')).optional().default(''),
  region: z.string().max(100).optional().default(''),
  priority: z.enum(PRIORITIES).or(z.literal('')).optional().default(''),
  mode: z.enum(['fixed', 'round_robin']).optional().default('fixed'),
  ownerName: z.string().min(1).max(120),
  eligibleOwners: z.array(z.string()).optional().default([]),
  order: z.number().int().min(0).optional().default(0),
  active: z.boolean().default(true),
});

export const webhookInboundSchema = z.object({
  eventId: z.string().min(1).max(160),
  businessUnit: z.string().trim().min(1).max(80).optional(),
  company: z.string().trim().min(1).max(80).optional(),
  product: z.string().min(1).max(120),
  source: z.string().min(1).max(120),
  enquiryGroup: z.enum(ENQUIRY_GROUPS).optional(),
  group: z.enum(ENQUIRY_GROUPS).optional(),
  region: z.enum(REGIONS).or(z.string().min(1)).optional().default('Other / Unspecified'),
  country: z.string().max(100).optional().default(''),
  city: z.string().max(100).optional().default(''),
  companyName: z.string().min(1).max(200).optional(),
  client: z.string().min(1).max(200).optional(),
  contactName: z.string().min(1).max(150).optional(),
  contact: z.string().min(1).max(150).optional(),
  email: z.string().trim().email().or(z.literal('')).optional().default(''),
  phone: z.string().max(40).optional().default(''),
  subject: z.string().min(1).max(300),
  description: z.string().max(5000).optional().default(''),
  priority: z.enum(PRIORITIES).optional().default('Normal'),
  utmSource: z.string().max(120).optional(),
  utmMedium: z.string().max(120).optional(),
  utmCampaign: z.string().max(120).optional(),
  utmTerm: z.string().max(120).optional(),
  utmContent: z.string().max(120).optional(),
  landingPage: z.string().max(500).optional(),
  clickId: z.string().max(150).optional(),
  consent: z.boolean().optional(),
});

export const emailTemplateSchema = z.object({
  key: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(120),
  subject: z.string().trim().min(1).max(300),
  body: z.string().min(1).max(10000),
  enabled: z.boolean().default(true),
});

export const settingsUpdateSchema = z.object({
  ack: z.boolean().optional(),
  assign: z.boolean().optional(),
  reminder: z.boolean().optional(),
  escalate: z.boolean().optional(),
  slaHours: z.number().int().min(1).max(720).optional(),
  firstResponseSlaHours: z.number().int().min(1).max(720).optional(),
  staleDays: z.number().int().min(1).max(365).optional(),
  managerEmail: z.string().email().optional(),
  senderEmail: z.string().email().optional(),
  emailSenderName: z.string().max(120).optional(),
  emailCc: z.string().max(500).optional(),
  liveEmailEnabled: z.boolean().optional(),
  emailTemplates: z.array(emailTemplateSchema).optional(),
  autoAssign: z.boolean().optional(),
  firstTask: z.boolean().optional(),
  stale: z.boolean().optional(),
  autoDeliver: z.boolean().optional(),
  digest: z.boolean().optional(),
});

export const composeEmailSchema = z.object({
  leadId: z.string().max(80).optional().default(''),
  to: z.string().trim().email(),
  cc: z.string().max(500).optional().default(''),
  subject: z.string().min(1).max(300),
  body: z.string().min(1).max(10000),
  sendNow: z.boolean().optional().default(false),
});

export const savedViewSchema = z.object({
  name: z.string().min(1).max(100),
  page: z.string().min(1).max(50),
  filters: z.record(z.string(), z.string()),
  isShared: z.boolean().optional().default(false),
});

export const reportScheduleSchema = z.object({
  name: z.string().min(1).max(120),
  frequency: z.enum(['daily', 'weekly', 'monthly']),
  timeIST: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM in IST').default('08:30'),
  recipients: z.array(z.string().email()).min(1),
  includeCsv: z.boolean().optional().default(false),
  active: z.boolean().optional().default(true),
  filters: z.record(z.string(), z.string()).optional().default({}),
});
