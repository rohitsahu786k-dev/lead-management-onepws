import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { KpiCard, PageHeader, StatusPill } from '../components/UiPrimitives';
import { LeadDetailModal } from '../components/LeadModals';

export function DataQualityPage() {
  const navigate = useNavigate();
  const [detailCode, setDetailCode] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['data-quality'],
    queryFn: () => apiFetch<any>('/reports/data-quality'),
  });

  const kpis = data?.kpis;

  return (
    <div>
      <PageHeader
        title="Data quality & exceptions"
        subtitle="Review incomplete records, shared SAP IDs and sales updates. Anonymized legacy contacts are expected in demo mode."
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Contact details absent" value={kpis?.missingContact ?? 0} caption="Legacy contact data intentionally anonymized" />
        <KpiCard label="Territory missing" value={kpis?.missingTerritory ?? 0} caption="Requires validated mapping" />
        <KpiCard label="Shared SAP IDs" value={kpis?.sharedSapCount ?? 0} caption="Review before revenue attribution" />
        <KpiCard label="Stage not recorded" value={kpis?.openNoStage ?? 0} caption="Open assigned enquiries" />
      </div>

      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Shared SAP numbers</h2>
          <p className="mb-3 text-[11px] text-muted">Do not double count opportunity values across linked leads</p>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-3 py-2">SAP number</th>
                <th className="px-3 py-2">Marketing leads</th>
              </tr>
            </thead>
            <tbody>
              {(data?.sharedSap || []).length === 0 ? (
                <tr><td colSpan={2} className="py-6 text-center text-muted">No shared SAP IDs</td></tr>
              ) : (
                data.sharedSap.map((s: any) => (
                  <tr key={s.sapEnquiryNo} className="border-b border-line/60">
                    <td className="px-3 py-2.5 font-bold">{s.sapEnquiryNo}</td>
                    <td className="px-3 py-2.5 flex flex-wrap gap-1.5">
                      {s.leadCodes.map((code: string) => (
                        <button
                          key={code}
                          onClick={() => setDetailCode(code)}
                          className="btn-secondary py-1 px-2 text-[11px]"
                        >
                          {code}
                        </button>
                      ))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>

        <section className="card-surface p-5">
          <h2 className="text-[15px] font-bold text-ink">Territory review</h2>
          <p className="mb-3 text-[11px] text-muted">First 25 records with unspecified region</p>
          <div className="max-h-[300px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                  <th className="px-2.5 py-2">Enquiry</th>
                  <th className="px-2.5 py-2">Product</th>
                  <th className="px-2.5 py-2">Owner</th>
                </tr>
              </thead>
              <tbody>
                {(data?.territoryReview || []).map((l: any) => (
                  <tr key={l.leadCode} onClick={() => setDetailCode(l.leadCode)} className="cursor-pointer border-b border-line/50 hover:bg-[#fffafa]">
                    <td className="px-2.5 py-2 font-semibold">{l.companyName} <span className="text-muted">({l.leadCode})</span></td>
                    <td className="px-2.5 py-2">{l.productBucket}</td>
                    <td className="px-2.5 py-2">{l.ownerName || 'Unassigned'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="card-surface p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-ink">Open enquiries without a stage update</h2>
          <button onClick={() => navigate('/enquiries')} className="btn-secondary">Open register</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-3 py-2">Enquiry</th>
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2">Owner</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {(data?.openWithoutStage || []).map((l: any) => (
                <tr key={l.leadCode} onClick={() => setDetailCode(l.leadCode)} className="cursor-pointer border-b border-line/50 hover:bg-[#fffafa]">
                  <td className="px-3 py-2 font-semibold">{l.companyName} <span className="text-muted">({l.leadCode})</span></td>
                  <td className="px-3 py-2">{l.productBucket}</td>
                  <td className="px-3 py-2">{l.ownerName}</td>
                  <td className="px-3 py-2"><StatusPill status={l.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {detailCode && <LeadDetailModal leadCode={detailCode} onClose={() => setDetailCode(null)} />}
    </div>
  );
}
