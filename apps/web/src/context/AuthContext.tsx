import React, { createContext, useContext } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Role } from '@onepws/shared';
import { apiFetch } from '../lib/api';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  scope?: 'all' | 'region' | 'own';
  permissions?: string[];
  region: string;
  businessUnits: string[];
  impersonatedBy?: { id: string; name: string; email: string } | null;
}

interface AuthContextValue {
  user: SessionUser | null;
  demoMode: boolean;
  isLoading: boolean;
  canEdit: boolean;
  canCreate: boolean;
  canAssign: boolean;
  canAdmin: boolean;
  isRealAdmin: boolean;
  hasPermission: (perm: string) => boolean;
  impersonateUser: (userId: string) => Promise<void>;
  stopImpersonate: () => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['auth-me'],
    queryFn: async () => {
      try {
        return await apiFetch<{ user: SessionUser; demoMode: boolean }>('/auth/me');
      } catch {
        return null;
      }
    },
    retry: false,
    staleTime: 60_000,
  });

  const user = data?.user ?? null;
  const role = user?.role;
  const perms = user?.permissions || [];

  const hasPermission = (perm: string) => {
    if (!user) return false;
    if (user.role === 'Admin') return true;
    return perms.includes(perm);
  };

  const value: AuthContextValue = {
    user,
    demoMode: data?.demoMode ?? true,
    isLoading,
    canEdit: Boolean(role && (role !== 'Management' || hasPermission('leads:edit_sales') || hasPermission('leads:edit_marketing'))),
    canCreate: Boolean(
      role && (['Admin', 'Marketing', 'Coordinator'].includes(role) || hasPermission('leads:create'))
    ),
    canAssign: Boolean(
      role && (['Admin', 'Coordinator'].includes(role) || hasPermission('assignments:manage'))
    ),
    canAdmin: role === 'Admin' || hasPermission('users:manage') || hasPermission('roles:manage'),
    isRealAdmin: role === 'Admin' || Boolean(user?.impersonatedBy),
    hasPermission,
    impersonateUser: async (userId: string) => {
      await apiFetch('/auth/impersonate', { method: 'POST', json: { userId } });
      qc.clear();
      await refetch();
    },
    stopImpersonate: async () => {
      await apiFetch('/auth/stop-impersonate', { method: 'POST' });
      qc.clear();
      await refetch();
    },
    logout: async () => {
      try {
        await apiFetch('/auth/logout', { method: 'POST' });
      } finally {
        qc.clear();
        await refetch();
      }
    },
    refreshUser: async () => {
      await refetch();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
