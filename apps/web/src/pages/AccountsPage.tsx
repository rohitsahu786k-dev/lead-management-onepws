import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, buildQueryString } from '../lib/api';
import { KpiCard, PageHeader, StatusPill } from '../components/UiPrimitives';
import { LeadDetailModal, ModalShell } from '../components/LeadModals';

export function AccountsPage() {
  const [q, setQ] = useState('');
  const [selectedAccount, setSelectedAccount] = useState<any | null>(null);
  const [detailCode, setDetailCode] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['accounts', q],
    queryFn: () => apiFetch<any>(`/reports/accounts${buildQueryString({ q })}`),
  });

  const kpis = data?.kpis;
  const accounts = data?.accounts || [];

  return (
    <div>
      <PageHeader
        title="Accounts & contacts"
        subtitle="Group enquiries by normalized company name to surface repeat customers and cross-sell opportunities."
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Accounts" value={kpis?.totalAccounts ?? 0} caption="Normalized company grouping" />
        <KpiCard label="Repeat enquiry accounts" value={kpis?.repeatAccounts ?? 0} caption="Potential cross-selling" />
        <KpiCard label="Active accounts" value={kpis?.activeAccounts ?? 0} caption="With open enquiries" />
        <KpiCard label="Visible leads" value={kpis?.visibleLeads ?? 0} caption="Role-scoped" />
      </div>

      <section className="card-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-ink">
            Account directory ({data?.totalMatching ?? 0})
          </h2>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search account or contact..."
            className="input-field max-w-[260px]"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-3 py-2.5">Account</th>
                <th className="px-3 py-2.5">Enquiries</th>
                <th className="px-3 py-2.5">Products</th>
                <th className="px-3 py-2.5">Owners</th>
                <th className="px-3 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a: any) => (
                <tr key={a.companyName} className="border-b border-line/60 hover:bg-[#fffafa]">
                  <td className="px-3 py-2.5 font-semibold text-ink">{a.companyName}</td>
                  <td className="px-3 py-2.5">{a.enquiryCount}</td>
                  <td className="px-3 py-2.5">{a.products.join(', ')}</td>
                  <td className="px-3 py-2.5">{a.owners.join(', ')}</td>
                  <td className="px-3 py-2.5 text-right">
                    <button onClick={() => setSelectedAccount(a)} className="btn-secondary py-1 px-2.5">
                      View enquiries
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {selectedAccount && (
        <ModalShell
          title={`${selectedAccount.companyName} · ${selectedAccount.enquiryCount} enquiries`}
          onClose={() => setSelectedAccount(null)}
          large
        >
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line text-muted">
                <th className="py-2">Lead</th>
                <th className="py-2">Product</th>
                <th className="py-2">Owner</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {selectedAccount.leads.map((l: any) => (
                <tr
                  key={l.leadCode}
                  onClick={() => {
                    setSelectedAccount(null);
                    setDetailCode(l.leadCode);
                  }}
                  className="cursor-pointer border-b border-line/60 hover:bg-[#fffafa]"
                >
                  <td className="py-2.5 font-semibold">{l.leadCode} · {l.receivedDate}</td>
                  <td className="py-2.5">{l.product}</td>
                  <td className="py-2.5">{l.ownerName || 'Unassigned'}</td>
                  <td className="py-2.5"><StatusPill status={l.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </ModalShell>
      )}

      {detailCode && <LeadDetailModal leadCode={detailCode} onClose={() => setDetailCode(null)} />}
    </div>
  );
}
