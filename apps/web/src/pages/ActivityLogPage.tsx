import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { apiFetch, buildQueryString } from '../lib/api';
import { PageHeader } from '../components/UiPrimitives';

export function ActivityLogPage() {
  const [q, setQ] = useState('');

  const { data } = useQuery({
    queryKey: ['audit-log', q],
    queryFn: () => apiFetch<{ items: any[] }>(`/admin/audit${buildQueryString({ q })}`),
  });

  const items = data?.items || [];

  return (
    <div>
      <PageHeader
        title="Activity log"
        subtitle="A chronological, redacted audit trail of edits, assignments, emails, logins and imported updates."
        actions={
          <a href="/api/v1/admin/audit/export" className="btn-secondary">
            <Download className="h-3.5 w-3.5" /> Export log CSV
          </a>
        }
      />

      <section className="card-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-ink">{items.length} recorded activities</h2>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search activity, actor, lead ID..."
            className="input-field max-w-[260px]"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-3 py-2.5">Date / time (IST)</th>
                <th className="px-3 py-2.5">Actor</th>
                <th className="px-3 py-2.5">Action</th>
                <th className="px-3 py-2.5">Lead</th>
                <th className="px-3 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={5} className="py-10 text-center text-muted">No recorded activity yet.</td></tr>
              ) : (
                items.map((a) => (
                  <tr key={a.id} className="border-b border-line/60">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {new Date(a.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </td>
                    <td className="px-3 py-2.5 font-semibold">
                      {a.actorName} <span className="text-[10px] text-muted">({a.actorRole})</span>
                    </td>
                    <td className="px-3 py-2.5">{a.action}</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-500">{a.leadCode || '—'}</td>
                    <td className="px-3 py-2.5 text-muted">{a.detail || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
