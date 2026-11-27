import mongoose, { Schema, type Document } from 'mongoose';
import { BUSINESS_UNITS, type BusinessUnit } from '@onepws/shared';

export interface IUser extends Document {
  name: string;
  email: string;
  role: string;
  region: string;
  businessUnits: BusinessUnit[];
  active: boolean;
  onLeave: boolean;
  weight: number;
  passwordHash?: string | null;
  passwordEnc?: string | null;
  googleSub?: string | null;
  lastLoginAt?: Date | null;
  failedLoginAttempts: number;
  lockedUntil?: Date | null;
  passwordChangedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true, default: '' },
    role: { type: String, required: true, default: 'Sales', index: true },
    region: { type: String, default: 'Other / Unspecified' },
    businessUnits: { type: [String], default: [...BUSINESS_UNITS] },
    active: { type: Boolean, default: true, index: true },
    onLeave: { type: Boolean, default: false },
    weight: { type: Number, default: 1, min: 1, max: 10 },
    passwordHash: { type: String, default: null, select: false },
    passwordEnc: { type: String, default: null, select: false },
    googleSub: { type: String, default: null },
    lastLoginAt: { type: Date, default: null },
    failedLoginAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

UserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $gt: '' } } });
UserSchema.index({ name: 1 }, { unique: true });

export const UserModel = mongoose.model<IUser>('User', UserSchema);

export interface ISession extends Document {
  sessionId: string;
  userId: mongoose.Types.ObjectId;
  impersonatedBy?: mongoose.Types.ObjectId | null;
  revokedAt?: Date | null;
  expiresAt: Date;
  userAgent?: string;
  ip?: string;
  createdAt: Date;
}

const SessionSchema = new Schema<ISession>(
  {
    sessionId: { type: String, required: true, unique: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    impersonatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    revokedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    userAgent: { type: String, default: '' },
    ip: { type: String, default: '' },
  },
  { timestamps: true }
);

export const SessionModel = mongoose.model<ISession>('Session', SessionSchema);
