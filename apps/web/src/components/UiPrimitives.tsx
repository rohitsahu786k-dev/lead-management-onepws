import React from 'react';

export function StatusPill({ status }: { status?: string | null }) {
  const s = status || 'Not updated';
  let cls = 'bg-[#edf1f6] text-[#586b82]';
  if (['Closed Won', 'Done', 'Active', 'Accepted', 'Applied', 'Ready', 'delivered', 'Live', 'Connected'].includes(s)) {
    cls = 'bg-[#e5f7ef] text-[#147752]';
  } else if (['Rejected', 'Closed Lost', 'Inactive', 'Disabled', 'Overdue', 'bounced', 'failed', 'SignatureFailed'].includes(s)) {
    cls = 'bg-[#fce9eb] text-[#b03a4a]';
  } else if (['Unassigned', 'Pending', 'Due today', 'Multiple matches', 'Duplicate', 'sandbox_captured', 'Sandbox', 'queued'].includes(s)) {
    cls = 'bg-[#fff3df] text-[#a66b12]';
  } else if (['Assigned', 'New', 'Upcoming'].includes(s)) {
    cls = 'bg-[#eff6ff] text-[#1d4ed8]';
  } else if (['High', 'Urgent'].includes(s)) {
    cls = 'bg-[#fff7ed] text-[#c2410c]';
  } else if (s && s !== 'Not updated') {
    cls = 'bg-[#f1eafa] text-[#7753b7]';
  }
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold leading-snug whitespace-normal break-words ${cls}`}>
      {s}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  caption,
  icon,
  onClick,
}: {
  label: string;
  value: string | number;
  caption?: string;
  icon?: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => e.key === 'Enter' && onClick() : undefined}
      className={`card-surface relative p-5 min-h-[126px] transition ${
        onClick ? 'cursor-pointer hover:border-brand-red/40 hover:shadow-md' : ''
      }`}
    >
      {icon && (
        <div className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-lg bg-[#f3f4f6] text-[#374151]">
          {icon}
        </div>
      )}
      <div className="text-xs font-semibold text-muted pr-10">{label}</div>
      <div className="mt-2.5 mb-1 text-[30px] font-bold tracking-tight text-ink leading-none">
        {value}
      </div>
      {caption && <div className="text-[11px] text-muted mt-1.5 leading-snug">{caption}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-[1.6px] text-muted">
          ONE INTELLIGENCE / LEAD MANAGEMENT
        </div>
        <h1 className="text-[26px] font-bold tracking-tight text-ink leading-tight">{title}</h1>
        <p className="mt-1 text-[13px] text-muted">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  );
}

export function HorizontalBars({
  items,
  maxOverride,
  onItemClick,
}: {
  items: { name: string; count: number }[];
  maxOverride?: number;
  onItemClick?: (name: string) => void;
}) {
  const colors = ['#2563EB', '#0C9D91', '#E7A03E', '#8764D8', '#4E79A7', '#94A3B8'];
  const max = maxOverride || Math.max(1, ...items.map((x) => x.count));

  if (items.length === 0) {
    return <div className="py-8 text-center text-xs text-muted">No data in this view</div>;
  }

  return (
    <div className="space-y-3">
      {items.map((item, idx) => (
        <div
          key={item.name}
          onClick={onItemClick ? () => onItemClick(item.name) : undefined}
          className={onItemClick ? 'cursor-pointer group' : ''}
        >
          <div className="mb-1 flex items-center justify-between gap-2 text-xs">
            <span className="truncate text-ink group-hover:text-brand-red transition" title={item.name}>
              {item.name}
            </span>
            <strong className="font-bold text-ink">{item.count.toLocaleString('en-IN')}</strong>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#edf1f6]">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${Math.min(100, (item.count / max) * 100)}%`,
                backgroundColor: colors[idx % colors.length],
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
