import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { X, Upload, Download, Trash2, CheckCircle2, Mail } from 'lucide-react';
import {
  BUSINESS_UNITS,
  CLOSE_STATUSES,
  ENQUIRY_GROUPS,
  FORWARDING_STATUSES,
  LEAD_STAGES,
  LEGACY_ORIGINAL_FIELDS,
  LOSS_REASONS,
  MARKETERS,
  PRIORITIES,
  REGIONS,
  formatCompactINR,
  formatINR,
} from '@onepws/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { StatusPill } from './UiPrimitives';

export function ModalShell({
  title,
  onClose,
  children,
  footer,
  large = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  large?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`flex max-h-[94vh] w-full flex-col overflow-hidden rounded-xl sm:rounded-2xl bg-white shadow-2xl ${
          large ? 'max-w-[1020px]' : 'max-w-[720px]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-6 sm:py-4">
          <h2 className="text-sm sm:text-base font-bold text-ink truncate">{title}</h2>
          <button onClick={onClose} className="btn-ghost p-1.5 shrink-0" aria-label="Close modal">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-white px-4 py-3 sm:px-6 sm:py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function LeadFormModal({
  lead,
  onClose,
  onSaved,
}: {
  lead?: any | null;
  onClose: () => void;
  onSaved: (leadCode: string) => void;
}) {
  const { user, canAssign } = useAuth();
  const qc = useQueryClient();
  const isEdit = Boolean(lead?.leadCode);
  const isSales = user?.role === 'Sales';
  const isMarketing = user?.role === 'Marketing';

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () =>
      apiFetch<{ config: { businessUnits?: string[]; sources: string[]; products: string[] } }>(
        '/admin/settings'
      ),
  });
  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => apiFetch<{ users: any[] }>('/admin/users'),
  });

  const businessUnits =
    settingsData?.config?.businessUnits && settingsData.config.businessUnits.length > 0
      ? settingsData.config.businessUnits
      : [...BUSINESS_UNITS];
  const products = settingsData?.config?.products || [];
  const sources = settingsData?.config?.sources || [];
  const salesOwners = (usersData?.users || []).filter((u) => u.active);

  const [form, setForm] = useState<Record<string, any>>({
    receivedDate: lead?.receivedDate || new Date().toISOString().slice(0, 10),
    businessUnit: lead?.businessUnit || businessUnits[0] || 'ONEPWS',
    product: lead?.product || 'CD',
    source: lead?.source || 'SEO / Organic',
    enquiryGroup: lead?.enquiryGroup || 'Domestic',
    region: lead?.region || 'Other / Unspecified',
    country: lead?.country || 'India',
    city: lead?.city || '',
    enteredByName: lead?.enteredByName || user?.name || MARKETERS[0],
    priority: lead?.priority || 'Normal',
    companyName: lead?.companyName || '',
    contactName: lead?.contactName || '',
    designation: lead?.designation || '',
    email: lead?.email || '',
    phone: lead?.phone || '',
    subject: lead?.subject || '',
    description: lead?.description || '',
    ownerName: lead?.ownerName || '',
    forwardingStatus: lead?.forwardingStatus || 'Pending',
    rejectionRemark: lead?.rejectionRemark || '',
    leadStage: lead?.leadStage || 'New',
    closeStatus: lead?.closeStatus || '',
    sapEnquiryNo: lead?.sapEnquiryNo || '',
    potentialValue: lead?.potentialValue || '',
    stageChangeDate: lead?.stageChangeDate || '',
    finalOrderValue: lead?.finalOrderValue || '',
    lossReason: lead?.lossReason || '',
    nextFollowUpDate: lead?.nextFollowUpDate || '',
    lostRemarks: lead?.lostRemarks || '',
  });
  const [submitting, setSubmitting] = useState(false);

  const set = (k: string, v: any) => setForm((prev) => ({ ...prev, [k]: v }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      let payload: Record<string, any>;
      if (isSales && isEdit) {
        payload = {
          leadStage: form.leadStage,
          closeStatus: form.closeStatus || null,
          sapEnquiryNo: form.sapEnquiryNo,
          potentialValue: Number(form.potentialValue || 0),
          stageChangeDate: form.stageChangeDate,
          finalOrderValue: Number(form.finalOrderValue || 0),
          lossReason: form.lossReason,
          lostRemarks: form.lostRemarks,
          nextFollowUpDate: form.nextFollowUpDate,
          version: lead.version,
        };
      } else {
        payload = {
          ...form,
          potentialValue: Number(form.potentialValue || 0),
          finalOrderValue: Number(form.finalOrderValue || 0),
          closeStatus: form.closeStatus || null,
        };
        if (isMarketing) {
          delete payload.closeStatus;
          delete payload.finalOrderValue;
          delete payload.lossReason;
          delete payload.lostRemarks;
          delete payload.sapEnquiryNo;
        }
        if (isEdit) payload.version = lead.version;
      }

      const res = isEdit
        ? await apiFetch<{ lead: any }>(`/leads/${lead.leadCode}`, { method: 'PATCH', json: payload })
        : await apiFetch<{ lead: any }>('/leads', { method: 'POST', json: payload });

      toast.success(isEdit ? `Updated ${res.lead.leadCode}` : `Created ${res.lead.leadCode}`);
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
      qc.invalidateQueries({ queryKey: ['sidebar-badges'] });
      onSaved(res.lead.leadCode);
    } catch (err: any) {
      toast.error(err.message || 'Failed to save enquiry');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title={isEdit ? `Edit ${lead.leadCode}` : 'Create new enquiry'}
      onClose={onClose}
      large
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button
            type="submit"
            form="lead-form"
            disabled={submitting}
            className="btn-primary"
          >
            {submitting ? 'Saving...' : isEdit ? 'Save changes' : 'Create enquiry'}
          </button>
        </>
      }
    >
      <form id="lead-form" onSubmit={handleSubmit} className="space-y-5">
        <div>
          <div className="mb-3 text-[10px] font-extrabold uppercase tracking-[1.5px] text-brand-red">
            01 / Enquiry information
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Enquiry received date *
              </label>
              <input
                type="date"
                required
                disabled={isSales}
                value={form.receivedDate}
                onChange={(e) => set('receivedDate', e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Business unit *</label>
              <select
                required
                disabled={isSales}
                value={form.businessUnit}
                onChange={(e) => set('businessUnit', e.target.value)}
                className="select-field w-full"
              >
                {businessUnits.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Product *</label>
              <select
                required
                disabled={isSales}
                value={form.product}
                onChange={(e) => set('product', e.target.value)}
                className="select-field w-full"
              >
                {products.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Enquiry source *</label>
              <select
                required
                disabled={isSales}
                value={form.source}
                onChange={(e) => set('source', e.target.value)}
                className="select-field w-full"
              >
                {sources.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Enquiry group *</label>
              <select
                required
                disabled={isSales}
                value={form.enquiryGroup}
                onChange={(e) => set('enquiryGroup', e.target.value)}
                className="select-field w-full"
              >
                {ENQUIRY_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Region *</label>
              <select
                required
                disabled={isSales}
                value={form.region}
                onChange={(e) => set('region', e.target.value)}
                className="select-field w-full"
              >
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Country</label>
              <input
                disabled={isSales}
                value={form.country}
                onChange={(e) => set('country', e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">City / location</label>
              <input
                disabled={isSales}
                value={form.city}
                onChange={(e) => set('city', e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Priority</label>
              <select
                disabled={isSales}
                value={form.priority}
                onChange={(e) => set('priority', e.target.value)}
                className="select-field w-full"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <hr className="border-line" />

        <div>
          <div className="mb-3 text-[10px] font-extrabold uppercase tracking-[1.5px] text-brand-red">
            02 / Customer and requirement
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Company / account name *
              </label>
              <input
                required
                disabled={isSales}
                value={form.companyName}
                onChange={(e) => set('companyName', e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Contact person *
              </label>
              <input
                required
                disabled={isSales}
                value={form.contactName}
                onChange={(e) => set('contactName', e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Designation</label>
              <input
                disabled={isSales}
                value={form.designation}
                onChange={(e) => set('designation', e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Email address</label>
              <input
                type="email"
                disabled={isSales}
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Contact number</label>
              <input
                type="tel"
                disabled={isSales}
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                className="input-field"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Enquiry title / subject *
              </label>
              <input
                required
                disabled={isSales}
                value={form.subject}
                onChange={(e) => set('subject', e.target.value)}
                className="input-field"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Enquiry description
              </label>
              <textarea
                rows={3}
                disabled={isSales}
                value={form.description}
                onChange={(e) => set('description', e.target.value)}
                className="input-field"
              />
            </div>
          </div>
        </div>

        {isEdit && canAssign && (
          <>
            <hr className="border-line" />
            <div>
              <div className="mb-3 text-[10px] font-extrabold uppercase tracking-[1.5px] text-brand-red">
                03 / Assignment
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Assign to sales user
                  </label>
                  <select
                    value={form.ownerName}
                    onChange={(e) => set('ownerName', e.target.value)}
                    className="select-field w-full"
                  >
                    <option value="">Unassigned</option>
                    {salesOwners.map((u) => (
                      <option key={u.id} value={u.name}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Forwarding status
                  </label>
                  <select
                    value={form.forwardingStatus}
                    onChange={(e) => set('forwardingStatus', e.target.value)}
                    className="select-field w-full"
                  >
                    {FORWARDING_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Lead rejected / lost remark
                  </label>
                  <textarea
                    rows={2}
                    value={form.rejectionRemark}
                    onChange={(e) => set('rejectionRemark', e.target.value)}
                    className="input-field"
                  />
                </div>
              </div>
            </div>
          </>
        )}

        {isEdit && !isMarketing && (
          <>
            <hr className="border-line" />
            <div>
              <div className="mb-3 text-[10px] font-extrabold uppercase tracking-[1.5px] text-brand-red">
                04 / Sales and SAP tracking
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Lead status / stage
                  </label>
                  <select
                    value={form.leadStage}
                    onChange={(e) => set('leadStage', e.target.value)}
                    className="select-field w-full"
                  >
                    <option value="">Select...</option>
                    {LEAD_STAGES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Project closed status
                  </label>
                  <select
                    value={form.closeStatus || ''}
                    onChange={(e) => set('closeStatus', e.target.value)}
                    className="select-field w-full"
                  >
                    <option value="">Open</option>
                    {CLOSE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    SAP enquiry no.
                  </label>
                  <input
                    value={form.sapEnquiryNo}
                    onChange={(e) => set('sapEnquiryNo', e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Potential value (excl. tax), INR
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.potentialValue}
                    onChange={(e) => set('potentialValue', e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Final order value, INR
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.finalOrderValue}
                    onChange={(e) => set('finalOrderValue', e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Reason for loss
                  </label>
                  <select
                    value={form.lossReason}
                    onChange={(e) => set('lossReason', e.target.value)}
                    className="select-field w-full"
                  >
                    <option value="">Select...</option>
                    {LOSS_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Next follow-up
                  </label>
                  <input
                    type="date"
                    value={form.nextFollowUpDate}
                    onChange={(e) => set('nextFollowUpDate', e.target.value)}
                    className="input-field"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Lost enquiry remarks
                  </label>
                  <textarea
                    rows={2}
                    value={form.lostRemarks}
                    onChange={(e) => set('lostRemarks', e.target.value)}
                    className="input-field"
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </form>
    </ModalShell>
  );
}

export function AssignModal({
  leadIds,
  defaultRegion,
  onClose,
  onAssigned,
}: {
  leadIds: string[];
  defaultRegion?: string;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const qc = useQueryClient();
  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => apiFetch<{ users: any[] }>('/admin/users'),
  });
  const salesOwners = (usersData?.users || []).filter((u) => u.role === 'Sales' && u.active);
  const [ownerName, setOwnerName] = useState(salesOwners[0]?.name || '');
  const [region, setRegion] = useState(defaultRegion || 'Other / Unspecified');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!ownerName) {
      toast.error('Select a sales owner');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/assignments/assign', {
        method: 'POST',
        json: { leadIds, ownerName, region, note },
      });
      toast.success(`${leadIds.length} enquiry(s) assigned to ${ownerName}`);
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['assignment-queue'] });
      qc.invalidateQueries({ queryKey: ['sidebar-badges'] });
      onAssigned();
    } catch (err: any) {
      toast.error(err.message || 'Assignment failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      title={`Assign ${leadIds.length} ${leadIds.length > 1 ? 'enquiries' : 'enquiry'}`}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button
            type="submit"
            form="assign-form"
            disabled={saving}
            className="btn-primary"
          >
            {saving ? 'Assigning...' : 'Confirm assignment & notify'}
          </button>
        </>
      }
    >
      <form id="assign-form" onSubmit={handleAssign} className="space-y-4">
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800">
          Assigning {leadIds.length} record(s). Open tasks will automatically transfer to the new owner.
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-muted">Sales owner *</label>
            <select
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="select-field w-full"
            >
              <option value="">Select sales owner...</option>
              {salesOwners.map((u) => (
                <option key={u.id} value={u.name}>
                  {u.name} ({u.region})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-muted">Region</label>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="select-field w-full"
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-semibold text-muted">Assignment note</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional handoff instructions"
              className="input-field"
            />
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

export function LeadDetailModal({
  leadCode,
  onClose,
  onEdit,
  onAssign,
}: {
  leadCode: string;
  onClose: () => void;
  onEdit?: (lead: any) => void;
  onAssign?: (leadCode: string, region: string) => void;
}) {
  const { user, canEdit, canAssign } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'overview' | 'activity' | 'tasks' | 'files' | 'email' | 'intelligence'>('overview');
  const [noteText, setNoteText] = useState('');
  const [noteKind, setNoteKind] = useState<'note' | 'call' | 'meeting'>('note');

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['lead-detail', leadCode],
    queryFn: () => apiFetch<{ lead: any; tasks: any[]; emails: any[]; audits: any[] }>(`/leads/${leadCode}`),
  });

  const lead = data?.lead;

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteText.trim()) return;
    try {
      await apiFetch(`/leads/${leadCode}/notes`, {
        method: 'POST',
        json: { text: noteText, kind: noteKind },
      });
      setNoteText('');
      toast.success('Activity logged');
      refetch();
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      await apiFetch(`/leads/${leadCode}/attachments`, { method: 'POST', body: fd });
      toast.success('File uploaded');
      refetch();
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function markFirstContact() {
    try {
      await apiFetch(`/leads/${leadCode}/first-contact`, { method: 'POST' });
      toast.success('First customer response recorded');
      refetch();
      qc.invalidateQueries({ queryKey: ['leads'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  return (
    <ModalShell
      title={lead ? `Enquiry details · ${lead.leadCode}` : 'Loading enquiry...'}
      onClose={onClose}
      large
      footer={
        <>
          <button onClick={onClose} className="btn-secondary">
            Close
          </button>
          {lead && canAssign && onAssign && (
            <button onClick={() => onAssign(lead.leadCode, lead.region)} className="btn-secondary">
              Assign / reassign
            </button>
          )}
          {lead && canEdit && onEdit && (
            <button onClick={() => onEdit(lead)} className="btn-primary">
              Edit enquiry
            </button>
          )}
        </>
      }
    >
      {isLoading || !lead ? (
        <div className="py-12 text-center text-xs text-muted">Loading enquiry details...</div>
      ) : (
        <div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-[1.5px] text-brand-red">
                {lead.leadCode} / {lead.businessUnit}
              </div>
              <h3 className="mt-1 text-xl font-bold text-ink">{lead.companyName}</h3>
              <p className="text-xs text-muted">{lead.subject}</p>
            </div>
            <StatusPill status={lead.status} />
          </div>

          <div className="my-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line p-3.5">
              <div className="text-[11px] text-muted">Product</div>
              <div className="mt-1 text-sm font-bold text-ink">{lead.product}</div>
            </div>
            <div className="rounded-xl border border-line p-3.5">
              <div className="text-[11px] text-muted">Sales owner</div>
              <div className="mt-1 text-sm font-bold text-ink">{lead.ownerName || 'Unassigned'}</div>
            </div>
            <div className="rounded-xl border border-line p-3.5">
              <div className="text-[11px] text-muted">Potential value</div>
              <div className="mt-1 text-base font-bold text-ink">
                {lead.potentialValue ? formatCompactINR(lead.potentialValue) : '—'}
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="mb-4 flex flex-wrap gap-1.5 border-b border-line pb-3">
            {(
              [
                ['overview', 'All 26+ fields'],
                ['activity', 'Activity & notes'],
                ['tasks', `Follow-ups (${data.tasks.length})`],
                ['files', `Attachments (${lead.attachments?.length || 0})`],
                ['email', `Email history (${data.emails.length})`],
                ['intelligence', 'Intelligence & SLA'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  tab === k
                    ? 'bg-brand-soft text-brand-red border border-brand-red/30'
                    : 'text-muted hover:bg-gray-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {LEGACY_ORIGINAL_FIELDS.map(([label, key]) => {
                const rawVal = lead[key];
                const display =
                  key === 'potentialValue' || key === 'finalOrderValue'
                    ? rawVal
                      ? formatINR(rawVal)
                      : '—'
                    : rawVal || '—';
                const wide = ['description', 'rejectionRemark', 'lostRemarks', 'subject'].includes(
                  key
                );
                return (
                  <div
                    key={key}
                    className={`border-b border-line pb-2.5 ${wide ? 'sm:col-span-2' : ''}`}
                  >
                    <div className="text-[11px] font-semibold text-muted">{label}</div>
                    <div className="mt-0.5 whitespace-pre-wrap break-words text-xs text-ink">
                      {String(display)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'activity' && (
            <div className="space-y-4">
              {canEdit && (
                <form onSubmit={addNote} className="space-y-2 rounded-xl border border-line bg-canvas p-3.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-ink">Log activity / call / meeting</label>
                    <select
                      value={noteKind}
                      onChange={(e) => setNoteKind(e.target.value as any)}
                      className="select-field py-1"
                    >
                      <option value="note">Note</option>
                      <option value="call">Call</option>
                      <option value="meeting">Meeting</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    required
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Record customer conversation, requirement update or outcome..."
                    className="input-field"
                  />
                  <button type="submit" className="btn-primary">
                    Add activity
                  </button>
                </form>
              )}

              <div className="border-l-2 border-line pl-4 space-y-3">
                {(lead.notes || []).map((n: any) => (
                  <div key={n.id} className="text-xs">
                    <div className="font-semibold text-ink">
                      {n.kind?.toUpperCase() || 'NOTE'} · {n.text}
                    </div>
                    <div className="text-[11px] text-muted">
                      {n.actorName} · {new Date(n.date).toLocaleString('en-IN')}
                    </div>
                  </div>
                ))}
                {(data.audits || []).map((a: any) => (
                  <div key={a._id} className="text-xs">
                    <div className="font-semibold text-ink">
                      {a.action} {a.detail ? `· ${a.detail}` : ''}
                    </div>
                    <div className="text-[11px] text-muted">
                      {a.actorName} ({a.actorRole}) · {new Date(a.createdAt).toLocaleString('en-IN')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'tasks' && (
            <div className="space-y-3">
              {data.tasks.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted">No follow-up tasks scheduled.</div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-muted">
                      <th className="py-2">Task</th>
                      <th className="py-2">Owner</th>
                      <th className="py-2">Due</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.tasks.map((t: any) => (
                      <tr key={t._id} className="border-b border-line/60">
                        <td className="py-2.5 font-semibold">{t.title}</td>
                        <td className="py-2.5">{t.ownerName}</td>
                        <td className="py-2.5">{t.dueDate}</td>
                        <td className="py-2.5">
                          <StatusPill status={t.done ? 'Done' : 'Upcoming'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {tab === 'files' && (
            <div className="space-y-3">
              {canEdit && (
                <label className="inline-flex cursor-pointer items-center gap-2 btn-secondary">
                  <Upload className="h-3.5 w-3.5" />
                  Upload attachment (PDF, PNG, JPG, XLSX, CSV — max 10MB)
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files?.[0])}
                  />
                </label>
              )}
              {(lead.attachments || []).length === 0 ? (
                <div className="py-8 text-center text-xs text-muted">No files attached.</div>
              ) : (
                <div className="divide-y divide-line">
                  {lead.attachments.map((att: any) => (
                    <div key={att.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <div className="font-semibold text-ink">{att.filename}</div>
                        <div className="text-[11px] text-muted">
                          {Math.ceil(att.size / 1024)} KB · {att.mimeType} · by {att.uploadedBy}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <a
                          href={`/api/v1/leads/${lead.leadCode}/attachments/${att.id}`}
                          className="btn-secondary py-1 px-2"
                        >
                          <Download className="h-3.5 w-3.5" /> Download
                        </a>
                        {canEdit && (
                          <button
                            onClick={async () => {
                              await apiFetch(`/leads/${lead.leadCode}/attachments/${att.id}`, {
                                method: 'DELETE',
                              });
                              toast.success('Attachment removed');
                              refetch();
                            }}
                            className="btn-danger py-1 px-2"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'email' && (
            <div className="space-y-2">
              {data.emails.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted">No emails recorded for this lead.</div>
              ) : (
                data.emails.map((m: any) => (
                  <div key={m._id} className="rounded-lg border border-line p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-ink flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 text-brand-red" />
                        {m.type} · {m.subject}
                      </span>
                      <StatusPill status={m.status} />
                    </div>
                    <div className="mt-1 text-[11px] text-muted">To: {m.to}</div>
                    <pre className="mt-2 whitespace-pre-wrap rounded bg-canvas p-2.5 text-[11px] text-ink font-sans">
                      {m.body}
                    </pre>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'intelligence' && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-line p-4">
                  <div className="text-xs font-bold text-ink">Readiness score</div>
                  <div className="text-[11px] text-muted">
                    Data completeness & urgency (not conversion probability)
                  </div>
                  <div className="my-2 text-2xl font-extrabold text-brand-red">
                    {lead.readiness?.score ?? 0} / 100
                  </div>
                  <div className="text-xs text-ink">
                    {(lead.readiness?.reasons || []).join(' · ') || 'No positive signals yet'}
                  </div>
                  {(lead.readiness?.missingFlags || []).length > 0 && (
                    <div className="mt-2 text-[11px] text-amber-700">
                      Missing: {lead.readiness.missingFlags.join(', ')}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-line p-4">
                  <div className="text-xs font-bold text-ink">First-response SLA</div>
                  <div className="text-[11px] text-muted">
                    Tracked from explicit assignment; historical dates are not inferred
                  </div>
                  <div className="mt-3 space-y-1.5 text-xs">
                    <div>
                      <strong>Assigned at:</strong>{' '}
                      {lead.assignedAt ? new Date(lead.assignedAt).toLocaleString('en-IN') : 'Not tracked'}
                    </div>
                    <div>
                      <strong>First response:</strong>{' '}
                      {lead.firstContactAt
                        ? new Date(lead.firstContactAt).toLocaleString('en-IN')
                        : 'Not recorded'}
                    </div>
                  </div>
                  {lead.ownerName &&
                    !lead.closeStatus &&
                    lead.forwardingStatus !== 'Rejected' &&
                    !lead.firstContactAt &&
                    ['Admin', 'Sales', 'Coordinator'].includes(user?.role || '') && (
                      <button onClick={markFirstContact} className="btn-primary mt-3">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark first contact complete
                      </button>
                    )}
                </div>
              </div>

              <div className="rounded-xl border border-line p-4 text-xs space-y-1">
                <div className="font-bold text-ink mb-2">Campaign attribution</div>
                <div>
                  <strong>External Event ID:</strong> {lead.eventId || '—'}
                </div>
                <div>
                  <strong>UTM Source / Medium / Campaign:</strong>{' '}
                  {[lead.utmSource, lead.utmMedium, lead.utmCampaign].filter(Boolean).join(' / ') ||
                    'Not captured'}
                </div>
                <div>
                  <strong>Landing page:</strong> {lead.landingPage || '—'}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
}
