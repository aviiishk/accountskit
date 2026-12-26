# Master progress

Updated 2026-12-26.

**Current phase:** preparing the launch, on the branch `feature/accounting-tools`. State, blockers and approvals: **[launch report](../production/DIRECT-PRODUCTION-LAUNCH-REPORT.md)**. Tools 02 to 06 are finished. The database of `accountskit-production` has the migrations 0001 to 0004 only. **Nothing is deployed, and it is not ready for production.**

| Phase | Status |
|---|---|
| 0 Discovery and baseline | Implemented and tested |
| 1 Foundation, CI | Implemented and tested |
| 2 Identity, tenancy, database | Implemented and tested |
| 3 API, jobs, platform core | Implemented and tested |
| 4 Customer app | Implemented and tested |
| 5 Super admin | Implemented and tested. Support access is off by default; its screens are tested with it switched on |
| 6 Tool 01 integration | Implemented and tested. Accounting engine unchanged |
| Tool 02, Invoice to Accounting | Implemented and tested locally: [report](../testing/TOOL-02-MANUAL-TEST-REPORT.md). Needs migration 0006 in production, which needs the owner's approval. Import into a real Tally Prime untested |
| Tool 03, GST Reconciliation Assistant | Implemented and tested locally: [report](../testing/TOOL-03-MANUAL-TEST-REPORT.md). Needs migration 0007 in production, which needs the owner's approval. Not tried with a GSTR-2B file from the real portal |
| Tool 04, Bank Reconciliation | Implemented and tested locally: [report](../testing/TOOL-04-MANUAL-TEST-REPORT.md). Needs migrations 0007 and 0008 in production, which need the owner's approval. Not tried with exports of a real bank or a real Tally Prime |
| Tool 05, TDS Assistant | Implemented and tested locally: [report](../testing/TOOL-05-MANUAL-TEST-REPORT.md). Needs migrations 0007 and 0009 in production, which need the owner's approval. **A tax professional has to check the rates before customers rely on it** |
| Tool 06, Ledger Cleanup Assistant | Implemented and tested locally: [report](../testing/TOOL-06-MANUAL-TEST-REPORT.md). Needs migrations 0007 and 0010 in production, which need the owner's approval. Not tried with an export of a real Tally Prime |
| 7 Public website | Implemented and tested. Legal pages and contact address require owner approval |
| 8 Billing | Partially implemented: plans, entitlements and signed webhooks. No prices, provider or checkout |
| 8 Accounting integrations | Partially implemented: sync engine only. No real adapter |
| 9 Hardening | Partially implemented: internal review, restore drill, dependency audit, clean-environment test. No staging, load test or outside audit |
| 10 Launch preparation | Release image, encrypted backups with documents, alerts: implemented and tested locally. Domain, server, mail provider and approvals are missing |
| Environment and demo accounts | Implemented and tested locally: [environment guide](../ENVIRONMENT-SETUP.md), [demo accounts](../DEMO-ACCOUNTS.md). |
| Hosted Supabase | Migrations 0001 to 0004 applied on 2026-12-26 with the owner's approval. No user, no data. 0005 and later are local: [readiness report](../production/PRODUCTION-READINESS-REPORT.md) |
| Design | Implemented and tested: [design guide](../../DESIGN.md), all three sites |

## Test status

| Suite | Result on 2026-12-26 |
|---|---|
| Unit, API, database, isolation (`npm test`) | 358 passed |
| Browser (`npm run test:e2e`) | 50 passed, 10 of them with the demo accounts. Every page is checked for WCAG 2.2 AA at 320 and 1440 px, and for sideways scrolling at 320, 390, 768, 1024, 1280 and 1440 px, also with wide letters |
| Release image, started as on a server (`node deploy/smoke.ts`) | 26 of 26 |
| Backup and restore between two throwaway projects | 28 of 28, with a document and encryption |
| Tool 01 | All 21 suites passed on 2026-12-26, including the owner's private statements. [233 checks in a browser](../testing/TOOL-01-MANUAL-TEST-REPORT.md) |
| Tool 02 | [58 checks in a browser](../testing/TOOL-02-MANUAL-TEST-REPORT.md) |
| Tool 03 | [35 checks in a browser](../testing/TOOL-03-MANUAL-TEST-REPORT.md) |
| Tool 04 | [36 checks in a browser](../testing/TOOL-04-MANUAL-TEST-REPORT.md) |
| Tool 05 | [36 checks in a browser](../testing/TOOL-05-MANUAL-TEST-REPORT.md) |
| Tool 06 | [35 checks in a browser](../testing/TOOL-06-MANUAL-TEST-REPORT.md) |
| Admin app | 16 checks in a browser with [a script](../../tests/manual/admin.ts): every page at 1440, 820, 390 and 320 px, and a tool that goes into maintenance and back |
| Types, lint, format, builds | Clean |
| `npm audit` | 0 known vulnerabilities (does not cover the libraries bundled in Tool 01) |
| New copy from GitHub, set up with the README | Works from an empty database. Browser and unit tests pass. The missing step, making the sample statements, was added to the README |

Tested in Chrome only. Firefox and Safari are untested.

## Page weight

Script downloaded, compressed, in KB. Old and new builds were measured in turns on the same computer, data and session.

| Page | Before the redesign | Redesign (`7af214b`) | Now |
|---|---|---|---|
| Customer dashboard | 199 | 381 | 294, of which 120 is the chart engine |
| My Tools | 198 | 258 | 171 |
| Customer sign-in | 158 | 172 | 162 |
| Admin overview | 194 | 373 | 287 on a computer, 167 on a phone until a chart is near |
| Audit log | 194 | 329 | 166 |
| Website home | 151 | 212 | 212 on a wide screen, 159 on a phone |
| Pricing | 151 | 212 | 159 |

The browser tests hold limits on these sizes. On the dashboards only the chart engine (Recharts) is left to save. Drawing the same bars without it would take about 120 KB off, but it is a change of library and therefore the owner's choice.

## What blocks production

| Blocker | Who |
|---|---|
| Hosting, DNS and provider accounts (A-003) | Owner |
| Privacy policy and terms (A-010), contact address (A-012) | Owner, legal |
| How long documents and logs are kept (A-008, A-009) | Owner, legal |
| Old PDF.js and SheetJS in Tool 01 (A-013) | Owner's approval; the tested upgrade is ready to apply |
| Malware scanning or a decision to go without; accounts at a watching service | Owner |
| How support checks who someone is (A-014) | Owner |
| A load test and an outside security review | After the above. The owner decided to go without staging |

Not blockers, but the owner's: prices and payments (A-004), support access (A-005), a mail provider for invitations (A-011), financial charts (A-015), faster security rules (A-016).

## Not implemented

Payments and billing invoices, real accounting integrations, malware scanning, a shared rate limiter for several servers, an error tracker with history, a dark theme for the platform, charts of revenue, cash flow or profit.

## Next task

Review the pull request of `feature/accounting-tools`. Then try the tools with real files, on this computer and not in the repository: a few GSTR-2B files for Tool 03, exports of a bank and of Tally Prime for Tools 01, 02, 04 and 06. A tax professional has to check the rates of Tool 05.

Tool 01 reads a stray mark on scans into a ledger name (`'SHARMA TRADERS`). Removing it changes ledger names in exports, so it waits for the owner's yes.

[What the owner does next for production](../production/PRODUCTION-READINESS-REPORT.md#what-the-owner-does-next).

A-013 and A-016 are ready for the owner's yes or no. After hosting is chosen, follow [the release runbook](../runbooks/production-release.md).

## Commands to resume

```
npm ci && cp -n .env.example .env
npm run stack:up && npm run db:migrate && npm run db:seed:demo
npm run env:check
npm test && npm run build && npm run test:e2e
```
