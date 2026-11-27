import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  Shield,
  Printer,
  ArrowRight,
  Lock,
  Layers,
  Upload,
  Filter,
  BarChart3,
  Mail,
  Image as ImageIcon,
  Users,
  CheckSquare,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PageHeader, StatusPill } from '../components/UiPrimitives';

interface RoleGuide {
  role: string;
  tagline: string;
  scope: string;
  summary: string;
  canDo: string[];
  restricted: string[];
  dailySteps: { title: string; detail: string; to?: string }[];
}

const ROLE_GUIDES: RoleGuide[] = [
  {
    role: 'Admin',
    tagline: 'Full platform governance, security, user/role access, and master configuration',
    scope: 'All business units & regions',
    summary:
      'Administrators oversee the entire ONEPWS Lead Intelligence workspace across ONEPWS, PWS Floor, WMSPL, and any custom business units. Admins manage users, custom roles, permissions, email/SMTP controls, and are the only role permitted to archive/delete enquiries.',
    canDo: [
      'Full Create, Read, Update, and Archive/Delete access on all enquiries',
      'Bulk upload enquiries via Excel (.xlsx) or CSV with dry-run validation',
      'Create users, assign/edit roles, inspect/reset passwords, and force-logout sessions',
      'Switch into any user account from the top header dropdown to audit or troubleshoot access',
      'Add/remove dynamic Business Units, Products, Lead Sources, and Territory Routing Rules',
      'Control SMTP settings, Sandbox vs Live email toggle, and edit email templates',
      'Upload, edit, and delete Cloudinary Media Library assets and export all executive reports',
    ],
    restricted: [
      'Every sensitive action (password reveal, impersonation, lead archive, role change) is recorded in the Activity Log for compliance',
    ],
    dailySteps: [
      { title: 'Review Overview & Assignment Health', detail: 'Check total enquiries, forwarding rate, SLA alerts, and business unit mix.', to: '/' },
      { title: 'Manage Team, Roles & Access', detail: 'Add new team members, preview effective permissions, or create custom roles.', to: '/team' },
      { title: 'Configure Units, Sources & SMTP', detail: 'Keep business units, products, and email delivery settings up to date.', to: '/settings' },
      { title: 'Audit Activity Log', detail: 'Review sign-ins, lead edits, archives, and impersonation history.', to: '/activity-log' },
    ],
  },
  {
    role: 'Marketing',
    tagline: 'Lead capture, bulk data import, source tracking, and campaign attribution',
    scope: 'All business units (marketing & intake visibility)',
    summary:
      'Marketing users capture incoming enquiries from SEO / Organic, Google Ads, WhatsApp, Email Marketing, and Partner forms, maintain clean source attribution, and monitor channel performance.',
    canDo: [
      'Create new enquiries with full customer, product, region, and campaign details',
      'Bulk upload Excel (.xlsx) or CSV sheets using the official 31-column template',
      'Edit marketing fields (source, campaign, subject, business unit, product, contact details)',
      'View Overview analytics, acquisition channels, and export CSV / 4-sheet Excel reports',
      'Upload and share brochures/catalogs in the Cloudinary Media Library',
    ],
    restricted: [
      'Cannot delete or archive enquiries (Lead deletion is strictly restricted to Admins)',
      'Cannot manage user accounts, roles, passwords, or system SMTP settings',
    ],
    dailySteps: [
      { title: 'Log New Enquiries', detail: 'Click "+ New enquiry" or use "Bulk upload" in All enquiries. Website & Direct PWS Email sources auto-normalize to SEO / Organic.', to: '/enquiries' },
      { title: 'Verify Channel Attribution', detail: 'Track SEO / Organic, WhatsApp, and Google Ads volume on Overview and Reports.', to: '/reports' },
      { title: 'Share Marketing Collaterals', detail: 'Upload updated brochures and product layouts to Media library and copy secure CDN URLs.', to: '/media-library' },
    ],
  },
  {
    role: 'Coordinator',
    tagline: 'Lead qualification, territory routing, and sales handoff management',
    scope: 'All business units (assignment & handoff control)',
    summary:
      'Coordinators bridge Marketing and Sales. They review incoming enquiries in the Assignment Queue, verify territory/unit fit, assign leads to the right Sales owner, and ensure fast first-response SLA compliance.',
    canDo: [
      'Create and update enquiries and manage the Assignment Queue',
      'Assign or reassign leads individually or in bulk to Sales owners',
      'Mark enquiries as Forwarded (Done) or Rejected with remarks',
      'Monitor unassigned backlog, follow-up due dates, and SLA breach alerts',
      'Export registers and view Sales Pipeline progress across owners',
    ],
    restricted: [
      'Cannot delete or archive enquiries (Admin-only)',
      'Cannot create/delete users, modify roles, or view user passwords',
    ],
    dailySteps: [
      { title: 'Clear the Assignment Queue', detail: 'Assign waiting leads to regional/unit Sales owners so no lead breaches the 24h assignment SLA.', to: '/assignment-queue' },
      { title: 'Track Follow-ups & SLA', detail: 'Review overdue tasks and coordinate reassignments if an owner is unavailable.', to: '/follow-ups' },
      { title: 'Monitor Pipeline Movement', detail: 'Check that forwarded leads are progressing from Assigned to Proposal & Closure.', to: '/pipeline' },
    ],
  },
  {
    role: 'Sales',
    tagline: 'Lead follow-up, pipeline stage updates, SAP/quotation tracking, and deal closure',
    scope: 'Own assigned enquiries (and region scope if configured)',
    summary:
      'Sales owners manage their assigned enquiries from first contact through budgetary/technical proposal, negotiation, and Closed Won / Closed Lost — keeping SAP IDs, potential values, and follow-up dates current.',
    canDo: [
      'View all enquiries assigned to them across All enquiries and Sales pipeline',
      'Update sales stage via drag-and-drop or the instant Quick-Stage dropdown on every pipeline card',
      'Update potential value, SAP enquiry/quote number, remarks, and next follow-up date',
      'Log calls, meetings, and complete follow-up tasks',
      'Access and copy brochure/BOQ links from the Media library',
    ],
    restricted: [
      'Cannot view or edit leads assigned to other sales owners outside their scope',
      'Cannot delete or archive enquiries (Admin-only)',
      'Cannot modify marketing attribution, users, or system settings',
    ],
    dailySteps: [
      { title: 'Work Your Sales Pipeline', detail: 'Move deals across Assigned → Contacted → Proposal → Negotiation → Closed Won using drag-and-drop or the quick dropdown.', to: '/pipeline' },
      { title: 'Complete Today’s Follow-ups', detail: 'Check due and overdue tasks in Follow-ups and log customer responses.', to: '/follow-ups' },
      { title: 'Update Potential & SAP Details', detail: 'Open any lead card to record estimated INR value, SAP reference, and close outcome.', to: '/enquiries' },
    ],
  },
  {
    role: 'Management',
    tagline: 'Executive dashboards, conversion intelligence, owner performance, and reports',
    scope: 'All business units (read-only executive visibility)',
    summary:
      'Management and leadership have real-time visibility into enquiry trends, business unit mix, marketing ROI, sales owner conversion rates, potential pipeline value, and Salesforce/SAP reconciliation.',
    canDo: [
      'View live Overview KPIs, monthly/weekly trends, and Business Unit Mix charts',
      'Drill down into Reports & analytics (source × product heatmap, owner conversion table)',
      'Download dynamic CSV exports, styled 4-sheet Executive Excel (.xlsx) workbooks, or Print/PDF reports',
      'Save custom filter views for recurring leadership reviews',
    ],
    restricted: [
      'Read-only access by default — cannot create, edit, assign, or delete leads',
      'Cannot alter system settings, user accounts, or security controls',
    ],
    dailySteps: [
      { title: 'Review Executive Overview', detail: 'Filter by business unit, product, source, or month to inspect real-time volume and potential.', to: '/' },
      { title: 'Inspect Owner & Channel Reports', detail: 'Open Reports & analytics to compare owner win rates and download the 4-sheet Excel report.', to: '/reports' },
      { title: 'Verify Salesforce / SAP Sync', detail: 'Check reconciliation metrics between the lead register and SF/SAP records.', to: '/salesforce-sap' },
    ],
  },
];

const MODULE_PLAYBOOKS = [
  {
    icon: Layers,
    title: '1. All Enquiries & Full Lead Register',
    points: [
      'View every enquiry with all 26+ original marketing, sales, and SAP fields preserved.',
      'Use instant filters (Search, Business Unit, Product, Source, Domestic/Export Group, Region, Sales Owner, Status, Dynamic Month, Date Range) and column sorting.',
      'On mobile devices, enquiries automatically switch to touch-friendly cards so nothing is cut off or hidden.',
      'Full CRUD: Create, View, and Edit are role-controlled; Delete (Archive) is strictly hidden and blocked for all lead-entry roles (Admin only).',
    ],
  },
  {
    icon: Upload,
    title: '2. Bulk Upload (Excel .xlsx & CSV)',
    points: [
      'Open All enquiries → click "Bulk upload".',
      'Download the official 31-column Excel (.xlsx) or CSV template directly from the modal.',
      'Drag and drop your filled file to run a safe Dry-Run Preview showing Total Rows, Valid New, Duplicates Skipped, and Row-Level Errors before saving.',
      'Sources like "Website - Contact our Expert" and "Direct PWS Email" are automatically normalized to "SEO / Organic". Bulk imports never trigger historical customer emails.',
    ],
  },
  {
    icon: Filter,
    title: '3. Fast Sales Pipeline (Kanban Board)',
    points: [
      'Displays all active leads across 7 stages: Unassigned, Assigned, Contacted / Qualified, Proposal, Negotiation, Closed Won, and Closed Lost / Rejected.',
      'Move any lead with 0ms lag using either Drag & Drop or the Quick-Stage dropdown right on the card (optimistic UI with automatic rollback on network errors).',
      'Use the inline search, business unit, and owner filters for instant client-side filtering; swipe lanes smoothly on mobile.',
    ],
  },
  {
    icon: CheckSquare,
    title: '4. Assignment Queue, Follow-ups & SLA',
    points: [
      'Unassigned enquiries appear in Assignment queue for single or bulk assignment to Sales owners.',
      'Territory Routing Rules (under Team, roles & access) can auto-route incoming leads by Business Unit, Group, and Region.',
      'Follow-ups tracks due today, overdue, and upcoming sales tasks with SLA monitoring.',
    ],
  },
  {
    icon: BarChart3,
    title: '5. Dynamic Reports & Executive Exports',
    points: [
      'All charts, month selectors, heatmaps, and KPIs are 100% live from MongoDB Atlas with zero hardcoded dates.',
      'Export filtered CSVs, styled 4-sheet Executive Excel (.xlsx) workbooks (Executive Summary, Leads Register, Monthly Trend, Owner Performance), or click Print / PDF for clean printable reports.',
    ],
  },
  {
    icon: ImageIcon,
    title: '6. Media Library (Cloudinary CDN)',
    points: [
      'Centralized cloud storage for product brochures, CAD/control room layouts, BOQ sheets, and site photos.',
      'Create custom folders dynamically while uploading, edit title/tags/linked lead code anytime, and copy secure HTTPS CDN links in one click.',
    ],
  },
  {
    icon: Mail,
    title: '7. Email & Notification Control Center',
    points: [
      'Admins can verify Google Workspace SMTP connectivity, send test emails, toggle Sandbox vs Live delivery, customize 5 system email templates, and send manual emails with CC.',
    ],
  },
  {
    icon: Users,
    title: '8. Security, Sessions & Account Access',
    points: [
      'Sign in securely with "Remember me" (30-day persistent HttpOnly cookie) and Show/Hide password toggle.',
      'Click your profile avatar in the top-right header anytime to change your password or inspect/revoke active sessions.',
      'Admins can preview exact effective permissions per user, reset passwords, force-logout users, and switch into any account from the header dropdown.',
    ],
  },
];

export function GuidePage() {
  const { user, hasPermission } = useAuth();
  const navigate = useNavigate();

  const matchingGuide =
    ROLE_GUIDES.find((g) => g.role.toLowerCase() === String(user?.role || '').toLowerCase()) ||
    ROLE_GUIDES[0];

  const [selectedRole, setSelectedRole] = useState<string>(matchingGuide.role);
  const activeGuide = ROLE_GUIDES.find((g) => g.role === selectedRole) || matchingGuide;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform guide & user manual"
        subtitle="Complete English handbook explaining what ONEPWS Lead Intelligence is and how each role uses the platform."
        actions={
          <button onClick={() => window.print()} className="btn-secondary no-print">
            <Printer className="h-3.5 w-3.5" /> Print / Save PDF
          </button>
        }
      />

      {/* Personalized Current User Access Summary */}
      <section className="card-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
              <Shield className="h-3.5 w-3.5 text-ink" /> Your Current Access Profile
            </div>
            <h2 className="text-base sm:text-lg font-bold text-ink">
              Welcome, {user?.name} — <span className="text-blue-600">{user?.role}</span>
            </h2>
            <p className="text-xs text-muted max-w-2xl">
              {matchingGuide.summary}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={`Role: ${user?.role || 'User'}`} />
            <StatusPill status={`Scope: ${user?.scope || 'own'}`} />
            <StatusPill status={hasPermission('leads:delete') ? 'Delete: Allowed' : 'Delete: Admin Only'} />
          </div>
        </div>

        {/* Personalized Quick Start Cards */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {matchingGuide.dailySteps.map((step, i) => (
            <div
              key={step.title}
              className="flex flex-col justify-between rounded-xl border border-line bg-[#fafafa] p-3.5"
            >
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                  Step {i + 1}
                </div>
                <div className="mt-0.5 text-xs font-bold text-ink">{step.title}</div>
                <p className="mt-1 text-[11px] text-muted leading-relaxed">{step.detail}</p>
              </div>
              {step.to && (
                <button
                  onClick={() => navigate(step.to!)}
                  className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline self-start no-print"
                >
                  Open section <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* What is ONEPWS Lead Intelligence */}
      <section className="card-surface p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-2">
          <BookOpen className="h-4 w-4 text-ink" />
          <h2 className="text-sm sm:text-[15px] font-bold text-ink">
            What is ONEPWS Lead Intelligence?
          </h2>
        </div>
        <p className="text-xs text-muted leading-relaxed">
          <strong>ONEPWS Lead Intelligence</strong> is the centralized, real-time Lead Management &amp; CRM platform
          built for <strong>ONEPWS</strong>, <strong>PWS Floor</strong>, <strong>WMSPL</strong>, and any additional
          business units configured by Administration. It replaces scattered spreadsheets with a single live database
          (MongoDB Atlas + Cloudinary CDN) that tracks every enquiry from initial marketing capture through sales
          assignment, follow-up, SAP/quotation tracking, and final deal closure — with strict role-based access control
          and full audit logging.
        </p>
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { step: '01', name: 'Capture', desc: 'Log enquiries manually or bulk upload Excel/CSV' },
            { step: '02', name: 'Normalize', desc: 'Auto-group SEO / Organic & deduplicate records' },
            { step: '03', name: 'Assign', desc: 'Route by territory/unit or assign via queue' },
            { step: '04', name: 'Convert', desc: 'Move through Pipeline stages & complete follow-ups' },
            { step: '05', name: 'Analyze', desc: 'Track live KPIs & export 4-sheet Executive Excel' },
          ].map((s) => (
            <div key={s.step} className="rounded-lg border border-line bg-[#f8fafc] p-3">
              <div className="text-[10px] font-extrabold text-blue-600">STAGE {s.step}</div>
              <div className="mt-0.5 text-xs font-bold text-ink">{s.name}</div>
              <div className="mt-0.5 text-[11px] text-muted">{s.desc}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Role-by-Role Access Guide */}
      <section className="card-surface p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-[15px] font-bold text-ink">
              Role-Based Access &amp; Responsibilities
            </h2>
            <p className="text-[11px] text-muted">
              Select any role below to inspect its exact permissions, restrictions, and daily workflow.
            </p>
          </div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap no-print">
            {ROLE_GUIDES.map((g) => (
              <button
                key={g.role}
                onClick={() => setSelectedRole(g.role)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  selectedRole === g.role
                    ? 'bg-[#18181b] text-white'
                    : 'border border-line bg-white text-muted hover:bg-slate-50 hover:text-ink'
                }`}
              >
                {g.role}
                {g.role === user?.role ? ' (You)' : ''}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-line bg-[#fafafa] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <div>
              <h3 className="text-sm font-bold text-ink">{activeGuide.role}</h3>
              <p className="text-xs text-muted">{activeGuide.tagline}</p>
            </div>
            <span className="rounded-md bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
              Data Scope: {activeGuide.scope}
            </span>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Allowed Actions
              </div>
              <ul className="space-y-1.5 text-xs text-ink">
                {activeGuide.canDo.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Lock className="h-4 w-4" /> Guardrails &amp; Restrictions
              </div>
              <ul className="space-y-1.5 text-xs text-muted">
                {activeGuide.restricted.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Module-by-Module Playbooks */}
      <section className="space-y-3">
        <h2 className="text-sm sm:text-[15px] font-bold text-ink">
          Module-by-Module How-To Playbooks
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {MODULE_PLAYBOOKS.map((mod) => {
            const Icon = mod.icon;
            return (
              <div key={mod.title} className="card-surface p-4 sm:p-5">
                <div className="mb-2.5 flex items-center gap-2">
                  <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#f3f4f6] text-ink">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="text-xs sm:text-sm font-bold text-ink">{mod.title}</h3>
                </div>
                <ul className="space-y-1.5 text-xs text-muted leading-relaxed">
                  {mod.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
