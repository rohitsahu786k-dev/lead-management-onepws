import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckSquare, Plus, Bell } from 'lucide-react';
import { PRIORITIES } from '@onepws/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { KpiCard, PageHeader, StatusPill } from '../components/UiPrimitives';
import { LeadDetailModal, ModalShell } from '../components/LeadModals';

export function FollowUpsPage() {
  const { canEdit } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'Open' | 'Overdue' | 'Completed' | 'All'>('Open');
  const [showCreate, setShowCreate] = useState(false);
  const [detailCode, setDetailCode] = useState<string | null>(null);
  const [form, setForm] = useState({
    leadId: '',
    title: '',
    dueDate: new Date().toISOString().slice(0, 10),
    ownerName: '',
    priority: 'Normal',
  });

  const today = new Date().toISOString().slice(0, 10);

  const { data } = useQuery({
    queryKey: ['tasks'],
    queryFn: () => apiFetch<{ tasks: any[] }>('/tasks'),
  });
  const { data: leadsData } = useQuery({
    queryKey: ['leads-for-tasks'],
    queryFn: () => apiFetch<{ items: any[] }>('/leads?limit=100'),
  });
  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => apiFetch<{ users: any[] }>('/admin/users'),
  });

  const all = data?.tasks || [];
  const filtered = all.filter((t) => {
    if (tab === 'All') return true;
    if (tab === 'Completed') return t.done;
    if (tab === 'Overdue') return !t.done && t.dueDate < today;
    return !t.done;
  });

  async function completeTask(id: string) {
    try {
      await apiFetch(`/tasks/${id}/complete`, { method: 'PATCH' });
      toast.success('Follow-up completed');
      qc.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function createTask(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/tasks', { method: 'POST', json: form });
      toast.success('Follow-up scheduled');
      setShowCreate(false);
      qc.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function runReminders() {
    try {
      const res = await apiFetch<{ alerts: number }>('/automation/reminders', { method: 'POST' });
      toast.success(`${res.alerts} reminder / escalation alert(s) queued`);
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  return (
    <div>
      <PageHeader
        title="Follow-ups & tasks"
        subtitle="Keep every enquiry moving with reminders, due dates and accountable ownership."
        actions={
          canEdit && (
            <>
              <button onClick={runReminders} className="btn-secondary">
                <Bell className="h-3.5 w-3.5" /> Run reminder check
              </button>
              <button onClick={() => setShowCreate(true)} className="btn-primary">
                <Plus className="h-3.5 w-3.5" /> New follow-up
              </button>
            </>
          )
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Open tasks" value={all.filter((t) => !t.done).length} caption="Awaiting action" icon={<CheckSquare className="h-4 w-4" />} />
        <KpiCard label="Due today" value={all.filter((t) => !t.done && t.dueDate === today).length} caption="Current date" />
        <KpiCard label="Overdue" value={all.filter((t) => !t.done && t.dueDate < today).length} caption="Requires attention" />
        <KpiCard label="Completed" value={all.filter((t) => t.done).length} caption="Recorded in activity log" />
      </div>

      <section className="card-surface p-5">
        <div className="mb-4 flex gap-1.5">
          {(['Open', 'Overdue', 'Completed', 'All'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === t
                  ? 'bg-brand-soft text-brand-red border border-brand-red/30'
                  : 'text-muted hover:bg-gray-100'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-3 py-2.5">Follow-up</th>
                <th className="px-3 py-2.5">Owner</th>
                <th className="px-3 py-2.5">Due date</th>
                <th className="px-3 py-2.5">Priority</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-muted">No follow-ups in this tab. Schedule one from here or an enquiry.</td></tr>
              ) : (
                filtered.map((t) => {
                  const st = t.done
                    ? 'Done'
                    : t.dueDate < today
                      ? 'Overdue'
                      : t.dueDate === today
                        ? 'Due today'
                        : 'Upcoming';
                  return (
                    <tr key={t.id} className="border-b border-line/60 hover:bg-[#fffafa]">
                      <td onClick={() => setDetailCode(t.leadCode)} className="px-3 py-2.5 cursor-pointer">
                        <div className="font-semibold text-ink">{t.title}</div>
                        <div className="text-[10px] font-medium text-slate-500">{t.leadCode}</div>
                      </td>
                      <td className="px-3 py-2.5">{t.ownerName}</td>
                      <td className="px-3 py-2.5">{t.dueDate}</td>
                      <td className="px-3 py-2.5"><StatusPill status={t.priority} /></td>
                      <td className="px-3 py-2.5"><StatusPill status={st} /></td>
                      <td className="px-3 py-2.5 text-right">
                        {canEdit && !t.done && (
                          <button onClick={() => completeTask(t.id)} className="btn-secondary py-1 px-2.5">
                            Complete
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {showCreate && (
        <ModalShell
          title="Schedule follow-up"
          onClose={() => setShowCreate(false)}
          footer={
            <>
              <button onClick={() => setShowCreate(false)} className="btn-secondary">Cancel</button>
              <button type="submit" form="task-create-form" className="btn-primary">Save follow-up</button>
            </>
          }
        >
          <form id="task-create-form" onSubmit={createTask} className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Lead ID *</label>
              <select
                required
                value={form.leadId}
                onChange={(e) => {
                  const l = (leadsData?.items || []).find((x) => x.leadCode === e.target.value);
                  setForm({
                    ...form,
                    leadId: e.target.value,
                    title: l ? `Follow up: ${l.companyName}` : form.title,
                    ownerName: l?.ownerName || form.ownerName,
                  });
                }}
                className="select-field w-full"
              >
                <option value="">Select enquiry...</option>
                {(leadsData?.items || []).map((l) => (
                  <option key={l.leadCode} value={l.leadCode}>
                    {l.leadCode} · {l.companyName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Task title *</label>
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input-field" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Due date *</label>
              <input type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="input-field" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Assigned to *</label>
              <select required value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className="select-field w-full">
                <option value="">Select owner...</option>
                {(usersData?.users || []).filter((u) => u.active).map((u) => (
                  <option key={u.id} value={u.name}>{u.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Priority</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="select-field w-full">
                {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </form>
        </ModalShell>
      )}

      {detailCode && <LeadDetailModal leadCode={detailCode} onClose={() => setDetailCode(null)} />}
    </div>
  );
}
