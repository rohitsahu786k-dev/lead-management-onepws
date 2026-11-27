import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';

const LOCAL_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');

function getS3Client(): S3Client {
  return new S3Client({
    region: env.s3Region,
    endpoint: env.s3Endpoint || undefined,
    forcePathStyle: env.s3ForcePathStyle,
    credentials:
      env.s3AccessKeyId && env.s3SecretAccessKey
        ? { accessKeyId: env.s3AccessKeyId, secretAccessKey: env.s3SecretAccessKey }
        : undefined,
  });
}

export async function saveAttachmentBuffer(params: {
  leadCode: string;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<{ storageKey: string; safeFilename: string }> {
  const safeBase = params.originalName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  const storageKey = `${params.leadCode}/${crypto.randomBytes(8).toString('hex')}-${safeBase}`;

  if (env.storageProvider === 's3' && env.s3Bucket) {
    const s3 = getS3Client();
    await s3.send(
      new PutObjectCommand({
        Bucket: env.s3Bucket,
        Key: storageKey,
        Body: params.buffer,
        ContentType: params.mimeType,
      })
    );
    return { storageKey, safeFilename: safeBase };
  }

  const fullPath = path.join(LOCAL_UPLOAD_DIR, storageKey);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, params.buffer);
  return { storageKey, safeFilename: safeBase };
}

export async function getAttachmentStreamOrUrl(storageKey: string): Promise<
  | { type: 'url'; url: string }
  | { type: 'buffer'; buffer: Buffer }
> {
  if (env.storageProvider === 's3' && env.s3Bucket) {
    const s3 = getS3Client();
    const url = await getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: env.s3Bucket, Key: storageKey }),
      { expiresIn: 300 }
    );
    return { type: 'url', url };
  }

  const fullPath = path.join(LOCAL_UPLOAD_DIR, storageKey);
  const buffer = await fs.readFile(fullPath);
  return { type: 'buffer', buffer };
}

export async function deleteStoredAttachment(storageKey: string): Promise<void> {
  if (env.storageProvider === 's3' && env.s3Bucket) {
    const s3 = getS3Client();
    await s3.send(new DeleteObjectCommand({ Bucket: env.s3Bucket, Key: storageKey }));
    return;
  }
  const fullPath = path.join(LOCAL_UPLOAD_DIR, storageKey);
  await fs.rm(fullPath, { force: true });
}
