import mongoose, { Schema, type Document } from 'mongoose';
import {
  BUSINESS_UNITS,
  CLOSE_STATUSES,
  ENQUIRY_GROUPS,
  FORWARDING_STATUSES,
  PRIORITIES,
  type BusinessUnit,
  type CloseStatus,
  type EnquiryGroup,
  type ForwardingStatus,
  type Priority,
} from '@onepws/shared';

export interface ILeadNote {
  id: string;
  date: Date;
  actorName: string;
  actorId?: string;
  kind: 'note' | 'call' | 'meeting' | 'email';
  outcome?: string;
  text: string;
}

export interface ILeadAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  storageKey: string;
  uploadedBy: string;
  uploadedAt: Date;
  scanStatus: 'clean' | 'skipped-local' | 'pending';
}

export interface ILead extends Document {
  leadCode: string;
  receivedDate: string;
  receivedAtUTC: Date;
  enquiryGroup: EnquiryGroup;
  businessUnit: BusinessUnit;
  source: string;
  enteredByName: string;
  enteredById?: mongoose.Types.ObjectId | null;
  ownerName: string;
  ownerId?: mongoose.Types.ObjectId | null;
  product: string;
  productBucket: string;
  companyName: string;
  normalizedCompanyName: string;
  accountId?: mongoose.Types.ObjectId | null;
  contactName: string;
  contactId?: mongoose.Types.ObjectId | null;
  designation: string;
  email: string;
  phone: string;
  normalizedPhone: string;
  subject: string;
  description: string;
  forwardingStatus: ForwardingStatus;
  rejectionRemark: string;
  leadStage: string;
  closeStatus: CloseStatus | null;
  sapEnquiryNo: string;
  potentialValueMinor: number;
  stageChangeDate: string;
  finalOrderValueMinor: number;
  lossReason: string;
  lostRemarks: string;
  // Extended production fields
  region: string;
  country: string;
  state: string;
  city: string;
  priority: Priority;
  nextFollowUpDate: string;
  proposalRef: string;
  handoffStatus: 'pending' | 'accepted' | 'rejected' | null;
  handoffRemark: string;
  // Attribution & consent
  eventId?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmTerm?: string | null;
  utmContent?: string | null;
  landingPage?: string | null;
  clickId?: string | null;
  consentStatus: 'granted' | 'unknown' | 'opted_out';
  // SLA & Activity tracking (never fabricated for historical imports)
  assignedAt?: Date | null;
  firstContactAt?: Date | null;
  lastMeaningfulActivityAt?: Date | null;
  assignmentEscalationTier: number;
  firstResponseEscalated: boolean;
  staleNotifiedKey?: string | null;
  // Notes & Attachments
  notes: ILeadNote[];
  attachments: ILeadAttachment[];
  // Lineage & Concurrency
  isDemoSeed: boolean;
  sourceBatchId?: string | null;
  sourceRowNumber?: number | null;
  rawImportData?: Record<string, unknown> | null;
  archivedAt?: Date | null;
  version: number;
  createdBy?: string;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const LeadNoteSchema = new Schema<ILeadNote>(
  {
    id: { type: String, required: true },
    date: { type: Date, default: Date.now },
    actorName: { type: String, required: true },
    actorId: { type: String },
    kind: { type: String, enum: ['note', 'call', 'meeting', 'email'], default: 'note' },
    outcome: { type: String, default: '' },
    text: { type: String, required: true },
  },
  { _id: false }
);

const LeadAttachmentSchema = new Schema<ILeadAttachment>(
  {
    id: { type: String, required: true },
    filename: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    storageKey: { type: String, required: true },
    uploadedBy: { type: String, required: true },
    uploadedAt: { type: Date, default: Date.now },
    scanStatus: { type: String, enum: ['clean', 'skipped-local', 'pending'], default: 'skipped-local' },
  },
  { _id: false }
);

const LeadSchema = new Schema<ILead>(
  {
    leadCode: { type: String, required: true, unique: true, index: true },
    receivedDate: { type: String, required: true, index: true },
    receivedAtUTC: { type: Date, required: true, index: true },
    enquiryGroup: { type: String, enum: ENQUIRY_GROUPS, default: 'Domestic', index: true },
    businessUnit: { type: String, required: true, trim: true, index: true },
    source: { type: String, required: true, index: true },
    enteredByName: { type: String, required: true },
    enteredById: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    ownerName: { type: String, default: '', index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    product: { type: String, required: true, index: true },
    productBucket: { type: String, required: true, index: true },
    companyName: { type: String, required: true, trim: true },
    normalizedCompanyName: { type: String, required: true, index: true },
    accountId: { type: Schema.Types.ObjectId, ref: 'Account', default: null },
    contactName: { type: String, required: true, trim: true },
    contactId: { type: Schema.Types.ObjectId, ref: 'Contact', default: null },
    designation: { type: String, default: '' },
    email: { type: String, default: '', lowercase: true, trim: true, index: true },
    phone: { type: String, default: '', trim: true },
    normalizedPhone: { type: String, default: '', index: true },
    subject: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    forwardingStatus: { type: String, enum: FORWARDING_STATUSES, default: 'Pending', index: true },
    rejectionRemark: { type: String, default: '' },
    leadStage: { type: String, default: '' },
    closeStatus: { type: String, enum: [...CLOSE_STATUSES, null], default: null, index: true },
    sapEnquiryNo: { type: String, default: '', index: true },
    potentialValueMinor: { type: Number, default: 0 },
    stageChangeDate: { type: String, default: '' },
    finalOrderValueMinor: { type: Number, default: 0 },
    lossReason: { type: String, default: '' },
    lostRemarks: { type: String, default: '' },
    region: { type: String, default: 'Other / Unspecified', index: true },
    country: { type: String, default: '' },
    state: { type: String, default: '' },
    city: { type: String, default: '' },
    priority: { type: String, enum: PRIORITIES, default: 'Normal' },
    nextFollowUpDate: { type: String, default: '' },
    proposalRef: { type: String, default: '' },
    handoffStatus: { type: String, enum: ['pending', 'accepted', 'rejected', null], default: null },
    handoffRemark: { type: String, default: '' },
    eventId: { type: String, default: null },
    utmSource: { type: String, default: null },
    utmMedium: { type: String, default: null },
    utmCampaign: { type: String, default: null },
    utmTerm: { type: String, default: null },
    utmContent: { type: String, default: null },
    landingPage: { type: String, default: null },
    clickId: { type: String, default: null },
    consentStatus: { type: String, enum: ['granted', 'unknown', 'opted_out'], default: 'unknown' },
    assignedAt: { type: Date, default: null },
    firstContactAt: { type: Date, default: null },
    lastMeaningfulActivityAt: { type: Date, default: null },
    assignmentEscalationTier: { type: Number, default: 0 },
    firstResponseEscalated: { type: Boolean, default: false },
    staleNotifiedKey: { type: String, default: null },
    notes: { type: [LeadNoteSchema], default: [] },
    attachments: { type: [LeadAttachmentSchema], default: [] },
    isDemoSeed: { type: Boolean, default: false },
    sourceBatchId: { type: String, default: null },
    sourceRowNumber: { type: Number, default: null },
    rawImportData: { type: Schema.Types.Mixed, default: null },
    archivedAt: { type: Date, default: null, index: true },
    version: { type: Number, default: 1 },
    createdBy: { type: String, default: '' },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true }
);

LeadSchema.index(
  { eventId: 1 },
  { unique: true, partialFilterExpression: { eventId: { $type: 'string', $gt: '' } } }
);
LeadSchema.index({ businessUnit: 1, receivedDate: -1 });
LeadSchema.index({ ownerName: 1, forwardingStatus: 1, closeStatus: 1 });

export const LeadModel = mongoose.model<ILead>('Lead', LeadSchema);
