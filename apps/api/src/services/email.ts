import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  CommunicationModel,
  SuppressionModel,
  SystemConfigModel,
  type ICommunication,
} from '../models/Entities.js';
import { recordAudit } from './audit.js';

export interface QueueEmailInput {
  dedupKey?: string;
  type: string;
  leadCode: string;
  to: string;
  cc?: string;
  subject: string;
  body: string;
}

export async function isLiveEmailActive(): Promise<boolean> {
  if (env.nodeEnv === 'test') return false;
  if (env.liveEmailEnabled) return true;
  const cfg = await SystemConfigModel.findOne({ key: 'default' }).lean();
  return Boolean(cfg?.liveEmailEnabled);
}

function createSmtpTransporter() {
  return nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    auth: {
      user: env.smtpUser,
      pass: env.smtpPass,
    },
  });
}

export function isSmtpConfigured(): boolean {
  return Boolean(env.emailProvider === 'smtp' && env.smtpHost && env.smtpUser && env.smtpPass);
}

export async function verifySmtpConnection(): Promise<{ ok: boolean; message: string }> {
  if (!isSmtpConfigured()) {
    return { ok: false, message: 'SMTP credentials are not configured in environment.' };
  }
  try {
    const transporter = createSmtpTransporter();
    await transporter.verify();
    return { ok: true, message: `Connected to ${env.smtpHost}:${env.smtpPort} as ${env.smtpUser}` };
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
}

export async function sendTestEmail(to: string): Promise<{ ok: boolean; message: string; messageId?: string }> {
  if (!isSmtpConfigured()) {
    return { ok: false, message: 'SMTP credentials are not configured.' };
  }
  const cfg = await SystemConfigModel.findOne({ key: 'default' }).lean();
  const senderName = cfg?.emailSenderName || 'ONEPWS Lead Intelligence';
  const fromAddr = cfg?.senderEmail || env.emailFrom || env.smtpUser;
  try {
    const transporter = createSmtpTransporter();
    const info = await transporter.sendMail({
      from: `"${senderName}" <${fromAddr}>`,
      replyTo: env.emailReplyTo || fromAddr,
      to,
      subject: 'ONEPWS Lead Intelligence — SMTP Test Email',
      text: `This is a live SMTP verification email from ONEPWS Lead Intelligence.\n\nHost: ${env.smtpHost}:${env.smtpPort}\nSender: ${fromAddr}\nTimestamp: ${new Date().toISOString()}`,
    });
    return { ok: true, message: info.response || 'Test email sent', messageId: info.messageId };
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
}

export async function queueEmail(input: QueueEmailInput): Promise<ICommunication | null> {
  const recipient = String(input.to || '').trim();
  if (!recipient) return null;

  if (recipient.includes('@')) {
    const suppressed = await SuppressionModel.findOne({
      channel: 'email',
      address: recipient.toLowerCase(),
    }).lean();
    if (suppressed) {
      logger.info({ to: recipient, reason: suppressed.reason }, 'Skipped suppressed email recipient');
      return null;
    }
  }

  const dedupKey =
    input.dedupKey ||
    `${input.type}:${input.leadCode}:${recipient.toLowerCase()}:${crypto.randomBytes(6).toString('hex')}`;

  const existing = await CommunicationModel.findOne({ dedupKey });
  if (existing) return existing;

  const liveActive = await isLiveEmailActive();
  const initialStatus = liveActive ? 'queued' : 'sandbox_captured';

  const comm = await CommunicationModel.create({
    dedupKey,
    channel: 'email',
    type: input.type,
    leadCode: input.leadCode,
    to: recipient,
    cc: input.cc || '',
    subject: input.subject,
    body: input.body,
    status: initialStatus,
    scheduledAt: new Date(),
  });

  await recordAudit({
    action: 'Email queued',
    entityType: 'Communication',
    leadCode: input.leadCode,
    detail: `${input.type} -> ${recipient} (${initialStatus})`,
  });

  return comm;
}

export async function dispatchCommunication(commId: string): Promise<ICommunication | null> {
  const comm = await CommunicationModel.findById(commId);
  if (!comm) return null;

  const liveActive = await isLiveEmailActive();
  if (!liveActive || env.emailProvider === 'mock') {
    comm.status = 'sandbox_captured';
    comm.attempts += 1;
    comm.executedAt = new Date();
    comm.providerResponse = 'Sandbox mode: captured locally; enable Live Email in Email Control Center to transmit.';
    await comm.save();
    return comm;
  }

  if (isSmtpConfigured()) {
    try {
      const cfg = await SystemConfigModel.findOne({ key: 'default' }).lean();
      const senderName = cfg?.emailSenderName || 'ONEPWS Lead Intelligence';
      const fromAddr = cfg?.senderEmail || env.emailFrom || env.smtpUser;
      const ccList = [comm.cc || '', cfg?.emailCc || '']
        .map((s) => s.trim())
        .filter(Boolean)
        .join(', ');

      const transporter = createSmtpTransporter();
      const info = await transporter.sendMail({
        from: `"${senderName}" <${fromAddr}>`,
        replyTo: env.emailReplyTo || fromAddr,
        to: comm.to,
        ...(ccList ? { cc: ccList } : {}),
        subject: comm.subject,
        text: comm.body,
      });
      comm.status = 'accepted';
      comm.providerMessageId = info.messageId;
      comm.providerResponse = info.response || 'Accepted by SMTP relay';
      comm.attempts += 1;
      comm.executedAt = new Date();
      await comm.save();
      return comm;
    } catch (err) {
      comm.status = 'failed';
      comm.attempts += 1;
      comm.executedAt = new Date();
      comm.providerResponse = (err as Error).message;
      await comm.save();
      return comm;
    }
  }

  comm.status = 'failed';
  comm.attempts += 1;
  comm.providerResponse = 'SMTP provider not configured';
  await comm.save();
  return comm;
}
