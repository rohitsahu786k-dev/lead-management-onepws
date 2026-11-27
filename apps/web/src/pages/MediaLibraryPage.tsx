import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { KpiCard, PageHeader, StatusPill } from '../components/UiPrimitives';
import { ModalShell } from '../components/LeadModals';

interface MediaAsset {
  id: string;
  title: string;
  originalName: string;
  folder: string;
  tags: string[];
  leadCode: string;
  provider: 'cloudinary' | 'local';
  publicId: string;
  secureUrl: string;
  resourceType: 'image' | 'raw' | 'video';
  format: string;
  mimeType: string;
  bytes: number;
  width?: number;
  height?: number;
  uploadedByName: string;
  createdAt: string;
}

const DEFAULT_FOLDERS = ['general', 'brochures', 'layouts', 'boq-quotes', 'site-photos', 'brand-assets'];

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MediaLibraryPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [q, setQ] = useState('');
  const [folderFilter, setFolderFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);
  const [editingMeta, setEditingMeta] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const canUpload = hasPermission('media:write');
  const canDelete = hasPermission('media:delete');

  const { data, isLoading } = useQuery({
    queryKey: ['media-assets', q, folderFilter, typeFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (folderFilter !== 'all') params.set('folder', folderFilter);
      if (typeFilter !== 'all') params.set('resourceType', typeFilter);
      return apiFetch<{
        cloudinaryConfigured: boolean;
        folders: string[];
        items: MediaAsset[];
      }>(`/media?${params.toString()}`);
    },
  });

  const items = data?.items || [];
  const dbFolders = data?.folders || [];
  const uploadFolderSuggestions = Array.from(new Set([...dbFolders, ...DEFAULT_FOLDERS])).sort();
  const totalBytes = items.reduce((sum, a) => sum + (a.bytes || 0), 0);
  const imageCount = items.filter((a) => a.resourceType === 'image').length;
  const docCount = items.filter((a) => a.resourceType === 'raw').length;

  async function handleSaveMeta(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!previewAsset) return;
    const fd = new FormData(e.currentTarget);
    const title = String(fd.get('title') || '').trim();
    const folder = String(fd.get('folder') || 'general').trim() || 'general';
    const leadCode = String(fd.get('leadCode') || '').trim();
    const tags = String(fd.get('tags') || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    setSavingMeta(true);
    try {
      await apiFetch(`/media/${previewAsset.id}`, {
        method: 'PATCH',
        json: { title, folder, leadCode, tags },
      });
      toast.success('Media details updated');
      setPreviewAsset({ ...previewAsset, title, folder, leadCode, tags });
      setEditingMeta(false);
      qc.invalidateQueries({ queryKey: ['media-assets'] });
    } catch (err: any) {
      toast.error(err.message || 'Update failed');
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedFile) {
      toast.error('Please select a file first');
      return;
    }
    const fd = new FormData(e.currentTarget);
    const body = new FormData();
    body.append('file', selectedFile);
    body.append('title', String(fd.get('title') || selectedFile.name));
    body.append('folder', String(fd.get('folder') || 'general'));
    body.append('tags', String(fd.get('tags') || ''));
    body.append('leadCode', String(fd.get('leadCode') || ''));

    setUploading(true);
    try {
      const json = await apiFetch<{ asset?: MediaAsset }>('/media/upload', {
        method: 'POST',
        body,
      });
      toast.success(`Uploaded to ${json.asset?.provider === 'cloudinary' ? 'Cloudinary' : 'storage'}`);
      setUploadOpen(false);
      setSelectedFile(null);
      qc.invalidateQueries({ queryKey: ['media-assets'] });
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(asset: MediaAsset) {
    if (!window.confirm(`Delete "${asset.title}" permanently from ${asset.provider}?`)) return;
    try {
      await apiFetch(`/media/${asset.id}`, { method: 'DELETE' });
      toast.success('Media asset deleted');
      if (previewAsset?.id === asset.id) setPreviewAsset(null);
      qc.invalidateQueries({ queryKey: ['media-assets'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  function copyUrl(url: string) {
    navigator.clipboard.writeText(url);
    toast.success('Secure URL copied to clipboard');
  }

  return (
    <div>
      <PageHeader
        title="Media library"
        subtitle="Centralized Cloudinary asset library for product brochures, control room layouts, BOQs, site photos, and lead attachments."
        actions={
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${data?.cloudinaryConfigured
                  ? 'border-[#b7e4c7] bg-[#edf9f1] text-[#157347]'
                  : 'border-[#f3d4a0] bg-[#fff8eb] text-[#9a6700]'
                }`}
            >
              <Cloud className="h-3.5 w-3.5" />
              {data?.cloudinaryConfigured ? 'Cloudinary Connected' : 'Local Fallback'}
            </span>
            {canUpload && (
              <button onClick={() => setUploadOpen(true)} className="btn-primary">
                <Upload className="h-3.5 w-3.5" /> Upload media
              </button>
            )}
          </div>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total assets"
          value={items.length}
          caption={data?.cloudinaryConfigured ? 'Stored on Cloudinary CDN' : 'Stored locally'}
          icon={<FolderOpen className="h-4 w-4" />}
        />
        <KpiCard
          label="Images & layouts"
          value={imageCount}
          caption="JPG, PNG, WebP, SVG"
          icon={<ImageIcon className="h-4 w-4" />}
        />
        <KpiCard
          label="Documents & BOQs"
          value={docCount}
          caption="PDF, XLSX, DOCX, PPTX"
          icon={<FileText className="h-4 w-4" />}
        />
        <KpiCard
          label="Total size"
          value={formatBytes(totalBytes)}
          caption="Across visible assets"
          icon={<Cloud className="h-4 w-4" />}
        />
      </div>

      {/* Filters */}
      <section className="card-surface mb-5 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by title, tag, folder, or lead code..."
              className="input-field !pl-9"
            />
          </div>
          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            className="select-field"
          >
            <option value="all">All folders ({dbFolders.length})</option>
            {dbFolders.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="select-field"
          >
            <option value="all">All file types</option>
            <option value="image">Images</option>
            <option value="raw">Documents (PDF/Office)</option>
            <option value="video">Videos</option>
          </select>
        </div>
      </section>

      {/* Asset Grid */}
      {isLoading ? (
        <div className="card-surface p-10 text-center text-xs text-muted">Loading media assets...</div>
      ) : items.length === 0 ? (
        <div className="card-surface flex flex-col items-center justify-center gap-3 p-12 text-center">
          <Cloud className="h-10 w-10 text-brand-red/60" />
          <div className="text-sm font-bold text-ink">No media assets yet</div>
          <p className="max-w-md text-xs text-muted">
            Upload product brochures, CAD/layout previews, BOQ sheets, or site photos to Cloudinary
            and share secure CDN links across your sales team.
          </p>
          {canUpload && (
            <button onClick={() => setUploadOpen(true)} className="btn-primary mt-1">
              <Upload className="h-3.5 w-3.5" /> Upload first file
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((asset) => (
            <div
              key={asset.id}
              className="card-surface flex flex-col overflow-hidden transition hover:border-brand-red/40"
            >
              <button
                type="button"
                onClick={() => setPreviewAsset(asset)}
                className="relative flex h-44 w-full items-center justify-center bg-[#f8f6f6] overflow-hidden"
              >
                {asset.resourceType === 'image' ? (
                  <img
                    src={asset.secureUrl}
                    alt={asset.title}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : asset.resourceType === 'video' ? (
                  <Film className="h-10 w-10 text-brand-red/70" />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-muted">
                    <FileText className="h-10 w-10 text-brand-red/70" />
                    <span className="text-[10px] font-bold uppercase">{asset.format || 'FILE'}</span>
                  </div>
                )}
                <span className="absolute right-2 top-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {asset.folder}
                </span>
              </button>

              <div className="flex flex-1 flex-col p-3.5">
                <div className="truncate text-xs font-bold text-ink" title={asset.title}>
                  {asset.title}
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                  <span>{formatBytes(asset.bytes)}</span>
                  <span>{asset.uploadedByName}</span>
                </div>
                {asset.tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {asset.tags.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-red"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
                {asset.leadCode && (
                  <div className="mt-1.5 text-[10px] font-semibold text-ink">
                    Lead: <span className="font-medium text-slate-500">{asset.leadCode}</span>
                  </div>
                )}

                <div className="mt-auto flex items-center justify-between gap-1.5 border-t border-line pt-2.5 mt-3">
                  <button
                    onClick={() => copyUrl(asset.secureUrl)}
                    className="btn-secondary flex-1 justify-center py-1 px-2 text-[11px]"
                    title="Copy secure URL"
                  >
                    <Copy className="h-3 w-3" /> Copy URL
                  </button>
                  <a
                    href={asset.secureUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary py-1 px-2"
                    title="Open / Download"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  {canDelete && (
                    <button
                      onClick={() => handleDelete(asset)}
                      className="btn-danger py-1 px-2"
                      title="Delete asset"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Modal */}
      {uploadOpen && (
        <ModalShell
          title="Upload to Media Library (Cloudinary)"
          onClose={() => {
            setUploadOpen(false);
            setSelectedFile(null);
          }}
          footer={
            <>
              <button
                onClick={() => {
                  setUploadOpen(false);
                  setSelectedFile(null);
                }}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" form="media-upload-form" disabled={uploading} className="btn-primary">
                {uploading ? 'Uploading...' : 'Upload file'}
              </button>
            </>
          }
        >
          <form id="media-upload-form" onSubmit={handleUpload} className="space-y-4">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line bg-[#fafafa] p-6 text-center transition hover:border-brand-red/60"
            >
              <Upload className="mb-2 h-7 w-7 text-brand-red" />
              <div className="text-xs font-bold text-ink">
                {selectedFile ? selectedFile.name : 'Click to choose a file (max 20 MB)'}
              </div>
              <div className="mt-1 text-[11px] text-muted">
                {selectedFile
                  ? `${formatBytes(selectedFile.size)} · ${selectedFile.type || 'Unknown MIME'}`
                  : 'Images (JPG, PNG, WebP, SVG), PDF, Office (XLSX, DOCX, PPTX), CSV, MP4'}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Title</label>
                <input
                  name="title"
                  placeholder="e.g. ONEPWS Control Desk Brochure 2026"
                  defaultValue={selectedFile?.name || ''}
                  key={selectedFile?.name || 'empty'}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  Folder (select or type new)
                </label>
                <input
                  name="folder"
                  list="media-folder-options"
                  defaultValue="brochures"
                  placeholder="e.g. brochures, layouts, client-xyz"
                  className="input-field"
                />
                <datalist id="media-folder-options">
                  {uploadFolderSuggestions.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  Tags (comma-separated)
                </label>
                <input name="tags" placeholder="cd, brochure, export" className="input-field" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  Linked Lead Code (optional)
                </label>
                <input name="leadCode" placeholder="L-0001" className="input-field" />
              </div>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Preview & Edit Modal */}
      {previewAsset && (
        <ModalShell
          title={previewAsset.title}
          onClose={() => {
            setPreviewAsset(null);
            setEditingMeta(false);
          }}
          footer={
            editingMeta ? (
              <>
                <button onClick={() => setEditingMeta(false)} className="btn-secondary" disabled={savingMeta}>
                  Cancel
                </button>
                <button type="submit" form="media-meta-form" disabled={savingMeta} className="btn-primary">
                  {savingMeta ? 'Saving...' : 'Save changes'}
                </button>
              </>
            ) : (
              <>
                {canUpload && (
                  <button onClick={() => setEditingMeta(true)} className="btn-secondary">
                    Edit details
                  </button>
                )}
                <button onClick={() => copyUrl(previewAsset.secureUrl)} className="btn-secondary">
                  <Copy className="h-3.5 w-3.5" /> Copy URL
                </button>
                <a
                  href={previewAsset.secureUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary"
                >
                  <Download className="h-3.5 w-3.5" /> Open original
                </a>
              </>
            )
          }
        >
          <div className="space-y-4">
            {previewAsset.resourceType === 'image' ? (
              <img
                src={previewAsset.secureUrl}
                alt={previewAsset.title}
                className="max-h-[420px] w-full rounded-lg border border-line object-contain bg-[#f8f6f6]"
              />
            ) : (
              <div className="flex flex-col items-center justify-center rounded-lg border border-line bg-[#f8f6f6] py-12">
                <FileText className="h-12 w-12 text-slate-500" />
                <div className="mt-2 text-xs font-semibold text-ink">{previewAsset.originalName}</div>
                <div className="text-[11px] text-muted">{previewAsset.mimeType}</div>
              </div>
            )}

            {editingMeta ? (
              <form id="media-meta-form" onSubmit={handleSaveMeta} className="grid gap-3 sm:grid-cols-2 rounded-lg border border-line bg-[#fafafa] p-3.5 text-xs">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Title</label>
                  <input name="title" required defaultValue={previewAsset.title} className="input-field" />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Folder</label>
                  <input name="folder" list="media-folder-options" defaultValue={previewAsset.folder} className="input-field" />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Tags (comma-separated)</label>
                  <input name="tags" defaultValue={previewAsset.tags.join(', ')} className="input-field" />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Linked Lead Code</label>
                  <input name="leadCode" defaultValue={previewAsset.leadCode} placeholder="L-0001" className="input-field" />
                </div>
              </form>
            ) : (
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-[#fafafa] p-3 text-xs">
                <div>
                  <span className="text-muted">Provider:</span>{' '}
                  <StatusPill status={previewAsset.provider === 'cloudinary' ? 'Active' : 'Pending'} />
                </div>
                <div>
                  <span className="text-muted">Folder:</span> <strong>{previewAsset.folder}</strong>
                </div>
                <div>
                  <span className="text-muted">Size:</span> <strong>{formatBytes(previewAsset.bytes)}</strong>
                </div>
                <div>
                  <span className="text-muted">Uploaded by:</span>{' '}
                  <strong>{previewAsset.uploadedByName}</strong>
                </div>
                <div className="col-span-2 truncate">
                  <span className="text-muted">Secure URL:</span>{' '}
                  <code className="text-[11px] text-slate-600">{previewAsset.secureUrl}</code>
                </div>
              </div>
            )}
          </div>
        </ModalShell>
      )}
    </div>
  );
}
