import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LockOpen,
  LogOut,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  BUSINESS_UNITS,
  ENQUIRY_GROUPS,
  PERMISSION_GROUPS,
  REGIONS,
} from '@onepws/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { KpiCard, PageHeader, StatusPill } from '../components/UiPrimitives';
import { ModalShell } from '../components/LeadModals';

interface RoleDef {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  scope: 'all' | 'region' | 'own';
  permissions: string[];
  userCount: number;
}

function generateStrongPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const sym = '@#$!';
  const all = upper + lower + digits + sym;
  const pick = (s: string) => s[Math.floor(Math.random() * s.length)];
  const base = [pick(upper), pick(upper), pick(lower), pick(lower), pick(digits), pick(digits), pick(sym)];
  while (base.length < 12) base.push(pick(all));
  return base.sort(() => Math.random() - 0.5).join('');
}

export function TeamPage() {
  const { user: currentUser, isRealAdmin, hasPermission, impersonateUser } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const canManageUsers = hasPermission('users:manage');
  const canManageRoles = hasPermission('roles:manage');

  const [tab, setTab] = useState<'users' | 'roles' | 'routing'>('users');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  const [userModal, setUserModal] = useState<any | null>(null);
  const [accessPreviewUser, setAccessPreviewUser] = useState<any | null>(null);
  const [passwordModalUser, setPasswordModalUser] = useState<any | null>(null);
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [revealNote, setRevealNote] = useState('');
  const [showRevealed, setShowRevealed] = useState(true);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [loadingReveal, setLoadingReveal] = useState(false);

  const [roleModal, setRoleModal] = useState<Partial<RoleDef> | null>(null);
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [ruleModal, setRuleModal] = useState<any | null>(null);

  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => apiFetch<{ users: any[] }>('/admin/users'),
  });
  const { data: rolesData } = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiFetch<{ roles: RoleDef[] }>('/admin/roles'),
  });
  const { data: rulesData } = useQuery({
    queryKey: ['routing-rules'],
    queryFn: () => apiFetch<{ rules: any[] }>('/assignments/rules'),
  });
  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ config: { businessUnits?: string[] } }>('/admin/settings'),
  });

  const businessUnits =
    settingsData?.config?.businessUnits && settingsData.config.businessUnits.length > 0
      ? settingsData.config.businessUnits
      : [...BUSINESS_UNITS];

  const users = usersData?.users || [];
  const roles = rolesData?.roles || [];
  const rules = rulesData?.rules || [];

  const filteredUsers = users.filter((u) => {
    const matchText =
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      String(u.email || '').toLowerCase().includes(search.toLowerCase()) ||
      String(u.role || '').toLowerCase().includes(search.toLowerCase());
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    return matchText && matchRole;
  });

  const activeSales = users.filter((u) => u.active);

  function openRoleModal(role: Partial<RoleDef>) {
    setRoleModal(role);
    setSelectedPerms(role.permissions ? [...role.permissions] : ['leads:read', 'reports:view']);
  }

  function togglePerm(perm: string) {
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  }

  async function openPasswordVault(u: any) {
    setPasswordModalUser(u);
    setRevealedPassword(null);
    setRevealNote('');
    setNewPasswordInput('');
    setShowRevealed(true);
    if (currentUser?.role === 'Admin') {
      setLoadingReveal(true);
      try {
        const res = await apiFetch<{ password: string | null; note: string }>(
          `/admin/users/${u.id}/reveal-password`,
          { method: 'POST' }
        );
        setRevealedPassword(res.password);
        setRevealNote(res.note);
      } catch (err: any) {
        setRevealNote(err.message || 'Unable to reveal password');
      } finally {
        setLoadingReveal(false);
      }
    }
  }

  async function saveUser(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload: any = {
      name: String(fd.get('name')),
      email: String(fd.get('email') || ''),
      role: String(fd.get('role')),
      region: String(fd.get('region')),
      active: fd.get('active') === 'Active',
    };
    const pw = String(fd.get('password') || '');
    if (pw) payload.password = pw;

    try {
      if (userModal?.id) {
        await apiFetch(`/admin/users/${userModal.id}`, { method: 'PATCH', json: payload });
      } else {
        await apiFetch('/admin/users', { method: 'POST', json: payload });
      }
      toast.success('User account saved');
      setUserModal(null);
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['roles'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function submitResetPassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!newPasswordInput) return;
    try {
      await apiFetch(`/admin/users/${passwordModalUser.id}/reset-password`, {
        method: 'POST',
        json: { password: newPasswordInput },
      });
      toast.success(`Password updated for ${passwordModalUser.name}. Active sessions revoked.`);
      setRevealedPassword(newPasswordInput);
      setNewPasswordInput('');
      qc.invalidateQueries({ queryKey: ['users'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function forceLogoutUser(u: any) {
    try {
      const res = await apiFetch<{ revoked: number }>(`/admin/users/${u.id}/revoke-sessions`, {
        method: 'POST',
      });
      toast.success(`Force-logged out ${u.name} (${res.revoked} session(s) revoked)`);
      qc.invalidateQueries({ queryKey: ['users'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function unlockUser(u: any) {
    try {
      await apiFetch(`/admin/users/${u.id}/unlock`, { method: 'POST' });
      toast.success(`Unlocked ${u.name}`);
      qc.invalidateQueries({ queryKey: ['users'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function deleteUser(u: any) {
    if (!window.confirm(`Remove or deactivate "${u.name}"? Any active sessions will be revoked.`)) return;
    try {
      const res = await apiFetch<{ mode: string }>(`/admin/users/${u.id}`, { method: 'DELETE' });
      toast.success(
        res.mode === 'deactivated'
          ? `${u.name} deactivated (assigned leads preserved)`
          : `${u.name} deleted`
      );
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['roles'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function saveRole(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      name: String(fd.get('name')).trim(),
      description: String(fd.get('description') || '').trim(),
      scope: String(fd.get('scope') || 'own'),
      permissions: selectedPerms,
    };

    try {
      if (roleModal?.id) {
        await apiFetch(`/admin/roles/${roleModal.id}`, { method: 'PATCH', json: payload });
      } else {
        await apiFetch('/admin/roles', { method: 'POST', json: payload });
      }
      toast.success('Role & permissions saved');
      setRoleModal(null);
      qc.invalidateQueries({ queryKey: ['roles'] });
      qc.invalidateQueries({ queryKey: ['users'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function deleteRole(r: RoleDef) {
    if (!window.confirm(`Delete custom role "${r.name}"?`)) return;
    try {
      await apiFetch(`/admin/roles/${r.id}`, { method: 'DELETE' });
      toast.success(`Role "${r.name}" deleted`);
      qc.invalidateQueries({ queryKey: ['roles'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function saveRule(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      businessUnit: String(fd.get('businessUnit') || ''),
      enquiryGroup: String(fd.get('enquiryGroup') || ''),
      region: String(fd.get('region') || ''),
      ownerName: String(fd.get('ownerName')),
      active: fd.get('active') === 'Active',
    };
    try {
      if (ruleModal?.id) {
        await apiFetch(`/assignments/rules/${ruleModal.id}`, { method: 'PATCH', json: payload });
      } else {
        await apiFetch('/assignments/rules', { method: 'POST', json: payload });
      }
      toast.success('Routing rule saved');
      setRuleModal(null);
      qc.invalidateQueries({ queryKey: ['routing-rules'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  return (
    <div>
      <PageHeader
        title="Team, roles & access"
        subtitle="Manage users, view exact per-user permissions, inspect/reset passwords, switch accounts, and configure custom roles."
        actions={
          <div className="flex items-center gap-2">
            {canManageRoles && (
              <button
                onClick={() => openRoleModal({ scope: 'own', permissions: ['leads:read', 'leads:edit_sales'] })}
                className="btn-secondary"
              >
                <Shield className="h-3.5 w-3.5" /> Create custom role
              </button>
            )}
            {canManageUsers && (
              <button
                onClick={() => setUserModal({ role: 'Sales', region: 'Other / Unspecified', active: true })}
                className="btn-primary"
              >
                <Plus className="h-3.5 w-3.5" /> Add user
              </button>
            )}
          </div>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Team members"
          value={users.length}
          caption={`${users.filter((u) => u.active).length} active accounts`}
          icon={<Users className="h-4 w-4" />}
        />
        <KpiCard
          label="Configured roles"
          value={roles.length}
          caption={`${roles.filter((r) => !r.isSystem).length} custom roles`}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <KpiCard
          label="Active sessions"
          value={users.reduce((s, u) => s + (u.activeSessions || 0), 0)}
          caption="Live signed-in devices"
        />
        <KpiCard
          label="Active routing rules"
          value={rules.filter((r) => r.active).length}
          caption="Territory auto-assignment"
        />
      </div>

      {/* Tabs */}
      <div className="mb-5 flex gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap border-b border-line pb-2">
        {[
          { id: 'users', label: `Users & Access (${users.length})` },
          { id: 'roles', label: `Roles & Permissions (${roles.length})` },
          { id: 'routing', label: `Territory Routing Rules (${rules.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${tab === t.id
                ? 'bg-[#18181b] text-white shadow-sm'
                : 'text-muted hover:bg-[#f4f4f5] hover:text-ink'
              }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: USERS & ACCESS */}
      {tab === 'users' && (
        <section className="card-surface p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-bold text-ink">User directory, effective access & credentials</h2>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto shrink-0">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="select-field w-full sm:w-auto shrink-0"
              >
                <option value="all">All roles</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </select>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, role..."
                className="input-field w-full sm:!w-[230px] shrink-0"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                  <th className="px-3 py-2.5">User</th>
                  <th className="px-3 py-2.5">Role & Scope</th>
                  <th className="px-3 py-2.5">Effective Access</th>
                  <th className="px-3 py-2.5">Leads / Sessions</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="border-b border-line/60 hover:bg-[#fafafa]">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-ink">{u.name}</div>
                      <div className="text-[11px] text-muted">{u.email || 'No email configured'}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-[#f3f4f6] px-2 py-0.5 text-[11px] font-bold text-ink">
                          {u.role}
                        </span>
                        <span className="rounded bg-[#eff6ff] px-1.5 py-0.5 text-[10px] font-semibold text-[#1d4ed8]">
                          {u.scope === 'all' ? 'All leads' : u.scope === 'region' ? 'Region' : 'Own leads'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-muted">{u.region}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        onClick={() => setAccessPreviewUser(u)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink hover:bg-[#f4f4f5]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                        {(u.permissions || []).length} permissions · View
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-[11px] text-muted">
                      <div>
                        <strong className="text-ink">{u.assignedLeads}</strong> leads
                      </div>
                      <div>
                        <strong className="text-ink">{u.activeSessions || 0}</strong> active session(s)
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <StatusPill status={u.active ? 'Active' : 'Inactive'} />
                        {u.isLocked && <StatusPill status="Rejected" />}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {canManageUsers && (
                        <div className="inline-flex items-center gap-1">
                          {isRealAdmin && u.active && u.id !== currentUser?.id && (
                            <button
                              onClick={async () => {
                                await impersonateUser(u.id);
                                toast.success(`Switched to ${u.name} (${u.role})`);
                                navigate('/');
                              }}
                              className="btn-secondary py-1 px-2"
                              title={`Switch into ${u.name}'s account`}
                            >
                              <UserCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                            </button>
                          )}
                          <button
                            onClick={() => openPasswordVault(u)}
                            className="btn-secondary py-1 px-2"
                            title="View / Change password"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setUserModal(u)}
                            className="btn-secondary py-1 px-2"
                          >
                            Edit
                          </button>
                          {(u.activeSessions || 0) > 0 && (
                            <button
                              onClick={() => forceLogoutUser(u)}
                              className="btn-secondary py-1 px-2"
                              title="Force logout all active sessions"
                            >
                              <LogOut className="h-3.5 w-3.5 text-amber-600" />
                            </button>
                          )}
                          {u.isLocked && (
                            <button
                              onClick={() => unlockUser(u)}
                              className="btn-secondary py-1 px-2 text-[#157347]"
                              title="Unlock locked account"
                            >
                              <LockOpen className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => deleteUser(u)}
                            className="btn-danger py-1 px-2"
                            title="Deactivate or delete user"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: ROLES & PERMISSIONS */}
      {tab === 'roles' && (
        <section className="card-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-ink">Roles & granular permission matrix</h2>
              <p className="text-[11px] text-muted">
                Every role enforces server-side API permissions and data visibility scope (`all`, `region`, or `own` leads).
              </p>
            </div>
            {canManageRoles && (
              <button
                onClick={() => openRoleModal({ scope: 'own', permissions: ['leads:read', 'leads:edit_sales'] })}
                className="btn-primary"
              >
                <Plus className="h-3.5 w-3.5" /> New custom role
              </button>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {roles.map((r) => (
              <div key={r.id} className="rounded-xl border border-line bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-ink">{r.name}</h3>
                      <span className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                        {r.isSystem ? 'System' : 'Custom'}
                      </span>
                      <span className="rounded bg-[#eff6ff] px-1.5 py-0.5 text-[10px] font-semibold text-[#1d4ed8]">
                        Scope: {r.scope}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">{r.description || 'No description'}</p>
                  </div>
                  <div className="text-right text-[11px] font-semibold text-muted">
                    {r.userCount} user{r.userCount === 1 ? '' : 's'}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1">
                  {r.permissions.slice(0, 10).map((p) => (
                    <span
                      key={p}
                      className="rounded border border-line bg-[#fafafa] px-1.5 py-0.5 text-[10px] font-medium text-ink"
                    >
                      {p}
                    </span>
                  ))}
                  {r.permissions.length > 10 && (
                    <span className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                      +{r.permissions.length - 10} more
                    </span>
                  )}
                </div>

                {canManageRoles && r.name !== 'Admin' && (
                  <div className="mt-3 flex items-center justify-end gap-2 border-t border-line pt-3">
                    <button onClick={() => openRoleModal(r)} className="btn-secondary py-1 px-2.5">
                      Edit permissions
                    </button>
                    {!r.isSystem && (
                      <button
                        onClick={() => deleteRole(r)}
                        className="btn-danger py-1 px-2"
                        title="Delete custom role"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: TERRITORY ROUTING RULES */}
      {tab === 'routing' && (
        <section className="card-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-ink">Territory assignment rules</h2>
              <p className="text-[11px] text-muted">
                First matching active rule is used. No regions were guessed from the original sheet.
              </p>
            </div>
            {canManageUsers && (
              <button onClick={() => setRuleModal({ active: true })} className="btn-primary">
                <Plus className="h-3.5 w-3.5" /> New routing rule
              </button>
            )}
          </div>

          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                <th className="px-3 py-2.5">Business unit</th>
                <th className="px-3 py-2.5">Market group</th>
                <th className="px-3 py-2.5">Region</th>
                <th className="px-3 py-2.5">Sales owner</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {rules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-muted">
                    No territory rules yet. Add a rule to enable auto-assignment.
                  </td>
                </tr>
              ) : (
                rules.map((r) => (
                  <tr key={r.id} className="border-b border-line/60">
                    <td className="px-3 py-2.5">{r.businessUnit || 'Any'}</td>
                    <td className="px-3 py-2.5">{r.enquiryGroup || 'Any'}</td>
                    <td className="px-3 py-2.5">{r.region || 'Any'}</td>
                    <td className="px-3 py-2.5 font-semibold">{r.ownerName}</td>
                    <td className="px-3 py-2.5">
                      <StatusPill status={r.active ? 'Active' : 'Disabled'} />
                    </td>
                    <td className="px-3 py-2.5 text-right space-x-1.5">
                      {canManageUsers && (
                        <>
                          <button onClick={() => setRuleModal(r)} className="btn-secondary py-1 px-2">
                            Edit
                          </button>
                          <button
                            onClick={async () => {
                              await apiFetch(`/assignments/rules/${r.id}`, { method: 'DELETE' });
                              toast.success('Rule removed');
                              qc.invalidateQueries({ queryKey: ['routing-rules'] });
                            }}
                            className="btn-danger py-1 px-2"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* EFFECTIVE ACCESS PREVIEW MODAL */}
      {accessPreviewUser && (
        <ModalShell
          title={`Effective access — ${accessPreviewUser.name}`}
          onClose={() => setAccessPreviewUser(null)}
          footer={
            <>
              {isRealAdmin && accessPreviewUser.active && accessPreviewUser.id !== currentUser?.id && (
                <button
                  onClick={async () => {
                    await impersonateUser(accessPreviewUser.id);
                    toast.success(`Switched to ${accessPreviewUser.name}`);
                    setAccessPreviewUser(null);
                    navigate('/');
                  }}
                  className="btn-secondary"
                >
                  <UserCheck className="h-3.5 w-3.5" /> Switch to this user
                </button>
              )}
              <button
                onClick={() => {
                  const targetRole = roles.find((r) => r.name === accessPreviewUser.role);
                  setAccessPreviewUser(null);
                  if (targetRole && targetRole.name !== 'Admin') openRoleModal(targetRole);
                  else setTab('roles');
                }}
                className="btn-primary"
              >
                Edit role permissions
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-[#fafafa] p-3 text-xs">
              <div>
                <div className="font-bold text-ink">{accessPreviewUser.name}</div>
                <div className="text-muted">{accessPreviewUser.email || 'No email'}</div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#18181b] px-2 py-0.5 text-[11px] font-bold text-white">
                  {accessPreviewUser.role}
                </span>
                <span className="rounded bg-[#eff6ff] px-2 py-0.5 text-[11px] font-semibold text-[#1d4ed8]">
                  Scope: {accessPreviewUser.scope}
                </span>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 max-h-[380px] overflow-y-auto">
              {PERMISSION_GROUPS.map((grp) => (
                <div key={grp.group} className="rounded-lg border border-line bg-white p-3">
                  <div className="mb-2 text-[11px] font-bold text-ink">{grp.group}</div>
                  <div className="space-y-1.5">
                    {grp.permissions.map((p) => {
                      const granted =
                        accessPreviewUser.role === 'Admin' ||
                        (accessPreviewUser.permissions || []).includes(p.key);
                      return (
                        <div key={p.key} className="flex items-center gap-2 text-[11px]">
                          {granted ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-[#157347]" />
                          ) : (
                            <X className="h-3.5 w-3.5 shrink-0 text-gray-300" />
                          )}
                          <span className={granted ? 'text-ink font-medium' : 'text-muted line-through'}>
                            {p.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </ModalShell>
      )}

      {/* ADMIN PASSWORD VAULT & CHANGE PASSWORD MODAL */}
      {passwordModalUser && (
        <ModalShell
          title={`Credentials & password — ${passwordModalUser.name}`}
          onClose={() => setPasswordModalUser(null)}
          footer={
            <button onClick={() => setPasswordModalUser(null)} className="btn-secondary">
              Close
            </button>
          }
        >
          <div className="space-y-4">
            <div className="rounded-lg border border-line bg-[#fafafa] p-3.5 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-ink">Current Password (Admin Vault)</span>
                <span className="text-[10px] text-muted">AES-256-GCM · Audit logged</span>
              </div>

              {loadingReveal ? (
                <div className="text-muted">Decrypting credential...</div>
              ) : revealedPassword ? (
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-md border border-line bg-white px-3 py-2 font-mono text-xs text-ink">
                    {showRevealed ? revealedPassword : '••••••••••••'}
                  </code>
                  <button
                    type="button"
                    onClick={() => setShowRevealed((s) => !s)}
                    className="btn-secondary py-2 px-2.5"
                    title={showRevealed ? 'Hide' : 'Show'}
                  >
                    {showRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(revealedPassword);
                      toast.success('Password copied');
                    }}
                    className="btn-secondary py-2 px-2.5"
                    title="Copy password"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <div className="text-muted">{revealNote || 'No password stored in vault yet.'}</div>
              )}
              {revealNote && revealedPassword && (
                <div className="text-[10px] text-muted">{revealNote}</div>
              )}
            </div>

            <form onSubmit={submitResetPassword} className="space-y-3 rounded-lg border border-line p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-ink">Change / Reset Password</span>
                <button
                  type="button"
                  onClick={() => setNewPasswordInput(generateStrongPassword())}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:underline"
                >
                  <RefreshCw className="h-3 w-3" /> Generate strong password
                </button>
              </div>
              <input
                type="text"
                required
                minLength={8}
                value={newPasswordInput}
                onChange={(e) => setNewPasswordInput(e.target.value)}
                placeholder="Min 8 chars with Uppercase, lowercase, and a number"
                className="input-field font-mono"
              />
              <p className="text-[11px] text-muted">
                Updating the password immediately revokes all active sessions for {passwordModalUser.name} and unlocks the account if locked.
              </p>
              <button type="submit" className="btn-primary">
                Save new password
              </button>
            </form>
          </div>
        </ModalShell>
      )}

      {/* USER MODAL */}
      {userModal && (
        <ModalShell
          title={userModal.id ? 'Edit user account' : 'Create user account'}
          onClose={() => setUserModal(null)}
          footer={
            <>
              <button onClick={() => setUserModal(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" form="user-form" className="btn-primary">
                Save user
              </button>
            </>
          }
        >
          <form id="user-form" onSubmit={saveUser} className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Full Name *</label>
              <input name="name" required defaultValue={userModal.name || ''} className="input-field" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Work Email *</label>
              <input
                name="email"
                type="email"
                required={!userModal.id}
                defaultValue={userModal.email || ''}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Role *</label>
              <select name="role" defaultValue={userModal.role || 'Sales'} className="select-field w-full">
                {roles.map((r) => (
                  <option key={r.id} value={r.name}>
                    {r.name} ({r.scope} scope · {r.permissions.length} perms)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Region</label>
              <select
                name="region"
                defaultValue={userModal.region || 'Other / Unspecified'}
                className="select-field w-full"
              >
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Account status</label>
              <select
                name="active"
                defaultValue={userModal.active ? 'Active' : 'Inactive'}
                className="select-field w-full"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive (revokes all sessions)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                {userModal.id ? 'New password (optional)' : 'Initial password *'}
              </label>
              <input
                name="password"
                type="text"
                required={!userModal.id}
                minLength={8}
                placeholder="Min 8 chars, upper/lower/number"
                className="input-field"
              />
            </div>
          </form>
        </ModalShell>
      )}

      {/* ROLE & PERMISSIONS MODAL */}
      {roleModal && (
        <ModalShell
          title={roleModal.id ? `Edit role — ${roleModal.name}` : 'Create custom role'}
          onClose={() => setRoleModal(null)}
          footer={
            <>
              <button onClick={() => setRoleModal(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" form="role-form" className="btn-primary">
                Save role
              </button>
            </>
          }
        >
          <form id="role-form" onSubmit={saveRole} className="space-y-4">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Role name *</label>
                <input
                  name="name"
                  required
                  readOnly={Boolean(roleModal.isSystem)}
                  defaultValue={roleModal.name || ''}
                  placeholder="e.g. ExportLead, InsideSales"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Data visibility scope *</label>
                <select name="scope" defaultValue={roleModal.scope || 'own'} className="select-field w-full">
                  <option value="all">All leads (company-wide)</option>
                  <option value="region">Region leads (assigned region only)</option>
                  <option value="own">Own leads only (strict owner isolation)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-muted">Description</label>
                <input
                  name="description"
                  defaultValue={roleModal.description || ''}
                  placeholder="Describe what this role can access and manage"
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-ink">
                  Granular permissions ({selectedPerms.length} selected)
                </span>
              </div>
              <div className="grid max-h-[300px] gap-3 overflow-y-auto rounded-lg border border-line bg-[#fafafa] p-3 sm:grid-cols-2">
                {PERMISSION_GROUPS.map((grp) => (
                  <div key={grp.group} className="rounded-lg border border-line bg-white p-2.5">
                    <div className="mb-1.5 text-[11px] font-bold text-ink">{grp.group}</div>
                    <div className="space-y-1">
                      {grp.permissions.map((perm) => (
                        <label key={perm.key} className="flex items-center gap-2 text-[11px] text-ink cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedPerms.includes(perm.key)}
                            onChange={() => togglePerm(perm.key)}
                            className="accent-[#18181b]"
                          />
                          <span>{perm.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </form>
        </ModalShell>
      )}

      {/* ROUTING RULE MODAL */}
      {ruleModal && (
        <ModalShell
          title="Territory routing rule"
          onClose={() => setRuleModal(null)}
          footer={
            <>
              <button onClick={() => setRuleModal(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" form="rule-form" className="btn-primary">
                Save rule
              </button>
            </>
          }
        >
          <form id="rule-form" onSubmit={saveRule} className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Business unit (blank = any)</label>
              <select name="businessUnit" defaultValue={ruleModal.businessUnit || ''} className="select-field w-full">
                <option value="">Any</option>
                {businessUnits.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Market group (blank = any)</label>
              <select name="enquiryGroup" defaultValue={ruleModal.enquiryGroup || ''} className="select-field w-full">
                <option value="">Any</option>
                {ENQUIRY_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Region (blank = any)</label>
              <select name="region" defaultValue={ruleModal.region || ''} className="select-field w-full">
                <option value="">Any</option>
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Assign to sales owner *</label>
              <select name="ownerName" required defaultValue={ruleModal.ownerName || ''} className="select-field w-full">
                <option value="">Select owner...</option>
                {activeSales.map((u) => (
                  <option key={u.id} value={u.name}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Status</label>
              <select name="active" defaultValue={ruleModal.active ? 'Active' : 'Disabled'} className="select-field w-full">
                <option value="Active">Active</option>
                <option value="Disabled">Disabled</option>
              </select>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
