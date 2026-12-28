# Service configuration

What each outside service does for AccountsKit, what is really connected today, and how to set it up. Checked against the code and the providers' own pages on 2026-12-25. Prices and limits change: look again before you rely on them.

## What is connected today

| Service | State | Where in the code |
|---|---|---|
| PostgreSQL | **Works locally**, in Docker, and on Supabase's own Postgres image and pooler. Not yet tried on a hosted project | `packages/database`, `supabase/migrations` |
| Supabase Auth: sign-up, sign-in, password reset, two-step | **Works locally**, with Supabase's own Auth server in Docker, also with ES256 signing keys. Not yet tried hosted | `packages/auth` |
| Document storage | **Works locally**, in a private folder. The Supabase bucket was tested against Supabase's own Storage server in Docker. Not yet tried hosted | `packages/files` |
| Sign-in email | **Works locally**: every message lands in the mailbox at http://localhost:18025. Hosted email is a setting in the Supabase dashboard | `docker-compose.yml` |
| Invitation email | **Works locally** (same mailbox). Hosted, it needs `SMTP_URL` and `EMAIL_FROM`; without them the person who invites gets a link to share (A-011) | `packages/integrations/src/mail.ts` |
| Security notices | In the app only, not by email | `packages/platform-core` |
| Cloudinary | **Not connected.** Settings and a usage check exist. No program uploads or shows a Cloudinary file | `scripts/env-check.ts` |
| Resend | **Not connected in the code.** Works as Supabase's mail server without code | - |
| Payments | Signed webhook receiver only, off. No provider, no prices | `packages/integrations` |
| Turnstile, Sentry, Redis, S3, Razorpay | **Not built** | - |

Tool 01 reads statements inside the browser. It uses none of these services.

## Supabase

Use one project for staging and another for production. The free plan allows two active projects. **For the production project, every setting is in [SUPABASE-CONFIGURATION.md](production/SUPABASE-CONFIGURATION.md)**, with more detail than here.

| Free plan | Limit | What it means here |
|---|---|---|
| Database | 500 MB | Enough to start. The audit log grows without a limit (A-009) |
| File storage | 1 GB in total | Set `WORKSPACE_STORAGE_MB` low, about 50 |
| Monthly users | 50,000 | Enough |
| Data sent out | 5 GB a month | Enough to start |
| Pause | After 1 week without activity | **A paused project means AccountsKit is down** until you resume it |
| Backups | None | Make your own every day before you hold real customer data: [how](runbooks/database-restore.md#every-day) |

### Database

1. Run the migrations with the owner connection: set `MIGRATION_DATABASE_URL`, `AK_API_DB_PASSWORD` and `AK_WORKER_DB_PASSWORD`, then run `node --env-file=.env.staging scripts/migrate.ts --project <project>`. It creates the schema `ak`, the roles `ak_api` and `ak_worker`, and row-level security on every table. There is nothing to click for security policies.
2. **Never add `ak` to the exposed schemas** of the Data API. Turn the Data API off if nothing else uses it.
3. Copy the connection address from the **Connect** button at the top of the project. The free plan's direct address needs IPv6, so most hosts and home connections need the **session pooler** (port 5432). There the user name is `postgres.<project>`. For the two roles use `ak_api.<project>` and `ak_worker.<project>`.
4. Encrypt the connection. Download the certificate under Database, Settings, SSL Configuration, and add `?sslmode=verify-full&sslrootcert=<path to the file>` to the address.

Steps 3 and 4 work with Supabase's own images, and have not been tried on a hosted project. The programs refuse a Supabase address without step 4. `env:check` tells you at once whether they work.

### Sign-in

In the Supabase dashboard, under Authentication:

| Setting | Value |
|---|---|
| Confirm email | On |
| Minimum password length | 10 |
| Two-step with an authenticator app (TOTP) | On, enrol and verify |
| Recovery codes for two-step (`GOTRUE_MFA_RECOVERY_CODES_ENROLL_ENABLED` and `_VERIFY_ENABLED`) | On. While it is off, Settings says that recovery codes are not switched on, and a lost phone needs the operator command |
| Site URL | The value of `APP_ORIGIN` |
| Redirect URLs | Only `<APP_ORIGIN>/auth/confirm` |
| Allow new users to sign up | Off until you launch |
| CAPTCHA protection | Off. The form cannot answer one yet |
| Access token life | 600 seconds |
| Refresh token rotation | On |
| Email template, confirm sign-up | Link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup` |
| Email template, reset password | Link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery` |
| Email template, change email address | Link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change` |

Under Settings, JWT Keys, the project must use **signing keys**, because the API checks sessions with `AUTH_JWKS_URL`. If it still has the old JWT secret, choose to migrate. `env:check` reports a project without signing keys.

**Keys.** AccountsKit uses the newer keys: `sb_publishable_...` for the two apps and `sb_secret_...` for storage. The older `anon` and `service_role` keys also work, but Supabase plans to retire them in early 2027.

### Document storage

Create one bucket named `documents`. **Public bucket: off.** Add no storage policies: only the API and the worker open it, with the secret key, after they have checked the person's permission. Uploads are limited to 10 MB in the API. `env:check` fails if the bucket is public. Give the bucket its own 10 MB limit and [list of file types](production/SUPABASE-CONFIGURATION.md#5-storage).

## Cloudinary

**For:** website pictures, logos, icons, public screenshots, and later profile pictures that are not sensitive.

**Never for:** bank statements, documents, reports, Tally files or anything else that belongs to a customer. Its normal addresses are open to anyone who has the link.

- The free plan gives 25 credits. One credit is 1 GB stored **or** 1 GB delivered **or** 1,000 transformations, all taken from the same 25. It is not 25 GB of storage. Delivery and transformations count over the last 30 days, and storage counts for as long as a file is there.
- With the three values in `.env`, `npm run env:check` shows the credits used and warns from 70 percent.
- Nothing in this repository can upload to Cloudinary, so nothing can use up the plan by accident. Today the website serves its own pictures, and that needs no service.
- Connecting it later takes a reviewed upload command with a size and type limit, and `https://res.cloudinary.com` in the website's `img-src` policy (`apps/website/next.config.ts`).

Cloudinary's pages that we could read do not say what happens when a free account passes its limit. No card is asked for on the free plan, so do not add one.

## Email

Supabase sends the two sign-in emails: confirm your address, and reset your password.

- **Local:** nothing to do. Open http://localhost:18025.
- **Hosted without your own mail server:** Supabase sends only to members of your Supabase team, two messages an hour. That is enough to try staging, but not for customers.
- **Hosted with Resend:** in Supabase, Authentication, Email, SMTP Settings, enter host `smtp.resend.com`, port `465`, user `resend`, and as the password a Resend API key. The sender must be on a domain that you have verified in Resend. Supabase then allows 30 messages an hour; raise it under Rate Limits.

Resend's free plan sends 100 emails a day and 3,000 a month, from up to 3 domains. When that is used up, sending stops with an error.

The API sends invitations itself, through `SMTP_URL` with the sender `EMAIL_FROM`. Security notices are shown in the app only.

## Optional services

None is needed to start, none is connected, and none has a variable. Add one only when its reason is real.

| Service | Reason to add it | Until then |
|---|---|---|
| Cloudflare Turnstile | Robots create accounts | Email confirmation and sign-up limits. Supabase Auth can check Turnstile, but the sign-in form must be changed first |
| Sentry | You have users whose errors you cannot see | The log lines of the API and the worker. `createLogger` has an `onError` hook for it |
| Redis or Upstash | More than one API process | A limit at the edge, for example in Cloudflare |
| Amazon S3 | Documents outgrow Supabase | The Supabase bucket. A new store implements `FileStorage` in `packages/files` |
| Razorpay | Prices are decided (A-004) | No payments |
