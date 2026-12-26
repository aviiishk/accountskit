# AccountsKit

A workspace for accounting tools. **Statement to Tally** reads a bank statement in the browser, checks every balance and writes Tally Prime XML. **Invoice to Accounting** reads purchase invoices, has a person approve them, and writes Tally Prime XML or CSV. **GST Reconciliation Assistant** compares purchases with a GSTR-2B file and keeps track of what is open. **Bank Reconciliation** compares a statement with the bank ledger and writes the reconciliation statement. **TDS Assistant** calculates the tax to deduct at source for each payee and compares it with what was deducted. **Ledger Cleanup Assistant** finds ledgers that exist twice or are in an unusual group, and writes a plan for cleaning up.

| Part | Where | What it is |
|---|---|---|
| Public website | `apps/website` | Next.js, static pages |
| Customer app | `apps/app` | Next.js; signs people in, runs tools |
| Admin app | `apps/admin` | Next.js; for platform staff, needs two-step verification |
| API | `apps/api` | Hono on Node 24 |
| Worker | `apps/worker` | Background jobs from a PostgreSQL queue |
| Database | `supabase/migrations` | PostgreSQL, schema `ak`, row-level security on every table |
| Tool 01 | `statement-to-tally` | Statement to Tally. Its accounting engine is unmodified |
| Tool 02 | `apps/app/app/(workspace)/tools/invoice-to-accounting`, `packages/accounting`, `tools/document-reader` | Invoice to Accounting |
| Tool 03 | `apps/app/app/(workspace)/tools/gst-reconciliation`, `packages/accounting`, `tools/sheet-reader` | GST Reconciliation Assistant |
| Tool 04 | `apps/app/app/(workspace)/tools/bank-reconciliation`, `packages/accounting`, `tools/sheet-reader` | Bank Reconciliation |
| Tool 05 | `apps/app/app/(workspace)/tools/tds-assistant`, `packages/accounting`, `tools/sheet-reader` | TDS Assistant |
| Tool 06 | `apps/app/app/(workspace)/tools/ledger-cleanup`, `packages/accounting`, `tools/sheet-reader` | Ledger Cleanup Assistant |

## Run it on your computer

You need Node 24, Docker and Chrome.

```
npm ci
cp .env.example .env        # local-only values; .env is git-ignored
npm run stack:up            # PostgreSQL, Supabase Auth and a local mailbox
npm run db:migrate
npm run db:seed:demo        # seven demo accounts with sample data
npm run dev                 # checks the environment, then runs everything
```

Sign in with a demo account: [who they are and where the password is](docs/DEMO-ACCOUNTS.md). `npm run env:check` says what is missing, and [the environment guide](docs/ENVIRONMENT-SETUP.md) explains every setting.

| Address | What |
|---|---|
| http://localhost:3000 | Website |
| http://localhost:3001 | Customer app |
| http://localhost:3002 | Admin app |
| http://localhost:18025 | Mailbox. Confirmation and reset emails arrive here |

To make your own account the first super admin, sign up in the customer app, confirm the email, finish the setup and turn on two-step verification in Settings. Then run `npm run admin:grant -- you@example.com` and sign in to the admin app.

`npm run stack:down` stops the containers and keeps the data.

## Checks

```
npm run format:check && npm run lint && npm run typecheck
npm test                    # unit, API, database and tenant-isolation tests (needs the stack)
npm run build && npm run test:e2e
npx playwright-cli open http://localhost:3001   # click through a page and photograph it
npm run test:tool01         # Tool 01's own suites
bash scripts/check-private-files.sh
bash scripts/restore-drill.sh
npm run db:rehearse-restore # moves people and data into a new project
node deploy/smoke.ts        # builds the release and uses it as on a server
```

The tests read sample statements that are not in Git, because no PDF may be. Make them once, with Python 3:

```
pip install reportlab pillow openpyxl
npm ci --prefix statement-to-tally
cd statement-to-tally/tests
python make-statements.py synthetic
python make-inputs.py synthetic/inputs
```

This also rewrites four small `.xlsx` files that are in Git. Undo that with `git checkout -- synthetic` in the same folder.

## Rules for this repository

- **It is public.** Never commit real statements, customer data or secrets. `scripts/check-private-files.sh` runs in CI.
- Do not edit `statement-to-tally/` to suit the platform. Tests compare each served file with the original.
- A committed migration is never edited. Add a new one.
- The browser never talks to the database, and no service-role key is used by the web apps.

## Documentation

Going online: [the owner checklist](docs/OWNER-ENVIRONMENT-CHECKLIST.md) and [what each service does](docs/SERVICE-CONFIGURATION.md).

Start with [the system overview](docs/architecture/system-overview.md) and [current progress](docs/implementation/MASTER-PROGRESS.md). Read [the design guide](DESIGN.md) before changing a screen. Before any launch, read [the deployment runbook](docs/runbooks/deployment.md) and the [open questions](docs/architecture/assumptions-and-open-questions.md).
