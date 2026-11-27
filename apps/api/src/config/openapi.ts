export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'ONEPWS Lead Intelligence API',
    version: '1.0.0',
    description:
      'Production MERN REST API for ONEPWS, PWS Floor, and WMSPL Lead Intelligence CRM. All mutating cookie-authenticated requests require X-CSRF-Token header.',
  },
  servers: [{ url: '/api/v1' }],
  paths: {
    '/health': { get: { summary: 'Liveness probe', responses: { '200': { description: 'OK' } } } },
    '/ready': { get: { summary: 'Readiness probe (MongoDB)', responses: { '200': { description: 'Ready' } } } },
    '/auth/config': { get: { summary: 'Auth provider configuration', responses: { '200': { description: 'Config' } } } },
    '/auth/login': { post: { summary: 'Local dev password sign-in', responses: { '200': { description: 'Authenticated' } } } },
    '/auth/me': { get: { summary: 'Current session user', responses: { '200': { description: 'User profile' } } } },
    '/auth/logout': { post: { summary: 'Revoke session & clear cookies', responses: { '200': { description: 'Signed out' } } } },
    '/leads': {
      get: { summary: 'List role-scoped leads with filters & pagination', responses: { '200': { description: 'Lead list' } } },
      post: { summary: 'Create new enquiry (Admin/Marketing/Coordinator)', responses: { '201': { description: 'Created' } } },
    },
    '/leads/{codeOrId}': {
      get: { summary: 'Get enquiry details, tasks, emails, and audit timeline', responses: { '200': { description: 'Lead detail' } } },
      patch: { summary: 'Update enquiry (field-level role enforcement)', responses: { '200': { description: 'Updated' } } },
      delete: { summary: 'Archive enquiry (soft delete, Admin only)', responses: { '200': { description: 'Archived' } } },
    },
    '/leads/{codeOrId}/first-contact': {
      post: { summary: 'Record explicit first customer response timestamp', responses: { '200': { description: 'Recorded' } } },
    },
    '/leads/{codeOrId}/notes': {
      post: { summary: 'Add note/call/meeting activity', responses: { '201': { description: 'Created' } } },
    },
    '/leads/{codeOrId}/attachments': {
      post: { summary: 'Upload MIME-verified attachment', responses: { '201': { description: 'Uploaded' } } },
    },
    '/leads/import/dry-run': {
      post: { summary: 'Dry-run CSV/XLSX import with validation & duplicate check', responses: { '200': { description: 'Dry-run report' } } },
    },
    '/leads/import/{batchId}/commit': {
      post: { summary: 'Commit approved dry-run import batch', responses: { '200': { description: 'Committed' } } },
    },
    '/assignments/queue': { get: { summary: 'Unassigned queue & handoff KPIs', responses: { '200': { description: 'Queue' } } } },
    '/assignments/assign': { post: { summary: 'Single/bulk assign & transfer open tasks', responses: { '200': { description: 'Assigned' } } } },
    '/assignments/auto-route': { post: { summary: 'Auto-route pending enquiries by approved rules', responses: { '200': { description: 'Routed' } } } },
    '/assignments/rules': { get: { summary: 'List territory routing rules', responses: { '200': { description: 'Rules' } } } },
    '/tasks': { get: { summary: 'List scoped follow-up tasks', responses: { '200': { description: 'Tasks' } } } },
    '/reports/overview': { get: { summary: 'Executive overview KPIs & charts', responses: { '200': { description: 'Overview' } } } },
    '/reports/analytics': { get: { summary: 'Full analytics, heatmaps, owner performance & SLA', responses: { '200': { description: 'Analytics' } } } },
    '/reports/export': { get: { summary: 'Role-scoped formula-safe CSV/XLSX export', responses: { '200': { description: 'File download' } } } },
    '/reconciliation': { get: { summary: 'Salesforce/SAP staging & snapshot', responses: { '200': { description: 'Reconciliation' } } } },
    '/reconciliation/apply': { post: { summary: 'Apply unique SAP matches safely', responses: { '200': { description: 'Applied' } } } },
    '/automation/status': { get: { summary: 'Automation rules, ingest events & run history', responses: { '200': { description: 'Status' } } } },
    '/automation/integrations/health': { get: { summary: 'Integration health & queue backlog', responses: { '200': { description: 'Health' } } } },
    '/webhooks/website/{siteKey}': { post: { summary: 'HMAC-signed website lead intake webhook', responses: { '201': { description: 'Accepted' } } } },
    '/admin/users': { get: { summary: 'List team directory', responses: { '200': { description: 'Users' } } } },
    '/admin/audit': { get: { summary: 'Chronological audit log', responses: { '200': { description: 'Audit log' } } } },
  },
};
