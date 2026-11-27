import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeftRight, Settings, Zap } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { KpiCard, PageHeader, StatusPill } from '../components/UiPrimitives';
import { AssignModal, LeadDetailModal } from '../components/LeadModals';

export function AssignmentQueuePage() {
  const { canAssign } = useAuth();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string[]>([]);
  const [showAssign, setShowAssign] = useState(false);
  const [detailCode, setDetailCode] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['assignment-queue'],
    queryFn: () => apiFetch<any>('/assignments/queue'),
  });

  async function runAutoRoute() {
    try {
      const res = await apiFetch<{ routed: number }>('/assignments/auto-route', { method: 'POST' });
      toast.success(
        res.routed
          ? `${res.routed} enquiry(s) auto-routed`
          : 'No pending enquiry matched an active routing rule'
      );
      qc.invalidateQueries({ queryKey: ['assignment-queue'] });
      qc.invalidateQueries({ queryKey: ['sidebar-badges'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  const unassigned = data?.unassigned || [];
  const forwarded = data?.recentlyForwarded || [];

  return (
    <div>
      <PageHeader
        title="Assignment queue"
        subtitle="Route enquiries by business unit, market and region. Maintain a traceable handoff."
        actions={
          canAssign && (
            <button onClick={runAutoRoute} className="btn-primary">
              <Zap className="h-3.5 w-3.5" /> Auto-route pending
            </button>
          )
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Waiting" value={data?.kpis?.waiting ?? 0} caption="Pending coordinator action" icon={<ArrowLeftRight className="h-4 w-4" />} />
        <KpiCard label="Forwarded" value={data?.kpis?.forwarded ?? 0} caption="Assigned to sales" />
        <KpiCard label="Rejected" value={data?.kpis?.rejected ?? 0} caption="Review reason in enquiry" />
        <KpiCard label="Routing rules" value={data?.kpis?.routingRules ?? 0} caption="Configured region / unit mappings" icon={<Settings className="h-4 w-4" />} />
      </div>

      <section className="card-surface mb-5 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h2 className="text-[15px] font-bold text-ink">Awaiting assignment ({unassigned.length})</h2>
          {canAssign && (
            <button
              disabled={selected.length === 0}
              onClick={() => setShowAssign(true)}
              className="btn-primary"
            >
              Assign selected ({selected.length})
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                {canAssign && <th className="pl-5 py-3 w-8"></th>}
                <th className="px-3 py-3">Lead ID</th>
                <th className="px-3 py-3">Received</th>
                <th className="px-3 py-3">Account</th>
                <th className="px-3 py-3">BU / Product</th>
                <th className="px-3 py-3">Market / Region</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={8} className="py-8 text-center text-muted">Loading queue...</td></tr>
              ) : unassigned.length === 0 ? (
                <tr><td colSpan={8} className="py-8 text-center text-muted">No enquiries awaiting assignment. Create a new enquiry or simulate a webhook to populate the queue.</td></tr>
              ) : (
                unassigned.map((l: any) => (
                  <tr key={l.leadCode} className="border-b border-line/60 hover:bg-[#fffafa]">
                    {canAssign && (
                      <td className="pl-5 py-3">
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
                          className="accent-brand-red"
                        />
                      </td>
                    )}
                    <td onClick={() => setDetailCode(l.leadCode)} className="px-3 py-3 font-semibold text-slate-500 hover:text-ink cursor-pointer transition">
                      {l.leadCode}
                    </td>
                    <td className="px-3 py-3">{l.receivedDate}</td>
                    <td className="px-3 py-3 font-semibold">{l.companyName}</td>
                    <td className="px-3 py-3">{l.businessUnit} · {l.product}</td>
                    <td className="px-3 py-3">{l.enquiryGroup} · {l.region}</td>
                    <td className="px-3 py-3"><StatusPill status={l.status} /></td>
                    <td className="px-3 py-3">
                      {canAssign && (
                        <button
                          onClick={() => {
                            setSelected([l.leadCode]);
                            setShowAssign(true);
                          }}
                          className="btn-secondary py-1 px-2.5"
                        >
                          Assign
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card-surface p-5">
        <h2 className="mb-3 text-[15px] font-bold text-ink">Recently forwarded</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-3 py-2.5">Enquiry</th>
                <th className="px-3 py-2.5">Product</th>
                <th className="px-3 py-2.5">Owner</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {forwarded.map((l: any) => (
                <tr key={l.leadCode} onClick={() => setDetailCode(l.leadCode)} className="cursor-pointer border-b border-line/60 hover:bg-[#fffafa]">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold">{l.companyName}</div>
                    <div className="text-[10px] text-muted">{l.leadCode} · {l.receivedDate}</div>
                  </td>
                  <td className="px-3 py-2.5">{l.productBucket}</td>
                  <td className="px-3 py-2.5">{l.ownerName}</td>
                  <td className="px-3 py-2.5"><StatusPill status={l.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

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
      {detailCode && <LeadDetailModal leadCode={detailCode} onClose={() => setDetailCode(null)} />}
    </div>
  );
}
