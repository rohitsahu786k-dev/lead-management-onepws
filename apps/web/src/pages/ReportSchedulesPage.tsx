import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { PageHeader, StatusPill } from '../components/UiPrimitives';
import { ModalShell } from '../components/LeadModals';

export function ReportSchedulesPage() {
  const { canAdmin, user } = useAuth();
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: 'Daily Management Digest',
    frequency: 'daily',
    timeIST: '08:30',
    recipients: 'management@onepws.com',
    includeCsv: false,
  });

  const canView = ['Admin', 'Management'].includes(user?.role || '');

  const { data } = useQuery({
    queryKey: ['report-schedules'],
    queryFn: () => apiFetch<{ schedules: any[] }>('/reports/schedules'),
    enabled: canView,
  });

  if (!canView) {
    return (
      <div>
        <PageHeader title="Report schedules" subtitle="Recurring management digests in Asia/Kolkata (IST)." />
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-800">
          Report scheduling is restricted to Admin and Management roles.
        </div>
      </div>
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/reports/schedules', {
        method: 'POST',
        json: {
          name: form.name,
          frequency: form.frequency,
          timeIST: form.timeIST,
          recipients: form.recipients.split(',').map((s) => s.trim()).filter(Boolean),
          includeCsv: form.includeCsv,
          active: true,
        },
      });
      toast.success('Report schedule created');
      setShowCreate(false);
      qc.invalidateQueries({ queryKey: ['report-schedules'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  return (
    <div>
      <PageHeader
        title="Report schedules"
        subtitle="Configure recurring daily, weekly and monthly IST digests with idempotent delivery."
        actions={
          canAdmin && (
            <button onClick={() => setShowCreate(true)} className="btn-primary">
              <Plus className="h-3.5 w-3.5" /> New schedule
            </button>
          )
        }
      />

      <section className="card-surface p-5">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
              <th className="px-3 py-2.5">Schedule</th>
              <th className="px-3 py-2.5">Frequency</th>
              <th className="px-3 py-2.5">Time (IST)</th>
              <th className="px-3 py-2.5">Recipients</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5"></th>
            </tr>
          </thead>
          <tbody>
            {(data?.schedules || []).length === 0 ? (
              <tr><td colSpan={6} className="py-10 text-center text-muted">No recurring report schedules configured yet.</td></tr>
            ) : (
              data?.schedules.map((s) => (
                <tr key={s.id} className="border-b border-line/60">
                  <td className="px-3 py-2.5 font-semibold">{s.name}</td>
                  <td className="px-3 py-2.5 capitalize">{s.frequency}</td>
                  <td className="px-3 py-2.5">{s.timeIST} IST</td>
                  <td className="px-3 py-2.5">{(s.recipients || []).join(', ')}</td>
                  <td className="px-3 py-2.5"><StatusPill status={s.active ? 'Active' : 'Disabled'} /></td>
                  <td className="px-3 py-2.5 text-right">
                    {canAdmin && (
                      <button
                        onClick={async () => {
                          await apiFetch(`/reports/schedules/${s.id}`, { method: 'DELETE' });
                          toast.success('Schedule deleted');
                          qc.invalidateQueries({ queryKey: ['report-schedules'] });
                        }}
                        className="btn-danger py-1 px-2"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {showCreate && (
        <ModalShell
          title="Create report schedule"
          onClose={() => setShowCreate(false)}
          footer={
            <>
              <button onClick={() => setShowCreate(false)} className="btn-secondary">Cancel</button>
              <button type="submit" form="sched-form" className="btn-primary">Save schedule</button>
            </>
          }
        >
          <form id="sched-form" onSubmit={handleCreate} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Schedule name *</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Frequency</label>
                <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} className="select-field w-full">
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly (Monday)</option>
                  <option value="monthly">Monthly (1st)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Time (IST)</label>
                <input type="time" value={form.timeIST} onChange={(e) => setForm({ ...form, timeIST: e.target.value })} className="input-field" />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Recipients (comma-separated emails) *</label>
              <input required value={form.recipients} onChange={(e) => setForm({ ...form, recipients: e.target.value })} className="input-field" />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={form.includeCsv}
                onChange={(e) => setForm({ ...form, includeCsv: e.target.checked })}
                className="accent-brand-red"
              />
              Attach role-scoped CSV summary
            </label>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
