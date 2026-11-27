# ONEPWS Lead Intelligence — Role & Permission Matrix

All permissions are enforced **server-side** on every route, query, attachment download, report, and export.

| Capability | Admin | Marketing | Coordinator | Sales | Management | RegionalManager |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Overview & Analytics | All | All | All | Own leads only | All (read-only) | Region-scoped |
| View Leads | All | All | All | Own leads only (IDOR protected) | All (read-only) | Region-scoped |
| Create Lead / Import CSV | Yes | Yes | Yes | No | No | No |
| Edit Marketing Fields | Yes | Yes | Yes | No (403) | No (403) | Region-scoped |
| Edit Sales / Closure / SAP Fields | Yes | No (403) | Yes | Own leads only | No (403) | Region-scoped |
| Assign / Reassign / Auto-Route | Yes | No | Yes | No | No | No |
| Accept / Reject Handoff | Yes | No | Yes | Own leads only | No | No |
| Record First Contact / Notes / Tasks | Yes | Notes/Tasks | Yes | Own leads only | No | Region-scoped |
| Upload / Download Attachments | Yes | Yes | Yes | Own leads only | Read-only | Region-scoped |
| Salesforce / SAP Reconciliation | Import & Apply | Read-only | Read-only | Read-only | Read-only | Read-only |
| Automation Center & Integration Health | Full | No | No | No | Digest preview | No |
| Team & Territory Routing Rules | Full | Read-only | Read-only | Read-only | Read-only | Read-only |
| Settings, Masters, Backup/Restore | Full | Read-only | Read-only | Read-only | Read-only | Read-only |
| Audit Log | All | All | All | Own leads only | All | Region-scoped |
