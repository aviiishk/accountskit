# Changelog

## 2026-12-25

- Repository created with Tool 01, both specifications and the brand assets. Private statements are kept out by `.gitignore` and a CI check.
- Database schema with row-level security, API, worker, and tenant isolation tests.
- Customer app: accounts, two-step verification, workspaces, companies, members, documents, notifications, activity log.
- Statement to Tally runs inside the customer app. Its files are unchanged, and its XML is identical to the original's.
- Admin app: users, workspaces, entitlements, tool registry, roles, audit log, jobs, support access (off).
- Public website.
- Browser tests for all three sites, in CI.
- Hosted tools can no longer contact the platform API, only their own files.
- Forms use POST, so that a submit before the page is ready cannot put a password in the address.
- Fixed: tables made small screens scroll sideways.
- Runbooks, threat model and a tested restore drill.

### Design

- One design guide, `DESIGN.md`, and shared motion values.
- Customer app: new menu and top bar, search with Ctrl K, notifications panel, a setup checklist, charts of tool use, files can be dropped onto the Documents page.
- Admin app: system health, growth charts, a staff timeline, a date range picker in the audit log.
- Website: new home page with a demonstration of the balance check, and a box that names ledgers from a typed narration.
- Tables become labelled cards on phones.
- New API routes: `GET /workspaces/:id/usage` and `GET /admin/trends`. No database change.
- Fixed: the tool's six summary cards were squeezed when the menu was open.
- Fixed: with less motion switched on, every size change on a page arrived a frame late.
- Fixed: the website's menu was too wide for tablets with wide letters.

### Production-readiness review

- Two-step verification is now enforced. Before, the password alone still opened an account that had it on. Password reset works with it, and it can be turned off or reset.
- Staff need two-step verification before they get a role, and a new code every 12 hours.
- Hosted tools moved to their own origin. Before, code in the tool's frame could act as the signed-in person.
- Invitations end when their sender loses the right to invite, and can be limited to some companies.
- Download links open only for the person who asked. Each workspace has a storage limit.
- Report on newer PDF.js and SheetJS versions for Tool 01. Nothing upgraded.

### Interface refinement

- Pages download less: the apps no longer load an animation library or the server's validation code, the chart engine loads when a chart comes near the screen, the calendar when it is first used, and the website's scroll animation only on the home page of a wide screen.
- Fixed: the notifications panel opened in the top left corner instead of under its bell.
- Fixed: a file dropped beside the drop area made the browser leave the page. Dropping several files uploaded only the first without saying so.
- Fixed: tables were cut off on tablets and small laptops. In both logs the reason now stands under the action.
- Fixed: on phones, coloured buttons in tables touched the edge of their card.
- Fixed: on a slow connection, a form sent before the page was ready loaded the page again and lost what was typed. The button now waits until the page can send it.
- Support access: clearer words (Withdraw, Refuse, End), plain file types, a clear message for an unknown workspace. Its screens now have a browser test. It stays off by default.

### Environment and demo accounts

- `npm run dev` runs everything, and `npm run env:check` checks every setting and connection without showing a value.
- Seven demo accounts with two workspaces, three companies and sample data: `npm run db:seed:demo`, `npm run db:reset:demo`. Local databases only. They sign in through the real screens, staff with a real code.
- The customer app and the admin app also check their settings when they start. They refuse a secret Supabase key, and the customer app refuses published local secrets on a real address.
- Examples for local, staging and production environments, and four guides for the owner.
- Fixed: Supabase's newer secret keys were sent in a header where Supabase does not want them.
- Fixed: with only one of the two storage settings, documents went to the local disk without a warning. It is now an error.
- The privacy check in CI also looks for keys inside files.

### Prepared for hosted Supabase

Nothing was applied to the hosted project. [Audit](../production/SUPABASE-PRODUCTION-AUDIT.md), [readiness](../production/PRODUCTION-READINESS-REPORT.md).

- Fixed: `db:migrate` would have written the passwords of the two database roles into the log of a hosted project.
- Fixed: behind Supabase's connection pooler, the time limits for queries were lost. They now belong to the roles.
- Fixed: when two owners removed each other at the same moment, the second was told it had worked, and the activity log said so too.
- Fixed: one stored document that was already gone would have stopped the removal of all later deleted documents.
- Fixed: a busy sign-in server signed people out, or blamed their code. They are now asked to wait.
- The programs refuse a hosted Supabase address that is not encrypted or that uses the wrong role.
- `db:migrate` can show a plan, and works on another server only when its project is named.
- `db:backup` saves the database and checks the files.
- `env:check` also looks at time limits, email confirmation, open sign-up and the limits of the bucket.
- When sign-up is closed, the sign-up page says so.
- New tests: sessions signed with ES256, and every role against every tenant table.

## 2026-12-26

### Hosted database

- The migrations 0001 to 0004 were applied to `accountskit-production`, with the owner's approval. No user, no data, nothing deployed. [Result](../production/PRODUCTION-READINESS-REPORT.md#hosted-database).
- New: `scripts/restore.ts` brings a backup into a new, empty project, accounts included. It refuses a project that holds anything, a damaged backup, and an older Supabase Auth.
- Fixed: the account part of a backup could not be restored, because it held a list that only Supabase may write.
- Fixed: after a restore, the list of migrations was open to Supabase's public roles.
- Backups no longer hold open sessions. All parts show the same moment, and a manifest has checksums and row counts.
- `npm run db:rehearse-restore` proves it: same user ids, passwords, two-step codes, workspaces and companies.

### Platform gaps closed

- Invitations are emailed when the platform has a mail server. The link to share stays.
- People can change their sign-in address, confirmed from both mailboxes, and can leave a workspace (migration 0005, on local databases only).
- Documents can be searched and filtered by company.

### Tool 01, tested in a browser

- [233 checks with synthetic statements](../testing/TOOL-01-MANUAL-TEST-REPORT.md). The accounting engine was not changed.
- Fixed: a progress bar stayed on the screen after an error. New: the tool can use the full width.

### Tool 02: Invoice to Accounting

- Reads purchase invoices from PDFs, scans and photos in the browser, and stores them for review. New migration 0006, on local databases only.
- The document stands beside the figures. Doubtful fields have to be compared, and sums have to match, before an invoice can be approved. The server and the database check it again.
- Duplicates, corrections with a history, ledger names for each company, entry by hand, Tally XML and CSV.
- [58 checks in a browser](../testing/TOOL-02-MANUAL-TEST-REPORT.md). It makes no claim about GST law, and the import into a real Tally Prime is untested.
- Fixed: lists could show their old state when a person came back to them.

### Tool 03: GST Reconciliation Assistant

- Compares a purchase register (Excel or CSV) or the approved invoices with a GSTR-2B file (JSON or Excel). It names what matches, what differs and what is missing on either side. New migration 0007, on local databases only.
- People confirm or refuse suggested pairs, write down the next step, copy a message for the supplier, finish a month and export it. Notes stay when the files are replaced.
- Its saved results are "working papers", a table with row-level security that the next assistant tools share.
- [35 checks in a browser](../testing/TOOL-03-MANUAL-TEST-REPORT.md) with synthetic files. No file from the real GST portal was available. It files nothing and does not decide about a credit.
- The overview offers "Choose a tool" when a workspace has several.

### Tool 04: Bank Reconciliation

- Compares a bank statement with the bank ledger, both as Excel or CSV. Finds matches by amount, reference number, name and days, suggests sums of several entries, and points at entries on the wrong side or booked twice. New migration 0008 with the registry entry, on local databases only.
- People accept or refuse suggestions, match by hand when both sums are equal, and take matches apart. Open entries go along into the next month.
- Exports the reconciliation statement, all entries, and the entries that the books lack in a form that Statement to Tally reads.
- [36 checks in a browser](../testing/TOOL-04-MANUAL-TEST-REPORT.md) with synthetic files.

### Tool 05: TDS Assistant

- Calculates the tax to deduct at source for each payee of a tax year under section 393 of the Income-tax Act 2025, and compares it with what was deducted. Follows the limits for a bill, a month and a year, a missing PAN, and rates from certificates. New migration 0009 with the registry entry, on local databases only.
- Suggests what a payment is for from the expense ledger; a person decides. Rates and limits can be changed and have to be confirmed in each check.
- Shows what is due for each month, late payments and an estimate of the interest. Takes a list as Excel or CSV, or the invoices approved in Tool 02.
- [36 checks in a browser](../testing/TOOL-05-MANUAL-TEST-REPORT.md) with a synthetic list. The report names the sources of the rates.

### Tool 06: Ledger Cleanup Assistant

- Finds ledgers that exist twice, are in an unusual group, have a balance on the unusual side or are not used. Reads Excel, CSV and the masters that Tally exports as XML. New migration 0010 with the registry entry, on local databases only.
- A person decides: merge, rename, move, delete or leave. Plans that cannot work are marked, and the sum of all balances never changes. The next list shows what is done.
- Exports the plan, the findings and the list as it should look afterwards. It writes nothing for import, so it cannot damage books.
- Text files with two bytes for each letter can now be read in all assistant tools.
- [35 checks in a browser](../testing/TOOL-06-MANUAL-TEST-REPORT.md) with synthetic files.
- The page that says why a tool cannot be opened now has a heading.

### Preparing the launch

- The owner decided to go to production without staging. [Launch report](../production/DIRECT-PRODUCTION-LAUNCH-REPORT.md), [release runbook](../runbooks/production-release.md). Nothing is deployed.
- New: `deploy/` runs all five programs from one image on one server, behind Caddy with automatic certificates. `node deploy/smoke.ts` builds it and uses it in a browser, also in CI.
- New: backups are encrypted, and stored documents are copied and restored as well. A hosted project is not backed up without a passphrase. Old backups can be removed after a number of days.
- New: errors can go to a chat channel, and the worker can call a watching service every minute.
- Migrations 0005 to 0010 were rehearsed on a restored copy of the production backup. They are not applied.
- Fixed: the mail library had published weaknesses (`nodemailer` 8, now 10.6).

## 2026-12-28

### Tools 07 to 10

- Party Ledger Reconciliation, Duplicate Invoice Detector, Trial Balance Analyzer and Sales & Purchase Register Analyzer. Each has its own calculation with unit tests, its own review screen and its own exports. Migration 0011 adds their lines to the tool list; it is applied locally only.

### The whole product, designed again

- New character for all three sites: the ruled working paper, one typeface, the answer before the entries. `DESIGN.md` describes it.
- Website: new home page, a page with its own demonstration and a picture of the real screen for each of the ten tools, a page about where data goes.
- Customer app: the Overview begins with the work that waits. Tools stand in the order of the work. Each tool shows its result in the form its question needs. The activity log is written in words and joins repeated events. Billing shows what is in use.
- Admin app: its own menu in ink, what needs attention first, an audit log that can be read, a table of what each role may do, and new pages for plans and system health. No new right and no access to customer files.
- Error pages, 404 pages and recovery in all three apps, from one set of words and parts.
- The pages of a tool share its code. Starting a check and opening its result loads up to 16 KB less.
- Fixed: unknown addresses answered 200 instead of 404.
- Fixed: a damaged spreadsheet was reported as protected by a password.
- Fixed: an expired confirmation link did not say how to get a new one.
- Fixed: on a phone, the bar about an ended session covered the buttons of an open dialog.
