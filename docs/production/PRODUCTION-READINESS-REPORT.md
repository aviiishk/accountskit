# Production readiness: hosted Supabase

2026-12-25, branch `feature/production-supabase-integration`. The findings F1 to F8 are described in [the audit](SUPABASE-PRODUCTION-AUDIT.md).

## Verdict

**The code is ready to be connected. Production is not.** Nothing has been applied to `accountskit-production`: no migration, no setting, no user, no key. No value for it exists in this repository or on this computer, so **nothing here has been checked against the hosted project itself.** What could be tested was tested on Supabase's own published images, in a temporary local copy.

| Mark | Meaning |
|---|---|
| READY | Built and tested here |
| NEEDS OWNER ACTION | Only the owner can do it |
| BLOCKED | Waits for something else on this page |
| NOT IMPLEMENTED | Does not exist |

## Status

| Item | State | Note |
|---|---|---|
| Code for hosted sign-in, database and storage | READY | F1 to F8 fixed, each with a test |
| Settings checks (`env:check`) | READY | Refuses unencrypted or wrong-role addresses |
| Local development and Statement to Tally | READY | Unchanged for the user. No file of Statement to Tally was touched |
| Environment template and guides | READY | [Template](../../.env.production.example), [settings](SUPABASE-CONFIGURATION.md) |
| Migration files and plan | READY | [Plan](PRODUCTION-MIGRATION-PLAN.md) |
| Dashboard settings | NEEDS OWNER ACTION | [List](SUPABASE-CONFIGURATION.md) |
| Real values in `.env.production` | NEEDS OWNER ACTION | Never in chat or GitHub |
| **Applying the migrations** | NEEDS OWNER ACTION | Your written approval. **Not applied** |
| Check of the hosted project | BLOCKED | By the three lines above |
| First staff account | BLOCKED | By the migrations and hosting. Creating it needs your approval |
| Domain and hosting | NEEDS OWNER ACTION | Not chosen (A-003) |
| Mail provider for sign-in emails | NEEDS OWNER ACTION | Needs the domain. Until then only your Supabase team gets mail |
| Staging project | NEEDS OWNER ACTION | Strongly advised before production |
| Automatic backups | NEEDS OWNER ACTION | Not on the free plan. `db:backup` works by hand |
| Privacy policy, terms, contact address | NEEDS OWNER ACTION | Drafts (A-010, A-012) |
| Public sign-up | BLOCKED | Must stay closed until launch |
| Malware scanning of uploads | NOT IMPLEMENTED | Decide before customers upload |
| Rate limit shared by several servers | NOT IMPLEMENTED | Use one API process, or a limit at the edge |
| Monitoring and alerts | NOT IMPLEMENTED | Needs hosting |
| CAPTCHA, invitations by email, payments | NOT IMPLEMENTED | Not needed to start |

## Security

### Sign-in

| Topic | State | Evidence |
|---|---|---|
| Email and password, confirmation, password reset | READY | Browser tests with Supabase's own Auth server |
| Refresh, and what happens when Auth is busy | READY | `session.test.ts` |
| Cookies: `HttpOnly`, `SameSite=Lax`, `Secure`, `__Host-` | READY | `session.test.ts` |
| Signature (ES256), issuer, audience, expiry | READY | `jwks.test.ts`, and a real Auth server with an ES256 key |
| Old HS256 sessions | READY | Refused when the JWKS address is set |
| Sign-out | READY | Refresh stops at once. An access token already copied by someone works until it expires: 10 minutes with the advised setting |
| Two-step verification | READY | A password-only session is refused once it is on |
| Staff: two-step required, new code every 12 hours | READY | Checked by the API and by the database |
| Invitations | READY | Bound to the address, single use, 7 days, end with the sender's rights. **Depends on "Confirm email" being on** |
| Redirects after sign-in | READY | Only paths inside the app |

The sign-in system was not rewritten. No signing key was created, changed or revoked.

### Tenants and the database

| Topic | State | Evidence |
|---|---|---|
| Row-level security on all 27 tables | READY | `verify-database.sql`, `role-matrix.test.ts` |
| Super admin, owner, admin, accountant, viewer against every tenant table | READY | `role-matrix.test.ts`: nobody sees or changes another tenant |
| Staff cannot open documents | READY | Not visible to a super admin. Support sees names only, after a second person approves, for at most 4 hours, and the owner is told. Switched off by default |
| Checks on the server, not only on screen | READY | API and database both check |
| Audit log | READY | Cannot be changed, deleted or emptied, not even by the owner role in normal use. The owner role could remove the protection itself |
| Functions with owner rights | READY | 29, all with a fixed search path, none open to everybody |
| SQL injection | READY | Values are always parameters. Column and table names come from fixed lists in the code |
| Encryption | READY | Refused without a checked certificate |
| Pooler | READY | 360 mixed requests of several people through three kinds of connection: no mix-up |

### Storage

| Topic | State |
|---|---|
| Private, one folder for each workspace, access checked twice, links of 60 seconds for one person, 10 MB, type from content | READY |
| The bucket itself, with its own size and type limits | NEEDS OWNER ACTION |
| Malware scanning | NOT IMPLEMENTED |

## Test results

Everything ran on one computer, before the changes (`3711460`) and after.

| Check | Before | After |
|---|---|---|
| Unit and integration tests | 130 of 131: F6 showed itself | **153 of 153** |
| Integration tests on Supabase's Postgres image | 69 of 69 | **81 of 81** |
| Browser tests, all three sites | 43 of 43 | **43 of 43** |
| Statement to Tally, 21 suites | 20 and one timing failure | 20 and one timing failure |
| Types, lint, format, three builds | - | Clean |
| Secret scan and privacy check | - | Clean |

- **Statement to Tally:** each run had one failure that came from load, because other work ran at the same time: "mapping screen" before, and one speed budget after (53 ms against 50). Alone, each passed three times out of three. None of its files changed.
- No expected result of an existing test was changed. Five new tests were run against the old code and failed there, as they should. Two security rules were then broken on purpose, and five tests noticed.
- **Not tested:** the hosted project, the gateway in front of it, email through a real provider, other browsers than Chrome, load.

## Backup and recovery

- `npm run db:backup` works, and its files were restored with equal rows, policies, grants, triggers and functions.
- **Not proven:** moving the sign-in accounts into a new hosted project.
- Without a paid plan there is no automatic backup and no return to a point in time. Everything since your last manual backup would be lost.
- Do not keep real customer data in the project before you have decided how backups are made.

## What the project depends on

| Service | For | State |
|---|---|---|
| Supabase | Database, sign-in, documents | Project exists, empty |
| A mail provider, for example Resend | Confirmation and password emails | Not set up |
| A domain with three names (website, app, tools) and a place for the admin app | Everything public | None |
| Hosting for three Next.js sites, one API, one worker | Running at all | Not chosen. The API and the worker must run all the time |

## Known risks

1. **Differences of the hosted project.** It may run other versions, and it has a gateway that translates the new API keys. That step could not be tested.
2. **The free plan** pauses after a week without activity, and then AccountsKit is down.
3. **The secret storage key** opens far more than documents. Keep it on the API and worker only, and turn the Data API off.
4. **Request limits** count all customers as one address. Raise them before about 300 people use it at once.
5. **Uploads are not scanned.**
6. **Row-level security becomes slow** with many rows (A-016). Test the load before growth.
7. **No outside security review** has taken place. The tests here were written by the same hand as the code.

## What the owner does next

Do these in order. Steps 1 to 6 are safe: no table is made, and nothing becomes public.

1. In your Supabase account, turn on two-step verification.
2. Under Authentication, make the settings of [section 2](SUPABASE-CONFIGURATION.md#2-sign-in). Most important: **sign-up off, confirm email on**. Site URL, redirect and mail wait for your domain.
3. Under Settings, JWT Keys, only look: the current key is ECC (P-256). Change nothing.
4. Turn off the Data API, turn on "Enforce SSL", and download the certificate ([section 4](SUPABASE-CONFIGURATION.md#4-database)).
5. Create the private bucket `documents` ([section 5](SUPABASE-CONFIGURATION.md#5-storage)).
6. Fill in `.env.production` on your computer and run the first two steps of [the migration plan](PRODUCTION-MIGRATION-PLAN.md#steps). Until you have a host, `API_URL` stays a reported problem.
7. **Decide about the migrations.** The output of `--plan` holds no secret and can be shared.
8. After your approval: apply, run `verify-database.sql`, run `env:check` again.
9. Choose the domain, the hosting and the mail provider. Then follow [the deployment runbook](../runbooks/deployment.md).

## Approval checklist

Each line is a separate decision. None has been taken.

- [ ] This branch may be merged into `main`.
- [ ] The migrations 0001 to 0004 may be applied to `accountskit-production`, at commit ____________.
- [ ] `verify-database.sql` said `true` on every line.
- [ ] `env:check` reported no problem for the hosted project.
- [ ] A backup was made and a restore was tried.
- [ ] The first staff account may be created.
- [ ] The applications may be deployed.
- [ ] Uploads are acceptable without malware scanning, or scanning exists.
- [ ] Privacy policy and terms are approved.
- [ ] Real customer data may be entered.
- [ ] Public sign-up may be opened.
