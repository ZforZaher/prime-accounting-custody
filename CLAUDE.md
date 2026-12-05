# CLAUDE.md — Custody Management System (نظام العُهد)

Read this file fully at the start of every session. It is the source of truth for what we are building and why. When a decision changes, update this file in the same session.

## 1. What this is

A web app (installable PWA) that replaces the Excel files an accounting firm uses to track **employee custody** (العُهد): the cash employees carry for work errands, what they spend it on, the tasks they do for clients, and the office assets they hold.

- **Client:** Sameh Abdel Radi & Partners — brand "PRIME ACC Accountant" (مكتب سامح عبد الراضي وشركاه), an accounting firm in Cairo, Egypt.
- **Developer:** solo freelancer, building with Claude Code.
- **Users:** employees (mostly on phones, often outside the office at tax offices and government agencies), and 2 admins: the office manager and the employee who hands out custody cash (the cashier). There are only two roles: `admin` and `employee`.
- **Language:** the whole UI is Arabic, right-to-left. Code, comments, commits and docs are English.

## 2. The problem today

- Each employee has an Excel workbook; **one sheet per working day**. Columns: التاريخ (date), مطالبة (claim — always empty so far), اسم العميل (client), البيان (description), استلام (received), صرف (spent), رصيد (balance).
- The closing balance of each day is carried by hand to the next sheet as رصيد أول المدة (opening balance).
- Client names are typed freely and inconsistently.
- No receipts, no approvals, no alerts, no overview for the manager.
- The accountant re-enters journal entries by hand into **LibraSoft** (their desktop accounting ERP).

## 3. Key findings from real data (Monira, November 2026)

Source: `عهدة منيرة` workbook, 13 daily sheets, Nov 1–26, 68 rows.

- Opening balance 74.53, received 4,200 (4 top-ups), spent 4,325, closing **−50.47** (the office owes her). Balances often go negative: employees pay from their own pocket and get topped up later.
- **29 of 68 rows have no amount at all.** They are tasks done for clients (e.g. "استلام بطاقة ضريبية", "تفعيل بورتال", "استعلام"). The sheet doubles as an errand/task log.
- **In transport rows (انتقالات), the "client" column usually holds a PLACE**, not a client (e.g. "مأمورية مدينة نصر أول"). Place and client must be separate fields.
- Same transport destinations repeat with the same fares (e.g. مأمورية مدينة نصر أول = 42 or 20) → a fare table (تعريفة) is useful.
- Top-ups come from named people ("أ/ أحمد عبد الراضي", "زيزي") by cash or InstaPay.
- Spend by category: نشر (publishing) 2,752 · انتقالات 578 · تدوين 575 · other small items.
- Excel floating-point noise (e.g. −8.470000000001164) → never use floats for money.
- Name variants to merge on import: "ا/ حمد عبد الراضي" = "ا/ احمد عبد الراضي"; "العلامات" = "العلامه التجاريه" = "العلامات التجاريه"; trailing spaces ("ام ام اي ").

## 4. Domain model — a running account, NOT request → approve → settle

This is the most important design decision. The office does **not** open and close a custody per request. Each employee has **one continuous custody account** (حساب عهدة جاري). Money comes in, gets spent over days, and the employee is topped up again.

### Transaction types (حركات)
| Type | Arabic | Effect on balance | Fields |
|---|---|---|---|
| `receipt` | استلام | + amount | from whom (giver), method (cash / InstaPay / bank transfer), date |
| `expense` | صرف | − amount | category, client (optional), place (required for transport), amount, receipt photo, billable flag (مطالبة), note |
| `task` | مهمة بدون مبلغ | none | client and/or place, description |
| `refund` | رد | − amount | employee returns cash to the office |

- **Balance = opening balance + Σ receipts − Σ approved-or-pending expenses − Σ refunds.** Rejected expenses do not count. Computed in the database, never in the UI.
- **No approval before spending (confirmed).** Employees receive cash and spend freely; control happens **after** spending, in review.
- **Review:** every expense starts `pending`. **Either admin** can approve or reject (confirmed); rejection requires a reason. Record who reviewed. **Nobody reviews their own expenses**: if an admin has a custody account, the other admin reviews it. Receipts (top-ups) are recorded by an admin, so they are `approved` on creation.
- **Periodic close (تقفيلة):** an admin reviews and locks a period (day/week/month). Locked transactions cannot be edited.
- **Fare table:** admin defines places and their usual fare. Choosing a place pre-fills the amount; a higher amount is flagged for review.
- **Billable (مطالبة):** marks an expense as chargeable to the client. Exact meaning still to be confirmed (see Open questions).

### Assets (عهد الأصول)
Laptops, stamps (أختام), files. Each asset: code, type, name, serial, status (`available` / `assigned` / `maintenance` / `retired`). Handover and return record condition, photo and the employee's on-screen signature. **Clearance (إخلاء طرف):** a report of everything an employee still holds; cannot clear with open cash balance or assets.

## 5. Roles and permissions
| Role | Can |
|---|---|
| `employee` | See and add own transactions; see own balance and statement; confirm asset receipt |
| `admin` (2 people: the manager and the cashier who hands out custody) | Everything: create/deactivate accounts (no self sign-up), record top-ups and refunds, review expenses, close periods, all statements, reports and exports, clients, places/fares, categories + LibraSoft account numbers, assets, settings |

Enforce with **Supabase Row Level Security**, not only in the UI.

## 6. Screens
Two interfaces only:
- **Employee app (mobile-first):** balance card, "+ expense", "+ task", day-by-day ledger with end-of-day balance, receipt photo from camera, works offline (queue and sync). Employees see only their own data.
- **Admin dashboard (mostly laptop, works on phone):**
  - Overview: totals (balances held, received, spent, pending), spend by category / client / place, billable per client, employee balances, alerts.
  - Review queue: approve / reject with reason / approve all.
  - Record a top-up or refund.
  - Statements by employee and month; Excel export; LibraSoft journal export.
  - Lists and settings: employee accounts (create, deactivate, reset password), clients, places & fares, categories with account numbers, assets, alert thresholds.

## 7. Alerts
- Balance below −X (configurable) → employee + admins.
- Expenses pending review for more than N days → admins.
- Balance close to zero → employee.
Channels: in-app + web push first. Email optional. WhatsApp later (paid per message).

## 8. Reports
Employee statement · balances of all employees · spend by category / client / place / period · billable per client · assets per employee · clearance report · LibraSoft journal export. All export to Excel (RTL sheet) and PDF.

## 9. LibraSoft integration
- LibraSoft is a desktop ERP (librasoft-eg.com) on **SQL Express**, database `Data03`, edition "المحاسبة والمستودعات".
- **Phase 1:** export a journal file (debit expense accounts by category, credit the employee's custody account) for the office accountant to enter manually into LibraSoft. Only approved expenses are included.
- **Phase 2 (optional):** a small local bridge on the office PC that **reads** the chart of accounts. **Never write to LibraSoft's database** without written approval from the office (and ideally LibraSoft).

## 10. Tech stack
- **Frontend:** React + Vite + TypeScript, Tailwind CSS (RTL), PWA (manifest + service worker), installable on Android, iPhone (Safari → Add to Home Screen; needed for push on iOS) and desktop Chrome/Edge.
- **Backend:** Supabase — Postgres, Auth, Storage (receipt photos, private buckets), Edge Functions + scheduled jobs (alerts).
- **Hosting:** Vercel or Netlify for the frontend.
- **Excel:** SheetJS. **PDF:** must render Arabic correctly.
- Supabase and hosting accounts belong to the office (office email), not the developer.

### Supabase account setup
- **Target setup:** the office owns a Supabase account and an Organization in its name, and invites the developer's personal account as a member. Billing is on the office's card.
- **Until the office's email is available:**
  1. Use the developer's personal account, but create a **new Organization just for this client**, named after the office. Do not mix it with other projects.
  2. Region: **Frankfurt** (closest to Cairo).
  3. When the office's account is ready, **transfer the project** to their Organization (Supabase supports moving a project between organizations without losing data).
- Do not create a separate email "for the office" that only the developer controls.
- **Current project (Dec 5, 2026):** "Prime Accounting Custody", ref `rfkzscdnqlgmbbnwiaxs`, region **eu-central-1 (Frankfurt)**, organization `fqgyiiopznnccxyasbfu` ("Zaher", free plan). Migrations `initial_schema` and `lock_rls_auto_enable` are applied, and the categories are seeded.
- An earlier project in the same organization, "Prime Accounting" (`fuvulrgozbzwqhllrnxl`, Ireland), has the same schema but is **not used** and was **paused** on Dec 5, 2026. It holds no data that isn't also in Frankfurt. Do not point the app at it; delete it from the dashboard when convenient.
- **Auth settings to set in the dashboard:** turn off "Allow new users to sign up" (only admins create accounts) and turn off "Confirm email" (logins use `<phone>@prime.local`).
- The free plan pauses inactive projects. Move to the paid plan (office's card) before employees start using the system.

## 11. Data model (initial)
`profiles` (user, name, phone, role, branch, active) · `branches` · `clients` · `places` (name, fare) · `categories` (name, librasoft_account) · `custody_transactions` (employee, type, date, amount, category, client, place, giver, method, note, billable, status, reviewed_by, reviewed_at, reject_reason, period_id) · `attachments` · `periods` (employee, from, to, closed_by, closed_at) · `assets` · `asset_assignments` · `notifications` · `audit_log` · `settings`.

## 12. Rules — always follow
- Money is `numeric(12,2)` in Postgres and handled as integers/decimals in code. **Never floats.**
- **No hard deletes.** Cancel or reverse with a status; keep history.
- **Audit log** for every insert/update on financial tables (who, when, old, new).
- Balances and totals are computed in SQL (views/functions), not in React.
- Every table has RLS enabled with explicit policies. Test policies for each role.
- Receipt images: private storage, served via signed URLs, compressed on the client (~700px JPEG).
- All UI text in Arabic, numbers in Western digits (matches their Excel), currency "ج.م".
- Dates: store as `date`/`timestamptz`; display in Arabic (Egypt); never compute "today" with `toISOString()` (timezone bug — Cairo is UTC+2).
- Free-text names go through a client/place picker with search; new entries need admin cleanup.

## 13. Branding
- Logo: "PRIME ACC Accountant — سامح عبد الراضي وشركاه" (navy and red on white).
- Colors: navy `#1F2A5C` (primary), red `#E0242C` (accent: money owed, main action), white ground.
- Font: IBM Plex Sans Arabic.
- Clickable prototype (for reference and manager feedback): https://claude.ai/artifact/7fL5KJcwPrwTNZW6yvrfvi

## 14. Questions

### Answered (Dec 5, 2026)
- **Approval before cash?** No. Review happens only after spending.
- **Who approves expenses?** Either admin.
- **Roles?** Only two: `admin` (the manager + the cashier who hands out custody) and `employee`. Only admins create accounts.
- **Lists?** The office has full lists of employees, clients, branches and assets; files are on the way.
- **Phones?** Both iPhone and Android. Build and test for both; show iPhone users an "Add to Home Screen" guide (Safari), since iOS push only works for installed web apps.

### Decided (Dec 5, 2026, with the developer)
- **Login:** phone number + password. Supabase Auth uses an internal email `<phone>@prime.local` (no SMS cost); "Confirm email" must be off. Admins create accounts and reset passwords via an Edge Function with the service role.
- **Accounts (built Dec 5, 2026):** Edge Function `admin-users` (create, reset password, deactivate/reactivate = profile flag + Auth ban, change own password). New and reset accounts get a temporary password and `profiles.must_change_password = true`; the app forces a new password before anything else. The first admin is created by hand (see README).
- **Editing:** an employee can edit or cancel their own expense **while it is pending**. After review, or once the period is closed, it is locked. Tasks stay editable until the period closes. To correct an approved expense: cancel it (reason required) and enter it again.
- **Opening balance** is a transaction of type `opening` (signed amount), recorded by an admin.
- **No self-recording:** an admin cannot record a top-up/refund/opening into their own account, review their own expenses, or close their own period.
- **Closing a period** is refused while any expense in it is still pending.
- **Default alert thresholds** (in `settings`, editable): balance below −500, low balance below 100, pending more than 3 days. To confirm with the manager.

### Still open
1. What does the مطالبة column mean exactly, and are those expenses billed to clients?
2. How is a negative balance settled, and when?
3. LibraSoft chart of accounts: custody account per employee? expense account numbers?
4. Which monthly reports does the manager actually use today?

## 15. Phases
1. Setup: repo, Supabase project, scaffold, CLAUDE.md.
2. Database, RLS, auth, roles; seed with Monira's November data.
3. Employee screens (ledger, add expense/task, receipt upload, PWA install).
4. Data import from the office's Excel files (clean and merge names).
5. Admin dashboard: review, top-ups, statements, exports, overview.
6. Assets and clearance.
7. Alerts and reports.
8. Pilot with 2–3 employees, fixes, handover.
Later (separate contracts): client tasks & missions, client document archive with expiry alerts, legal deadline calendar, billing (مطالبات + fees), WhatsApp alerts.

## 16. Out of scope (current contract)
Direct read/write to LibraSoft's database, WhatsApp, OCR of receipts, the later modules above, migrating historical Excel data beyond what is agreed in writing.
