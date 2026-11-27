import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Download, Printer, CalendarClock } from 'lucide-react';
import {
  CHART_COLORS,
  PRODUCT_BUCKETS,
  formatCompactINR,
  formatINR,
  formatMonthYear,
} from '@onepws/shared';
import { apiFetch, buildQueryString, getExportUrl } from '../lib/api';
import { HorizontalBars, KpiCard, PageHeader } from '../components/UiPrimitives';

function HeatmapTable({ rows }: { rows: { source: string; counts: Record<string, number>; total: number }[] }) {
  const max = Math.max(1, ...rows.flatMap((r) => PRODUCT_BUCKETS.map((b) => r.counts[b] || 0)));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
            <th className="px-2.5 py-2 text-left">Enquiry source</th>
            {PRODUCT_BUCKETS.map((b) => (
              <th key={b} className="px-2 py-2 text-center">{b}</th>
            ))}
            <th className="px-2.5 py-2 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.source} className="border-b border-line/50">
              <td className="px-2.5 py-2 font-medium">{r.source}</td>
              {PRODUCT_BUCKETS.map((b) => {
                const n = r.counts[b] || 0;
                const alpha = (n / max) * 0.24;
                return (
                  <td
                    key={b}
                    className={`px-2 py-2 text-center ${n ? 'font-bold text-ink' : 'text-muted'}`}
                    style={{ backgroundColor: n ? `rgba(37, 99, 235, ${alpha})` : undefined }}
                  >
                    {n || '–'}
                  </td>
                );
              })}
              <td className="px-2.5 py-2 text-right font-bold">{r.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ReportsPage() {
  const navigate = useNavigate();
  const [reportMonth, setReportMonth] = useState('');
  const [reportWeek, setReportWeek] = useState('');

  const { data } = useQuery({
    queryKey: ['analytics', reportMonth, reportWeek],
    queryFn: () =>
      apiFetch<any>(`/reports/analytics${buildQueryString({ reportMonth, reportWeek })}`),
  });

  const kpis = data?.kpis;
  const availableMonths: string[] = data?.availableMonths || [];
  const activeMonth = reportMonth || data?.monthlyMatrix?.month || availableMonths[availableMonths.length - 1] || '';
  const availableWeeks: string[] = data?.weeklyMatrix?.availableWeeks || [];

  return (
    <div>
      <PageHeader
        title="Reports & analytics"
        subtitle="100% live weekly, monthly, source, product, business unit, SLA and sales performance reports."
        actions={
          <>
            <button onClick={() => navigate('/reports/schedules')} className="btn-secondary">
              <CalendarClock className="h-3.5 w-3.5" /> Scheduled digests
            </button>
            <a href={getExportUrl('leads', 'csv')} className="btn-secondary">
              <Download className="h-3.5 w-3.5" /> Leads CSV
            </a>
            <a href={getExportUrl('leads', 'xlsx')} className="btn-primary">
              <Download className="h-3.5 w-3.5" /> Executive Excel (.xlsx)
            </a>
            <a href={getExportUrl('week', 'csv')} className="btn-secondary">
              Weekly CSV
            </a>
            <button onClick={() => window.print()} className="btn-secondary">
              <Printer className="h-3.5 w-3.5" /> Print / PDF
            </button>
          </>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Filtered enquiries" value={kpis?.filteredEnquiries ?? 0} caption="Role-scoped dataset" />
        <KpiCard label="Stage updated" value={kpis?.stageUpdated ?? 0} caption="Stage recorded, not necessarily won" />
        <KpiCard label="Won order value" value={formatCompactINR(kpis?.wonOrderValueInr ?? 0)} caption="Closed Won (deduped by SAP ID)" />
        <KpiCard
          label="Weighted forecast"
          value={formatCompactINR(kpis?.weightedForecastInr ?? 0)}
          caption="Configured stage weights · CPL unavailable"
        />
      </div>

      {/* Monthly Chart + Product Breakdown */}
      <div className="mb-5 grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Monthly product trend</h2>
          <p className="mb-4 text-[11px] text-muted">FY 2026–27 · April 2026 onwards</p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthlySeries || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eceff3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#747477' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#747477' }} axisLine={false} tickLine={false} />
                <Tooltip />
                {PRODUCT_BUCKETS.map((b, i) => (
                  <Bar key={b} dataKey={b} stackId="a" fill={CHART_COLORS[i]} maxBarSize={32} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Product breakdown</h2>
          <p className="mb-4 text-[11px] text-muted">All preserved original product labels</p>
          <HorizontalBars items={data?.productBreakdown || []} />
        </section>
      </div>

      {/* Monthly Table + BU & Group */}
      <div className="mb-5 grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <section className="card-surface p-5">
          <h2 className="mb-3 text-[15px] font-bold text-ink">Monthly product-wise leads</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                  <th className="px-2.5 py-2 text-left">Month</th>
                  {PRODUCT_BUCKETS.map((b) => <th key={b} className="px-2 py-2 text-center">{b}</th>)}
                  <th className="px-2.5 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {(data?.monthlySeries || []).map((row: any) => (
                  <tr key={row.key} className="border-b border-line/50">
                    <td className="px-2.5 py-2 font-medium">{row.fullLabel}</td>
                    {PRODUCT_BUCKETS.map((b) => <td key={b} className="px-2 py-2 text-center">{row[b] || '–'}</td>)}
                    <td className="px-2.5 py-2 text-right font-bold">{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card-surface p-5">
          <h2 className="mb-3 text-[15px] font-bold text-ink">Business unit & market group</h2>
          <table className="w-full text-xs mb-4">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-2.5 py-2 text-left">Unit</th>
                <th className="px-2 py-2 text-right">Domestic</th>
                <th className="px-2 py-2 text-right">Export</th>
                <th className="px-2.5 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {(data?.businessUnitMix || []).map((b: any) => (
                <tr key={b.businessUnit} className="border-b border-line/50">
                  <td className="px-2.5 py-2 font-semibold">{b.businessUnit}</td>
                  <td className="px-2 py-2 text-right">{b.domestic}</td>
                  <td className="px-2 py-2 text-right">{b.export}</td>
                  <td className="px-2.5 py-2 text-right font-bold">{b.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
            <strong>SLA Compliance:</strong> Tracked responses: {data?.sla?.trackedCount ?? 0} · Median:{' '}
            {data?.sla?.medianFirstResponseHours ?? 'N/A'}h · P90: {data?.sla?.p90FirstResponseHours ?? 'N/A'}h · Active breaches:{' '}
            {data?.sla?.activeBreaches ?? 0}
          </div>
        </section>
      </div>

      {/* Heatmaps */}
      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <section className="card-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-ink">Month-wise source × product</h2>
              <p className="text-[11px] text-muted">{activeMonth ? formatMonthYear(activeMonth) : 'All months'}</p>
            </div>
            <select value={activeMonth} onChange={(e) => setReportMonth(e.target.value)} className="select-field">
              {availableMonths.map((m) => <option key={m} value={m}>{formatMonthYear(m)}</option>)}
            </select>
          </div>
          <HeatmapTable rows={data?.monthlyMatrix?.rows || []} />
        </section>

        <section className="card-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-ink">Week-wise source × product</h2>
              <p className="text-[11px] text-muted">Week commencing {data?.weeklyMatrix?.week || '—'}</p>
            </div>
            <select
              value={reportWeek || data?.weeklyMatrix?.week || ''}
              onChange={(e) => setReportWeek(e.target.value)}
              className="select-field"
            >
              {availableWeeks.map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
          </div>
          <HeatmapTable rows={data?.weeklyMatrix?.rows || []} />
        </section>
      </div>

      {/* Owner Performance */}
      <section className="card-surface p-5">
        <h2 className="text-[15px] font-bold text-ink">Sales-user-wise enquiries & value</h2>
        <p className="mb-4 text-[11px] text-muted">
          Owner performance · raw potential vs unique-SAP deduped potential vs actual final order value
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-3 py-2.5">Sales owner</th>
                <th className="px-3 py-2.5">Assigned</th>
                <th className="px-3 py-2.5">Forwarded</th>
                <th className="px-3 py-2.5">Stage updated</th>
                <th className="px-3 py-2.5">Won</th>
                <th className="px-3 py-2.5">Lost</th>
                <th className="px-3 py-2.5">Deduped Potential</th>
                <th className="px-3 py-2.5">Final Order INR</th>
              </tr>
            </thead>
            <tbody>
              {(data?.ownerPerformance || []).map((o: any) => (
                <tr key={o.ownerName} className="border-b border-line/50">
                  <td className="px-3 py-2 font-semibold">{o.ownerName}</td>
                  <td className="px-3 py-2">{o.assigned}</td>
                  <td className="px-3 py-2">{o.forwarded}</td>
                  <td className="px-3 py-2">{o.stageUpdated}</td>
                  <td className="px-3 py-2">{o.won}</td>
                  <td className="px-3 py-2">{o.lost}</td>
                  <td className="px-3 py-2">{formatINR(o.dedupedPotentialInr)}</td>
                  <td className="px-3 py-2 font-semibold">{formatINR(o.finalOrderInr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
          {data?.sfSnapshot?.disclaimer}
        </div>
      </section>
    </div>
  );
}
