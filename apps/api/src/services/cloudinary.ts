import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';

let configured = false;

export function isCloudinaryConfigured(): boolean {
  const url = env.cloudinaryUrl || process.env.CLOUDINARY_URL || '';
  if (!url || !url.startsWith('cloudinary://')) return false;
  if (!configured) {
    // Parse cloudinary://<api_key>:<api_secret>@<cloud_name> (strips optional angle brackets if any)
    const cleaned = url.replace(/[<>]/g, '');
    const match = cleaned.match(/^cloudinary:\/\/([^:]+):([^@]+)@(.+)$/);
    if (match) {
      cloudinary.config({
        cloud_name: match[3].trim(),
        api_key: match[1].trim(),
        api_secret: match[2].trim(),
        secure: true,
      });
      configured = true;
    }
  }
  return configured;
}

export interface UploadedMediaResult {
  provider: 'cloudinary' | 'local';
  publicId: string;
  url: string;
  secureUrl: string;
  resourceType: 'image' | 'video' | 'raw';
  format: string;
  bytes: number;
  width: number | null;
  height: number | null;
}

export async function uploadToMediaStorage(params: {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  folder: string;
}): Promise<UploadedMediaResult> {
  const safeFolder = params.folder.replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 60) || 'general';
  const safeName = params.filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  const resourceType: 'image' | 'video' | 'raw' = params.mimeType.startsWith('image/')
    ? 'image'
    : params.mimeType.startsWith('video/')
      ? 'video'
      : 'raw';

  if (isCloudinaryConfigured()) {
    const result = await new Promise<any>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: `onepws-crm/${safeFolder}`,
          resource_type: resourceType,
          use_filename: true,
          unique_filename: true,
          filename_override: safeName,
        },
        (err, res) => {
          if (err || !res) reject(err || new Error('Cloudinary upload failed'));
          else resolve(res);
        }
      );
      uploadStream.end(params.buffer);
    });

    return {
      provider: 'cloudinary',
      publicId: result.public_id,
      url: result.url,
      secureUrl: result.secure_url,
      resourceType: result.resource_type === 'video' ? 'video' : result.resource_type === 'image' ? 'image' : 'raw',
      format: result.format || path.extname(safeName).replace('.', ''),
      bytes: result.bytes || params.buffer.length,
      width: result.width ?? null,
      height: result.height ?? null,
    };
  }

  // Local fallback (used in isolated unit tests when Cloudinary is not configured)
  const localId = `local/${safeFolder}/${crypto.randomBytes(6).toString('hex')}-${safeName}`;
  const fullPath = path.resolve(process.cwd(), 'uploads', 'media', localId);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, params.buffer);

  return {
    provider: 'local',
    publicId: localId,
    url: `/api/v1/media/file/${encodeURIComponent(localId)}`,
    secureUrl: `/api/v1/media/file/${encodeURIComponent(localId)}`,
    resourceType,
    format: path.extname(safeName).replace('.', ''),
    bytes: params.buffer.length,
    width: null,
    height: null,
  };
}

export async function deleteFromMediaStorage(
  provider: 'cloudinary' | 'local',
  publicId: string,
  resourceType: 'image' | 'video' | 'raw'
): Promise<void> {
  if (provider === 'cloudinary' && isCloudinaryConfigured()) {
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
    return;
  }
  const fullPath = path.resolve(process.cwd(), 'uploads', 'media', publicId);
  await fs.rm(fullPath, { force: true });
}
