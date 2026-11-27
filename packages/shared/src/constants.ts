export const BUSINESS_UNITS = ['ONEPWS', 'PWS Floor', 'WMSPL'] as const;
export type BusinessUnit = (typeof BUSINESS_UNITS)[number] | (string & {});

export const SEO_ORGANIC_SOURCE = 'SEO / Organic';
export const SEO_ORGANIC_ALIASES = [
  'Website - Contact our Expert',
  'Direct PWS Email',
] as const;

export function normalizeSource(source: string): string {
  const s = String(source || '').trim();
  if (!s) return SEO_ORGANIC_SOURCE;
  const lower = s.toLowerCase();
  if (
    lower === 'website - contact our expert' ||
    lower === 'direct pws email' ||
    lower === 'seo/organic' ||
    lower === 'seo / organic'
  ) {
    return SEO_ORGANIC_SOURCE;
  }
  return s;
}

export const ENQUIRY_GROUPS = ['Domestic', 'Export'] as const;
export type EnquiryGroup = (typeof ENQUIRY_GROUPS)[number];

export const FORWARDING_STATUSES = ['Pending', 'Done', 'Rejected'] as const;
export type ForwardingStatus = (typeof FORWARDING_STATUSES)[number];

export const CLOSE_STATUSES = ['Closed Won', 'Closed Lost'] as const;
export type CloseStatus = (typeof CLOSE_STATUSES)[number];

export const PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ROLES = [
  'Admin',
  'Marketing',
  'Coordinator',
  'Sales',
  'Management',
  'RegionalManager',
] as const;
export type Role = (typeof ROLES)[number] | (string & {});

export const ALL_PERMISSIONS = [
  'leads:read',
  'leads:create',
  'leads:edit_marketing',
  'leads:edit_sales',
  'leads:delete',
  'assignments:manage',
  'pipeline:manage',
  'tasks:manage',
  'reports:view',
  'reports:export',
  'reports:schedule',
  'media:view',
  'media:upload',
  'media:delete',
  'communications:view',
  'communications:send',
  'reconciliation:view',
  'reconciliation:manage',
  'automation:manage',
  'users:manage',
  'roles:manage',
  'settings:manage',
  'audit:view',
] as const;
export type Permission = (typeof ALL_PERMISSIONS)[number];

export const PERMISSION_GROUPS: { group: string; permissions: { key: Permission; label: string }[] }[] = [
  {
    group: 'Leads & Enquiries',
    permissions: [
      { key: 'leads:read', label: 'View enquiries' },
      { key: 'leads:create', label: 'Create & import enquiries' },
      { key: 'leads:edit_marketing', label: 'Edit marketing & intake fields' },
      { key: 'leads:edit_sales', label: 'Edit sales stage, SAP & closure fields' },
      { key: 'leads:delete', label: 'Archive enquiries' },
    ],
  },
  {
    group: 'Workflow & Pipeline',
    permissions: [
      { key: 'assignments:manage', label: 'Assign, reassign & auto-route leads' },
      { key: 'pipeline:manage', label: 'Move pipeline stages' },
      { key: 'tasks:manage', label: 'Create & complete follow-up tasks' },
    ],
  },
  {
    group: 'Reports & Media',
    permissions: [
      { key: 'reports:view', label: 'View overview & analytics' },
      { key: 'reports:export', label: 'Export CSV / XLSX reports' },
      { key: 'reports:schedule', label: 'Manage scheduled digests' },
      { key: 'media:view', label: 'View Media Library' },
      { key: 'media:upload', label: 'Upload to Media Library (Cloudinary)' },
      { key: 'media:delete', label: 'Delete Media Library assets' },
    ],
  },
  {
    group: 'Communications & Sync',
    permissions: [
      { key: 'communications:view', label: 'View email outbox & notifications' },
      { key: 'communications:send', label: 'Compose & process outbox messages' },
      { key: 'reconciliation:view', label: 'View Salesforce / SAP reconciliation' },
      { key: 'reconciliation:manage', label: 'Import & apply Salesforce / SAP batches' },
    ],
  },
  {
    group: 'Administration',
    permissions: [
      { key: 'automation:manage', label: 'Configure automation & integration health' },
      { key: 'users:manage', label: 'Create, edit & disable users' },
      { key: 'roles:manage', label: 'Create & manage roles and permissions' },
      { key: 'settings:manage', label: 'Manage settings, masters & backups' },
      { key: 'audit:view', label: 'View & export activity audit log' },
    ],
  },
];

export const SYSTEM_ROLE_DEFAULTS: {
  name: string;
  description: string;
  scope: 'all' | 'region' | 'own';
  permissions: Permission[];
}[] = [
  {
    name: 'Admin',
    description: 'Full unrestricted access across all modules, users, roles, integrations and backups.',
    scope: 'all',
    permissions: [...ALL_PERMISSIONS],
  },
  {
    name: 'Marketing',
    description: 'Capture and edit marketing enquiries, import leads, upload media; cannot alter sales closure.',
    scope: 'all',
    permissions: [
      'leads:read',
      'leads:create',
      'leads:edit_marketing',
      'tasks:manage',
      'reports:view',
      'reports:export',
      'media:view',
      'media:upload',
      'communications:view',
      'communications:send',
      'reconciliation:view',
      'audit:view',
    ],
  },
  {
    name: 'Coordinator',
    description: 'Assign and reassign leads, run auto-routing, manage handoffs and follow-ups.',
    scope: 'all',
    permissions: [
      'leads:read',
      'leads:create',
      'leads:edit_marketing',
      'leads:edit_sales',
      'assignments:manage',
      'pipeline:manage',
      'tasks:manage',
      'reports:view',
      'reports:export',
      'media:view',
      'media:upload',
      'communications:view',
      'communications:send',
      'reconciliation:view',
      'audit:view',
    ],
  },
  {
    name: 'Sales',
    description: 'Strictly scoped to own assigned leads, sales stages, tasks, notes and media.',
    scope: 'own',
    permissions: [
      'leads:read',
      'leads:edit_sales',
      'pipeline:manage',
      'tasks:manage',
      'reports:view',
      'reports:export',
      'media:view',
      'media:upload',
      'communications:view',
      'communications:send',
      'reconciliation:view',
      'audit:view',
    ],
  },
  {
    name: 'Management',
    description: 'Read-only visibility across all dashboards, reports, leads, media and audit logs.',
    scope: 'all',
    permissions: [
      'leads:read',
      'reports:view',
      'reports:export',
      'media:view',
      'communications:view',
      'reconciliation:view',
      'audit:view',
    ],
  },
  {
    name: 'RegionalManager',
    description: 'Territory-scoped visibility and pipeline oversight for assigned region.',
    scope: 'region',
    permissions: [
      'leads:read',
      'leads:edit_sales',
      'assignments:manage',
      'pipeline:manage',
      'tasks:manage',
      'reports:view',
      'reports:export',
      'media:view',
      'media:upload',
      'communications:view',
      'reconciliation:view',
      'audit:view',
    ],
  },
];

export const PRODUCTS = [
  'CD',
  'False Flooring',
  'MOT-WMSPL',
  'CCR',
  'CD+CCR',
  'Admin',
  'Surgical Scrub Sink - WMSPL',
  'Video Wall / LVS',
  'CD, Video Wall / LVS',
] as const;

export const PRODUCT_BUCKETS = ['CD', 'CCR', 'MOT', 'Floor', 'CD+CCR', 'Other'] as const;
export type ProductBucket = (typeof PRODUCT_BUCKETS)[number];

export function getProductBucket(product: string): ProductBucket {
  if (product === 'CD') return 'CD';
  if (product === 'CCR') return 'CCR';
  if (product === 'CD+CCR') return 'CD+CCR';
  if (product === 'False Flooring') return 'Floor';
  if (product === 'MOT-WMSPL') return 'MOT';
  return 'Other';
}

export const SOURCES = [
  'SEO / Organic',
  'WhatsApp',
  'Direct Marketing Email',
  'Google Ads',
  'Website - Partner with Us',
  'Email Marketing',
  'Exhibitions',
  'Growthspree',
  'IndiaMART',
  'Tradeindia',
  'By BDE Team',
  'MQL',
] as const;

export interface EmailTemplateDef {
  key: string;
  name: string;
  subject: string;
  body: string;
  enabled: boolean;
}

export const DEFAULT_EMAIL_TEMPLATES: EmailTemplateDef[] = [
  {
    key: 'customer_ack',
    name: 'Customer Acknowledgement',
    subject: 'Thank you for your enquiry ({{leadCode}}) | {{businessUnit}}',
    body: 'Dear {{contactName}},\n\nThank you for reaching out to {{businessUnit}} regarding {{product}}.\nYour enquiry ({{leadCode}} — {{subject}}) has been registered and our specialist team will connect with you shortly.\n\nWarm regards,\nONEPWS Marketing Team',
    enabled: true,
  },
  {
    key: 'sales_assign',
    name: 'Sales Assignment Notification',
    subject: 'New Lead Assigned: {{leadCode}} — {{companyName}} ({{product}})',
    body: 'Hello {{ownerName}},\n\nA new enquiry has been assigned to you:\n- Lead ID: {{leadCode}}\n- Company: {{companyName}}\n- Contact: {{contactName}} ({{phone}} / {{email}})\n- Unit / Product: {{businessUnit}} · {{product}}\n- Source: {{source}}\n- Subject: {{subject}}\n\nPlease log your first contact within SLA.\n\nRegards,\nONEPWS Lead Intelligence',
    enabled: true,
  },
  {
    key: 'followup_reminder',
    name: 'Follow-up Due Reminder',
    subject: 'Follow-up Due: {{leadCode}} — {{companyName}}',
    body: 'Hello {{ownerName}},\n\nThis is a reminder that your scheduled follow-up for {{leadCode}} ({{companyName}}) is due.\n\nRegards,\nONEPWS Lead Intelligence',
    enabled: true,
  },
  {
    key: 'sla_escalation',
    name: 'SLA Breach Escalation',
    subject: 'SLA Alert: Unassigned / Uncontacted Lead {{leadCode}} ({{companyName}})',
    body: 'Attention Manager,\n\nLead {{leadCode}} ({{companyName}}, {{businessUnit}} · {{product}}) has exceeded the configured SLA window.\nAssigned Owner: {{ownerName}}\n\nPlease review immediately in ONEPWS Lead Intelligence.',
    enabled: true,
  },
  {
    key: 'manual_followup',
    name: 'Standard Customer Follow-up',
    subject: 'Following up on your enquiry {{leadCode}} | {{businessUnit}}',
    body: 'Dear {{contactName}},\n\nWe are following up regarding your enquiry for {{product}} ({{subject}}).\nPlease let us know a convenient time to discuss specifications or share our proposal.\n\nBest regards,\n{{ownerName}}\n{{businessUnit}}',
    enabled: true,
  },
];

export const MARKETERS = [
  'Palash Jain',
  'Sharad Choudhary',
  'Amit Panwar',
] as const;

export const LEGACY_OWNERS = [
  'Ashish Khugshal',
  'Yashwant Choubisa',
  'Anil Prajapat',
  'Yugansh Singh Rao',
  'Vijay Raut',
  'Anupam Banerjee',
  'Abhisek Ray',
  'Hritik Chahar',
  'Bhavin Rajendran',
  'Madhuri Tharani',
  'Lalit Nagda',
  'Anjal Harkawat',
  'Amit Kumar',
  'Hachem Al Kojok',
  'Sukhendu Biswas',
  'Sumeel Doshi',
  'Vireshkumar Sajjan',
  'Hitesh Ameta',
  'Robin Rajendra Telgote',
  'Pudoor Rajesh',
  'Shantesh Singh',
  'Amit Sukhwal',
  'Abhinav Chauhan',
  'Abhinandan Vm',
  'Ramakrishnan Dorairaj',
  'Mayank Singh Yadav',
  'Harshit Soni',
  'Swagat Purohit',
  'Ajay Kumar Prasad',
  'Belal Baker',
  'Pranav Prabhudesai',
  'Gaurav Vyas',
  'Jai Kothari',
  'Kratish Chittora',
  'Kuldeep Singh Rathore',
  'Rohan Jain',
  'Vikas Vaishnav',
  'Vikash Sharma',
] as const;

export const REGIONS = [
  'North India',
  'West India',
  'South India',
  'East India',
  'Central India',
  'GCC / Middle East',
  'Africa',
  'Asia Pacific',
  'Europe',
  'Americas',
  'Other / Unspecified',
] as const;
export type Region = (typeof REGIONS)[number];

export const LEAD_STAGES = [
  'New',
  'Contacted',
  'Qualified',
  'Specification Submission',
  'Budgetary Proposal Submission',
  "Proposal Submitted to all SI's",
  'Negotiation',
  'Closure',
  'Sales person is already working on this enquiry.',
  'Nurture / On Hold',
] as const;

export const LOSS_REASONS = [
  'Budget Issue with Customer',
  'Technical Non -Compliance',
  'Duplicate Project',
  'Project Scraped',
  'SI Lost the Project',
  'Make Not Approved',
  'Customer Not Responding',
  'End-user Preference',
  'Regretted',
  'Tender not submitted',
  'Order Cancelled',
  'Other',
] as const;

export const PIPELINE_LANES = [
  'Unassigned',
  'Assigned',
  'Contacted / qualified',
  'Proposal',
  'Negotiation',
  'Closed Won',
  'Closed Lost / rejected',
] as const;
export type PipelineLane = (typeof PIPELINE_LANES)[number];

export const STAGE_WEIGHTS: Record<string, number> = {
  New: 0.05,
  Contacted: 0.1,
  Qualified: 0.25,
  'Specification Submission': 0.35,
  'Budgetary Proposal Submission': 0.45,
  "Proposal Submitted to all SI's": 0.55,
  Negotiation: 0.75,
  Closure: 0.9,
  'Sales person is already working on this enquiry.': 0.2,
  'Nurture / On Hold': 0.05,
};

export const CHART_COLORS = [
  '#2563EB', // Executive Blue (CD / ONEPWS)
  '#0C9D91', // Semantic Teal (CCR / PWS Floor)
  '#E7A03E', // Amber Gold (MOT / WMSPL)
  '#8764D8', // Violet (Floor)
  '#4E79A7', // Steel Blue (CD+CCR)
  '#94A3B8', // Neutral Slate (Other)
] as const;

export const LEGACY_ORIGINAL_FIELDS = [
  ['Walking Miracle / Lead ID', 'leadCode'],
  ['Enquiry Received Date', 'receivedDate'],
  ['Month & Year', 'monthYear'],
  ['Enquiry Group', 'enquiryGroup'],
  ['Company', 'businessUnit'],
  ['Enquiry Source', 'source'],
  ['Entered By (Marketing Team)', 'enteredByName'],
  ['Assign To Sales_User (Name)', 'ownerName'],
  ['Product', 'product'],
  ['Company Name', 'companyName'],
  ['Contact Person Name', 'contactName'],
  ['Designation', 'designation'],
  ['Email Address', 'email'],
  ['Contact No.', 'phone'],
  ['Enquiry Title/Subject', 'subject'],
  ['Enquiry Description', 'description'],
  ['Forwarding Status To Sales Person', 'forwardingStatus'],
  ['Lead Rejected/Lost Remark', 'rejectionRemark'],
  ['Lead Status', 'leadStage'],
  ['Project Closed Status', 'closeStatus'],
  ['SAP Enquiry No.', 'sapEnquiryNo'],
  ['Lead Potential Value (Excl. Tax)', 'potentialValue'],
  ['Stage Change Date', 'stageChangeDate'],
  ['Final Order Value', 'finalOrderValue'],
  ['Reason for loss', 'lossReason'],
  ['Lost Enquiry Remarks', 'lostRemarks'],
  ['Region', 'region'],
  ['Country', 'country'],
  ['City', 'city'],
  ['Priority', 'priority'],
  ['Next follow-up', 'nextFollowUpDate'],
] as const;

export const LEGACY_SF_HEADERS = [
  'Company Contact',
  'Sub Stage',
  'Close Status',
  'SAP Enquiry Number',
  'Enquiry Potential in INR',
  'Stage Changed Date',
  'Final Order Value in INR',
  'Reason for loss',
  'Remarks',
  'Company',
] as const;

export const LEGACY_SF_SNAPSHOT = {
  totalRecords: 207,
  closedWon: 10,
  closedLost: 73,
  open: 124,
  nonBlankSapNumbers: 176,
  finalOrderValueInr: 8645836.5,
  potentialValueInr: 1030908577.04,
  stageBreakdown: [
    { stage: "Proposal Submitted to all SI's", count: 98 },
    { stage: 'Closure', count: 83 },
    { stage: 'Negotiation', count: 18 },
    { stage: 'Budgetary Proposal Submission', count: 7 },
    { stage: 'Specification Submission', count: 1 },
  ],
  disclaimer:
    'Separate Salesforce SF_Dump historical snapshot (207 rows). Do not combine with marketing lead register conversions without verified SAP reconciliation.',
} as const;
