import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RefreshCw, Upload, Download, CheckCircle2 } from 'lucide-react';
import { formatCompactINR, formatINR } from '@onepws/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { HorizontalBars, KpiCard, PageHeader, StatusPill } from '../components/UiPrimitives';

export function ReconciliationPage() {
  const { canAdmin } = useAuth();
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ['reconciliation'],
    queryFn: () => apiFetch<any>('/reconciliation'),
  });

  const snap = data?.snapshot;
  const rows = data?.rows || [];

  async function uploadCsv(file: File | undefined) {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<{ count: number }>('/reconciliation/import', { method: 'POST', body: fd });
      toast.success(`Imported ${res.count} Salesforce staging rows`);
      qc.invalidateQueries({ queryKey: ['reconciliation'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function loadSample() {
    try {
      await apiFetch('/reconciliation/sample', { method: 'POST' });
      toast.success('Sample Salesforce batch loaded (4 rows)');
      qc.invalidateQueries({ queryKey: ['reconciliation'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function applyMatched() {
    try {
      const res = await apiFetch<{ applied: number; skipped: number }>('/reconciliation/apply', {
        method: 'POST',
      });
      toast.success(`${res.applied} unique matches applied · ${res.skipped} skipped for manual review`);
      qc.invalidateQueries({ queryKey: ['reconciliation'] });
      qc.invalidateQueries({ queryKey: ['leads'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  return (
    <div>
      <PageHeader
        title="Salesforce / SAP reconciliation"
        subtitle="Import sales-stage updates, match enquiry numbers, review unmatched rows and protect historical data."
        actions={
          canAdmin && (
            <label className="btn-primary cursor-pointer">
              <Upload className="h-3.5 w-3.5" /> Import Salesforce CSV
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => {
                  uploadCsv(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          )
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Legacy Salesforce rows" value={snap?.totalRecords ?? 207} caption="Original SF_Dump snapshot" icon={<RefreshCw className="h-4 w-4" />} />
        <KpiCard label="Closed won (SF)" value={snap?.closedWon ?? 10} caption="Separate Salesforce records" />
        <KpiCard label="Closed lost (SF)" value={snap?.closedLost ?? 73} caption="Separate Salesforce records" />
        <KpiCard label="Final order value (SF)" value={formatCompactINR(snap?.finalOrderValueInr ?? 8645836.5)} caption="Original SF_Dump total" />
      </div>

      <div className="mb-5 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Source snapshot (SF_Dump)</h2>
          <p className="mb-4 text-[11px] text-muted">207 separate opportunity records · never auto-merged into marketing conversion</p>
          <HorizontalBars
            items={(snap?.stageBreakdown || []).map((x: any) => ({ name: x.stage, count: x.count }))}
          />
        </section>

        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Reconciliation controls</h2>
          <p className="mb-3 text-[11px] text-muted">SAP enquiry number is the canonical match key</p>
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800 mb-4">
            The original Salesforce dump includes {snap?.nonBlankSapNumbers ?? 176} nonblank SAP enquiry numbers. Repeated SAP IDs (such as 900097) are held for manual review and never double-counted in revenue.
          </div>
          <div className="flex gap-8 mb-4">
            <div>
              <div className="text-[11px] text-muted">Open (SF)</div>
              <strong className="text-xl">{snap?.open ?? 124}</strong>
            </div>
            <div>
              <div className="text-[11px] text-muted">Potential (SF)</div>
              <strong className="text-xl">{formatCompactINR(snap?.potentialValueInr ?? 1030908577.04)}</strong>
            </div>
          </div>
          {canAdmin && (
            <div className="flex flex-wrap gap-2">
              <a href="/api/v1/reconciliation/sample-csv" className="btn-secondary">
                <Download className="h-3.5 w-3.5" /> Download sample SF CSV
              </a>
              <button onClick={loadSample} className="btn-secondary">
                Load sample batch
              </button>
              <button onClick={applyMatched} className="btn-primary">
                <CheckCircle2 className="h-3.5 w-3.5" /> Apply matched rows
              </button>
            </div>
          )}
        </section>
      </div>

      <section className="card-surface p-5">
        <h2 className="mb-3 text-[15px] font-bold text-ink">Imported reconciliation staging ({rows.length} rows)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-3 py-2.5">SAP number</th>
                <th className="px-3 py-2.5">Stage</th>
                <th className="px-3 py-2.5">Close status</th>
                <th className="px-3 py-2.5">Potential</th>
                <th className="px-3 py-2.5">Final order</th>
                <th className="px-3 py-2.5">Marketing matches</th>
                <th className="px-3 py-2.5">Result</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={7} className="py-10 text-center text-muted">Import an SF_Dump CSV or click Load sample batch to preview reconciliation.</td></tr>
              ) : (
                rows.map((r: any) => (
                  <tr key={r.id} className="border-b border-line/60">
                    <td className="px-3 py-2.5 font-semibold">{r.sapEnquiryNo || '—'}</td>
                    <td className="px-3 py-2.5">{r.subStage}</td>
                    <td className="px-3 py-2.5">{r.closeStatus || '—'}</td>
                    <td className="px-3 py-2.5">{formatINR(r.potentialValue)}</td>
                    <td className="px-3 py-2.5">{formatINR(r.finalOrderValue)}</td>
                    <td className="px-3 py-2.5">{(r.matchedLeadCodes || []).join(', ') || '—'}</td>
                    <td className="px-3 py-2.5"><StatusPill status={r.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11px] text-muted">
          Only unique matching SAP numbers are automatically applied. Multiple / unmatched records are left untouched for manual review.
        </p>
      </section>
    </div>
  );
}
