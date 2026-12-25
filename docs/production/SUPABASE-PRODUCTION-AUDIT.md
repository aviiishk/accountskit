# Supabase production audit

State of the code at commit `3711460`, 2026-12-25, before any change for the hosted project `accountskit-production` (Mumbai, `ap-south-1`). What was done about the findings is in [the readiness report](PRODUCTION-READINESS-REPORT.md).

**Nothing in this audit touched the hosted project.** No credential for it exists on this computer. Statements about hosted behaviour come from two sources, named where they matter:

- **Tested here** means against Supabase's own published images, in a temporary local stack: Postgres `17.6.1.136`, Auth `v2.197.0` with an ES256 key, Storage `v1.112.8`, and the pooler Supavisor `2.10.6`. The hosted service can run other versions and adds a gateway in front.
- **Documented** means Supabase's pages, read on 2026-12-25.

## Conclusion

The architecture fits hosted Supabase and needs no redesign. Sign-in does not need rewriting: the API already checks ES256 tokens through a JWKS address. All four migrations apply on Supabase's Postgres as its real, non-superuser `postgres` role, and all 69 integration tests pass there.

Eight defects were found that local development hides. Three matter before a first migration or a first sign-in: role passwords reach the database log (F1), a connection without `sslmode` is silently unencrypted (F2), and query time limits vanish behind the pooler (F3).

## 1. Architecture as it is

| Question | Answer |
|---|---|
| Supabase Auth, SQL, or Supabase JS? | Auth over REST with `fetch`, Postgres over direct SQL with `pg`, Storage over REST. **The Supabase JS library is not used.** The Data API (PostgREST) is not used |
| Does a browser talk to Supabase? | No. Browser to Next.js server by httpOnly cookies. Next.js server to Auth and to the API with tokens |
| Who checks tokens? | The API, `apps/api/src/app.ts`, with `jose`: signature, issuer, audience `authenticated`, expiry, subject. It refuses anonymous users |
| Which key types? | Either one shared secret (HS256, local) or a JWKS address (ES256, RS256, EdDSA). Exactly one must be set, so a hosted API never accepts HS256 |
| Who separates tenants? | The API checks each permission, and Postgres checks again with row-level security, as the role `ak_api`, which cannot bypass it |
| Where are the tables? | Schema `ak`, 27 tables. Never to be exposed through the Data API. `public` holds only the list of applied migrations |
| Where are documents? | A private folder locally, or a private Supabase bucket. Both sit behind the API |
| Statement to Tally | Runs in the browser. Statements never reach a server. This work does not touch it |

How local development works: `docker-compose.yml` starts Postgres 17.7, Supabase Auth and a mailbox. `npm run dev` starts the five programs. `.env` holds published local values that production refuses to start with.

## 2. Environment variables

[ENVIRONMENT-SETUP.md](../ENVIRONMENT-SETUP.md) describes all 35. A test compares that list with the code. These are the ones that connect to Supabase:

| Concept | Variable | Read by | Secret |
|---|---|---|---|
| Project address, sign-in | `AUTH_URL` | customer app, admin app | No |
| Publishable key | `AUTH_PUBLISHABLE_KEY` | customer app, admin app (server side) | No |
| Token issuer | `AUTH_ISSUER` | API | No |
| JWKS address | `AUTH_JWKS_URL` | API | No |
| Old shared secret | `AUTH_JWT_SECRET` | API, **local only**. Leave it unset when hosted | Yes |
| Project address, storage | `SUPABASE_STORAGE_URL`, `SUPABASE_STORAGE_BUCKET` | API, worker | No |
| Secret key | `SUPABASE_STORAGE_KEY` | API, worker | **Yes** |
| Database as `ak_api` | `DATABASE_URL` | API | **Yes** |
| Database as `ak_worker` | `WORKER_DATABASE_URL` | worker | **Yes** |
| Database as owner | `MIGRATION_DATABASE_URL` | commands only, never a running program | **Yes** |
| Role passwords | `AK_API_DB_PASSWORD`, `AK_WORKER_DB_PASSWORD` | `db:migrate` only | **Yes** |

No separate pool setting is needed. The API opens at most 10 connections, the worker its concurrency plus 2.

**New keys and old keys are not interchangeable.** `sb_publishable_` and `sb_secret_` are not tokens. They go in the `apikey` header only, never in `Authorization` (documented). The code already does this in `packages/auth` and in `storageKeyHeaders` of `packages/files`. The gateway that translates these keys exists only in the hosted service, so this last step is **not tested**.

**Hardcoded local addresses and credentials** are in development and test files only: `docker-compose.yml`, `scripts/local-db-init.sql`, `scripts/dev.ts`, `scripts/demo/`, `scripts/env-check.ts` (local mailbox), `playwright.config.ts`, CI and tests. None is in the code that runs in production.

**Existing production configuration:** `.env.production.example` with empty values. No host, Dockerfile or deployment workflow exists. `statement-to-tally/vercel.json` belongs to the original stand-alone tool.

## 3. What was tested on the hosted-like stack

| Check | Result |
|---|---|
| Migrations 0001 to 0004 as non-superuser `postgres` | Apply. A second run applies nothing |
| Integration tests, 69 | All pass |
| Access for `anon`, `authenticated`, `service_role`, `authenticator` in `ak` | None: no schema use, no table, no function |
| Access of `ak_api` and `ak_worker` to `auth`, `storage`, `vault` | None |
| `security definer` functions, 29 | Every one has a fixed empty `search_path`. None can be run by `PUBLIC` |
| Real ES256 token from Supabase Auth | Accepted by the API |
| Token signed with the old HS256 secret, while the JWKS address is set | Refused, 401 |
| Two-step: enrol, code, `aal2` token | Works. The older password-only token is then refused, 403 |
| Pooler, session mode and transaction mode, as `ak_api.<ref>` | Works. 120 mixed requests of 6 people each: no answer went to the wrong person, no user setting was left on a connection |
| Private bucket | Upload and download work through the API. Without a key, with the public key, and with a user's own token: refused |
| `two-step:reset`, which deletes from `auth.mfa_factors` | `postgres` is allowed to |
| Logical backup and restore of `ak` | Works, with equal policies, grants and rows |

## 4. Findings

| # | Severity | Finding | Evidence | Plan |
|---|---|---|---|---|
| F1 | **High** | `db:migrate` sends the passwords of `ak_api` and `ak_worker` as plain text. Supabase logs every such statement (`log_statement = ddl`), so **the passwords land in the project's Postgres log** | Seen in the log of the test database | Send a SCRAM verifier, not the password |
| F2 | **High** | A database address without `sslmode` connects **unencrypted, with no warning**. `sslmode=no-verify` encrypts without checking the server | `pg_stat_ssl` | Refuse to start against a Supabase address without `sslmode=verify-full` |
| F3 | **High** | The API and worker ask for a 10 second query limit and a 15 second idle limit when they connect. **The pooler drops both**: they become unlimited. One slow query could hold connections for minutes | `current_setting` through the pooler, both modes | Set the limits on the roles themselves, each time `db:migrate` runs |
| F4 | Medium | Deleting a stored object that is already gone answers **400** with `"statusCode":"404"`, not 404. The purge job treats that as a failure. It works oldest first, so one such document would stop all later deletions, and deleted customer documents would stay | Real Storage server | Accept both forms |
| F5 | Medium | Hosted Auth limits requests per IP address (documented), and it sees the app server as **one address for all users**. A `429` while a session is being refreshed **signs the person out**. For codes and links it shows "wrong code" or "link expired" | Read in `packages/auth/src/server.ts` | Treat 429 as "try again", keep the session. Set suitable limits in the dashboard |
| F6 | Medium | When two owners remove each other at once, the second gets **"done" and a false entry in the audit log**, although the database correctly changed nothing. Renaming a workspace has the same gap | A test that failed once in the "before" run | Check that a row changed |
| F7 | Low | With sign-up closed, which is how production must start, the sign-up page says "try again" | Auth answers `signup_disabled` | Say that sign-up is not open |
| F8 | Low | `service_role` can read and change the list of applied migrations through the Data API | Grants on the test database | Revoke it |

Nothing found lets one tenant read another tenant's data.

### Gaps in the tests

- No test covers the JWKS path. All tests use HS256.
- No test walks one matrix of all roles against all tenant tables. Coverage exists, but it is spread over several files.
- `env:check` does not look at the Auth settings that isolation depends on, above all **Confirm email**: an invitation belongs to an email address, so with confirmation off, anyone could register that address and accept it.
- `db:migrate` runs against whatever address it is given, without a preview or a question.

## 5. Risks that remain by design

| Risk | Why | Handling |
|---|---|---|
| The storage key opens everything the Data API and the Auth admin API offer, not just one bucket | Supabase has no narrower key for this REST interface | Only on the API and worker. Turn the Data API off |
| An access token works until it expires, also after sign-out | Tokens are checked without asking Auth | Token life of 600 seconds. Suspending an account or removing a member takes effect at once, because the database is asked each time |
| IP limits count all users together | Forwarding the visitor's address needs the secret key in the web apps (documented) | Raise the limits in the dashboard. Do not put the secret key in the apps for this |
| Free plan: no backups, pause after a week, 500 MB, 1 GB of files | Documented | Manual dumps. No real customer data before backups exist |
| Rate limits of the apps and API count per process | Design | One process each, or a limit at the edge |
| Uploaded files are **not scanned for malware** | Not built | Files are only ever sent as downloads. Decide before customers upload |
| Row-level security runs helper functions per row (A-016) | Design | Load test before growth |

## 6. Dependencies

`pg` 8.23.1, `jose` 6.3.1, `hono`, `zod`, Next.js 16. No new package is needed. Outside the repository: the Supabase project, a mail provider, a domain, hosting. None of the last three exists yet.

## 7. Integration plan

1. Fix F1 to F8, each with a test that fails without the fix. No new migration is needed: role settings, like role passwords, belong to the server and not to a dump, so `db:migrate` sets them on every run. Migrations 0001 to 0004 are not edited.
2. Make `db:migrate` show a plan, and refuse a hosted database unless its project reference is typed out.
3. Extend `env:check`: TLS, time limits, Auth settings, bucket limits.
4. Add tests for ES256 through JWKS and a matrix of roles and tables.
5. Write the configuration guide, the migration plan and the readiness report.
6. Repeat all tests, locally and on the hosted-like stack.
7. **Stop.** Applying migrations, creating users, opening sign-up and deploying each need the owner's approval.

Not planned, because the audit shows no need: a new sign-in system, the Supabase JS library, moving tables to `public`, policies on `storage.objects`, a different storage service.
