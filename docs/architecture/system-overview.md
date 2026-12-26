# System overview

```
Browser ── website (static)
   │
   ├── customer app ─┐  httpOnly cookies    ┌─ Supabase Auth (sign-in, email, two-step)
   ├── admin app ────┤ ───────────────────► │
   │                 └─ access token ─────► API ──► PostgreSQL (role ak_api, row-level security)
   │                                         │           ▲
   │                                         └► file storage   worker (role ak_worker) ── jobs
   ├── Tool 01, in a frame of the customer app: reads statements in the browser only
   ├── document reader, in a frame: reads and shows invoices for Tool 02, which stores them through the API
   └── sheet reader, in a frame: reads Excel files for Tools 03 to 06
```

## A request, step by step

1. The browser calls `/api/v1/...` on the app it is using, with its session cookies.
2. The app checks that a change comes from its own pages, refreshes the access token when needed, and forwards the call. Tokens never reach browser scripts.
3. The API verifies the token's signature, issuer, audience and expiry, applies the rate limit, and validates the input.
4. `packages/platform-core` opens a transaction, sets the verified user for that transaction, and checks the permission.
5. PostgreSQL checks again. Row-level security applies to every table, and the API's role cannot bypass it.
6. An important change writes its audit event in the same transaction.

Errors always have the form `{ error: { code, message, requestId, details } }`.

## Opening a tool

`POST /api/launch/:slug` asks the API, which checks the tool's stage, visibility, installation and entitlement, the person's permission, and access to the company. It then records the launch and signs a ticket for 8 hours. The ticket is stored in an httpOnly cookie that is sent only for that tool and company. The files come from `statement-to-tally/` unchanged, plus one script that separates browser storage by person and company. The page may fetch only the tools' own files, so it can contact neither other sites nor the API.

Losing access stops new launches at once. A tool that is already open keeps working until its ticket ends, on data that is already in that browser.

## Invoice to Accounting

1. The app uploads the file to document storage, and gives it to the document reader. The reader takes the text of a PDF, or reads a scan with OCR, in the browser.
2. `packages/accounting` finds the fields, says how sure it is of each, and the app saves the invoice for review. No outside service sees the document.
3. A person compares and corrects. Each save names the version it started from, so two people cannot overwrite each other.
4. Approval repeats all checks on the server. The database refuses an approved invoice whose sums do not match, and refuses changes to its figures.
5. The server writes Tally XML or CSV from approved invoices only. An invoice keeps its voucher ID when it is corrected and exported again.

## GST Reconciliation Assistant

1. The browser reads GSTR-2B (JSON or Excel) and the purchase register (Excel or CSV), or asks the API for the approved invoices of those days. An Excel file is opened only in the sheet reader, on the tools' origin.
2. `packages/accounting` turns both into the same kind of document and compares them. The app saves the documents, the decisions and the notes as one working paper. The comparison itself is not saved: it is calculated again from them, in the browser and for the export on the server.
3. A save names the version it started from. A finished paper is locked in the database until somebody opens it again.

## Bank Reconciliation

It works the same way, with a bank statement and a bank ledger. Two entries are matched only when their amounts are equal, so every match leaves the difference between the two balances as it was. That is why the reconciliation statement always closes, except for what was already different before the first day. The next month takes the open entries of the last one along.

## TDS Assistant

It works the same way, with one list: the payments of a tax year. The rates and limits are copied into each check, so a later change of the defaults never changes an old result, and a person confirms them there. The tax is calculated again from the payments whenever it is shown or exported.

## Ledger Cleanup Assistant

It works the same way, with one list of ledgers. It only plans: nothing is written that an accounting program could import, because a wrong import of masters is hard to undo. A plan that cannot work is marked and left out of the export. Merging adds balances together, so the sum of all balances never changes.

## Background work

The worker takes jobs with `for update skip locked`. Each job has a unique key, a lease, retries with growing delays, and ends as `dead` where admins can see and retry it. Three job types exist: `files.purge` (hourly), `billing.webhook` and `integration.sync`.

## API routes

| Family | Purpose |
|---|---|
| `/health/live`, `/health/ready` | Probes |
| `/me`, `/notifications`, `/invitations/accept` | The signed-in person |
| `/workspaces/:id/...` | Overview, companies, members, invitations, tools, files, invoices, working papers, integrations, billing, audit |
| `/admin/...` | Overview, users, workspaces, tools, access, audit, jobs, support |
| `/webhooks/billing` | Signed provider events. Answers 404 until a secret is set |

All are under `/api/v1`. Input and response types are in `packages/contracts`.
