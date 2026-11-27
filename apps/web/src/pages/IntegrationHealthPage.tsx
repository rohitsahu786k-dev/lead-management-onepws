import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Activity, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { KpiCard, PageHeader, StatusPill } from '../components/UiPrimitives';

export function IntegrationHealthPage() {
  const { canAdmin } = useAuth();
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ['integration-health'],
    queryFn: () => apiFetch<any>('/automation/integrations/health'),
    enabled: canAdmin,
  });

  if (!canAdmin) {
    return (
      <div>
        <PageHeader title="Integration health" subtitle="Administrator access required." />
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-800">
          Only administrators can view integration health and queue metrics.
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Integration health"
        subtitle="Feature flags, provider readiness, queue backlog, signature failures and secret rotation checklist."
        actions={
          <button
            onClick={() => qc.invalidateQueries({ queryKey: ['integration-health'] })}
            className="btn-secondary"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Queue backlog" value={data?.metrics?.queueBacklog ?? 0} caption="Pending outbox messages" icon={<Activity className="h-4 w-4" />} />
        <KpiCard label="Failed jobs" value={data?.metrics?.failedJobsCount ?? 0} caption="Eligible for manual retry" />
        <KpiCard label="Signature failures" value={data?.metrics?.signatureFailures ?? 0} caption="Blocked invalid / replayed webhooks" />
        <KpiCard
          label="Last automation sweep"
          value={
            data?.metrics?.lastAutomationRunAt
              ? new Date(data.metrics.lastAutomationRunAt).toLocaleTimeString('en-IN')
              : 'None'
          }
          caption="Worker / manual cycle"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
      </div>

      {/* Feature Flags */}
      <section className="card-surface p-5 mb-5">
        <h2 className="mb-3 text-[15px] font-bold text-ink">Active integration feature flags</h2>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
          {Object.entries(data?.flags || {}).map(([k, v]) => (
            <div key={k} className="rounded-lg border border-line p-3">
              <div className="text-[10px] font-mono text-muted">{k}</div>
              <div className="mt-1.5">
                <StatusPill status={String(v) === 'true' ? 'Live' : String(v)} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Providers */}
      <section className="card-surface p-5 mb-5">
        <h2 className="mb-3 text-[15px] font-bold text-ink">Provider adapters (zero raw secrets exposed)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-3 py-2.5">Provider</th>
                <th className="px-3 py-2.5">Endpoint / transport</th>
                <th className="px-3 py-2.5">Mode</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {(data?.providers || []).map((p: any) => (
                <tr key={p.name} className="border-b border-line/60">
                  <td className="px-3 py-2.5 font-semibold">{p.name}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-muted">{p.endpoint}</td>
                  <td className="px-3 py-2.5">{p.mode}</td>
                  <td className="px-3 py-2.5"><StatusPill status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Failed Jobs */}
      <section className="card-surface p-5">
        <h2 className="mb-3 text-[15px] font-bold text-ink">Failed delivery queue</h2>
        {(data?.failedJobs || []).length === 0 ? (
          <div className="py-8 text-center text-xs text-muted">No failed jobs in queue.</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Recipient</th>
                <th className="px-3 py-2">Attempts</th>
                <th className="px-3 py-2">Error</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {data.failedJobs.map((j: any) => (
                <tr key={j.id} className="border-b border-line/60">
                  <td className="px-3 py-2 font-semibold">{j.type}</td>
                  <td className="px-3 py-2">{j.to}</td>
                  <td className="px-3 py-2">{j.attempts}</td>
                  <td className="px-3 py-2 text-red-700">{j.error}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={async () => {
                        await apiFetch(`/communications/${j.id}/process`, { method: 'POST' });
                        toast.success('Retry triggered');
                        qc.invalidateQueries({ queryKey: ['integration-health'] });
                      }}
                      className="btn-secondary py-1 px-2"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
