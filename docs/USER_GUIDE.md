# ONEPWS Lead Intelligence — Complete User Guide & Access Manual

**Live Portal:** https://lead.onepws.com  
**Business Units:** ONEPWS · PWS Floor · WMSPL *(plus any dynamically configured units)*

---

## 1. What is ONEPWS Lead Intelligence?

**ONEPWS Lead Intelligence** is a unified, cloud-hosted Lead Management & CRM platform designed to replace manual spreadsheets with a single real-time system across all ONEPWS business units.

Every enquiry flows through a structured five-stage lifecycle:

1. **Capture** — Log individual enquiries or bulk upload Excel (`.xlsx`) / CSV registers.
2. **Normalize & Deduplicate** — Sources such as *Website - Contact our Expert* and *Direct PWS Email* automatically map to **SEO / Organic**, and duplicate records are flagged before import.
3. **Assign & Route** — Assign enquiries manually via the **Assignment Queue** or automatically via **Territory Routing Rules**.
4. **Work & Convert** — Track every deal across the **Sales Pipeline** (drag-and-drop or instant quick-stage selector), log **Follow-ups**, and record SAP/quotation values.
5. **Analyze & Export** — View live **Overview** KPIs, **Reports & Analytics**, and export dynamic **CSV**, **4-sheet Executive Excel (`.xlsx`)**, or **Print / PDF** reports.

All data is securely persisted in **MongoDB Atlas**, media files are hosted on **Cloudinary CDN**, and the application is optimized for both desktop and mobile devices.

---

## 2. Signing In & Account Security

1. Open **https://lead.onepws.com**.
2. Enter your **Work Email** and **Password**.
   - Click the **Eye icon** inside the password field to show/hide your password.
   - Keep **"Remember me (stay signed in for 30 days)"** checked to stay logged in without re-entering credentials.
3. Once signed in, click your **Profile Avatar** (top-right) to:
   - Change your password.
   - View active signed-in devices/sessions and revoke any unrecognized session.

---

## 3. Role-Based Access Matrix

| Capability | Admin | Marketing | Coordinator | Sales | Management |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Data Scope** | All | All | All | Own / Region | All |
| **View Overview & Reports** | Yes | Yes | Yes | Own Scope | Yes |
| **Create / Bulk Upload Leads** | Yes | Yes | Yes | No | No |
| **Edit Marketing Fields** | Yes | Yes | Yes | No | No |
| **Assign / Reassign Leads** | Yes | No | Yes | No | No |
| **Update Pipeline Stage & SAP Value** | Yes | No | Yes | Own Leads | No |
| **Delete / Archive Leads** | **Yes (Only)** | No | No | No | No |
| **Export CSV / Excel / PDF** | Yes | Yes | Yes | Own Scope | Yes |
| **Media Library (Upload / Edit)** | Yes | Yes | Yes | View / Copy | View / Copy |
| **Team, Roles, Passwords & Impersonation** | Yes | No | No | No | No |
| **Settings, Units & Email/SMTP Control** | Yes | No | No | No | No |

> **Data Protection Rule:** Lead deletion (archiving) is strictly restricted to **Admin** (or custom roles explicitly granted `leads:delete`). Lead-entry users cannot delete enquiries.

---

## 4. Role-by-Role Daily Workflows

### 4.1 Admin
- **Governance:** Create/edit team accounts, define custom roles with granular permissions, and preview exact effective access per user under **Team, roles & access**.
- **Account Switching:** Use the **Switch account** dropdown in the top header to test or troubleshoot any user's workspace view, then click **Back to Admin** anytime.
- **Password Vault & Sessions:** Inspect/reset user passwords (audit-logged) and force-logout compromised sessions.
- **Master Configuration:** Add new Business Units, Products, Lead Sources, and Territory Routing Rules in **Settings & automation**.
- **Email Control Center:** Verify Google Workspace SMTP, toggle Sandbox vs Live email sending, and customize system templates under **Email & notifications**.

### 4.2 Marketing
- **Add Leads:** Use **All enquiries → + New enquiry** to log fresh leads with complete customer, unit, product, and region details.
- **Bulk Upload:** Click **Bulk upload**, download the official 31-column `.xlsx` or `.csv` template, upload your file, review the dry-run validation preview, and commit in one click.
- **Attribution & Collateral:** Monitor **SEO / Organic**, **WhatsApp**, and **Google Ads** trends in **Overview** & **Reports**, and upload brochures/layouts in **Media library**.

### 4.3 Coordinator
- **Assignment Queue:** Review unassigned enquiries and assign them individually or in bulk to the right Sales owner within the 24-hour assignment SLA.
- **Handoff Monitoring:** Mark leads as Forwarded (`Done`) or `Rejected`, track follow-ups, and reassign stalled deals when needed.

### 4.4 Sales
- **Sales Pipeline:** View all assigned deals across the 7 Kanban stages. Update stage instantly via **Drag & Drop** or the **Quick-Stage dropdown** on each card (on mobile, swipe horizontally across lanes).
- **Deal Details:** Click any card to update potential value (INR), SAP enquiry/quotation ID, customer remarks, and closure status (`Closed Won` / `Closed Lost`).
- **Follow-ups:** Check due/overdue tasks in **Follow-ups** and mark completed actions.
- **Brochures:** Copy secure Cloudinary URLs from **Media library** to share with prospects.

### 4.5 Management
- **Executive Overview:** Inspect live total enquiries, forwarding rate, SAP stage updates, and deduped potential value across all business units.
- **Reports & Analytics:** Review the Source × Product heatmap, Monthly Trend, and Owner Performance table.
- **Exports:** Click **Executive Excel (.xlsx)** for a styled 4-sheet workbook (`Executive Summary`, `Leads Register`, `Monthly Trend`, `Owner Performance`) or **Print / PDF** for leadership presentations.

---

## 5. Mobile Usage Guide

The portal is fully responsive on smartphones and tablets:
- **Navigation:** Tap the **menu icon (☰)** in the top-left corner to open the navigation drawer.
- **All Enquiries:** Automatically switches to clean **Mobile Lead Cards** with full company name, subject, status pills, and tap-to-open/edit actions (zero horizontal clipping).
- **Sales Pipeline:** Swipe horizontally across pipeline lanes and use the inline **Quick-Stage dropdown** on any card for effortless one-thumb status updates.
- **In-App Guide:** Open **Platform guide** from the sidebar anytime to see your personalized role access profile and quick-start checklist.
