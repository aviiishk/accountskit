# Configure `accountskit-production`

For the owner. What to set in the Supabase dashboard, where each value goes, and why. Menu names are from Supabase's pages of 2026-12-25 and can change. **Nothing on this page has been applied yet.**

Never paste a key or a password into a chat, an email, a screenshot or GitHub.

## 1. Values to collect

| Variable | Where in the dashboard | Secret |
|---|---|---|
| `AUTH_URL`, `AUTH_ISSUER` | `https://<project-ref>.supabase.co/auth/v1`. Both exactly the same | No |
| `AUTH_JWKS_URL` | `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` | No |
| `SUPABASE_STORAGE_URL` | `https://<project-ref>.supabase.co/storage/v1` | No |
| `AUTH_PUBLISHABLE_KEY` | Settings, API Keys, Publishable key: `sb_publishable_...` | No |
| `SUPABASE_STORAGE_KEY` | Settings, API Keys, Secret key: `sb_secret_...` | **Yes.** API and worker only |
| Host in the three database addresses | Connect button, Session pooler. Copy it; it cannot be guessed | No |
| `MIGRATION_DATABASE_URL` | User `postgres.<project-ref>`, with the database password of the project | **Yes.** Only while migrating |
| `DATABASE_URL`, `WORKER_DATABASE_URL` | Users `ak_api.<project-ref>` and `ak_worker.<project-ref>`, with the passwords you generate | **Yes** |
| `AK_API_DB_PASSWORD`, `AK_WORKER_DB_PASSWORD`, `SIGNING_SECRET`, `TOOL_TICKET_SECRET` | Generate each one: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` | **Yes** |
| Certificate file | Database, Settings, SSL Configuration, Download certificate | No |

`<project-ref>` is the first part of the project's address. Start from [`.env.production.example`](../../.env.production.example).

A complete database address has this shape. The programs refuse to start without the last two settings, because the connection would not be encrypted:

```
postgresql://ROLE.<project-ref>:PASSWORD@POOLER-HOST:5432/postgres?sslmode=verify-full&sslrootcert=PATH-TO-CERTIFICATE
```

### Which connection

| Connection | Use it for |
|---|---|
| Session pooler, port 5432 | **The default**: migrations, one API and one worker. Works on every network |
| Transaction pooler, port 6543 | API and worker, once several copies of the API run. Never migrations |
| Direct, `db.<project-ref>.supabase.co` | Only where the network has IPv6, unless you pay for an add-on. Do not |

On the free plan the pooler opens at most 15 connections for each role. The API uses at most 10 and the worker 6. A second copy of the API in session mode would pass the limit.

## 2. Sign-in

Under Authentication:

| Setting | Value | Why |
|---|---|---|
| Allow new users to sign up | **Off until you launch** | Opening sign-up is a separate decision |
| Confirm email | **On** | An invitation belongs to an email address. Without this, anyone could register an address and take its invitations |
| Allow anonymous sign-ins | Off | The API refuses them anyway |
| Other sign-in providers | Off | Only email and password are built |
| Minimum password length | 10 | The same as in the app |
| Secure email change | On | Both addresses must agree |
| Secure password change; Require current password | Off | The app asks for the current password itself. With these on, its password form can fail |
| CAPTCHA protection | Off | The sign-in form cannot answer one yet, so everybody would be locked out |
| Multi-factor: app authenticator (TOTP) | On, enrol and verify | Staff cannot work without it |
| Multi-factor: recovery codes | On, enrol and verify, if the dashboard offers it. **Not checked yet for the hosted project** | A customer who lost a phone gets in without an operator |
| Multi-factor: phone | Off | It costs money, and is not built |
| Access token life | 600 seconds | A stolen token ends soon |
| Refresh token rotation and reuse detection | On, interval 10 seconds | Finds stolen sessions |
| Site URL | Exactly the value of `APP_ORIGIN` | Links in emails start with it |
| Redirect URLs | Only `<APP_ORIGIN>/auth/confirm`. No `*` | The app never asks for another address |

Email templates. The app needs its own links; the standard ones would put a session into the address bar:

| Template | Link |
|---|---|
| Confirm sign-up | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup` |
| Reset password | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery` |
| Change email address | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change` |

**Email delivery.** Supabase's own mail server writes only to members of your Supabase team, two messages an hour. Customers need a mail provider, such as Resend, and a domain: [how](../SERVICE-CONFIGURATION.md#email).

**Request limits.** Supabase counts sign-in requests per address, and sees the customer app's server as one address for everybody.

| Limit | Standard | Advice |
|---|---|---|
| Sign-ins and session refreshes | 150 in 5 minutes | Enough for about 300 people at the same time, each refreshing every 10 minutes. Raise it before that |
| Confirmation links | 30 in 5 minutes | Enough to start |
| Sign-ups and password emails | 30 in 5 minutes | Enough to start |
| Two-step codes | 15 a minute | Cannot be changed |

When a limit is reached, people are asked to wait. Nobody is signed out.

## 3. Signing keys

Your project signs with an ECC (P-256) key, and lists the old HS256 key as previously used. That is the state AccountsKit needs. **Change nothing here.** Do not revoke or rotate either key.

- The API accepts only sessions signed with a key that the JWKS address publishes. The old HS256 key is never published there, so nobody can use it to sign a session for AccountsKit.
- Leave `AUTH_JWT_SECRET` empty. The API refuses to start with both.
- After a later rotation, sessions of the previous key stay valid until they expire. The API reads new keys by itself.

**API keys.** Use the new keys. The old `anon` and `service_role` keys are another kind: they are tokens, go into another header, and Supabase plans to retire them in early 2027. The code knows the difference. Never put a secret key into `AUTH_PUBLISHABLE_KEY`: the apps refuse to start.

## 4. Database

| Setting | Value | Why |
|---|---|---|
| Data API (Integrations, Data API) | **Off** | AccountsKit does not use it. Off, a leaked secret key can no longer read tables through it. Sign-in and storage are separate services |
| If it must stay on: exposed schemas | Never `ak` | Tables are only for the API and the worker |
| Automatically expose new tables | Off | The same reason |
| Enforce SSL on incoming connections | On | Refuses unencrypted connections from anywhere |

Nothing needs to be clicked for tables, roles or policies. The migrations make them: [the plan](PRODUCTION-MIGRATION-PLAN.md).

## 5. Storage

Create one bucket:

| Setting | Value |
|---|---|
| Name | `documents` |
| Public bucket | **Off** |
| File size limit | 10 MB |
| Allowed MIME types | `application/pdf`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `text/csv`, `text/plain`, `application/xml`, `image/png`, `image/jpeg` |
| Policies | **None.** Without one, nobody but the secret key can open a file |

How documents are protected:

- A file is stored as `<workspace>/<random id>`. Its name and owner are in the database, where row-level security applies.
- The browser never gets a storage address. It asks the API, which checks the person's permission, gives a link for 60 seconds that works for that person only, and checks again when it is opened.
- The API decides the type from the content, not from the name, and always sends files as downloads.
- **Files are not scanned for malware.**

No existing document needs to move. The local folder holds development files only.

## 6. Your Supabase account

- Turn on two-step verification for every member of the organisation. Whoever enters the dashboard can read every customer's data.
- Keep the number of members small.
- Stay on the free plan until you decide otherwise. Do not add a card, the IPv4 add-on, phone messages or more computing power.

**The free plan makes no backups** and pauses a project after a week without activity. [Make your own](PRODUCTION-MIGRATION-PLAN.md#backup) before real data arrives.

## 7. Check it

```
npm run env:check -- --file .env.production
```

It shows names and results, never a value. It checks that the database connection is encrypted, that the roles obey row-level security and have time limits, that signing keys exist, that email addresses are confirmed, that sign-up is closed, and that the bucket is private. It cannot see the email templates, the site URL, the token life or the Data API switch. Check those four by eye.

The database lines fail until the migrations have run. That is expected.
