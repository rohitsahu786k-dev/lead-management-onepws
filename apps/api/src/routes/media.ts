import path from 'node:path';
import fs from 'node:fs';
import { Router } from 'express';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import { z } from 'zod';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { MediaAssetModel } from '../models/Entities.js';
import {
  deleteFromMediaStorage,
  isCloudinaryConfigured,
  uploadToMediaStorage,
} from '../services/cloudinary.js';
import { recordAudit } from '../services/audit.js';

export const mediaRouter = Router();

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'application/pdf',
  'video/mp4',
  'video/webm',
  'text/csv',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB max
});

// Serve local fallback files when provider === 'local'
mediaRouter.get('/file/:encodedId', requireAuth, (req, res) => {
  const decoded = decodeURIComponent(String(req.params.encodedId || ''));
  const baseDir = path.resolve(process.cwd(), 'uploads', 'media');
  const fullPath = path.resolve(baseDir, decoded);
  if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'File not found' } });
    return;
  }
  res.sendFile(fullPath);
});

mediaRouter.use(requireAuth);

mediaRouter.get('/', requirePermission('media:read'), async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const folder = String(req.query.folder || '').trim();
  const resourceType = String(req.query.resourceType || '').trim();
  const leadCode = String(req.query.leadCode || '').trim();

  const filter: Record<string, unknown> = {};
  if (folder && folder !== 'all') filter.folder = folder;
  if (resourceType && resourceType !== 'all') filter.resourceType = resourceType;
  if (leadCode) filter.leadCode = leadCode;

  let items = await MediaAssetModel.find(filter).sort({ createdAt: -1 }).limit(300).lean();
  if (q) {
    items = items.filter((m) =>
      [m.title, m.filename, m.folder, m.leadCode, ...(m.tags || [])].some((x) =>
        String(x || '').toLowerCase().includes(q)
      )
    );
  }

  const folders = await MediaAssetModel.distinct('folder');

  res.json({
    cloudinaryConfigured: isCloudinaryConfigured(),
    folders: folders.sort(),
    items: items.map((m) => ({
      id: String(m._id),
      title: m.title,
      originalName: m.filename,
      folder: m.folder,
      tags: m.tags || [],
      leadCode: m.leadCode || '',
      provider: m.provider,
      publicId: m.publicId,
      secureUrl: m.secureUrl,
      resourceType: m.resourceType,
      format: m.format,
      mimeType: m.mimeType,
      bytes: m.bytes,
      width: m.width,
      height: m.height,
      uploadedByName: m.uploadedBy,
      createdAt: m.createdAt,
    })),
  });
});

mediaRouter.post(
  '/upload',
  requirePermission('media:write'),
  upload.single('file'),
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: { code: 'NO_FILE', message: 'Please attach a file to upload' } });
      return;
    }

    const detected = await fileTypeFromBuffer(req.file.buffer);
    const effectiveMime = detected?.mime || req.file.mimetype || 'application/octet-stream';
    if (!ALLOWED_MIMES.has(effectiveMime)) {
      res.status(400).json({
        error: {
          code: 'UNSUPPORTED_FILE_TYPE',
          message: `File type '${effectiveMime}' is not allowed in Media Library`,
        },
      });
      return;
    }

    const folder =
      String(req.body?.folder || 'general')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '') || 'general';
    const title = String(req.body?.title || req.file.originalname).trim().slice(0, 160);
    const leadCode = String(req.body?.leadCode || '').trim();
    const rawTags = String(req.body?.tags || '');
    const tags = rawTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 15);

    const uploaded = await uploadToMediaStorage({
      buffer: req.file.buffer,
      filename: req.file.originalname,
      mimeType: effectiveMime,
      folder,
    });

    const asset = await MediaAssetModel.create({
      title,
      filename: req.file.originalname,
      folder,
      tags,
      leadCode,
      provider: uploaded.provider,
      publicId: uploaded.publicId,
      url: uploaded.url,
      secureUrl: uploaded.secureUrl,
      resourceType: uploaded.resourceType,
      format: uploaded.format,
      mimeType: effectiveMime,
      bytes: uploaded.bytes,
      width: uploaded.width,
      height: uploaded.height,
      uploadedById: req.user!.id,
      uploadedBy: req.user!.name,
    });

    await recordAudit({
      actor: req.user,
      action: 'Media asset uploaded',
      entityType: 'Media',
      leadCode,
      detail: `${asset.title} (${asset.provider}, ${Math.round(asset.bytes / 1024)} KB)`,
      requestId: req.requestId,
    });

    res.status(201).json({
      asset: {
        id: String(asset._id),
        title: asset.title,
        originalName: asset.filename,
        folder: asset.folder,
        tags: asset.tags,
        leadCode: asset.leadCode,
        provider: asset.provider,
        publicId: asset.publicId,
        secureUrl: asset.secureUrl,
        resourceType: asset.resourceType,
        format: asset.format,
        mimeType: asset.mimeType,
        bytes: asset.bytes,
        width: asset.width,
        height: asset.height,
        uploadedByName: asset.uploadedBy,
        createdAt: asset.createdAt,
      },
    });
  }
);

const updateMediaSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  folder: z.string().trim().min(1).max(60).optional(),
  tags: z.array(z.string().trim().max(40)).max(15).optional(),
  leadCode: z.string().trim().max(40).optional(),
});

mediaRouter.patch('/:id', requirePermission('media:write'), async (req, res) => {
  const parsed = updateMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }
  const asset = await MediaAssetModel.findById(req.params.id);
  if (!asset) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Media asset not found' } });
    return;
  }

  if (parsed.data.title !== undefined) asset.title = parsed.data.title;
  if (parsed.data.folder !== undefined) asset.folder = parsed.data.folder;
  if (parsed.data.tags !== undefined) asset.tags = parsed.data.tags;
  if (parsed.data.leadCode !== undefined) asset.leadCode = parsed.data.leadCode;
  await asset.save();

  res.json({ asset: { ...asset.toObject(), id: String(asset._id) } });
});

mediaRouter.delete('/:id', requirePermission('media:delete'), async (req, res) => {
  const asset = await MediaAssetModel.findById(req.params.id);
  if (!asset) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Media asset not found' } });
    return;
  }

  await deleteFromMediaStorage(asset.provider, asset.publicId, asset.resourceType);
  await asset.deleteOne();

  await recordAudit({
    actor: req.user,
    action: 'Media asset deleted',
    entityType: 'Media',
    leadCode: asset.leadCode,
    detail: `${asset.title} (${asset.provider})`,
    requestId: req.requestId,
  });

  res.json({ ok: true });
});
