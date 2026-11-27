import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Download, RotateCcw, Trash2 } from 'lucide-react';
import { getProductBucket } from '@onepws/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/UiPrimitives';

export function SettingsPage() {
  const { canAdmin, demoMode } = useAuth();
  const qc = useQueryClient();
  const [newUnit, setNewUnit] = useState('');
  const [newSource, setNewSource] = useState('');
  const [newProduct, setNewProduct] = useState('');

  const { data } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ config: any; demoMode: boolean }>('/admin/settings'),
  });

  const cfg = data?.config || {};

  async function saveSettings(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await apiFetch('/admin/settings', {
        method: 'PATCH',
        json: {
          ack: fd.get('ack') === 'on',
          assign: fd.get('assign') === 'on',
          reminder: fd.get('reminder') === 'on',
          escalate: fd.get('escalate') === 'on',
          slaHours: Math.max(1, Number(fd.get('slaHours') || 24)),
          managerEmail: String(fd.get('managerEmail')),
          senderEmail: String(fd.get('senderEmail')),
        },
      });
      toast.success('Automation settings saved');
      qc.invalidateQueries({ queryKey: ['settings'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function addMaster(type: 'businessUnits' | 'sources' | 'products', value: string) {
    if (!value.trim()) return;
    try {
      await apiFetch(`/admin/masters/${type}`, { method: 'POST', json: { value: value.trim() } });
      toast.success('Master updated');
      if (type === 'businessUnits') setNewUnit('');
      else if (type === 'sources') setNewSource('');
      else setNewProduct('');
      qc.invalidateQueries({ queryKey: ['settings'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function removeMaster(type: 'businessUnits' | 'sources' | 'products', value: string) {
    if (!window.confirm(`Remove "${value}" from ${type}?`)) return;
    try {
      await apiFetch(`/admin/masters/${type}/${encodeURIComponent(value)}`, { method: 'DELETE' });
      toast.success('Master item removed');
      qc.invalidateQueries({ queryKey: ['settings'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function resetDemo() {
    if (!window.confirm('Reset all demo data back to the 524-row anonymized baseline?')) return;
    try {
      await apiFetch('/admin/reset-demo', { method: 'POST' });
      toast.success('Demo workspace restored to 524 baseline records');
      qc.invalidateQueries();
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  return (
    <div>
      <PageHeader
        title="Settings & automation"
        subtitle="Configure business units, sources, products, email workflows, service levels, and backup controls."
      />

      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Email automation & SLA</h2>
          <p className="mb-4 text-[11px] text-muted">
            Full SMTP controls, live/sandbox toggle & email templates are also in Email & notifications.
          </p>
          <form onSubmit={saveSettings} key={cfg._id || 's'}>
            {[
              ['ack', 'Customer acknowledgement', 'When a new inbound enquiry is entered with an email'],
              ['assign', 'Assignment notifications', 'Notify coordinator and assigned sales owner'],
              ['reminder', 'Follow-up reminders', 'Queue an email when an open task becomes due'],
              ['escalate', 'Unassigned SLA escalation', 'Notify manager when an enquiry exceeds assignment SLA'],
            ].map(([k, title, desc]) => (
              <label key={k} className="flex items-center justify-between gap-4 border-b border-line py-3">
                <div>
                  <div className="text-xs font-bold text-ink">{title}</div>
                  <div className="text-[11px] text-muted">{desc}</div>
                </div>
                <input
                  type="checkbox"
                  name={k}
                  disabled={!canAdmin}
                  defaultChecked={Boolean(cfg[k])}
                  className="h-4 w-4 accent-brand-red"
                />
              </label>
            ))}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Assignment SLA (hours)</label>
                <input type="number" min={1} name="slaHours" disabled={!canAdmin} defaultValue={cfg.slaHours ?? 24} className="input-field" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Manager notification email</label>
                <input type="email" name="managerEmail" disabled={!canAdmin} defaultValue={cfg.managerEmail || 'manager@onepws.com'} className="input-field" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-muted">Sender email</label>
                <input type="email" name="senderEmail" disabled={!canAdmin} defaultValue={cfg.senderEmail || 'marketing@onepws.com'} className="input-field" />
              </div>
            </div>
            {canAdmin && <button type="submit" className="btn-primary mt-4">Save automation settings</button>}
          </form>
        </section>

        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Business units master</h2>
          <p className="mb-3 text-[11px] text-muted">
            Add new company/business units anytime — they automatically appear across lead forms, filters, and routing rules.
          </p>
          <div className="max-h-56 overflow-auto divide-y divide-line text-xs">
            {(cfg.businessUnits || ['ONEPWS', 'PWS Floor', 'WMSPL']).map((u: string) => (
              <div key={u} className="flex items-center justify-between py-2">
                <span className="font-semibold text-ink">{u}</span>
                {canAdmin && (cfg.businessUnits || []).length > 1 && (
                  <button
                    onClick={() => removeMaster('businessUnits', u)}
                    className="text-muted hover:text-brand-red p-1"
                    title="Remove business unit"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {canAdmin && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addMaster('businessUnits', newUnit);
              }}
              className="mt-3 flex gap-2"
            >
              <input
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="Add new business unit (e.g. ONEPWS Exports)..."
                className="input-field"
              />
              <button type="submit" className="btn-primary">Add unit</button>
            </form>
          )}
        </section>
      </div>

      {/* Source & Product Masters */}
      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Source master</h2>
          <p className="mb-3 text-[11px] text-muted">
            Includes SEO / Organic (consolidated from Website - Contact our Expert & Direct PWS Email), By BDE Team, and MQL.
          </p>
          <div className="max-h-56 overflow-auto divide-y divide-line text-xs">
            {(cfg.sources || []).map((s: string) => (
              <div key={s} className="flex items-center justify-between py-2">
                <span>{s}</span>
                {canAdmin && (
                  <button
                    onClick={() => removeMaster('sources', s)}
                    className="text-muted hover:text-brand-red p-1"
                    title="Remove source"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {canAdmin && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addMaster('sources', newSource);
              }}
              className="mt-3 flex gap-2"
            >
              <input value={newSource} onChange={(e) => setNewSource(e.target.value)} placeholder="New source..." className="input-field" />
              <button type="submit" className="btn-secondary">Add</button>
            </form>
          )}
        </section>

        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Product master</h2>
          <p className="mb-3 text-[11px] text-muted">Preserves original sheet product labels & chart buckets</p>
          <div className="max-h-56 overflow-auto divide-y divide-line text-xs">
            {(cfg.products || []).map((p: string) => (
              <div key={p} className="flex items-center justify-between py-2">
                <span>{p}</span>
                <div className="flex items-center gap-2">
                  <span className="text-muted">{getProductBucket(p)}</span>
                  {canAdmin && (
                    <button
                      onClick={() => removeMaster('products', p)}
                      className="text-muted hover:text-brand-red p-1"
                      title="Remove product"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {canAdmin && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addMaster('products', newProduct);
              }}
              className="mt-3 flex gap-2"
            >
              <input value={newProduct} onChange={(e) => setNewProduct(e.target.value)} placeholder="New product..." className="input-field" />
              <button type="submit" className="btn-secondary">Add</button>
            </form>
          )}
        </section>
      </div>

      {/* Portability */}
      {canAdmin && (
        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Data portability & backup</h2>
          <p className="mb-4 text-[11px] text-muted">Export full JSON backup or reset demo data (dev/demo mode only)</p>
          <div className="flex flex-wrap gap-2">
            <a href="/api/v1/admin/backup" download="onepws_backup.json" className="btn-secondary">
              <Download className="h-3.5 w-3.5" /> Export JSON backup
            </a>
            {demoMode && (
              <button onClick={resetDemo} className="btn-danger">
                <RotateCcw className="h-3.5 w-3.5" /> Reset demo data (524 baseline)
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
