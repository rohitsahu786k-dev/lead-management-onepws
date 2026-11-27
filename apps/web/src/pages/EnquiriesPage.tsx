import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Download, Plus, Upload, ArrowUpDown, Trash2, FileSpreadsheet, Pencil } from 'lucide-react';
import {
  BUSINESS_UNITS,
  ENQUIRY_GROUPS,
  LEAD_STAGES,
  REGIONS,
  formatINR,
  formatMonthYear,
} from '@onepws/shared';
import { apiFetch, buildQueryString, getExportUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { PageHeader, StatusPill } from '../components/UiPrimitives';
import { AssignModal, LeadDetailModal, LeadFormModal, ModalShell } from '../components/LeadModals';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export function EnquiriesPage() {
  const { canCreate, canEdit, canAssign, hasPermission } = useAuth();
  const canDelete = hasPermission('leads:delete');
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selected, setSelected] = useState<string[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [editLead, setEditLead] = useState<any | null>(null);
  const [detailCode, setDetailCode] = useState<string | null>(null);
  const [showAssign, setShowAssign] = useState(false);
  const [showBulkUpload, setShowBulkUpload] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [committingImport, setCommittingImport] = useState(false);
  const [dryRunBatch, setDryRunBatch] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filters = {
    q: searchParams.get('q') || '',
    company: searchParams.get('company') || '',
    product: searchParams.get('product') || '',
    source: searchParams.get('source') || '',
    group: searchParams.get('group') || '',
    region: searchParams.get('region') || '',
    owner: searchParams.get('owner') || '',
    status: searchParams.get('status') || '',
    month: searchParams.get('month') || '',
    from: searchParams.get('from') || '',
    to: searchParams.get('to') || '',
    sortKey: searchParams.get('sortKey') || 'receivedDate',
    sortDir: searchParams.get('sortDir') || 'desc',
    page: Number(searchParams.get('page') || 1),
  };

  const updateParam = (k: string, v: string) => {
    const next = new URLSearchParams(searchParams);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'page') next.set('page', '1');
    setSearchParams(next);
    setSelected([]);
  };

  const toggleSort = (key: string) => {
    const nextDir = filters.sortKey === key && filters.sortDir === 'desc' ? 'asc' : 'desc';
    const next = new URLSearchParams(searchParams);
    next.set('sortKey', key);
    next.set('sortDir', nextDir);
    setSearchParams(next);
  };

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () =>
      apiFetch<{ config: { businessUnits?: string[]; sources: string[]; products: string[] } }>(
        '/admin/settings'
      ),
  });
  const businessUnits =
    settingsData?.config?.businessUnits && settingsData.config.businessUnits.length > 0
      ? settingsData.config.businessUnits
      : [...BUSINESS_UNITS];
  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => apiFetch<{ users: any[] }>('/admin/users'),
  });
  const { data: overviewMeta } = useQuery({
    queryKey: ['overview-months'],
    queryFn: () => apiFetch<{ availableMonths?: string[] }>('/reports/overview'),
    staleTime: 60_000,
  });
  const availableMonths = overviewMeta?.availableMonths || [];

  const { data, isLoading } = useQuery({
    queryKey: ['leads', filters],
    queryFn: () => apiFetch<any>(`/leads${buildQueryString({ ...filters, limit: 15 })}`),
  });

  const items = data?.items || [];
  const salesOwners = (usersData?.users || []).filter((u) => u.role === 'Sales');

  async function handleImportFile(file: File | undefined) {
    if (!file) return;
    setUploadingFile(true);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch('/leads/import/dry-run', { method: 'POST', body: fd });
      setDryRunBatch(res);
    } catch (err: any) {
      toast.error(err.message || 'Import dry-run failed');
    } finally {
      setUploadingFile(false);
    }
  }

  async function commitImport() {
    if (!dryRunBatch?.batchId) return;
    setCommittingImport(true);
    try {
      const res = await apiFetch<{ imported: number }>(
        `/leads/import/${dryRunBatch.batchId}/commit`,
        { method: 'POST' }
      );
      toast.success(`Imported ${res.imported} enquiries (no historical emails sent)`);
      setDryRunBatch(null);
      setShowBulkUpload(false);
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['pipeline-leads'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
      qc.invalidateQueries({ queryKey: ['overview-months'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setCommittingImport(false);
    }
  }

  async function confirmDeleteLead() {
    if (!deleteTarget || !canDelete) return;
    setDeleting(true);
    try {
      await apiFetch(`/leads/${deleteTarget.leadCode}`, { method: 'DELETE' });
      toast.success(`Archived lead ${deleteTarget.leadCode}`);
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['pipeline-leads'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete lead');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="All enquiries"
        subtitle="The complete lead register, with marketing, sales and SAP fields in one place."
        actions={
          <>
            <a href={getExportUrl('leads', 'csv', filters as any)} className="btn-secondary">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </a>
            <a href={getExportUrl('leads', 'xlsx', filters as any)} className="btn-secondary">
              <Download className="h-3.5 w-3.5" /> Excel (.xlsx)
            </a>
            {canCreate && (
              <button onClick={() => { setDryRunBatch(null); setShowBulkUpload(true); }} className="btn-secondary">
                <Upload className="h-3.5 w-3.5" /> Bulk upload
              </button>
            )}
            {canCreate && (
              <button onClick={() => setShowCreate(true)} className="btn-primary">
                <Plus className="h-3.5 w-3.5" /> New enquiry
              </button>
            )}
          </>
        }
      />

      <section className="card-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-3">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-bold text-ink">Lead register</h2>
            <span className="rounded bg-[#e8eef8] px-2 py-0.5 text-[10px] font-bold text-[#59728f]">
              {data?.total ?? 0} records
            </span>
          </div>
          {canAssign && (
            <button
              disabled={selected.length === 0}
              onClick={() => setShowAssign(true)}
              className="btn-secondary"
            >
              Assign selected ({selected.length})
            </button>
          )}
        </div>

        {/* Full Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 px-5 pb-4">
          <input
            value={filters.q}
            onChange={(e) => updateParam('q', e.target.value)}
            placeholder="Search company, lead ID, contact, SAP..."
            className="input-field max-w-[230px]"
          />
          <select value={filters.company} onChange={(e) => updateParam('company', e.target.value)} className="select-field">
            <option value="">All business units</option>
            {businessUnits.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
          <select value={filters.product} onChange={(e) => updateParam('product', e.target.value)} className="select-field">
            <option value="">All products</option>
            {(settingsData?.config?.products || []).map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select value={filters.source} onChange={(e) => updateParam('source', e.target.value)} className="select-field">
            <option value="">All sources</option>
            {(settingsData?.config?.sources || []).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={filters.group} onChange={(e) => updateParam('group', e.target.value)} className="select-field">
            <option value="">All groups</option>
            {ENQUIRY_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <select value={filters.region} onChange={(e) => updateParam('region', e.target.value)} className="select-field">
            <option value="">All regions</option>
            {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <select value={filters.owner} onChange={(e) => updateParam('owner', e.target.value)} className="select-field">
            <option value="">All sales owners</option>
            {salesOwners.map((u) => <option key={u.id} value={u.name}>{u.name}</option>)}
          </select>
          <select value={filters.status} onChange={(e) => updateParam('status', e.target.value)} className="select-field">
            <option value="">All statuses</option>
            {['Unassigned', 'Assigned', 'Rejected', 'Closed Won', 'Closed Lost', ...LEAD_STAGES].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={filters.month} onChange={(e) => updateParam('month', e.target.value)} className="select-field">
            <option value="">All months</option>
            {availableMonths.map((m) => <option key={m} value={m}>{formatMonthYear(m)}</option>)}
          </select>
          <input type="date" title="From date" value={filters.from} onChange={(e) => updateParam('from', e.target.value)} className="select-field" />
          <input type="date" title="To date" value={filters.to} onChange={(e) => updateParam('to', e.target.value)} className="select-field" />
          <button onClick={() => setSearchParams(new URLSearchParams())} className="btn-ghost">
            Reset
          </button>
        </div>

        {/* Mobile / Tablet Card View (< lg) */}
        <div className="divide-y divide-line/70 lg:hidden">
          {isLoading ? (
            <div className="py-10 text-center text-xs text-muted">Loading enquiries...</div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted">No matching enquiries. Add a new enquiry or reset filters.</div>
          ) : (
            items.map((l: any) => (
              <div key={l.leadCode} className="p-3.5 hover:bg-slate-50/70 transition">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {canAssign && (
                      <input
                        type="checkbox"
                        checked={selected.includes(l.leadCode)}
                        onChange={(e) =>
                          setSelected((prev) =>
                            e.target.checked
                              ? [...prev, l.leadCode]
                              : prev.filter((x) => x !== l.leadCode)
                          )
                        }
                        className="accent-slate-700"
                      />
                    )}
                    <button
                      onClick={() => setDetailCode(l.leadCode)}
                      className="text-xs font-bold text-slate-500 hover:text-ink"
                    >
                      {l.leadCode}
                    </button>
                    <span className="text-[11px] text-muted">· {l.receivedDate}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => setDetailCode(l.leadCode)} className="btn-ghost px-2 py-1 text-[11px]">
                      Open
                    </button>
                    {canEdit && (
                      <button
                        onClick={() => setEditLead(l)}
                        title="Edit enquiry"
                        className="rounded p-1.5 text-muted hover:bg-slate-100 hover:text-ink"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        onClick={() => setDeleteTarget(l)}
                        title="Archive / Delete lead (Admin only)"
                        className="rounded p-1.5 text-muted hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div onClick={() => setDetailCode(l.leadCode)} className="mt-1.5 cursor-pointer">
                  <div className="text-xs font-bold text-ink break-words">{l.companyName}</div>
                  {l.subject && <div className="mt-0.5 text-[11px] text-muted break-words">{l.subject}</div>}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                  <span><strong className="text-ink">{l.businessUnit}</strong> · {l.product}</span>
                  <span>{l.source}</span>
                  <span>{l.ownerName || 'Unassigned'}</span>
                  {l.potentialValue ? <span className="font-semibold text-ink">{formatINR(l.potentialValue)}</span> : null}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <StatusPill status={l.forwardingStatus} />
                  <StatusPill status={l.status} />
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table View (>= lg) */}
        <div className="hidden lg:block w-full">
          <table className="w-full table-auto text-left text-[11px] align-top">
            <thead>
              <tr className="border-y border-line bg-[#f7f9fc] text-[10px] font-semibold text-[#687b91]">
                {canAssign && (
                  <th className="pl-3.5 pr-1 py-2.5 w-7">
                    <input
                      type="checkbox"
                      checked={items.length > 0 && items.every((l: any) => selected.includes(l.leadCode))}
                      onChange={(e) =>
                        setSelected(e.target.checked ? items.map((l: any) => l.leadCode) : [])
                      }
                      className="accent-slate-700"
                    />
                  </th>
                )}
                <th className="px-2 py-2.5 whitespace-nowrap cursor-pointer" onClick={() => toggleSort('leadCode')}>
                  <span className="inline-flex items-center gap-1">Lead ID <ArrowUpDown className="h-3 w-3" /></span>
                </th>
                <th className="px-2 py-2.5 whitespace-nowrap cursor-pointer" onClick={() => toggleSort('receivedDate')}>
                  <span className="inline-flex items-center gap-1">Received <ArrowUpDown className="h-3 w-3" /></span>
                </th>
                <th className="px-2 py-2.5 cursor-pointer" onClick={() => toggleSort('companyName')}>
                  <span className="inline-flex items-center gap-1">Account / enquiry <ArrowUpDown className="h-3 w-3" /></span>
                </th>
                <th className="px-2 py-2.5">Unit / product</th>
                <th className="px-2 py-2.5">Source</th>
                <th className="px-2 py-2.5">Market / region</th>
                <th className="px-2 py-2.5">Assigned to</th>
                <th className="px-2 py-2.5">Fwd</th>
                <th className="px-2 py-2.5">Stage / close</th>
                <th className="px-2 py-2.5 whitespace-nowrap">Potential</th>
                <th className="pl-1 pr-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={12} className="py-10 text-center text-muted">Loading enquiries...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={12} className="py-10 text-center text-muted">No matching enquiries. Add a new enquiry or reset filters.</td></tr>
              ) : (
                items.map((l: any) => (
                  <tr key={l.leadCode} className="border-b border-line/60 hover:bg-slate-50/80 transition">
                    {canAssign && (
                      <td className="pl-3.5 pr-1 py-2.5">
                        <input
                          type="checkbox"
                          checked={selected.includes(l.leadCode)}
                          onChange={(e) =>
                            setSelected((prev) =>
                              e.target.checked
                                ? [...prev, l.leadCode]
                                : prev.filter((x) => x !== l.leadCode)
                            )
                          }
                          className="accent-slate-700"
                        />
                      </td>
                    )}
                    <td
                      onClick={() => setDetailCode(l.leadCode)}
                      className="px-2 py-2.5 whitespace-nowrap font-semibold text-slate-500 hover:text-ink cursor-pointer transition"
                    >
                      {l.leadCode}
                    </td>
                    <td className="px-2 py-2.5 whitespace-nowrap text-muted">{l.receivedDate}</td>
                    <td onClick={() => setDetailCode(l.leadCode)} className="px-2 py-2.5 cursor-pointer max-w-[240px]">
                      <div className="font-semibold text-ink break-words leading-snug">{l.companyName}</div>
                      <div className="text-[10px] text-muted break-words leading-snug mt-0.5">{l.subject}</div>
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="font-medium text-ink leading-snug">{l.businessUnit}</div>
                      <div className="text-[10px] text-muted leading-snug">{l.product}</div>
                    </td>
                    <td className="px-2 py-2.5 leading-snug">{l.source}</td>
                    <td className="px-2 py-2.5">
                      <div className="leading-snug">{l.enquiryGroup}</div>
                      <div className="text-[10px] text-muted leading-snug">{l.region}</div>
                    </td>
                    <td className="px-2 py-2.5 leading-snug">{l.ownerName || 'Unassigned'}</td>
                    <td className="px-2 py-2.5"><StatusPill status={l.forwardingStatus} /></td>
                    <td className="px-2 py-2.5 max-w-[140px]"><StatusPill status={l.status} /></td>
                    <td className="px-2 py-2.5 whitespace-nowrap">{l.potentialValue ? formatINR(l.potentialValue) : '—'}</td>
                    <td className="pl-1 pr-3 py-2.5 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-0.5">
                        <button onClick={() => setDetailCode(l.leadCode)} className="btn-ghost px-1.5 py-1 text-[11px]">
                          Open
                        </button>
                        {canEdit && (
                          <button
                            onClick={() => setEditLead(l)}
                            title="Edit enquiry"
                            className="rounded p-1 text-muted hover:bg-slate-100 hover:text-ink transition"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            onClick={() => setDeleteTarget(l)}
                            title="Archive / Delete lead (Admin only)"
                            className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-600 transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-5 py-3.5 text-xs text-muted">
          <span>
            {data?.total ? (filters.page - 1) * 15 + 1 : 0}–
            {Math.min(filters.page * 15, data?.total || 0)} of {data?.total || 0} enquiries
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={filters.page <= 1}
              onClick={() => updateParam('page', String(filters.page - 1))}
              className="btn-secondary py-1 px-2.5"
            >
              Previous
            </button>
            <span>
              {filters.page} / {data?.totalPages || 1}
            </span>
            <button
              disabled={filters.page >= (data?.totalPages || 1)}
              onClick={() => updateParam('page', String(filters.page + 1))}
              className="btn-secondary py-1 px-2.5"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      <p className="mt-3 text-[11px] text-muted">
        All 26 original entry fields are preserved in the enquiry detail and edit form. Exports are formula-injection-safe.
      </p>

      {showCreate && (
        <LeadFormModal
          onClose={() => setShowCreate(false)}
          onSaved={(code) => {
            setShowCreate(false);
            setDetailCode(code);
          }}
        />
      )}
      {editLead && (
        <LeadFormModal
          lead={editLead}
          onClose={() => setEditLead(null)}
          onSaved={(code) => {
            setEditLead(null);
            setDetailCode(code);
          }}
        />
      )}
      {detailCode && (
        <LeadDetailModal
          leadCode={detailCode}
          onClose={() => setDetailCode(null)}
          onEdit={(l) => {
            setDetailCode(null);
            setEditLead(l);
          }}
          onAssign={(code) => {
            setDetailCode(null);
            setSelected([code]);
            setShowAssign(true);
          }}
        />
      )}
      {showAssign && (
        <AssignModal
          leadIds={selected}
          onClose={() => setShowAssign(false)}
          onAssigned={() => {
            setShowAssign(false);
            setSelected([]);
          }}
        />
      )}

      {showBulkUpload && (
        <ModalShell
          title={
            dryRunBatch
              ? `Bulk Upload Preview · ${dryRunBatch.fileName || dryRunBatch.batchId}`
              : 'Bulk Upload Enquiries (Excel / CSV)'
          }
          onClose={() => {
            setShowBulkUpload(false);
            setDryRunBatch(null);
          }}
          footer={
            dryRunBatch ? (
              <>
                <button
                  onClick={() => setDryRunBatch(null)}
                  className="btn-secondary"
                  disabled={committingImport}
                >
                  Choose another file
                </button>
                <button
                  disabled={dryRunBatch.validRows === 0 || committingImport}
                  onClick={commitImport}
                  className="btn-primary"
                >
                  {committingImport
                    ? 'Importing...'
                    : `Approve & import ${dryRunBatch.validRows} leads`}
                </button>
              </>
            ) : (
              <button onClick={() => setShowBulkUpload(false)} className="btn-secondary">
                Close
              </button>
            )
          }
        >
          {!dryRunBatch ? (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-line bg-[#f8fafc] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-ink">Step 1 · Download Template</div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      Use the official ONEPWS Excel or CSV template with all 31 columns. Sources like &quot;Website - Contact our Expert&quot; and &quot;Direct PWS Email&quot; are automatically normalized to <strong>SEO / Organic</strong>.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`${API_BASE}/leads/import/template?format=xlsx`}
                      className="btn-secondary py-1.5"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" /> Excel Template (.xlsx)
                    </a>
                    <a
                      href={`${API_BASE}/leads/import/template?format=csv`}
                      className="btn-secondary py-1.5"
                    >
                      <Download className="h-3.5 w-3.5" /> CSV Template (.csv)
                    </a>
                  </div>
                </div>
              </div>

              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) handleImportFile(dropped);
                }}
                className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white px-6 py-10 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50/30 transition"
              >
                <Upload className="h-8 w-8 text-blue-600 mb-2" />
                <div className="text-sm font-bold text-ink">
                  {uploadingFile
                    ? 'Validating file rows...'
                    : 'Step 2 · Drag & drop your .xlsx or .csv file here'}
                </div>
                <p className="mt-1 text-[11px] text-muted">
                  or click to browse · Supports Entry Sheet workbooks up to 15 MB · Safe dry-run preview before saving
                </p>
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  className="hidden"
                  disabled={uploadingFile}
                  onChange={(e) => {
                    handleImportFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg border border-line p-3">
                  <div className="text-muted">Total rows</div>
                  <strong className="text-lg">{dryRunBatch.totalRows}</strong>
                </div>
                <div className="rounded-lg border border-green-200 bg-green-50 p-3">
                  <div className="text-green-700">Valid new</div>
                  <strong className="text-lg text-green-800">{dryRunBatch.validRows}</strong>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <div className="text-amber-700">Duplicates skipped</div>
                  <strong className="text-lg text-amber-800">{dryRunBatch.duplicateRows}</strong>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                  <div className="text-red-700">Errors</div>
                  <strong className="text-lg text-red-800">{dryRunBatch.errorRows}</strong>
                </div>
              </div>

              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-800">
                Bulk imports run in a single fast database batch and do NOT send automated customer acknowledgement emails.
              </div>

              {dryRunBatch.samplePreview?.length > 0 && (
                <div>
                  <div className="font-bold text-ink mb-1.5">
                    Preview of valid rows ({dryRunBatch.samplePreview.length} shown):
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-line max-h-48">
                    <table className="w-full text-left text-[11px] whitespace-nowrap">
                      <thead className="bg-[#f7f9fc] text-muted border-b border-line">
                        <tr>
                          <th className="px-2.5 py-1.5">Date</th>
                          <th className="px-2.5 py-1.5">Company</th>
                          <th className="px-2.5 py-1.5">Unit</th>
                          <th className="px-2.5 py-1.5">Product</th>
                          <th className="px-2.5 py-1.5">Source</th>
                          <th className="px-2.5 py-1.5">Region</th>
                          <th className="px-2.5 py-1.5">Owner</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dryRunBatch.samplePreview.map((row: any, i: number) => (
                          <tr key={i} className="border-b border-line/50">
                            <td className="px-2.5 py-1.5">{row.receivedDate}</td>
                            <td className="px-2.5 py-1.5 font-semibold">{row.companyName}</td>
                            <td className="px-2.5 py-1.5">{row.businessUnit}</td>
                            <td className="px-2.5 py-1.5">{row.product}</td>
                            <td className="px-2.5 py-1.5">{row.source}</td>
                            <td className="px-2.5 py-1.5">{row.region}</td>
                            <td className="px-2.5 py-1.5">{row.ownerName || 'Unassigned'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {dryRunBatch.errors?.length > 0 && (
                <div>
                  <div className="font-bold mb-1">Validation errors:</div>
                  <ul className="list-disc pl-5 text-red-700 space-y-0.5 max-h-36 overflow-auto">
                    {dryRunBatch.errors.map((e: any, i: number) => (
                      <li key={i}>
                        Row {e.row}: {e.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </ModalShell>
      )}

      {canDelete && deleteTarget && (
        <ModalShell
          title={`Archive / Delete ${deleteTarget.leadCode}`}
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <button onClick={() => setDeleteTarget(null)} className="btn-secondary" disabled={deleting}>
                Cancel
              </button>
              <button
                onClick={confirmDeleteLead}
                disabled={deleting}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 transition disabled:opacity-50"
              >
                {deleting ? 'Archiving...' : 'Confirm archive'}
              </button>
            </>
          }
        >
          <div className="space-y-2 text-xs text-ink">
            <p>
              Are you sure you want to archive enquiry <strong>{deleteTarget.leadCode}</strong> ({deleteTarget.companyName})?
            </p>
            <p className="text-muted">
              This action is restricted to Admins (users with <code>leads:delete</code>). Lead-entry roles cannot delete enquiries. The action is recorded in the audit log.
            </p>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
