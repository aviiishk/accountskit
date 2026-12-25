# Master progress

Updated 2026-12-25.

**Current phase:** 9, hardening. The production-readiness review and the interface redesign are finished. Everything that can be built safely without the owner's decisions runs locally. **Nothing is deployed, and it is not ready for production.**

| Phase | Status |
|---|---|
| 0 Discovery and baseline | Implemented and tested |
| 1 Foundation, CI | Implemented and tested |
| 2 Identity, tenancy, database | Implemented and tested |
| 3 API, jobs, platform core | Implemented and tested |
| 4 Customer app | Implemented and tested |
| 5 Super admin | Implemented and tested, except the support access screens: the server side is tested, the screens are not |
| 6 Tool 01 integration | Implemented and tested. Accounting engine unchanged |
| 7 Public website | Implemented and tested. Legal pages and contact address require owner approval |
| 8 Billing | Partially implemented: plans, entitlements and signed webhooks. No prices, provider or checkout |
| 8 Accounting integrations | Partially implemented: sync engine only. No real adapter |
| 9 Hardening | Partially implemented: internal review, restore drill, dependency audit, clean-environment test. No staging, load test or outside audit |
| Design | Implemented and tested: [design guide](../../DESIGN.md), all three sites |

## Test status

| Suite | Result on 2026-12-25 |
|---|---|
| Unit, API, database, isolation (`npm test`) | 105 passed |
| Browser (`npm run test:e2e`) | 28 passed. Every page is checked for WCAG 2.2 AA at 320 and 1440 px, and for sideways scrolling at 320, 390, 768, 1024, 1280 and 1440 px, also with wide letters |
| Tool 01 | All 21 suites passed, including the owner's private statements |
| Types, lint, format, builds | Clean |
| `npm audit` | 0 known vulnerabilities (does not cover the libraries bundled in Tool 01) |
| New copy from GitHub, set up with the README | Works from an empty database. Browser and unit tests pass. The missing step, making the sample statements, was added to the README |

Tested in Chrome only. Firefox and Safari are untested.

## What blocks production

| Blocker | Who |
|---|---|
| Hosting, DNS and provider accounts (A-003) | Owner |
| Privacy policy and terms (A-010), contact address (A-012) | Owner, legal |
| How long documents and logs are kept (A-008, A-009) | Owner, legal |
| Old PDF.js and SheetJS in Tool 01 (A-013) | Owner's approval; the tested upgrade is ready to apply |
| A shared rate limit in front of the apps, monitoring and alerts, malware scanning or a decision to go without | Needs hosting first |
| How support checks who someone is (A-014) | Owner |
| Staging, a load test and an outside security review | After the above |

Not blockers, but the owner's: prices and payments (A-004), support access (A-005), email for invitations (A-011), financial charts (A-015), faster security rules (A-016).

## Not implemented

Payments and invoices, real accounting integrations, invitations by email (the inviter shares a link), changing the sign-in email, malware scanning, a shared rate limiter, monitoring and alerts, a dark theme for the platform, charts of revenue, cash flow or profit, tools other than Tool 01.

## Next task

A-013 and A-016 are ready for the owner's yes or no. After hosting is chosen, create staging with [the deployment runbook](../runbooks/deployment.md).

## Commands to resume

```
npm ci && cp -n .env.example .env
npm run stack:up && npm run db:migrate
npm test && npm run build && npm run test:e2e
```
