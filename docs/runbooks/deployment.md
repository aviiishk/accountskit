# Deployment

> **For production, use [the production release runbook](production-release.md).** The owner chose on 2026-12-26 to go without staging. This page explains what each program needs, on any host, and stays for a staging environment.

**Nothing has been deployed.** Local development and CI are the only environments that exist. These are the steps for a first staging environment. Hosting, DNS and provider accounts are the owner's decisions (A-003).

## What must run

| Part | Needs | Reachable by |
|---|---|---|
| Website, customer app, admin app | Node 24 or a Next.js host. The customer app also needs the `statement-to-tally/` folder at runtime, and the website needs it when building | Public, HTTPS only |
| API | Node 24, long-running | The two apps, and the billing provider |
| Worker | Node 24, long-running, one or more | Nobody |
| PostgreSQL 17 and Supabase Auth | A Supabase project | API and worker; the apps' servers for auth |
| File storage | A private Supabase Storage bucket | API and worker |

`FILE_STORAGE_DIR` works only when the API and the worker share a disk. Use the storage bucket when hosted.

## Steps

1. Create a Supabase project for **staging only**. Do not reuse it for production.
2. **Do not add schema `ak` to "Exposed schemas".** Turn off the Data API if nothing else uses it.
3. In Auth settings: require email confirmation, a password length of 10, TOTP on, an access token life of 600 seconds, refresh token rotation on. Set the site URL to the customer app and configure an email provider.
4. Point the email templates at the app's own page, so that link scanners cannot use up the token:
   - Confirm signup: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup`
   - Reset password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
   - Change email address: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change`
5. Choose new passwords for the two database roles, set `MIGRATION_DATABASE_URL`, `AK_API_DB_PASSWORD` and `AK_WORKER_DB_PASSWORD` in `.env.staging`, and run `node --env-file=.env.staging scripts/migrate.ts --project <project>`. For production, follow [the migration plan](../production/PRODUCTION-MIGRATION-PLAN.md) instead. Then remove the migration address from that machine.
6. Fill in a copy of `.env.staging.example` and run `npm run env:check -- --file .env.staging`. Then set the variables below in the host's secret store. The API and worker refuse to start in production with the published local values. [Every variable](../ENVIRONMENT-SETUP.md), [every service](../SERVICE-CONFIGURATION.md).
7. Build with `npm ci && npm run build`. Start the API and worker with `node apps/api/src/main.ts` and `node apps/worker/src/main.ts`, and each web app with `npm start -w <app>`.
8. Put an edge rate limit in front of the apps. The built-in limits count per process.
9. Give the customer app a **second host name for tools**, for example `tools.<domain>` next to `app.<domain>`, and set it as `TOOL_ORIGIN`. Both names lead to the same app. Never use the app's own host name: launches are then refused.
10. The apps read the visitor's address from the last entry of `x-forwarded-for`. Have exactly one trusted proxy set it, or many visitors share one limit.
11. Sign up, confirm the email, turn on two-step verification in Settings, then run `npm run admin:grant -- <email>` once, from a trusted machine.
12. Run the checks below.

| Variable | API | Worker | Customer app | Admin app | Website |
|---|---|---|---|---|---|
| `NODE_ENV=production` | Yes | Yes | Yes | Yes | Yes |
| `DATABASE_URL` (role `ak_api`) | Yes | | | | |
| `WORKER_DATABASE_URL` (role `ak_worker`) | | Yes | | | |
| `AUTH_JWKS_URL`, `AUTH_ISSUER` | Yes | | | | |
| `SIGNING_SECRET` | Yes | | | | |
| `TOOL_TICKET_SECRET` | Yes | | Yes | | |
| `APP_ORIGIN` | Yes | | Yes | | |
| `TOOL_ORIGIN` | | | Yes | | |
| `WORKSPACE_STORAGE_MB` (default 1024) | Yes | | | | |
| `SUPABASE_STORAGE_URL`, `_KEY`, `_BUCKET` | Yes | Yes | | | |
| `API_URL`, `AUTH_URL`, `AUTH_PUBLISHABLE_KEY` | | | Yes | Yes | |
| `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SITE_URL` (when building) | | | | | Yes |

`SUPABASE_STORAGE_KEY` is powerful. It belongs only on the API and the worker, never in a web app.

## Before staging

- [ ] Owner: hosting, two sibling host names (app and tools), an email provider for sign-in mail.
- [ ] Owner: a yes or no to the Tool 01 library upgrade (A-013).
- [ ] New secrets, made for staging only, in the host's secret store.
- [ ] CI is green for the commit that will be deployed.
- [ ] Staging holds no real customer data.

## Before production

- [ ] Staging has passed every check below, in Chrome, Edge, Firefox and Safari, and on a real phone.
- [ ] Privacy policy, terms and contact address are approved and published (A-010, A-012).
- [ ] Retention periods are decided (A-008, A-009), and the way support checks who someone is (A-014).
- [ ] An edge rate limit, uptime checks, and alerts for errors, dead jobs and a silent worker.
- [ ] Malware scanning, or a written decision to go without.
- [ ] Automatic backups with point-in-time recovery, and one restore from them.
- [ ] A load test. Decide on A-016 first, because it changes the result.
- [ ] A security review by someone who did not build this.
- [ ] At least two people hold the super admin role, each with their own two-step verification.

## Checks before opening it to people

- `/api/v1/health/ready` answers 200.
- Sign-up, email confirmation, a tool launch, a document upload and download, and an admin sign-in all work.
- A request to the project's REST address for schema `ak` is refused, and so is one for `ak_migrations`.
- `https://<TOOL_ORIGIN>/sign-in` and `/api/v1/me` answer 404 there.
- With two-step verification on, signing in asks for the code.
- A backup has been restored at least once ([restore runbook](database-restore.md)).
- The owner and a lawyer have approved the privacy and terms pages.

## Going back

Web apps, API and worker: deploy the previous commit. Migrations only add things and are not undone. Fix a bad one with a new migration, or restore a backup.
