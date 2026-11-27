import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Play, Zap, Activity, FileText } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { KpiCard, PageHeader, StatusPill } from '../components/UiPrimitives';
import { ModalShell } from '../components/LeadModals';

export function AutomationPage() {
  const { canAdmin } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [showSim, setShowSim] = useState(false);
  const [digestText, setDigestText] = useState<string | null>(null);
  const [simPayload, setSimPayload] = useState(() =>
    JSON.stringify(
      {
        eventId: `web-${Math.random().toString(36).slice(2, 8)}`,
        businessUnit: 'ONEPWS',
        product: 'CD',
        source: 'Website - Contact our Expert',
        enquiryGroup: 'Domestic',
        region: 'North India',
        country: 'India',
        city: 'New Delhi',
        companyName: 'Demo Industrial Project',
        contactName: 'Demo Buyer',
        email: 'buyer@example.test',
        phone: '',
        subject: 'Control room console enquiry',
        description: 'Demo website form submission',
        priority: 'High',
        utmSource: 'google',
        utmMedium: 'cpc',
        utmCampaign: 'control-room',
        landingPage: 'https://onepws.com/contact-us/',
      },
      null,
      2
    )
  );

  const { data } = useQuery({
    queryKey: ['automation-status'],
    queryFn: () => apiFetch<any>('/automation/status'),
    enabled: canAdmin,
  });

  if (!canAdmin) {
    return (
      <div>
        <PageHeader title="Automation center" subtitle="Only administrators can configure workflows or view event logs." />
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-800">
          This module requires administrator access.
        </div>
      </div>
    );
  }

  const cfg = data?.config || {};

  async function saveWorkflow(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      autoAssign: fd.get('autoAssign') === 'on',
      firstTask: fd.get('firstTask') === 'on',
      stale: fd.get('stale') === 'on',
      autoDeliver: fd.get('autoDeliver') === 'on',
      digest: fd.get('digest') === 'on',
      firstResponseSlaHours: Math.max(1, Number(fd.get('firstResponseSlaHours') || 24)),
      staleDays: Math.max(1, Number(fd.get('staleDays') || 7)),
    };
    try {
      await apiFetch('/automation/config', { method: 'PATCH', json: payload });
      toast.success('Workflow configuration saved');
      qc.invalidateQueries({ queryKey: ['automation-status'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function runNow() {
    try {
      const res = await apiFetch<{ run: any }>('/automation/run', { method: 'POST' });
      toast.success(`Automation run complete: ${res.run.notes}`);
      qc.invalidateQueries({ queryKey: ['automation-status'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function submitSim(e: React.FormEvent) {
    e.preventDefault();
    try {
      const obj = JSON.parse(simPayload);
      const res = await apiFetch<any>('/automation/simulate-event', { method: 'POST', json: obj });
      toast.success(
        res.result === 'Duplicate'
          ? `Duplicate blocked (${res.leadCode})`
          : `Event captured -> ${res.lead?.leadCode}`
      );
      setShowSim(false);
      qc.invalidateQueries({ queryKey: ['automation-status'] });
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['sidebar-badges'] });
    } catch (err: any) {
      toast.error(err.message || 'Invalid JSON or event rejected');
    }
  }

  async function openDigest() {
    try {
      const res = await apiFetch<{ text: string }>('/automation/digest-preview');
      setDigestText(res.text);
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  return (
    <div>
      <PageHeader
        title="Automation center"
        subtitle="Capture, route and follow up without spreadsheets. Durable outbox + worker engine."
        actions={
          <>
            <button onClick={() => navigate('/integrations/health')} className="btn-secondary">
              <Activity className="h-3.5 w-3.5" /> Integration health
            </button>
            <button onClick={() => setShowSim(true)} className="btn-primary">
              <Zap className="h-3.5 w-3.5" /> Simulate incoming lead
            </button>
            <button onClick={runNow} className="btn-secondary">
              <Play className="h-3.5 w-3.5" /> Run automation now
            </button>
          </>
        }
      />

      <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
        <strong>Sandbox:</strong> No external webhooks, emails or WhatsApp messages are transmitted until feature flags are explicitly enabled in environment configuration.
      </div>

      {/* 4-Stage Flow */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['01 / Capture', 'Validate + deduplicate'],
          ['02 / Route', 'Approved territory rules'],
          ['03 / Respond', 'Task + email + SLA'],
          ['04 / Monitor', 'Stale pipeline + digest'],
        ].map(([t, s]) => (
          <div key={t} className="rounded-xl border border-[#eadede] bg-white p-4">
            <strong className="block text-xs font-bold text-[#c72028]">{t}</strong>
            <span className="text-[11px] text-muted">{s}</span>
          </div>
        ))}
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Captured events" value={data?.kpis?.acceptedEvents ?? 0} caption="Webhook & simulator" />
        <KpiCard label="Duplicate events" value={data?.kpis?.duplicateEvents ?? 0} caption="Idempotent external event IDs" />
        <KpiCard label="First response due" value={data?.kpis?.firstResponseDue ?? 0} caption="Tracked workflow records" />
        <KpiCard label="Automation runs" value={data?.kpis?.automationRuns ?? 0} caption="Execution history" />
      </div>

      <div className="mb-5 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Workflow configuration</h2>
          <p className="mb-4 text-[11px] text-muted">Rules apply to new events and future assignments</p>
          <form onSubmit={saveWorkflow} key={cfg._id || 'cfg'}>
            {[
              ['autoAssign', 'Automatic territory routing', 'Only approved matching rules; otherwise coordinator queue'],
              ['firstTask', 'Automatic first-contact task', 'Create a task and transfer open tasks on reassignment'],
              ['stale', 'Stale opportunity escalation', 'Notify manager once per stale activity date'],
              ['autoDeliver', 'Automatically simulate email processing', 'No real delivery in sandbox'],
              ['digest', 'Daily management digest', 'Generate one idempotent summary per date'],
            ].map(([k, title, desc]) => (
              <label key={k} className="flex items-center justify-between gap-4 border-b border-line py-3 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-ink">{title}</div>
                  <div className="text-[11px] text-muted">{desc}</div>
                </div>
                <input
                  type="checkbox"
                  name={k}
                  defaultChecked={Boolean(cfg[k])}
                  className="h-4 w-4 accent-brand-red"
                />
              </label>
            ))}

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">First response SLA (hours)</label>
                <input
                  type="number"
                  min={1}
                  name="firstResponseSlaHours"
                  defaultValue={cfg.firstResponseSlaHours ?? 24}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Stale after (days)</label>
                <input
                  type="number"
                  min={1}
                  name="staleDays"
                  defaultValue={cfg.staleDays ?? 7}
                  className="input-field"
                />
              </div>
            </div>
            <button type="submit" className="btn-primary mt-4">Save workflows</button>
          </form>
        </section>

        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Connected channels · production adapters</h2>
          <p className="mb-4 text-[11px] text-muted">No credentials stored in frontend bundle</p>
          <div className="divide-y divide-line text-xs">
            {[
              ['Elementor / website', 'Signed HMAC webhook', 'Sandbox'],
              ['Gmail / Google Workspace', 'OAuth + mailbox push', 'Not connected'],
              ['Google Ads', 'Lead form webhook / UTM attribution', 'Not connected'],
              ['Meta / WhatsApp', 'Verified webhooks + consent', 'Not connected'],
              ['Salesforce / SAP', 'Read-only API or CSV staging', 'CSV fallback'],
            ].map(([name, sub, st]) => (
              <div key={name} className="flex items-center justify-between py-3">
                <div>
                  <div className="font-semibold text-ink">{name}</div>
                  <div className="text-[10px] text-muted">{sub}</div>
                </div>
                <StatusPill status={st} />
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={openDigest} className="btn-secondary">
              <FileText className="h-3.5 w-3.5" /> Preview management digest
            </button>
            <button onClick={() => navigate('/integrations/health')} className="btn-secondary">
              Open integration health →
            </button>
          </div>
        </section>
      </div>

      {/* Capture Events & Execution History */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card-surface p-5">
          <h2 className="mb-3 text-[15px] font-bold text-ink">Capture events</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                  <th className="px-2.5 py-2">Event ID</th>
                  <th className="px-2.5 py-2">Result</th>
                  <th className="px-2.5 py-2">Lead</th>
                  <th className="px-2.5 py-2">Reason</th>
                </tr>
              </thead>
              <tbody>
                {(data?.ingestEvents || []).length === 0 ? (
                  <tr><td colSpan={4} className="py-8 text-center text-muted">No simulated or webhook events yet.</td></tr>
                ) : (
                  data.ingestEvents.map((e: any) => (
                    <tr key={e.id} className="border-b border-line/50">
                      <td className="px-2.5 py-2 font-mono text-[11px]">{e.eventId}</td>
                      <td className="px-2.5 py-2"><StatusPill status={e.result} /></td>
                      <td className="px-2.5 py-2 font-semibold">{e.leadCode || '—'}</td>
                      <td className="px-2.5 py-2 text-muted">{e.reason || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card-surface p-5">
          <h2 className="mb-3 text-[15px] font-bold text-ink">Execution history</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                  <th className="px-2.5 py-2">Run time</th>
                  <th className="px-2.5 py-2">Routed</th>
                  <th className="px-2.5 py-2">Alerts</th>
                  <th className="px-2.5 py-2">Processed</th>
                </tr>
              </thead>
              <tbody>
                {(data?.runs || []).length === 0 ? (
                  <tr><td colSpan={4} className="py-8 text-center text-muted">No automation checks run yet.</td></tr>
                ) : (
                  data.runs.map((r: any) => (
                    <tr key={r.id} className="border-b border-line/50">
                      <td className="px-2.5 py-2">{new Date(r.createdAt).toLocaleString('en-IN')}</td>
                      <td className="px-2.5 py-2">{r.routed}</td>
                      <td className="px-2.5 py-2">{r.alerts}</td>
                      <td className="px-2.5 py-2">{r.delivered}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {showSim && (
        <ModalShell
          title="Simulate website / channel event"
          onClose={() => setShowSim(false)}
          large
          footer={
            <>
              <button onClick={() => setShowSim(false)} className="btn-secondary">Cancel</button>
              <button type="submit" form="sim-form" className="btn-primary">Receive simulated event</button>
            </>
          }
        >
          <form id="sim-form" onSubmit={submitSim} className="space-y-3">
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
              Edit the JSON payload and submit. Repeating the same <code>eventId</code> demonstrates idempotent duplicate prevention.
            </div>
            <textarea
              rows={12}
              value={simPayload}
              onChange={(e) => setSimPayload(e.target.value)}
              className="input-field font-mono text-xs"
            />
          </form>
        </ModalShell>
      )}

      {digestText && (
        <ModalShell title="Management digest preview" onClose={() => setDigestText(null)}>
          <pre className="whitespace-pre-wrap rounded-xl bg-canvas p-4 font-mono text-xs text-ink">
            {digestText}
          </pre>
        </ModalShell>
      )}
    </div>
  );
}
