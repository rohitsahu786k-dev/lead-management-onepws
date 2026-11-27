import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Mail,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { KpiCard, PageHeader, StatusPill } from '../components/UiPrimitives';
import { ModalShell } from '../components/LeadModals';

export function NotificationsPage() {
  const { canEdit, canAdmin, hasPermission } = useAuth();
  const qc = useQueryClient();

  const [section, setSection] = useState<'outbox' | 'controls' | 'templates'>('outbox');
  const [tab, setTab] = useState<'All' | 'Queued' | 'Processed' | 'Failed'>('All');
  const [preview, setPreview] = useState<any | null>(null);
  const [showCompose, setShowCompose] = useState(false);
  const [composeForm, setComposeForm] = useState({
    leadId: '',
    to: '',
    cc: '',
    subject: '',
    body: '',
    sendNow: false,
  });
  const [testEmailTo, setTestEmailTo] = useState('marketing@onepws.com');
  const [testingSmtp, setTestingSmtp] = useState(false);

  const canSend = hasPermission('communications:send') || canEdit;

  const { data } = useQuery({
    queryKey: ['communications'],
    queryFn: () =>
      apiFetch<{
        liveEmailActive: boolean;
        smtpConfigured: boolean;
        smtpHost: string;
        smtpUser: string;
        emailControls: any;
        items: any[];
        counts: any;
      }>('/communications'),
  });

  const { data: leadsData } = useQuery({
    queryKey: ['leads-for-email'],
    queryFn: () => apiFetch<{ items: any[] }>('/leads?limit=150'),
  });

  const controls = data?.emailControls || {};
  const templates: any[] = controls.emailTemplates || [];

  const items = (data?.items || []).filter((e) => {
    if (tab === 'All') return true;
    if (tab === 'Queued') return ['queued', 'sandbox_captured'].includes(e.status);
    if (tab === 'Failed') return ['failed', 'bounced'].includes(e.status);
    return ['accepted', 'sent', 'delivered'].includes(e.status);
  });

  async function sendCompose(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ communication: any }>('/communications/compose', {
        method: 'POST',
        json: composeForm,
      });
      toast.success(
        res.communication?.status === 'accepted'
          ? 'Email transmitted via SMTP'
          : 'Message queued in outbox'
      );
      setShowCompose(false);
      setComposeForm({ leadId: '', to: '', cc: '', subject: '', body: '', sendNow: false });
      qc.invalidateQueries({ queryKey: ['communications'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function saveEmailControls(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await apiFetch('/admin/settings', {
        method: 'PATCH',
        json: {
          liveEmailEnabled: fd.get('liveEmailEnabled') === 'on',
          ack: fd.get('ack') === 'on',
          assign: fd.get('assign') === 'on',
          reminder: fd.get('reminder') === 'on',
          escalate: fd.get('escalate') === 'on',
          autoDeliver: fd.get('autoDeliver') === 'on',
          digest: fd.get('digest') === 'on',
          senderEmail: String(fd.get('senderEmail') || 'marketing@onepws.com'),
          emailSenderName: String(fd.get('emailSenderName') || 'ONEPWS Lead Intelligence'),
          emailCc: String(fd.get('emailCc') || ''),
          managerEmail: String(fd.get('managerEmail') || 'manager@onepws.com'),
        },
      });
      toast.success('Email control settings saved');
      qc.invalidateQueries({ queryKey: ['communications'] });
      qc.invalidateQueries({ queryKey: ['settings'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function saveTemplate(tpl: any, form: HTMLFormElement) {
    const fd = new FormData(form);
    const updated = templates.map((t) =>
      t.key === tpl.key
        ? {
            ...t,
            subject: String(fd.get('subject') || t.subject),
            body: String(fd.get('body') || t.body),
            enabled: fd.get('enabled') === 'on',
          }
        : t
    );
    try {
      await apiFetch('/admin/settings', {
        method: 'PATCH',
        json: { emailTemplates: updated },
      });
      toast.success(`Template "${tpl.name}" saved`);
      qc.invalidateQueries({ queryKey: ['communications'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function runSmtpTest(sendMail: boolean) {
    setTestingSmtp(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/communications/test-smtp', {
        method: 'POST',
        json: { testTo: sendMail ? testEmailTo : '' },
      });
      toast.success(res.message);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setTestingSmtp(false);
    }
  }

  function applyTemplateToCompose(tplKey: string) {
    const tpl = templates.find((t) => t.key === tplKey);
    if (!tpl) return;
    const lead = (leadsData?.items || []).find((x) => x.leadCode === composeForm.leadId);
    const replaceVars = (txt: string) =>
      txt
        .replace(/\{\{leadCode\}\}/g, lead?.leadCode || 'L-XXXX')
        .replace(/\{\{companyName\}\}/g, lead?.companyName || 'Customer')
        .replace(/\{\{contactName\}\}/g, lead?.contactName || 'Sir/Madam')
        .replace(/\{\{ownerName\}\}/g, lead?.ownerName || 'ONEPWS Team')
        .replace(/\{\{product\}\}/g, lead?.product || 'Control Room Solutions')
        .replace(/\{\{businessUnit\}\}/g, lead?.businessUnit || 'ONEPWS')
        .replace(/\{\{source\}\}/g, lead?.source || 'SEO / Organic')
        .replace(/\{\{subject\}\}/g, lead?.subject || 'Your Enquiry')
        .replace(/\{\{phone\}\}/g, lead?.phone || '')
        .replace(/\{\{email\}\}/g, lead?.email || '');

    setComposeForm((prev) => ({
      ...prev,
      subject: replaceVars(tpl.subject),
      body: replaceVars(tpl.body),
    }));
  }

  return (
    <div>
      <PageHeader
        title="Email control center"
        subtitle="Manage live SMTP delivery, automatic triggers, editable email templates, outbox processing, and manual communications."
        actions={
          canSend && (
            <button onClick={() => setShowCompose(true)} className="btn-primary">
              <Plus className="h-3.5 w-3.5" /> Compose email
            </button>
          )
        }
      />

      {/* Live / Sandbox Status Banner */}
      <div
        className={`mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
          data?.liveEmailActive
            ? 'border-[#b7e4c7] bg-[#edf9f1] text-[#157347]'
            : 'border-blue-200 bg-blue-50 text-blue-800'
        }`}
      >
        <div className="flex items-center gap-2">
          {data?.liveEmailActive ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <ShieldAlert className="h-4 w-4 shrink-0" />
          )}
          <span>
            {data?.liveEmailActive ? (
              <>
                <strong>Live SMTP transmission active</strong> ({data.smtpHost} · {data.smtpUser}).
                Processed outbox emails will be sent externally.
              </>
            ) : (
              <>
                <strong>Sandbox mode active:</strong> Emails are captured safely in the outbox.
                Enable <strong>Live SMTP Sending</strong> in the <strong>SMTP & Controls</strong> tab when ready to send real emails.
              </>
            )}
          </span>
        </div>
        {canAdmin && (
          <button
            onClick={() => setSection('controls')}
            className="rounded-lg bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-ink border border-line hover:bg-white"
          >
            <Settings2 className="inline h-3 w-3 mr-1" /> Configure SMTP
          </button>
        )}
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Total messages" value={data?.counts?.total ?? 0} caption="Communication history" icon={<Mail className="h-4 w-4" />} />
        <KpiCard label="Queued / sandbox" value={data?.counts?.queued ?? 0} caption="Captured or pending dispatch" />
        <KpiCard label="Accepted / delivered" value={data?.counts?.processed ?? 0} caption="Provider confirmed" />
        <KpiCard label="Failed / bounced" value={data?.counts?.failed ?? 0} caption="Retryable from outbox" />
      </div>

      {/* Main Section Tabs */}
      <div className="mb-5 flex gap-1.5 border-b border-line pb-2">
        {[
          { id: 'outbox', label: `Outbox & History (${data?.counts?.total ?? 0})` },
          { id: 'controls', label: 'SMTP & Automation Controls' },
          { id: 'templates', label: `Email Templates (${templates.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSection(t.id as any)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              section === t.id
                ? 'bg-[#18181b] text-white shadow-sm'
                : 'text-muted hover:bg-slate-100 hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OUTBOX */}
      {section === 'outbox' && (
        <section className="card-surface p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              {(['All', 'Queued', 'Processed', 'Failed'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    tab === t ? 'bg-brand-soft text-brand-red border border-brand-red/30' : 'text-muted hover:bg-gray-100'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            {canSend && (
              <button
                onClick={async () => {
                  const res = await apiFetch<{ processed: number }>('/communications/process-outbox', { method: 'POST' });
                  toast.success(`${res.processed} message(s) processed`);
                  qc.invalidateQueries({ queryKey: ['communications'] });
                }}
                className="btn-primary"
              >
                <Send className="h-3.5 w-3.5" /> Process all pending
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-[#f7f9fc] text-[11px] text-muted">
                  <th className="px-3 py-2.5">Event / subject</th>
                  <th className="px-3 py-2.5">Recipient</th>
                  <th className="px-3 py-2.5">Lead</th>
                  <th className="px-3 py-2.5">Created</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-muted">
                      No emails in this filter yet.
                    </td>
                  </tr>
                ) : (
                  items.map((m) => (
                    <tr key={m.id} className="border-b border-line/60">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold">{m.type}</div>
                        <div className="text-[10px] text-muted truncate max-w-[300px]">{m.subject}</div>
                      </td>
                      <td className="px-3 py-2.5">{m.to}</td>
                      <td className="px-3 py-2.5 font-semibold text-slate-500">{m.leadCode || '—'}</td>
                      <td className="px-3 py-2.5">{new Date(m.createdAt).toLocaleString('en-IN')}</td>
                      <td className="px-3 py-2.5"><StatusPill status={m.status} /></td>
                      <td className="px-3 py-2.5 text-right space-x-1.5">
                        <button onClick={() => setPreview(m)} className="btn-secondary py-1 px-2">
                          Preview
                        </button>
                        {canSend && !['accepted', 'sent', 'delivered'].includes(m.status) && (
                          <button
                            onClick={async () => {
                              await apiFetch(`/communications/${m.id}/process`, { method: 'POST' });
                              toast.success('Dispatched message');
                              qc.invalidateQueries({ queryKey: ['communications'] });
                            }}
                            className="btn-primary py-1 px-2"
                            title="Send / retry now"
                          >
                            <RefreshCw className="h-3 w-3" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: SMTP & EMAIL CONTROLS */}
      {section === 'controls' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="card-surface p-5">
            <h2 className="text-[15px] font-bold text-ink">Delivery mode & automation rules</h2>
            <p className="mb-4 text-[11px] text-muted">
              Control whether emails transmit live via Google Workspace SMTP and which automated triggers fire.
            </p>
            <form onSubmit={saveEmailControls} key={JSON.stringify(controls.liveEmailEnabled)}>
              {[
                ['liveEmailEnabled', 'Enable Live SMTP Email Transmission', 'Send real emails externally via configured SMTP relay (OFF = safe sandbox capture)'],
                ['ack', 'Auto Customer Acknowledgement', 'Queue acknowledgement email when a new enquiry is captured'],
                ['assign', 'Auto Sales Assignment Alert', 'Notify sales owner when a lead is assigned or reassigned'],
                ['reminder', 'Follow-up Due Reminders', 'Send reminder when a scheduled follow-up task becomes due'],
                ['escalate', 'SLA Escalation Alerts', 'Alert manager when a lead exceeds SLA without assignment or contact'],
                ['autoDeliver', 'Auto-Deliver Outbox on Automation Cycle', 'Automatically dispatch queued outbox messages during each worker sweep'],
                ['digest', 'Daily Management Digest Email', 'Send daily executive summary to manager email'],
              ].map(([k, title, desc]) => (
                <label key={k} className="flex items-center justify-between gap-4 border-b border-line py-3">
                  <div>
                    <div className="text-xs font-bold text-ink">{title}</div>
                    <div className="text-[11px] text-muted">{desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    name={k}
                    disabled={!canAdmin}
                    defaultChecked={Boolean(controls[k])}
                    className="h-4 w-4 accent-brand-red"
                  />
                </label>
              ))}

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Sender display name</label>
                  <input name="emailSenderName" disabled={!canAdmin} defaultValue={controls.emailSenderName || 'ONEPWS Lead Intelligence'} className="input-field" />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Sender email</label>
                  <input type="email" name="senderEmail" disabled={!canAdmin} defaultValue={controls.senderEmail || 'marketing@onepws.com'} className="input-field" />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Manager escalation email</label>
                  <input type="email" name="managerEmail" disabled={!canAdmin} defaultValue={controls.managerEmail || 'manager@onepws.com'} className="input-field" />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Global CC (comma-separated, optional)</label>
                  <input name="emailCc" disabled={!canAdmin} defaultValue={controls.emailCc || ''} placeholder="saleshead@onepws.com" className="input-field" />
                </div>
              </div>

              {canAdmin && (
                <button type="submit" className="btn-primary mt-4">
                  Save email controls
                </button>
              )}
            </form>
          </section>

          <section className="card-surface p-5 space-y-4">
            <div>
              <h2 className="text-[15px] font-bold text-ink">SMTP relay diagnostics & test</h2>
              <p className="text-[11px] text-muted">
                Verify your Google Workspace SMTP credentials (`marketing@onepws.com`) and send a test email.
              </p>
            </div>
            <div className="rounded-lg border border-line bg-[#fafafa] p-3.5 text-xs space-y-1.5">
              <div><span className="text-muted">SMTP Status:</span> <StatusPill status={data?.smtpConfigured ? 'Active' : 'Disabled'} /></div>
              <div><span className="text-muted">Host:</span> <strong>{data?.smtpHost || 'Not set'}</strong></div>
              <div><span className="text-muted">Authenticated User:</span> <strong>{data?.smtpUser || 'Not set'}</strong></div>
            </div>

            {canAdmin && (
              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  disabled={testingSmtp}
                  onClick={() => runSmtpTest(false)}
                  className="btn-secondary w-full justify-center"
                >
                  {testingSmtp ? 'Testing...' : 'Verify SMTP Handshake'}
                </button>
                <div className="border-t border-line pt-3 space-y-2">
                  <label className="block text-[11px] font-semibold text-muted">Send live test email to:</label>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={testEmailTo}
                      onChange={(e) => setTestEmailTo(e.target.value)}
                      className="input-field"
                      placeholder="marketing@onepws.com"
                    />
                    <button
                      type="button"
                      disabled={testingSmtp || !testEmailTo}
                      onClick={() => runSmtpTest(true)}
                      className="btn-primary shrink-0"
                    >
                      <Send className="h-3.5 w-3.5" /> Send test
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: EDITABLE EMAIL TEMPLATES */}
      {section === 'templates' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-white px-4 py-3 text-xs text-muted">
            <strong>Supported placeholders:</strong>{' '}
            <code>{'{{leadCode}}'}</code>, <code>{'{{companyName}}'}</code>, <code>{'{{contactName}}'}</code>,{' '}
            <code>{'{{ownerName}}'}</code>, <code>{'{{product}}'}</code>, <code>{'{{businessUnit}}'}</code>,{' '}
            <code>{'{{source}}'}</code>, <code>{'{{subject}}'}</code>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {templates.map((tpl) => (
              <form
                key={tpl.key}
                onSubmit={(e) => {
                  e.preventDefault();
                  saveTemplate(tpl, e.currentTarget);
                }}
                className="card-surface p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">{tpl.name}</h3>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                    <input
                      type="checkbox"
                      name="enabled"
                      disabled={!canAdmin}
                      defaultChecked={tpl.enabled}
                      className="accent-brand-red"
                    />
                    Active
                  </label>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Subject</label>
                  <input name="subject" disabled={!canAdmin} defaultValue={tpl.subject} className="input-field" />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Body</label>
                  <textarea name="body" rows={5} disabled={!canAdmin} defaultValue={tpl.body} className="input-field" />
                </div>
                {canAdmin && (
                  <button type="submit" className="btn-primary">
                    Save template
                  </button>
                )}
              </form>
            ))}
          </div>
        </div>
      )}

      {/* PREVIEW MODAL */}
      {preview && (
        <ModalShell title="Email preview" onClose={() => setPreview(null)}>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-muted block">To</span><strong>{preview.to}</strong></div>
              <div><span className="text-muted block">Status</span><StatusPill status={preview.status} /></div>
              {preview.cc && (
                <div className="col-span-2"><span className="text-muted block">CC</span><strong>{preview.cc}</strong></div>
              )}
            </div>
            <div><span className="text-muted block">Subject</span><strong>{preview.subject}</strong></div>
            <pre className="whitespace-pre-wrap rounded-xl bg-canvas p-4 font-sans text-xs text-ink">
              {preview.body}
            </pre>
            {preview.providerResponse && (
              <div className="text-[11px] text-muted">Provider note: {preview.providerResponse}</div>
            )}
          </div>
        </ModalShell>
      )}

      {/* COMPOSE MODAL */}
      {showCompose && (
        <ModalShell
          title="Compose email"
          onClose={() => setShowCompose(false)}
          footer={
            <>
              <button onClick={() => setShowCompose(false)} className="btn-secondary">Cancel</button>
              <button type="submit" form="compose-form" className="btn-primary">
                {composeForm.sendNow ? 'Send immediately' : 'Queue message'}
              </button>
            </>
          }
        >
          <form id="compose-form" onSubmit={sendCompose} className="space-y-3.5">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Link Lead (optional)</label>
                <select
                  value={composeForm.leadId}
                  onChange={(e) => {
                    const l = (leadsData?.items || []).find((x) => x.leadCode === e.target.value);
                    setComposeForm({
                      ...composeForm,
                      leadId: e.target.value,
                      to: l?.email || composeForm.to,
                      subject: l ? `Follow-up | ${l.subject}` : composeForm.subject,
                    });
                  }}
                  className="select-field w-full"
                >
                  <option value="">General email (no lead)</option>
                  {(leadsData?.items || []).map((l) => (
                    <option key={l.leadCode} value={l.leadCode}>{l.leadCode} · {l.companyName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  <Sparkles className="inline h-3 w-3 mr-1 text-brand-red" />
                  Apply Template
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => applyTemplateToCompose(e.target.value)}
                  className="select-field w-full"
                >
                  <option value="">Choose a template...</option>
                  {templates.map((t) => (
                    <option key={t.key} value={t.key}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">To *</label>
                <input
                  type="email"
                  required
                  value={composeForm.to}
                  onChange={(e) => setComposeForm({ ...composeForm, to: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">CC (optional)</label>
                <input
                  value={composeForm.cc}
                  onChange={(e) => setComposeForm({ ...composeForm, cc: e.target.value })}
                  placeholder="cc@onepws.com"
                  className="input-field"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Subject *</label>
              <input
                required
                value={composeForm.subject}
                onChange={(e) => setComposeForm({ ...composeForm, subject: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">Message *</label>
              <textarea
                rows={5}
                required
                value={composeForm.body}
                onChange={(e) => setComposeForm({ ...composeForm, body: e.target.value })}
                className="input-field"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={composeForm.sendNow}
                onChange={(e) => setComposeForm({ ...composeForm, sendNow: e.target.checked })}
                className="accent-brand-red"
              />
              Dispatch immediately after saving (transmits via SMTP if Live Email is enabled)
            </label>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
