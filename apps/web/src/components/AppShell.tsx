import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  LayoutGrid,
  FileText,
  ArrowLeftRight,
  Filter,
  CheckSquare,
  BarChart3,
  Mail,
  RefreshCw,
  Cpu,
  ShieldAlert,
  Building2,
  Users,
  Settings,
  History,
  Bell,
  Search,
  Menu,
  X,
  LogOut,
  Activity,
  CalendarClock,
  Image as ImageIcon,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  UserCheck,
  Undo2,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { ModalShell } from './LeadModals';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: string;
  permission?: string;
}

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'WORKSPACE',
    items: [
      { to: '/', label: 'Overview', icon: LayoutGrid },
      { to: '/enquiries', label: 'All enquiries', icon: FileText, permission: 'leads:read' },
      { to: '/assignment-queue', label: 'Assignment queue', icon: ArrowLeftRight, badgeKey: 'unassigned', permission: 'assignments:manage' },
      { to: '/pipeline', label: 'Sales pipeline', icon: Filter, permission: 'leads:read' },
      { to: '/follow-ups', label: 'Follow-ups', icon: CheckSquare, permission: 'leads:read' },
      { to: '/media-library', label: 'Media library', icon: ImageIcon, permission: 'media:view' },
    ],
  },
  {
    label: 'INTELLIGENCE',
    items: [
      { to: '/reports', label: 'Reports & analytics', icon: BarChart3, permission: 'reports:view' },
      { to: '/reports/schedules', label: 'Report schedules', icon: CalendarClock, permission: 'reports:view' },
      { to: '/notifications', label: 'Email & notifications', icon: Mail, badgeKey: 'emails', permission: 'communications:view' },
      { to: '/salesforce-sap', label: 'Salesforce / SAP', icon: RefreshCw, permission: 'reconciliation:view' },
      { to: '/automation', label: 'Automation center', icon: Cpu, permission: 'automation:manage' },
      { to: '/integrations/health', label: 'Integration health', icon: Activity, permission: 'automation:manage' },
      { to: '/data-quality', label: 'Data quality', icon: ShieldAlert, permission: 'leads:read' },
      { to: '/accounts', label: 'Accounts & contacts', icon: Building2, permission: 'leads:read' },
    ],
  },
  {
    label: 'ADMINISTRATION',
    items: [
      { to: '/team', label: 'Team, roles & access', icon: Users, permission: 'users:manage' },
      { to: '/settings', label: 'Settings & automation', icon: Settings, permission: 'settings:manage' },
      { to: '/activity-log', label: 'Activity log', icon: History, permission: 'audit:view' },
      { to: '/guide', label: 'Platform guide', icon: BookOpen },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, isRealAdmin, hasPermission, impersonateUser, stopImpersonate, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('onepws_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [searchInput, setSearchInput] = useState('');
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switcherSearch, setSwitcherSearch] = useState('');
  const switcherRef = useRef<HTMLDivElement | null>(null);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('onepws_sidebar_collapsed', String(next));
      } catch {
        // ignore storage error
      }
      return next;
    });
  };

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const { data: queueData } = useQuery({
    queryKey: ['sidebar-badges'],
    queryFn: () => apiFetch<{ kpis: { waiting: number } }>('/assignments/queue'),
    enabled: hasPermission('assignments:manage'),
    staleTime: 2 * 60_000,
  });

  const { data: notifData } = useQuery({
    queryKey: ['in-app-notifs'],
    queryFn: () => apiFetch<{ unreadCount: number }>('/communications/notifications'),
    staleTime: 2 * 60_000,
  });

  const { data: usersData } = useQuery({
    queryKey: ['users-switcher'],
    queryFn: () => apiFetch<{ users: any[] }>('/admin/users'),
    enabled: isRealAdmin && switcherOpen,
    staleTime: 5 * 60_000,
  });

  const { data: sessionsData, refetch: refetchSessions } = useQuery({
    queryKey: ['my-sessions'],
    queryFn: () => apiFetch<{ sessions: any[] }>('/auth/sessions'),
    enabled: securityModalOpen,
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const el = document.getElementById('global-search-input');
        el?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => !i.permission || hasPermission(i.permission)),
  })).filter((g) => g.items.length > 0);

  const currentNav = NAV_GROUPS.flatMap((g) => g.items).find((i) =>
    i.to === '/' ? location.pathname === '/' : location.pathname.startsWith(i.to)
  );

  const switchableUsers = (usersData?.users || []).filter((u) => {
    if (!u.active) return false;
    if (!switcherSearch.trim()) return true;
    const q = switcherSearch.toLowerCase();
    return (
      u.name.toLowerCase().includes(q) ||
      String(u.role || '').toLowerCase().includes(q) ||
      String(u.email || '').toLowerCase().includes(q)
    );
  });

  const initials = (user?.name || 'U')
    .split(' ')
    .map((x) => x[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  async function handleSwitchUser(target: any) {
    try {
      await impersonateUser(target.id);
      setSwitcherOpen(false);
      setSwitcherSearch('');
      toast.success(`Switched to ${target.name} (${target.role})`);
      navigate('/');
    } catch (err: any) {
      toast.error(err.message || 'Failed to switch account');
    }
  }

  async function handleStopImpersonate() {
    try {
      await stopImpersonate();
      toast.success('Returned to Admin account');
      navigate('/');
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function handleChangePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const currentPassword = String(fd.get('currentPassword') || '');
    const newPassword = String(fd.get('newPassword') || '');
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        json: { currentPassword, newPassword },
      });
      toast.success('Password updated. Other active sessions have been revoked.');
      form.reset();
      refetchSessions();
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  return (
    <div
      className={`min-h-screen w-full max-w-full overflow-x-clip grid grid-cols-[minmax(0,1fr)] bg-canvas transition-all duration-200 ${collapsed ? 'lg:grid-cols-[68px_minmax(0,1fr)]' : 'lg:grid-cols-[238px_minmax(0,1fr)]'
        }`}
    >
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Collapsible, Scrollbar-free Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-line bg-white py-3.5 transition-all duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 overflow-y-auto no-scrollbar ${collapsed ? 'w-[68px] px-2' : 'w-[238px] px-3'
          } ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Logo + Collapse Toggle */}
        <div className={`mb-2 border-b border-[#eee8e8] pb-3 ${collapsed ? 'px-0.5' : 'px-1.5'}`}>
          <div className="flex items-center justify-between gap-1">
            {collapsed ? (
              <img
                src="/favicon.png"
                alt="ONEPWS"
                className="mx-auto h-7 w-7 object-contain"
              />
            ) : (
              <img
                src="/onepws-logo.png"
                alt="ONEPWS"
                className="h-7 w-auto max-w-[155px] object-contain"
              />
            )}

            <button
              onClick={toggleCollapse}
              className="hidden lg:inline-flex rounded-md p-1.5 text-muted hover:bg-[#f4f4f5] hover:text-ink"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            <button
              className="lg:hidden p-1 text-muted hover:text-ink"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {!collapsed && (
            <div className="mt-2 text-[9px] font-bold tracking-[1.3px] text-[#787174]">
              LEAD INTELLIGENCE <span className="text-brand-red">/</span> CRM
            </div>
          )}
        </div>

        {/* Navigation Links (full height) */}
        <nav className="flex flex-1 flex-col justify-between py-1" aria-label="Primary navigation">
          {visibleGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              {!collapsed && (
                <div className="mb-1 px-2.5 text-[9px] font-bold tracking-[1.4px] text-[#898184]">
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const count =
                    item.badgeKey === 'unassigned' ? queueData?.kpis?.waiting ?? 0 : undefined;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/' || item.to === '/reports'}
                      title={collapsed ? item.label : undefined}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center rounded-lg py-2 text-[12.5px] font-medium transition ${collapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'
                        } ${isActive
                          ? 'bg-[#18181b] text-white shadow-sm'
                          : 'text-[#524e51] hover:bg-[#f4f4f5] hover:text-ink'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon className="h-4 w-4 shrink-0" />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                          {!collapsed && count !== undefined && (
                            <span
                              className={`ml-auto rounded px-1.5 py-0.5 text-[10px] font-semibold ${isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-[#f4f4f5] text-[#52525b]'
                                }`}
                            >
                              {count}
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 w-full max-w-full flex-col overflow-x-clip">
        {/* Impersonation Banner */}
        {user?.impersonatedBy && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#18181b] px-4 py-2 text-xs text-white lg:px-7">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-amber-400" />
              <span>
                Viewing workspace as <strong>{user.name}</strong> ({user.role} · {user.scope || 'all'} scope) — switched by Admin{' '}
                <strong>{user.impersonatedBy.name}</strong>
              </span>
            </div>
            <button
              onClick={handleStopImpersonate}
              className="inline-flex items-center gap-1.5 rounded-md bg-white px-2.5 py-1 text-[11px] font-bold text-[#18181b] hover:bg-gray-100"
            >
              <Undo2 className="h-3.5 w-3.5" /> Return to Admin
            </button>
          </div>
        )}

        <header className="sticky top-0 z-20 flex h-[64px] sm:h-[68px] w-full max-w-full items-center justify-between gap-2 border-b border-line bg-white px-3 sm:px-4 lg:px-7 shadow-[0_2px_10px_rgba(22,22,22,0.03)]">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden shrink-0 rounded-lg border border-line p-2 text-ink"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="truncate text-xs text-muted">
              <span className="hidden sm:inline">Workspace / </span>
              <strong className="font-semibold text-ink">{currentNav?.label || 'Overview'}</strong>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <div className="relative hidden md:block w-52 lg:w-60">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
              <input
                id="global-search-input"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    navigate(`/enquiries?q=${encodeURIComponent(searchInput.trim())}`);
                  }
                }}
                placeholder="Search lead, company... (Ctrl+K)"
                className="w-full rounded-lg border border-[#dce3ec] bg-[#f8f7f7] py-2 pl-9 pr-3 text-xs text-ink placeholder:text-muted focus:border-[#18181b] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Admin Account Switcher Dropdown */}
            {isRealAdmin && (
              <div className="relative" ref={switcherRef}>
                <button
                  onClick={() => setSwitcherOpen((o) => !o)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${user?.impersonatedBy
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-line bg-white text-ink hover:bg-[#f4f4f5]'
                    }`}
                  title="Switch into any user account (Admin)"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {user?.impersonatedBy ? `As: ${user.name}` : 'Switch account'}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-muted" />
                </button>

                {switcherOpen && (
                  <div className="fixed left-3 right-3 top-14 sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-72 rounded-xl border border-line bg-white shadow-xl z-50 overflow-hidden">
                    <div className="border-b border-line bg-[#fafafa] p-2.5">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-ink">Switch User Account</span>
                        {user?.impersonatedBy && (
                          <button
                            onClick={handleStopImpersonate}
                            className="text-[10px] font-bold text-blue-600 hover:underline"
                          >
                            Back to Admin
                          </button>
                        )}
                      </div>
                      <input
                        value={switcherSearch}
                        onChange={(e) => setSwitcherSearch(e.target.value)}
                        placeholder="Search user by name or role..."
                        className="input-field py-1.5"
                        autoFocus
                      />
                    </div>
                    <div className="max-h-64 overflow-y-auto divide-y divide-line/60">
                      {switchableUsers.map((u) => {
                        const isCurrent = u.id === user?.id;
                        return (
                          <button
                            key={u.id}
                            disabled={isCurrent}
                            onClick={() => handleSwitchUser(u)}
                            className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition ${isCurrent
                                ? 'bg-[#f4f4f5] text-muted cursor-default'
                                : 'hover:bg-[#f8fafc]'
                              }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-ink">
                                {u.name} {isCurrent && '(Current)'}
                              </div>
                              <div className="truncate text-[10px] text-muted">
                                {u.email || 'No email'} · {u.scope || 'all'} scope
                              </div>
                            </div>
                            <span className="shrink-0 rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[10px] font-semibold text-ink">
                              {u.role}
                            </span>
                          </button>
                        );
                      })}
                      {switchableUsers.length === 0 && (
                        <div className="p-4 text-center text-xs text-muted">No active users found</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              onClick={() => navigate('/notifications')}
              className="relative rounded-lg p-2 text-muted hover:bg-[#f4f4f5] hover:text-ink"
              title="Notifications"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {(notifData?.unreadCount ?? 0) > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-brand-red" />
              )}
            </button>

            <button
              onClick={() => setSecurityModalOpen(true)}
              className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-[#fafafa]"
              title="Account Security & Active Sessions"
            >
              <div className="hidden md:flex flex-col items-end text-right leading-tight">
                <span className="text-xs font-semibold text-ink">{user?.name}</span>
                <span className="text-[10px] font-semibold text-muted">{user?.role}</span>
              </div>
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#f3f4f6] text-xs font-extrabold text-ink">
                {initials}
              </div>
            </button>

            <button
              onClick={logout}
              className="rounded-lg border border-line p-2 text-muted hover:border-brand-red/30 hover:text-brand-red"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1640px] flex-1 px-3 py-4 sm:px-4 sm:py-6 lg:px-7 lg:py-7">
          {children}
        </main>
      </div>

      {/* Account Security Modal */}
      {securityModalOpen && (
        <ModalShell
          title="Account security & active sessions"
          onClose={() => setSecurityModalOpen(false)}
          footer={
            <button onClick={() => setSecurityModalOpen(false)} className="btn-secondary">
              Close
            </button>
          }
        >
          <div className="space-y-5">
            <div className="flex items-center justify-between rounded-lg border border-line bg-[#fafafa] p-3 text-xs">
              <div>
                <div className="font-bold text-ink">{user?.name}</div>
                <div className="text-muted">
                  {user?.email} · Role: <strong className="text-ink">{user?.role}</strong> · Scope:{' '}
                  <strong>{user?.scope || 'all'}</strong>
                </div>
              </div>
              <ShieldCheck className="h-5 w-5 text-[#157347]" />
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3 rounded-lg border border-line p-4">
              <div className="text-xs font-bold text-ink">Change password</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Current password</label>
                  <input name="currentPassword" type="password" required className="input-field" />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">New password</label>
                  <input
                    name="newPassword"
                    type="password"
                    required
                    minLength={8}
                    placeholder="8+ chars, upper/lower/digit"
                    className="input-field"
                  />
                </div>
              </div>
              <button type="submit" className="btn-primary">
                Update password
              </button>
            </form>

            <div className="rounded-lg border border-line p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="text-xs font-bold text-ink">Active sessions</div>
                <button
                  onClick={async () => {
                    await apiFetch('/auth/logout-all', { method: 'POST' });
                    toast.success('Signed out of all devices');
                    setSecurityModalOpen(false);
                    qc.clear();
                    window.location.reload();
                  }}
                  className="btn-danger py-1 px-2.5 text-[11px]"
                >
                  Sign out all devices
                </button>
              </div>
              <div className="space-y-2 text-xs">
                {(sessionsData?.sessions || []).map((s) => (
                  <div
                    key={s.sessionId}
                    className="flex items-center justify-between rounded-lg border border-line/70 bg-[#fafafa] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-ink">
                        {s.current ? 'Current device · ' : ''}
                        {s.userAgent?.slice(0, 60) || 'Browser session'}
                      </div>
                      <div className="text-[11px] text-muted">
                        IP: {s.ip || 'local'} · Created {new Date(s.createdAt).toLocaleString()}
                      </div>
                    </div>
                    {!s.current && (
                      <button
                        onClick={async () => {
                          await apiFetch(`/auth/sessions/${s.sessionId}`, { method: 'DELETE' });
                          toast.success('Session revoked');
                          refetchSessions();
                        }}
                        className="btn-secondary py-1 px-2 text-[11px]"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
