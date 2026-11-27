import mongoose, { Schema, type Document } from 'mongoose';
import { PRIORITIES, type Priority } from '@onepws/shared';

// 1. Follow-up Task
export interface ITask extends Document {
  leadCode: string;
  leadId: mongoose.Types.ObjectId;
  title: string;
  dueDate: string;
  ownerName: string;
  ownerId?: mongoose.Types.ObjectId | null;
  priority: Priority;
  kind: 'follow-up' | 'first-contact' | 'proposal' | 'call' | 'meeting';
  done: boolean;
  completedAt?: Date | null;
  closedWithLead: boolean;
  notified: boolean;
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const TaskSchema = new Schema<ITask>(
  {
    leadCode: { type: String, required: true, index: true },
    leadId: { type: Schema.Types.ObjectId, ref: 'Lead', required: true, index: true },
    title: { type: String, required: true },
    dueDate: { type: String, required: true, index: true },
    ownerName: { type: String, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    priority: { type: String, enum: PRIORITIES, default: 'Normal' },
    kind: {
      type: String,
      enum: ['follow-up', 'first-contact', 'proposal', 'call', 'meeting'],
      default: 'follow-up',
    },
    done: { type: Boolean, default: false, index: true },
    completedAt: { type: Date, default: null },
    closedWithLead: { type: Boolean, default: false },
    notified: { type: Boolean, default: false },
    createdBy: { type: String, default: '' },
  },
  { timestamps: true }
);
export const TaskModel = mongoose.model<ITask>('Task', TaskSchema);

// 2. Routing Rule
export interface IRoutingRule extends Document {
  name: string;
  businessUnit: string;
  product: string;
  enquiryGroup: string;
  region: string;
  priority: string;
  mode: 'fixed' | 'round_robin';
  ownerName: string;
  eligibleOwners: string[];
  lastAssignedIndex: number;
  order: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const RoutingRuleSchema = new Schema<IRoutingRule>(
  {
    name: { type: String, default: '' },
    businessUnit: { type: String, default: '' },
    product: { type: String, default: '' },
    enquiryGroup: { type: String, default: '' },
    region: { type: String, default: '' },
    priority: { type: String, default: '' },
    mode: { type: String, enum: ['fixed', 'round_robin'], default: 'fixed' },
    ownerName: { type: String, required: true },
    eligibleOwners: { type: [String], default: [] },
    lastAssignedIndex: { type: Number, default: -1 },
    order: { type: Number, default: 0, index: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const RoutingRuleModel = mongoose.model<IRoutingRule>('RoutingRule', RoutingRuleSchema);

// 3. Opportunity (Unique by externalSystem + sapEnquiryNo — prevents revenue double counting)
export interface IOpportunity extends Document {
  externalSystem: 'SAP' | 'Salesforce';
  sapEnquiryNo: string;
  companyName: string;
  businessUnit: string;
  subStage: string;
  closeStatus: string;
  potentialValueMinor: number;
  finalOrderValueMinor: number;
  stageChangeDate: string;
  lossReason: string;
  remarks: string;
  linkedLeadCodes: string[];
  lastSyncedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const OpportunitySchema = new Schema<IOpportunity>(
  {
    externalSystem: { type: String, enum: ['SAP', 'Salesforce'], default: 'SAP' },
    sapEnquiryNo: { type: String, required: true },
    companyName: { type: String, default: '' },
    businessUnit: { type: String, default: '' },
    subStage: { type: String, default: '' },
    closeStatus: { type: String, default: '' },
    potentialValueMinor: { type: Number, default: 0 },
    finalOrderValueMinor: { type: Number, default: 0 },
    stageChangeDate: { type: String, default: '' },
    lossReason: { type: String, default: '' },
    remarks: { type: String, default: '' },
    linkedLeadCodes: { type: [String], default: [] },
    lastSyncedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
OpportunitySchema.index({ externalSystem: 1, sapEnquiryNo: 1 }, { unique: true });
export const OpportunityModel = mongoose.model<IOpportunity>('Opportunity', OpportunitySchema);

// 4. Communication & Outbox
export interface ICommunication extends Document {
  dedupKey: string;
  channel: 'email' | 'whatsapp' | 'in_app';
  type: string;
  leadCode: string;
  to: string;
  cc?: string;
  subject: string;
  body: string;
  status:
    | 'sandbox_captured'
    | 'queued'
    | 'accepted'
    | 'sent'
    | 'delivered'
    | 'bounced'
    | 'failed'
    | 'complaint'
    | 'unknown';
  providerMessageId?: string | null;
  providerResponse?: string | null;
  attempts: number;
  scheduledAt: Date;
  executedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const CommunicationSchema = new Schema<ICommunication>(
  {
    dedupKey: { type: String, required: true, unique: true, index: true },
    channel: { type: String, enum: ['email', 'whatsapp', 'in_app'], default: 'email' },
    type: { type: String, required: true },
    leadCode: { type: String, default: '', index: true },
    to: { type: String, required: true },
    cc: { type: String, default: '' },
    subject: { type: String, required: true },
    body: { type: String, required: true },
    status: {
      type: String,
      enum: [
        'sandbox_captured',
        'queued',
        'accepted',
        'sent',
        'delivered',
        'bounced',
        'failed',
        'complaint',
        'unknown',
      ],
      default: 'sandbox_captured',
      index: true,
    },
    providerMessageId: { type: String, default: null },
    providerResponse: { type: String, default: null },
    attempts: { type: Number, default: 0 },
    scheduledAt: { type: Date, default: Date.now },
    executedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
export const CommunicationModel = mongoose.model<ICommunication>('Communication', CommunicationSchema);

// 5. In-App Notification
export interface INotification extends Document {
  userId?: mongoose.Types.ObjectId | null;
  recipientRole?: string;
  title: string;
  message: string;
  leadCode?: string;
  read: boolean;
  readAt?: Date | null;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    recipientRole: { type: String, default: '' },
    title: { type: String, required: true },
    message: { type: String, required: true },
    leadCode: { type: String, default: '' },
    read: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);
export const NotificationModel = mongoose.model<INotification>('Notification', NotificationSchema);

// 6. Audit Log
export interface IAuditLog extends Document {
  actorName: string;
  actorId?: string;
  actorRole: string;
  action: string;
  entityType: string;
  leadCode: string;
  detail: string;
  beforeRedacted?: Record<string, unknown> | null;
  afterRedacted?: Record<string, unknown> | null;
  requestId?: string;
  source: string;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    actorName: { type: String, required: true },
    actorId: { type: String, default: '' },
    actorRole: { type: String, default: 'System' },
    action: { type: String, required: true, index: true },
    entityType: { type: String, default: 'Lead' },
    leadCode: { type: String, default: '', index: true },
    detail: { type: String, default: '' },
    beforeRedacted: { type: Schema.Types.Mixed, default: null },
    afterRedacted: { type: Schema.Types.Mixed, default: null },
    requestId: { type: String, default: '' },
    source: { type: String, default: 'api' },
  },
  { timestamps: true }
);
AuditLogSchema.index({ createdAt: -1 });
export const AuditLogModel = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);

// 7. Inbound Webhook Event (Idempotency)
export interface IInboundEvent extends Document {
  provider: string;
  eventId: string;
  result: 'Accepted' | 'Duplicate' | 'Rejected' | 'SignatureFailed';
  leadCode: string;
  reason: string;
  payloadSummary?: Record<string, unknown>;
  createdAt: Date;
}

const InboundEventSchema = new Schema<IInboundEvent>(
  {
    provider: { type: String, required: true, default: 'website' },
    eventId: { type: String, required: true, index: true },
    result: {
      type: String,
      enum: ['Accepted', 'Duplicate', 'Rejected', 'SignatureFailed'],
      required: true,
    },
    leadCode: { type: String, default: '' },
    reason: { type: String, default: '' },
    payloadSummary: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);
InboundEventSchema.index({ provider: 1, eventId: 1, result: 1 });
export const InboundEventModel = mongoose.model<IInboundEvent>('InboundEvent', InboundEventSchema);

// 8. Automation Run History
export interface IAutomationRun extends Document {
  trigger: 'manual' | 'scheduled' | 'worker';
  routed: number;
  alerts: number;
  delivered: number;
  notes: string;
  createdAt: Date;
}

const AutomationRunSchema = new Schema<IAutomationRun>(
  {
    trigger: { type: String, enum: ['manual', 'scheduled', 'worker'], default: 'manual' },
    routed: { type: Number, default: 0 },
    alerts: { type: Number, default: 0 },
    delivered: { type: Number, default: 0 },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);
export const AutomationRunModel = mongoose.model<IAutomationRun>('AutomationRun', AutomationRunSchema);

// 9. Salesforce / SAP Reconciliation Row
export interface ISfReconciliationRow extends Document {
  batchId: string;
  companyContact: string;
  sapEnquiryNo: string;
  subStage: string;
  closeStatus: string;
  potentialValueMinor: number;
  stageChangeDate: string;
  finalOrderValueMinor: number;
  lossReason: string;
  remarks: string;
  businessUnit: string;
  applied: boolean;
  appliedAt?: Date | null;
  matchedLeadCodes: string[];
  status: 'Ready' | 'Applied' | 'Multiple matches' | 'Unmatched' | 'Invalid';
  createdAt: Date;
}

const SfReconciliationRowSchema = new Schema<ISfReconciliationRow>(
  {
    batchId: { type: String, required: true, index: true },
    companyContact: { type: String, default: '' },
    sapEnquiryNo: { type: String, default: '', index: true },
    subStage: { type: String, default: '' },
    closeStatus: { type: String, default: '' },
    potentialValueMinor: { type: Number, default: 0 },
    stageChangeDate: { type: String, default: '' },
    finalOrderValueMinor: { type: Number, default: 0 },
    lossReason: { type: String, default: '' },
    remarks: { type: String, default: '' },
    businessUnit: { type: String, default: '' },
    applied: { type: Boolean, default: false },
    appliedAt: { type: Date, default: null },
    matchedLeadCodes: { type: [String], default: [] },
    status: {
      type: String,
      enum: ['Ready', 'Applied', 'Multiple matches', 'Unmatched', 'Invalid'],
      default: 'Unmatched',
    },
  },
  { timestamps: true }
);
export const SfReconciliationRowModel = mongoose.model<ISfReconciliationRow>(
  'SfReconciliationRow',
  SfReconciliationRowSchema
);

// 10. System Settings & Masters
export interface ISystemConfig extends Document {
  key: string;
  nextLeadSeq: number;
  ack: boolean;
  assign: boolean;
  reminder: boolean;
  escalate: boolean;
  slaHours: number;
  firstResponseSlaHours: number;
  staleDays: number;
  managerEmail: string;
  senderEmail: string;
  emailSenderName: string;
  emailCc: string;
  liveEmailEnabled: boolean;
  emailTemplates: {
    key: string;
    name: string;
    subject: string;
    body: string;
    enabled: boolean;
  }[];
  autoAssign: boolean;
  firstTask: boolean;
  stale: boolean;
  autoDeliver: boolean;
  digest: boolean;
  businessUnits: string[];
  sources: string[];
  products: string[];
  digestHistory: string[];
  updatedAt: Date;
}

const SystemConfigSchema = new Schema<ISystemConfig>(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    nextLeadSeq: { type: Number, default: 525 },
    ack: { type: Boolean, default: true },
    assign: { type: Boolean, default: true },
    reminder: { type: Boolean, default: true },
    escalate: { type: Boolean, default: true },
    slaHours: { type: Number, default: 24 },
    firstResponseSlaHours: { type: Number, default: 24 },
    staleDays: { type: Number, default: 7 },
    managerEmail: { type: String, default: 'manager@onepws.com' },
    senderEmail: { type: String, default: 'marketing@onepws.com' },
    emailSenderName: { type: String, default: 'ONEPWS Lead Intelligence' },
    emailCc: { type: String, default: '' },
    liveEmailEnabled: { type: Boolean, default: false },
    emailTemplates: {
      type: [
        {
          key: String,
          name: String,
          subject: String,
          body: String,
          enabled: { type: Boolean, default: true },
        },
      ],
      default: [],
    },
    autoAssign: { type: Boolean, default: false },
    firstTask: { type: Boolean, default: true },
    stale: { type: Boolean, default: true },
    autoDeliver: { type: Boolean, default: false },
    digest: { type: Boolean, default: false },
    businessUnits: { type: [String], default: ['ONEPWS', 'PWS Floor', 'WMSPL'] },
    sources: { type: [String], default: [] },
    products: { type: [String], default: [] },
    digestHistory: { type: [String], default: [] },
  },
  { timestamps: true }
);
export const SystemConfigModel = mongoose.model<ISystemConfig>('SystemConfig', SystemConfigSchema);

// 11. Saved View
export interface ISavedView extends Document {
  name: string;
  page: string;
  filters: Record<string, string>;
  ownerId: mongoose.Types.ObjectId;
  ownerName: string;
  isShared: boolean;
  createdAt: Date;
}

const SavedViewSchema = new Schema<ISavedView>(
  {
    name: { type: String, required: true },
    page: { type: String, required: true },
    filters: { type: Schema.Types.Mixed, default: {} },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    ownerName: { type: String, required: true },
    isShared: { type: Boolean, default: false },
  },
  { timestamps: true }
);
export const SavedViewModel = mongoose.model<ISavedView>('SavedView', SavedViewSchema);

// 12. Report Schedule
export interface IReportSchedule extends Document {
  name: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  timeIST: string;
  recipients: string[];
  includeCsv: boolean;
  active: boolean;
  filters: Record<string, string>;
  lastRunAt?: Date | null;
  lastPeriodKey?: string | null;
  createdBy: string;
  createdAt: Date;
}

const ReportScheduleSchema = new Schema<IReportSchedule>(
  {
    name: { type: String, required: true },
    frequency: { type: String, enum: ['daily', 'weekly', 'monthly'], required: true },
    timeIST: { type: String, default: '08:30' },
    recipients: { type: [String], required: true },
    includeCsv: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    filters: { type: Schema.Types.Mixed, default: {} },
    lastRunAt: { type: Date, default: null },
    lastPeriodKey: { type: String, default: null },
    createdBy: { type: String, default: '' },
  },
  { timestamps: true }
);
export const ReportScheduleModel = mongoose.model<IReportSchedule>(
  'ReportSchedule',
  ReportScheduleSchema
);

// 13. Consent / Suppression List
export interface ISuppression extends Document {
  channel: 'email' | 'whatsapp';
  address: string;
  reason: 'bounced' | 'complaint' | 'opt_out' | 'manual';
  createdAt: Date;
}

const SuppressionSchema = new Schema<ISuppression>(
  {
    channel: { type: String, enum: ['email', 'whatsapp'], required: true },
    address: { type: String, required: true, lowercase: true, trim: true },
    reason: { type: String, enum: ['bounced', 'complaint', 'opt_out', 'manual'], required: true },
  },
  { timestamps: true }
);
SuppressionSchema.index({ channel: 1, address: 1 }, { unique: true });
export const SuppressionModel = mongoose.model<ISuppression>('Suppression', SuppressionSchema);

// 14. Import Batch (Dry-Run & Commit Audit)
export interface IImportBatch extends Document {
  batchId: string;
  type: 'leads' | 'sf';
  filename: string;
  status: 'dry_run' | 'committed' | 'rolled_back';
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  previewRows: Record<string, unknown>[];
  rowErrors: { row: number; reason: string }[];
  createdBy: string;
  committedAt?: Date | null;
  createdAt: Date;
}

const ImportBatchSchema = new Schema<IImportBatch>(
  {
    batchId: { type: String, required: true, unique: true, index: true },
    type: { type: String, enum: ['leads', 'sf'], required: true },
    filename: { type: String, default: '' },
    status: { type: String, enum: ['dry_run', 'committed', 'rolled_back'], default: 'dry_run' },
    totalRows: { type: Number, default: 0 },
    validRows: { type: Number, default: 0 },
    duplicateRows: { type: Number, default: 0 },
    errorRows: { type: Number, default: 0 },
    previewRows: { type: Schema.Types.Mixed, default: [] },
    rowErrors: { type: [{ row: Number, reason: String }], default: [] },
    createdBy: { type: String, default: '' },
    committedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
export const ImportBatchModel = mongoose.model<IImportBatch>('ImportBatch', ImportBatchSchema);

// 15. Role Definition (System + Custom RBAC Roles)
export interface IRoleDefinition extends Document {
  name: string;
  description: string;
  isSystem: boolean;
  scope: 'all' | 'region' | 'own';
  permissions: string[];
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const RoleDefinitionSchema = new Schema<IRoleDefinition>(
  {
    name: { type: String, required: true, unique: true, trim: true },
    description: { type: String, default: '' },
    isSystem: { type: Boolean, default: false },
    scope: { type: String, enum: ['all', 'region', 'own'], default: 'all' },
    permissions: { type: [String], default: [] },
    createdBy: { type: String, default: 'system' },
    updatedBy: { type: String, default: 'system' },
  },
  { timestamps: true }
);
export const RoleDefinitionModel = mongoose.model<IRoleDefinition>(
  'RoleDefinition',
  RoleDefinitionSchema
);

// 16. Media Library Asset (Cloudinary / Local)
export interface IMediaAsset extends Document {
  title: string;
  filename: string;
  publicId: string;
  url: string;
  secureUrl: string;
  provider: 'cloudinary' | 'local';
  resourceType: 'image' | 'video' | 'raw';
  mimeType: string;
  format: string;
  bytes: number;
  width?: number | null;
  height?: number | null;
  folder: string;
  tags: string[];
  leadCode: string;
  uploadedBy: string;
  uploadedById?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const MediaAssetSchema = new Schema<IMediaAsset>(
  {
    title: { type: String, required: true, trim: true },
    filename: { type: String, required: true },
    publicId: { type: String, required: true, unique: true, index: true },
    url: { type: String, required: true },
    secureUrl: { type: String, required: true },
    provider: { type: String, enum: ['cloudinary', 'local'], default: 'cloudinary' },
    resourceType: { type: String, enum: ['image', 'video', 'raw'], default: 'image' },
    mimeType: { type: String, required: true },
    format: { type: String, default: '' },
    bytes: { type: Number, required: true },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    folder: { type: String, default: 'general', index: true },
    tags: { type: [String], default: [], index: true },
    leadCode: { type: String, default: '', index: true },
    uploadedBy: { type: String, required: true },
    uploadedById: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);
MediaAssetSchema.index({ createdAt: -1 });
export const MediaAssetModel = mongoose.model<IMediaAsset>('MediaAsset', MediaAssetSchema);
