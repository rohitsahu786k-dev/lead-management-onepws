import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { refreshUser } = useAuth();
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem('onepws_remember_email') || 'admin@onepws.com';
    } catch {
      return 'admin@onepws.com';
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);

  const { data: authConfig } = useQuery({
    queryKey: ['auth-config'],
    queryFn: () =>
      apiFetch<{
        googleEnabled: boolean;
        localAuthEnabled: boolean;
        demoMode: boolean;
        demoAccounts: { name: string; email: string; role: string }[];
      }>('/auth/config'),
  });

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await apiFetch('/auth/login', {
        method: 'POST',
        json: { email, password, rememberMe },
      });
      try {
        if (rememberMe) localStorage.setItem('onepws_remember_email', email.trim());
        else localStorage.removeItem('onepws_remember_email');
      } catch {
        // ignore storage errors
      }
      toast.success('Signed in securely');
      await refreshUser();
    } catch (err: any) {
      toast.error(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md card-surface p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src="/onepws-logo.png"
            alt="ONEPWS"
            className="h-12 w-auto object-contain mb-3"
          />
          <div className="text-[10px] font-extrabold uppercase tracking-[1.6px] text-brand-red">
            LEAD INTELLIGENCE / CRM
          </div>
          <h1 className="mt-1.5 text-xl font-bold text-ink">Sign in to workspace</h1>
          <p className="mt-1 text-xs text-muted">
            Authenticated internal portal for ONEPWS, PWS Floor & WMSPL
          </p>
        </div>

        {authConfig?.googleEnabled && (
          <a
            href="/api/v1/auth/google"
            className="btn-secondary w-full py-2.5 mb-4 justify-center"
          >
            <ShieldCheck className="h-4 w-4 text-brand-red" />
            Sign in with Google Workspace SSO
          </a>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1 block text-xs font-semibold text-muted">
              Work email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field"
              placeholder="name@onepws.com"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="mb-1 block text-xs font-semibold text-muted">
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field !pr-10"
                placeholder="Enter password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink transition"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted select-none cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-line accent-[#18181b]"
            />
            <span>Remember me (stay signed in for 30 days)</span>
          </label>
          <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
            <Lock className="h-3.5 w-3.5" />
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        {authConfig?.demoMode && authConfig.demoAccounts.length > 0 && (
          <div className="mt-6 rounded-xl border border-line bg-canvas p-4">
            <div className="text-[11px] font-bold text-ink mb-2">
              Local Dev / Demo Accounts (click to fill)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {authConfig.demoAccounts.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('Onepws@Demo2026');
                  }}
                  className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-left text-[11px] hover:border-brand-red/40 transition"
                >
                  <div className="font-bold text-ink">{acc.role}</div>
                  <div className="truncate text-[10px] text-muted">{acc.email}</div>
                </button>
              ))}
            </div>
            <div className="mt-2 text-[10px] text-muted">
              Session secured with HttpOnly SameSite cookies + CSRF token. Demo accounts disabled in production.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
