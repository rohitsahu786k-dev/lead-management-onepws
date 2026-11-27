import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { toast } from 'sonner';
import { Download, Search } from 'lucide-react';
import { BUSINESS_UNITS, PIPELINE_LANES, formatCompactINR } from '@onepws/shared';
import { apiFetch, getExportUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { KpiCard, PageHeader } from '../components/UiPrimitives';
import { LeadDetailModal, LeadFormModal, ModalShell } from '../components/LeadModals';

const LANE_STAGE_MAP: Record<string, string> = {
  Assigned: 'New',
  'Contacted / qualified': 'Qualified',
  Proposal: "Proposal Submitted to all SI's",
  Negotiation: 'Negotiation',
};

const QUICK_MOVABLE_LANES = ['Assigned', 'Contacted / qualified', 'Proposal', 'Negotiation'] as const;

const DealCard = React.memo(function DealCard({
  lead,
  canDrag,
  onClick,
  onQuickMove,
}: {
  lead: any;
  canDrag: boolean;
  onClick: () => void;
  onQuickMove: (lead: any, targetLane: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: lead.leadCode,
    disabled: !canDrag,
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 30 }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`mb-2 rounded-lg border border-line bg-white p-2.5 shadow-sm transition hover:border-[#2563EB]/50 ${isDragging ? 'opacity-70 shadow-lg' : ''
        }`}
    >
      <div
        {...listeners}
        {...attributes}
        onClick={onClick}
        className="cursor-pointer"
      >
        <div className="flex items-center justify-between text-[10px] text-muted">
          <span>
            {lead.leadCode} · {lead.product}
          </span>
          <span className="font-semibold text-ink">{lead.businessUnit}</span>
        </div>
        <div className="mt-1 truncate text-xs font-bold text-ink" title={lead.companyName}>
          {lead.companyName}
        </div>
        <div className="mt-0.5 truncate text-[11px] text-muted">{lead.ownerName || 'Unassigned'}</div>
        <div className="mt-1 flex items-center justify-between text-[10.5px] text-muted">
          <span>{lead.receivedDate}</span>
          <span className="font-semibold text-ink">
            {lead.potentialValue ? formatCompactINR(lead.potentialValue) : '—'}
          </span>
        </div>
      </div>

      {canDrag && lead.forwardingStatus === 'Done' && lead.ownerName && (
        <div className="mt-2 border-t border-line/60 pt-1.5">
          <select
            aria-label={`Quick stage for ${lead.leadCode}`}
            value={lead.lane}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onQuickMove(lead, e.target.value)}
            className="w-full rounded border border-line bg-[#fafafa] px-1.5 py-1 text-[10.5px] font-medium text-ink focus:border-[#2563EB] focus:outline-none"
          >
            {QUICK_MOVABLE_LANES.map((l) => (
              <option key={l} value={l}>
                Move → {l}
              </option>
            ))}
            <option value="Closed Won">Mark Closed Won...</option>
            <option value="Closed Lost / rejected">Mark Closed Lost...</option>
          </select>
        </div>
      )}
    </div>
  );
});

function KanbanLane({
  lane,
  leads,
  visibleLimit,
  canDrag,
  onCardClick,
  onQuickMove,
  onLoadMore,
  onViewAll,
}: {
  lane: string;
  leads: any[];
  visibleLimit: number;
  canDrag: boolean;
  onCardClick: (code: string) => void;
  onQuickMove: (lead: any, targetLane: string) => void;
  onLoadMore: () => void;
  onViewAll: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: lane });
  const visible = leads.slice(0, visibleLimit);

  return (
    <div
      ref={setNodeRef}
      className={`min-h-[420px] rounded-xl p-2.5 transition ${isOver ? 'bg-[#eff6ff] ring-2 ring-[#2563EB]/40' : 'bg-[#eef2f6]'
        }`}
    >
      <div className="mb-2.5 flex items-center justify-between px-1 text-xs font-bold text-ink">
        <span className="truncate">{lane}</span>
        <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold text-ink shadow-sm">
          {leads.length}
        </span>
      </div>

      {visible.map((l) => (
        <DealCard
          key={l.leadCode}
          lead={l}
          canDrag={canDrag}
          onClick={() => onCardClick(l.leadCode)}
          onQuickMove={onQuickMove}
        />
      ))}

      {leads.length > visibleLimit && (
        <div className="mt-1.5 flex gap-1.5">
          <button onClick={onLoadMore} className="btn-secondary flex-1 py-1 text-[11px]">
            +15 more
          </button>
          <button onClick={onViewAll} className="btn-secondary py-1 px-2 text-[11px]">
            All ({leads.length})
          </button>
        </div>
      )}

      {leads.length === 0 && (
        <div className="py-10 text-center text-[11px] text-muted">No enquiries</div>
      )}
    </div>
  );
}

export function PipelinePage() {
  const { canEdit } = useAuth();
  const qc = useQueryClient();
  const [detailCode, setDetailCode] = useState<string | null>(null);
  const [editLead, setEditLead] = useState<any | null>(null);
  const [laneModal, setLaneModal] = useState<{ name: string; leads: any[] } | null>(null);
  const [laneLimits, setLaneLimits] = useState<Record<string, number>>({});
  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');

  // Require 6px pointer movement before drag activates so clicks/dropdowns never lag
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ config: { businessUnits?: string[] } }>('/admin/settings'),
  });
  const businessUnits =
    settingsData?.config?.businessUnits && settingsData.config.businessUnits.length > 0
      ? settingsData.config.businessUnits
      : [...BUSINESS_UNITS];

  const { data, isLoading } = useQuery({
    queryKey: ['pipeline-leads'],
    queryFn: () => apiFetch<{ items: any[]; total: number }>('/leads?limit=2000'),
    staleTime: 30_000,
  });

  const allLeads = data?.items || [];

  const owners = useMemo(
    () =>
      Array.from(new Set(allLeads.map((l) => l.ownerName).filter(Boolean))).sort(),
    [allLeads]
  );

  const leads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allLeads.filter((l) => {
      if (unitFilter && l.businessUnit !== unitFilter) return false;
      if (ownerFilter && l.ownerName !== ownerFilter) return false;
      if (
        q &&
        ![l.leadCode, l.companyName, l.contactName, l.product, l.ownerName].some((x) =>
          String(x || '').toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [allLeads, search, unitFilter, ownerFilter]);

  const leadsByLane = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const lane of PIPELINE_LANES) map[lane] = [];
    for (const l of leads) {
      const k = map[l.lane] ? l.lane : 'Assigned';
      map[k].push(l);
    }
    return map;
  }, [leads]);

  const openCount = leads.filter((l) => !l.closeStatus && l.forwardingStatus !== 'Rejected').length;
  const proposalCount = leadsByLane['Proposal']?.length || 0;
  const wonLeads = leads.filter((l) => l.closeStatus === 'Closed Won');
  const wonValue = wonLeads.reduce((s, l) => s + (l.finalOrderValue || 0), 0);
  const openPot = leads
    .filter((l) => !l.closeStatus)
    .reduce((s, l) => s + (l.potentialValue || 0), 0);

  async function moveLeadToLane(lead: any, targetLane: string) {
    if (!canEdit || !lead || lead.lane === targetLane) return;

    if (
      targetLane === 'Unassigned' ||
      targetLane === 'Closed Won' ||
      targetLane === 'Closed Lost / rejected'
    ) {
      setEditLead(lead);
      toast.info('Update assignment or close/loss details in the form.');
      return;
    }

    if (lead.forwardingStatus !== 'Done' || !lead.ownerName) {
      toast.error('Assign this enquiry before updating its stage.');
      return;
    }

    const nextStage = LANE_STAGE_MAP[targetLane];
    if (!nextStage) return;

    // 0ms Optimistic UI update — instant move, zero lag!
    const prev = qc.getQueryData<{ items: any[]; total: number }>(['pipeline-leads']);
    qc.setQueryData<{ items: any[]; total: number }>(['pipeline-leads'], (old) => {
      if (!old) return old;
      return {
        ...old,
        items: old.items.map((item) =>
          item.leadCode === lead.leadCode
            ? { ...item, leadStage: nextStage, lane: targetLane, version: (item.version || 1) + 1 }
            : item
        ),
      };
    });

    try {
      await apiFetch(`/leads/${lead.leadCode}`, {
        method: 'PATCH',
        json: { leadStage: nextStage, closeStatus: null, version: lead.version },
      });
      toast.success(`Moved ${lead.leadCode} → ${targetLane}`);
      qc.invalidateQueries({ queryKey: ['overview'] });
    } catch (err: any) {
      // Rollback on failure
      if (prev) qc.setQueryData(['pipeline-leads'], prev);
      toast.error(err.message || 'Stage update failed');
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;
    const leadCode = String(active.id);
    const targetLane = String(over.id);
    const lead = allLeads.find((l) => l.leadCode === leadCode);
    if (lead) {
      void moveLeadToLane(lead, targetLane);
    }
  }

  return (
    <div>
      <PageHeader
        title="Sales pipeline"
        subtitle="Instant drag-and-drop or quick-select stage updates across all live enquiries."
        actions={
          <div className="flex gap-2">
            <a href={getExportUrl('leads', 'csv')} className="btn-secondary">
              <Download className="h-3.5 w-3.5" /> CSV
            </a>
            <a href={getExportUrl('leads', 'xlsx')} className="btn-secondary">
              <Download className="h-3.5 w-3.5" /> Excel Report
            </a>
          </div>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Open enquiries" value={openCount} caption={`Across ${leads.length} matching leads`} />
        <KpiCard label="Proposal stage" value={proposalCount} caption="Budgetary / specification / proposal" />
        <KpiCard label="Won orders" value={wonLeads.length} caption={formatCompactINR(wonValue)} />
        <KpiCard label="Pipeline potential" value={formatCompactINR(openPot)} caption="Open register potential" />
      </div>

      {/* Fast Client-Side Filter Bar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter company, lead ID, owner..."
            className="input-field !pl-9"
          />
        </div>
        <select
          value={unitFilter}
          onChange={(e) => setUnitFilter(e.target.value)}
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
          value={ownerFilter}
          onChange={(e) => setOwnerFilter(e.target.value)}
          className="select-field"
        >
          <option value="">All sales owners</option>
          {owners.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        {(search || unitFilter || ownerFilter) && (
          <button
            onClick={() => {
              setSearch('');
              setUnitFilter('');
              setOwnerFilter('');
            }}
            className="btn-ghost text-xs"
          >
            Reset
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="card-surface p-10 text-center text-xs text-muted">Loading sales pipeline...</div>
      ) : (
        <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <div className="grid grid-cols-[repeat(7,minmax(82vw,1fr))] sm:grid-cols-[repeat(7,minmax(225px,1fr))] gap-3 overflow-x-auto snap-x snap-mandatory pb-4">
            {PIPELINE_LANES.map((lane) => {
              const arr = leadsByLane[lane] || [];
              const limit = laneLimits[lane] || 15;
              return (
                <KanbanLane
                  key={lane}
                  lane={lane}
                  leads={arr}
                  visibleLimit={limit}
                  canDrag={canEdit}
                  onCardClick={(code) => setDetailCode(code)}
                  onQuickMove={moveLeadToLane}
                  onLoadMore={() =>
                    setLaneLimits((prev) => ({ ...prev, [lane]: (prev[lane] || 15) + 15 }))
                  }
                  onViewAll={() => setLaneModal({ name: lane, leads: arr })}
                />
              );
            })}
          </div>
        </DndContext>
      )}

      {detailCode && (
        <LeadDetailModal
          leadCode={detailCode}
          onClose={() => setDetailCode(null)}
          onEdit={(l) => {
            setDetailCode(null);
            setEditLead(l);
          }}
        />
      )}
      {editLead && (
        <LeadFormModal
          lead={editLead}
          onClose={() => setEditLead(null)}
          onSaved={() => {
            setEditLead(null);
            qc.invalidateQueries({ queryKey: ['pipeline-leads'] });
            qc.invalidateQueries({ queryKey: ['overview'] });
          }}
        />
      )}
      {laneModal && (
        <ModalShell
          title={`${laneModal.name} · ${laneModal.leads.length} enquiries`}
          onClose={() => setLaneModal(null)}
          large
        >
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line text-muted">
                <th className="py-2">Lead</th>
                <th className="py-2">Unit / Product</th>
                <th className="py-2">Owner</th>
                <th className="py-2">Date</th>
              </tr>
            </thead>
            <tbody>
              {laneModal.leads.map((l) => (
                <tr
                  key={l.leadCode}
                  onClick={() => {
                    setLaneModal(null);
                    setDetailCode(l.leadCode);
                  }}
                  className="cursor-pointer border-b border-line/60 hover:bg-[#f8fafc]"
                >
                  <td className="py-2.5 font-semibold">
                    {l.companyName} <span className="text-muted">({l.leadCode})</span>
                  </td>
                  <td className="py-2.5">
                    {l.businessUnit} · {l.product}
                  </td>
                  <td className="py-2.5">{l.ownerName || 'Unassigned'}</td>
                  <td className="py-2.5">{l.receivedDate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ModalShell>
      )}
    </div>
  );
}
