# Master progress

Updated 2026-12-25.

**Current phase:** 9, hardening. Everything that can be built safely without the owner's decisions is built and runs locally. Nothing is deployed.

| Phase | Status |
|---|---|
| 0 Discovery and baseline | Implemented and tested |
| 1 Foundation, CI | Implemented and tested |
| 2 Identity, tenancy, database | Implemented and tested |
| 3 API, jobs, platform core | Implemented and tested |
| 4 Customer app | Implemented and tested |
| 5 Super admin | Implemented and tested, except the support access screens: the server side is tested, the screens are not |
| 6 Tool 01 integration | Implemented and tested |
| 7 Public website | Implemented and tested. Legal pages and contact address require owner approval |
| 8 Billing | Partially implemented: plans, entitlements and signed webhooks. No prices, provider or checkout |
| 8 Accounting integrations | Partially implemented: sync engine only. No real adapter |
| 9 Hardening | Partially implemented: internal review, restore drill, dependency audit. No staging, load test or outside audit |

## Test status

| Suite | Result |
|---|---|
| Unit, API, database, isolation (`npm test`) | 77 passed |
| Browser (`npm run test:e2e`) | 21 passed: all three sites, at 360, 820 and 1360 px, with WCAG 2.2 AA checks |
| Tool 01 | All 21 suites passed, none skipped, including the owner's private statements |
| Types, lint, format, builds | Clean |
| `npm audit --omit=dev` | 0 known vulnerabilities (does not cover the libraries bundled in Tool 01) |

## Blocked, waiting for the owner

Hosting and DNS (A-003), prices and payment provider (A-004), support access policy (A-005), retention periods (A-008, A-009), legal text (A-010), email provider (A-011), contact address (A-012), Tool 01 library updates (A-013).

## Not implemented

Payments and invoices, real accounting integrations, invitations by email (the inviter shares a link), changing the sign-in email, malware scanning, a shared rate limiter, monitoring and alerts, dark theme, command menu, charts, tools other than Tool 01.

## Next task

Create a staging environment with [the deployment runbook](../runbooks/deployment.md) once the owner has chosen hosting. Before that, the most useful engineering task is A-013.

## Commands to resume

```
npm ci && cp -n .env.example .env
npm run stack:up && npm run db:migrate
npm test && npm run build && npm run test:e2e
```
