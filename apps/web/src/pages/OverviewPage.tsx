import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  FileText,
  ArrowLeftRight,
  Filter,
  BarChart3,
  Download,
  Printer,
  Plus,
  Bookmark,
  Table as TableIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  BUSINESS_UNITS,
  CHART_COLORS,
  ENQUIRY_GROUPS,
  PRODUCT_BUCKETS,
  formatCompactINR,
  formatMonthYear,
} from '@onepws/shared';
import { apiFetch, buildQueryString, getExportUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { HorizontalBars, KpiCard, PageHeader, StatusPill } from '../components/UiPrimitives';
import { AssignModal, LeadDetailModal, LeadFormModal } from '../components/LeadModals';

export function OverviewPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { canCreate } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [period, setPeriod] = useState<'month' | 'week'>('month');
  const [chartMode, setChartMode] = useState<'chart' | 'table'>('chart');
  const [showCreate, setShowCreate] = useState(false);
  const [detailCode, setDetailCode] = useState<string | null>(null);
  const [editLead, setEditLead] = useState<any | null>(null);
  const [assignTarget, setAssignTarget] = useState<{ code: string; region: string } | null>(null);

  const filters = {
    company: searchParams.get('company') || '',
    product: searchParams.get('product') || '',
    source: searchParams.get('source') || '',
    group: searchParams.get('group') || '',
    month: searchParams.get('month') || '',
  };

  const setFilter = (k: string, v: string) => {
    const next = new URLSearchParams(searchParams);
    if (v) next.set(k, v);
    else next.delete(k);
    setSearchParams(next);
  };

  const resetFilters = () => setSearchParams(new URLSearchParams());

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

  const { data: savedViewsData } = useQuery({
    queryKey: ['saved-views'],
    queryFn: () => apiFetch<{ views: any[] }>('/reports/saved-views'),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['overview', filters, period],
    queryFn: () =>
      apiFetch<any>(`/reports/overview${buildQueryString({ ...filters, period })}`),
  });

  async function saveCurrentView() {
    const name = window.prompt('Name this saved view:');
    if (!name?.trim()) return;
    try {
      await apiFetch('/reports/saved-views', {
        method: 'POST',
        json: { name: name.trim(), page: 'overview', filters, isShared: false },
      });
      toast.success('Saved view created');
      qc.invalidateQueries({ queryKey: ['saved-views'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  const kpis = data?.kpis;
  const buData = (data?.businessUnitMix || []).map((b: any, i: number) => ({
    name: b.businessUnit,
    value: b.total,
    color: CHART_COLORS[i % CHART_COLORS.length],
  }));

  return (
    <div>
      <PageHeader
        title="Lead intelligence overview"
        subtitle="A unified view of marketing enquiries, sales ownership and conversion performance."
        actions={
          <>
            <a
              href={getExportUrl('leads', 'csv', filters)}
              className="btn-secondary"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </a>
            <a
              href={getExportUrl('leads', 'xlsx', filters)}
              className="btn-secondary"
            >
              <Download className="h-3.5 w-3.5" /> XLSX
            </a>
            <button onClick={() => window.print()} className="btn-secondary">
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            {canCreate && (
              <button onClick={() => setShowCreate(true)} className="btn-primary">
                <Plus className="h-3.5 w-3.5" /> New enquiry
              </button>
            )}
          </>
        }
      />

      {/* Workspace Summary Strip (clean neutral surface) */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-white px-5 py-3.5">
        <div>
          <strong className="text-sm font-bold text-ink">
            One workspace · {businessUnits.length} business units
          </strong>
          <p className="mt-0.5 text-xs text-muted">
            FY 2026–27 · Live lead register · {businessUnits.join(' · ')}
          </p>
        </div>
        <button
          onClick={() => navigate('/enquiries')}
          className="btn-secondary"
        >
          View lead register →
        </button>
      </div>

      {/* Filter Bar + Saved Views */}
      <div className="mb-5 flex flex-wrap items-center gap-2 no-print">
        <select
          aria-label="Business unit"
          value={filters.company}
          onChange={(e) => setFilter('company', e.target.value)}
          className="select-field"
        >
          <option value="">All business units</option>
          {businessUnits.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>

        <select
          aria-label="Product"
          value={filters.product}
          onChange={(e) => setFilter('product', e.target.value)}
          className="select-field"
        >
          <option value="">All products</option>
          {(settingsData?.config?.products || []).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          aria-label="Source"
          value={filters.source}
          onChange={(e) => setFilter('source', e.target.value)}
          className="select-field"
        >
          <option value="">All sources</option>
          {(settingsData?.config?.sources || []).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          aria-label="Group"
          value={filters.group}
          onChange={(e) => setFilter('group', e.target.value)}
          className="select-field"
        >
          <option value="">All groups</option>
          {ENQUIRY_GROUPS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>

        <select
          aria-label="Month"
          value={filters.month}
          onChange={(e) => setFilter('month', e.target.value)}
          className="select-field"
        >
          <option value="">All months</option>
          {(data?.availableMonths || []).map((m: string) => (
            <option key={m} value={m}>
              {formatMonthYear(m)}
            </option>
          ))}
        </select>

        <button onClick={resetFilters} className="btn-ghost">
          Reset
        </button>

        <div className="ml-auto flex items-center gap-2">
          {(savedViewsData?.views || []).length > 0 && (
            <select
              aria-label="Saved views"
              defaultValue=""
              onChange={(e) => {
                const v = savedViewsData?.views.find((x) => x.id === e.target.value);
                if (v) {
                  const sp = new URLSearchParams();
                  Object.entries(v.filters || {}).forEach(([fk, fv]) => {
                    if (fv) sp.set(fk, String(fv));
                  });
                  setSearchParams(sp);
                }
              }}
              className="select-field"
            >
              <option value="">Saved views...</option>
              {savedViewsData?.views.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          )}
          <button onClick={saveCurrentView} className="btn-secondary">
            <Bookmark className="h-3.5 w-3.5" /> Save view
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total enquiries"
          value={isLoading ? '...' : (kpis?.total ?? 0).toLocaleString('en-IN')}
          caption={`${kpis?.latestMonthCount ?? kpis?.novemberCount ?? 0} received in ${kpis?.latestMonthLabel || 'latest month'}`}
          icon={<FileText className="h-4 w-4" />}
          onClick={() => navigate(`/enquiries${buildQueryString(filters)}`)}
        />
        <KpiCard
          label="Forwarded to sales"
          value={isLoading ? '...' : (kpis?.forwarded ?? 0).toLocaleString('en-IN')}
          caption={`${kpis?.forwardingRate ?? 0}% forwarding rate · ${kpis?.rejected ?? 0} rejected`}
          icon={<ArrowLeftRight className="h-4 w-4" />}
          onClick={() => navigate(`/enquiries${buildQueryString({ ...filters, status: 'Assigned' })}`)}
        />
        <KpiCard
          label="SAP / stage updated"
          value={isLoading ? '...' : (kpis?.stageUpdated ?? 0).toLocaleString('en-IN')}
          caption={`${kpis?.closedWon ?? 0} closed won in lead register`}
          icon={<Filter className="h-4 w-4" />}
          onClick={() => navigate('/pipeline')}
        />
        <KpiCard
          label="Recorded potential"
          value={isLoading ? '...' : formatCompactINR(kpis?.rawPotentialInr ?? 0)}
          caption={`Unique-SAP deduped: ${formatCompactINR(kpis?.dedupedPotentialInr ?? 0)}`}
          icon={<BarChart3 className="h-4 w-4" />}
          onClick={() => navigate('/reports')}
        />
      </div>

      {/* Charts Row */}
      <div className="mb-5 grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <section className="card-surface p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-bold text-ink">Enquiry trend</h2>
              <p className="text-[11px] text-muted">Product-wise lead volume · click a bar to drill down</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setChartMode(chartMode === 'chart' ? 'table' : 'chart')}
                className="btn-secondary py-1.5 px-2.5"
                title="Toggle chart / table"
              >
                <TableIcon className="h-3.5 w-3.5" />
                {chartMode === 'chart' ? 'Table' : 'Chart'}
              </button>
              <select
                aria-label="Trend period"
                value={period}
                onChange={(e) => setPeriod(e.target.value as 'month' | 'week')}
                className="select-field py-1.5"
              >
                <option value="month">Monthly</option>
                <option value="week">Weekly</option>
              </select>
            </div>
          </div>

          <div className="mb-3 flex flex-wrap gap-3 text-[11px] text-muted">
            {PRODUCT_BUCKETS.map((b, i) => (
              <span key={b} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: CHART_COLORS[i] }}
                />
                {b}
              </span>
            ))}
          </div>

          {chartMode === 'chart' ? (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data?.trendSeries || []}
                  onClick={(state: any) => {
                    const key = state?.activePayload?.[0]?.payload?.key;
                    if (key && period === 'month') {
                      setFilter('month', filters.month === key ? '' : key);
                    }
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#eceff3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#747477' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#747477' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      borderColor: '#e9e5e5',
                      fontSize: 12,
                    }}
                  />
                  {PRODUCT_BUCKETS.map((b, i) => (
                    <Bar key={b} dataKey={b} stackId="a" fill={CHART_COLORS[i]} maxBarSize={32} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[240px]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2">Period</th>
                    {PRODUCT_BUCKETS.map((b) => (
                      <th key={b} className="py-2 text-center">
                        {b}
                      </th>
                    ))}
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.trendSeries || []).map((row: any) => (
                    <tr key={row.key} className="border-b border-line/50">
                      <td className="py-1.5 font-medium">{row.fullLabel}</td>
                      {PRODUCT_BUCKETS.map((b) => (
                        <td key={b} className="py-1.5 text-center">
                          {row[b] || '–'}
                        </td>
                      ))}
                      <td className="py-1.5 text-right font-bold">{row.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card-surface p-5">
          <div className="mb-3">
            <h2 className="text-[15px] font-bold text-ink">Business unit mix</h2>
            <p className="text-[11px] text-muted">Share of total enquiries · click slice to filter</p>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="relative h-[180px] w-[180px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={buData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={56}
                    outerRadius={80}
                    paddingAngle={2}
                    onClick={(entry) =>
                      setFilter('company', filters.company === entry.name ? '' : entry.name)
                    }
                  >
                    {buData.map((entry: any) => (
                      <Cell key={entry.name} fill={entry.color} className="cursor-pointer" />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <strong className="text-2xl font-bold text-ink">{kpis?.total ?? 0}</strong>
                <span className="text-[11px] text-muted">Enquiries</span>
              </div>
            </div>
            <div className="flex-1 w-full space-y-3">
              {buData.map((b: any) => (
                <button
                  key={b.name}
                  onClick={() => setFilter('company', filters.company === b.name ? '' : b.name)}
                  className="flex w-full items-center justify-between text-xs hover:text-brand-red transition"
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: b.color }}
                    />
                    {b.name}
                  </span>
                  <strong className="font-bold text-ink">{b.value}</strong>
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Triple Cards Row */}
      <div className="mb-5 grid gap-4 md:grid-cols-3">
        <section className="card-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-ink">Acquisition channels</h2>
              <p className="text-[11px] text-muted">Top enquiry sources</p>
            </div>
            <button onClick={() => navigate('/reports')} className="btn-ghost">
              View all
            </button>
          </div>
          <HorizontalBars
            items={(data?.topSources || []).slice(0, 6)}
            onItemClick={(name) => setFilter('source', filters.source === name ? '' : name)}
          />
        </section>

        <section className="card-surface p-5">
          <div className="mb-4">
            <h2 className="text-[15px] font-bold text-ink">Market coverage</h2>
            <p className="text-[11px] text-muted">Domestic vs export</p>
          </div>
          <HorizontalBars
            items={[
              { name: 'Domestic', count: data?.marketCoverage?.domestic ?? 0 },
              { name: 'Export', count: data?.marketCoverage?.export ?? 0 },
            ]}
            onItemClick={(name) => setFilter('group', filters.group === name ? '' : name)}
          />
          <hr className="my-4 border-line" />
          <div className="flex gap-8">
            <div>
              <div className="text-[11px] text-muted">Domestic</div>
              <div className="text-xl font-bold text-ink">{data?.marketCoverage?.domestic ?? 0}</div>
            </div>
            <div>
              <div className="text-[11px] text-muted">Export</div>
              <div className="text-xl font-bold text-ink">{data?.marketCoverage?.export ?? 0}</div>
            </div>
          </div>
        </section>

        <section className="card-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-ink">Assignment health</h2>
              <p className="text-[11px] text-muted">Marketing → sales handoff</p>
            </div>
            <button onClick={() => navigate('/assignment-queue')} className="btn-ghost">
              Queue
            </button>
          </div>
          <HorizontalBars
            maxOverride={Math.max(1, kpis?.total || 1)}
            items={[
              { name: 'Forwarded', count: kpis?.forwarded ?? 0 },
              { name: 'Rejected', count: kpis?.rejected ?? 0 },
              { name: 'Awaiting assignment', count: kpis?.unassigned ?? 0 },
            ]}
          />
          <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800">
            {kpis?.unassigned
              ? `${kpis.unassigned} enquiry(s) awaiting assignment.`
              : 'No unassigned enquiries in this view.'}
          </div>
        </section>
      </div>

      {/* Recent Enquiries + Sales Ownership */}
      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <section className="card-surface min-w-0 overflow-hidden p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-ink">Recent enquiries</h2>
              <p className="text-[11px] text-muted">Latest records from all business units</p>
            </div>
            <button onClick={() => navigate('/enquiries')} className="btn-ghost">
              View all
            </button>
          </div>

          {/* Mobile cards (< sm) */}
          <div className="divide-y divide-line/60 sm:hidden">
            {(data?.recentLeads || []).map((l: any) => (
              <div
                key={l.leadCode}
                onClick={() => setDetailCode(l.leadCode)}
                className="py-2.5 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink break-words">{l.companyName}</div>
                    <div className="text-[10px] text-muted">
                      {l.leadCode} · {l.receivedDate} · {l.productBucket}
                    </div>
                  </div>
                  <StatusPill status={l.status} />
                </div>
                <div className="mt-1 text-[11px] text-muted">{l.ownerName || 'Unassigned'}</div>
              </div>
            ))}
          </div>

          {/* Desktop/Tablet table (>= sm) */}
          <div className="hidden sm:block overflow-x-auto">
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
                {(data?.recentLeads || []).map((l: any) => (
                  <tr
                    key={l.leadCode}
                    onClick={() => setDetailCode(l.leadCode)}
                    className="cursor-pointer border-b border-line/60 hover:bg-slate-50/80 transition"
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-ink">{l.companyName}</div>
                      <div className="text-[10px] text-muted">
                        {l.leadCode} · {l.receivedDate}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">{l.productBucket}</td>
                    <td className="px-3 py-2.5">{l.ownerName || 'Unassigned'}</td>
                    <td className="px-3 py-2.5">
                      <StatusPill status={l.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card-surface min-w-0 overflow-hidden p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-ink">Sales ownership</h2>
              <p className="text-[11px] text-muted">Top assigned sales users</p>
            </div>
            <button onClick={() => navigate('/team')} className="btn-ghost">
              Team
            </button>
          </div>
          <HorizontalBars
            items={data?.topOwners || []}
            onItemClick={(name) => navigate(`/enquiries?owner=${encodeURIComponent(name)}`)}
          />
        </section>
      </div>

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
          onAssign={(code, region) => {
            setDetailCode(null);
            setAssignTarget({ code, region });
          }}
        />
      )}
      {assignTarget && (
        <AssignModal
          leadIds={[assignTarget.code]}
          defaultRegion={assignTarget.region}
          onClose={() => setAssignTarget(null)}
          onAssigned={() => setAssignTarget(null)}
        />
      )}
    </div>
  );
}
