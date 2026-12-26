# Direct production launch report

2026-12-26, branch `feature/accounting-tools`. The owner decided to go to production without staging.

## Verdict

**Not launched, and not ready for customers yet.** The code is tested, and the release now runs as a whole on one computer. What is missing is mostly outside the code: a domain, a server, a mail provider, legal texts, a daily backup, and the owner's approvals in [section 14](#14-owner-approvals-required).

**Nothing in production was changed for this report.** The hosted project was only read.

| Label | Meaning here |
|---|---|
| COMPLETE | Done, nothing left to do |
| VERIFIED | Tested on 2026-12-26, on this computer or by reading the hosted project, as the note says |
| BLOCKED | Waits for something else |
| NEEDS APPROVAL | Ready, but only the owner may do it |
| NOT IMPLEMENTED | Does not exist |
| NOT TESTED | Exists, but this was never tried |

## 1. Repository and branch status

| Item | Status | Note |
|---|---|---|
| Repository | VERIFIED | `aviiishk/accountskit`, public by the owner's choice. No private file or key is tracked |
| `main` | VERIFIED | `3711460`. Has none of the production work and none of Tools 02 to 06 |
| `feature/production-supabase-integration` | VERIFIED | `11ddf73`, 13 commits ahead of `main` |
| `feature/accounting-tools` | VERIFIED | Built on the branch above: Tools 02 to 06 and the launch work of this report. It is what production would run |
| Protection of `main` | NEEDS APPROVAL | **`main` is not protected on GitHub.** Anyone with write access could push to it or delete it |

## 2. Latest GitHub commits and PR status

| Pull request | Status | Note |
|---|---|---|
| 1: `feature/production-supabase-integration` into `main` | NEEDS APPROVAL | Open, green, not merged |
| `feature/accounting-tools` | NEEDS APPROVAL | **No pull request exists**, so CI has never run on it. The owner opens it with a prepared link |

Merging pull request 1 brings the hosted Supabase integration into `main`: encrypted connections, checked settings, backup and restore. The second one brings the five new tools, migrations 0005 to 0010, the release files and this report. Merging deploys nothing and applies no migration.

## 3. CI results

| Check | Pull request 1 (`11ddf73`) | This branch |
|---|---|---|
| Types, lint, format, unit, API, database, isolation | VERIFIED, green | NOT TESTED in CI |
| Browser tests | VERIFIED, green | NOT TESTED in CI |
| Tool 01 suites | VERIFIED, green | NOT TESTED in CI |
| Privacy | VERIFIED, green | NOT TESTED in CI |
| Release image, started and used (new) | - | NOT TESTED in CI |

The same checks on this computer, for this branch:

| Check | Result |
|---|---|
| Unit, API, database and isolation tests | 358 of 358 |
| The API and database tests again, on Supabase's own Postgres 17.12, the version of production | 119 of 119 |
| Browser tests, three sites, with accessibility and small screens | 50 of 50 |
| Tool 01, all 21 suites | All pass. One speed limit was missed in the first run (55 ms instead of 50), right after the browser tests; alone, it passed four times out of four |
| Release image behind https, used in a browser | 26 of 26 |
| Backup, encryption and restore between two throwaway projects | 28 of 28 |
| Types, lint, format, three builds, privacy check | Clean |
| Known weaknesses in packages (`npm audit`) | 0, after one repair ([section 6](#6-security-findings)) |

No test was changed or removed to get a result, and none was skipped. CI leaves out three Tool 01 suites: one needs the owner's private statements, two measure speed. They run on this computer.

## 4. Production infrastructure status

Read from `accountskit-production` on 2026-12-26. Nothing was changed.

| Item | Status | Found |
|---|---|---|
| Database | VERIFIED | PostgreSQL 17.12, encrypted connections only, 12 MB. 15 of 60 connections in use |
| Content | VERIFIED | No user, workspace, company, audit event or document |
| Program roles | VERIFIED | `ak_api` and `ak_worker`: no superuser, cannot skip row-level security, queries stop after 10 seconds, forgotten transactions after 15 |
| Row-level security, functions, triggers | VERIFIED | As migrations 0001 to 0004 made them |
| Data API | VERIFIED | Does not offer the schema `ak`. The list of migrations is refused to the public key. **It is still on**, and nothing needs it |
| Sign-in | VERIFIED | Sign-up closed, email addresses must be confirmed, only email and password, no anonymous access |
| Signing keys | VERIFIED | ES256 key published, as the API expects |
| Two-step, token life, rotation, email templates, redirect address | NOT TESTED | Only the dashboard shows them. The last two need the domain |
| Document bucket | VERIFIED | Private, and the public key cannot see it. **No size limit and no list of file types** |
| Settings in `.env.production` | BLOCKED | Complete, except for the addresses that need a domain |

## 5. Database migration status

| Item | Status | Note |
|---|---|---|
| 0001 to 0004 | COMPLETE | Applied on 2026-12-26 with approval. Checksums equal the repository |
| 0005 to 0010 | NEEDS APPROVAL | **Not applied.** They only add: 6 tables, 16 policies, 4 functions, 3 triggers. Nothing that exists changes |
| Rehearsal | VERIFIED | On a restored copy of the real production backup: applied in 0.2 seconds, 19 of 19 checks true, nothing lost |
| Going back | - | No undo command. While the project is empty this risks nothing |

Contents, impact, limits and steps: [the plan](PRODUCTION-MIGRATION-PLAN.md#0005-to-0010).

## 6. Security findings

### Found and fixed today

| Finding | Severity | What was done |
|---|---|---|
| The library that sends invitations had published weaknesses, among them one that lets a crafted address block it | High | Updated from `nodemailer` 8 to 10.6. Sending tried against the local mailbox. CI would have failed on it |
| The new reverse proxy wrote tool tickets into its log. A ticket opens a tool's program files for 8 to 12 hours, never customer data | Low | Tokens and everything behind a question mark are hidden. The release check now looks for this |
| A hosted backup was stored without encryption | High, once customers exist | It is refused without a passphrase now |

### Open

| Finding | Severity | Decision |
|---|---|---|
| **Uploads are not scanned for malware** | Medium | They are never opened on the server, always downloaded as files, and the type is checked by content. Scanning needs about 1 GB more memory. Owner: scan, or accept in writing |
| Tool 01 ships old versions of PDF.js and SheetJS with known weaknesses | Medium | They run on a separate address without access to the session. The newer versions gave identical results in a trial. Waits for approval (A-013) |
| Request limits count in each program's memory | Low with one server | Run one copy. A second one needs a shared limit |
| The Data API is on | Low | Turn it off after checking sign-in and storage |
| No outside security review | - | The tests were written by the same hand as the code |
| Row-level security for staff slows down with many rows (A-016) | Low today | Before thousands of customers |

### Checked areas

All of these are tested on this computer with Supabase's own sign-in server, not on the hosted project.

| Area | Status | Evidence |
|---|---|---|
| Registration, sign-in, email confirmation, password reset | VERIFIED | Browser tests |
| Sessions, expiry, refresh, sign-out | VERIFIED | `session.test.ts`, `jwks.test.ts`, `auth.test.ts` |
| Cookies: `HttpOnly`, `Secure`, `SameSite`, `__Host-` | VERIFIED | Release check, over https |
| Two-step for staff: required for a role, new code after 12 hours | VERIFIED | `hardening.test.ts`, `admin.test.ts` |
| Every customer role and staff role against every table, own and foreign | VERIFIED | `role-matrix.test.ts` |
| Tenants kept apart, through the API and directly in the database | VERIFIED | `tenancy.test.ts`, `isolation.spec.ts` |
| Access for each company | VERIFIED | `tenancy.test.ts` |
| Invitations: bound to the address, once, 7 days, end with the sender's rights | VERIFIED | `tenancy.test.ts`, `hardening.test.ts` |
| Change of email address, leaving a workspace, last owner stays | VERIFIED | `customer.spec.ts`, `workspace-life.test.ts` |
| Handing over a workspace | VERIFIED | An owner can make another member owner. Two owners cannot remove each other at once |
| Audit log cannot be changed or emptied | VERIFIED | `tenancy.test.ts`, `hardening.test.ts` |
| Request limits, also with a forged address | VERIFIED | `auth.test.ts`, release check |
| Requests from other sites, scripts in pages, takeover of the tool frame | VERIFIED | `session.test.ts`, `isolation.spec.ts` |
| Uploads: type by content, 10 MB, storage limit | VERIFIED | `tenancy.test.ts`, `hardening.test.ts` |
| Error messages without inner details, logs without personal data | VERIFIED | `auth.test.ts`, release check |
| **Platform staff and customer records** | VERIFIED | A super admin cannot open or list customer documents, invoices or working papers |
| Support access | VERIFIED | **Off**, and it stays off until its policy is approved (A-005) |

## 7. Tool-by-tool validation results

Each tool was used in a real browser with made-up files, and the results were compared with figures calculated separately.

| Tool | Guided session | Status | Report |
|---|---|---|---|
| 01 Statement to Tally | 233 checks, 21 suites, private statements included | VERIFIED | [Report](../testing/TOOL-01-MANUAL-TEST-REPORT.md) |
| 02 Invoice to Accounting | 58 checks | VERIFIED | [Report](../testing/TOOL-02-MANUAL-TEST-REPORT.md) |
| 03 GST Reconciliation Assistant | 35 checks | VERIFIED | [Report](../testing/TOOL-03-MANUAL-TEST-REPORT.md) |
| 04 Bank Reconciliation | 36 checks | VERIFIED | [Report](../testing/TOOL-04-MANUAL-TEST-REPORT.md) |
| 05 TDS Assistant | 36 checks | VERIFIED as software, **NOT TESTED as tax advice** | [Report](../testing/TOOL-05-MANUAL-TEST-REPORT.md) |
| 06 Ledger Cleanup Assistant | 35 checks | VERIFIED | [Report](../testing/TOOL-06-MANUAL-TEST-REPORT.md) |

The sessions were run on 2026-12-25 and 2026-12-26. Since then no file of a tool has changed, and the automatic tests of all tools were repeated for this report.

What the owner asked to be checked:

- **Tool 01** works in the browser alone. A test records every request while a statement is converted: nothing leaves the browser. Its accounting engine was not changed.
- **Tool 02** creates entries only from invoices that a person approved, and an approved invoice is locked, also against direct changes in the database.
- **Tool 03** compares. It does not file a return and does not decide about input tax credit.
- **Tool 06** changes nothing in the customer's books. It has no connection to Tally. It reads a list, keeps a person's decisions and exports a plan that somebody carries out by hand.

### What was not tried with real files

| Gap | Tools | Why it matters |
|---|---|---|
| Import into a real Tally Prime | 01, 02 | **The most important gap.** Structure, amounts, signs and dates of the XML were checked. Tally's own acceptance was not |
| A GSTR-2B file from the GST portal | 03 | Column and field names could differ |
| Exports of a real Tally Prime | 03, 04, 05, 06 | Headings could differ. Then the tool asks for the column |
| Real supplier invoices | 02 | Layouts vary more than the eight test documents |
| Statements of more banks | 01, 04 | Checked with the owner's private statements and made-up ones |

**Needs a tax professional before customers rely on it:** every rate, threshold and due date of Tool 05, how it treats missing PANs and payments that cross a threshold, and the wording of Tool 03 about input tax credit.

**Waits for approval:** scanned statements in Tool 01 sometimes keep a stray mark in front of a ledger name (`'SHARMA TRADERS`). Removing it would change names in Tally exports, so it was not touched.

## 8. Backup and restore readiness

| Item | Status | Note |
|---|---|---|
| Backup of the database with accounts | VERIFIED | Tried on the hosted project |
| Encryption | VERIFIED | AES-256-GCM. A wrong passphrase, a changed byte and a file from another backup are refused |
| Stored documents | VERIFIED | New: copied once, encrypted, compared with the database. Tried with local storage only |
| Check of a backup | VERIFIED | `--verify` opens everything |
| Removing old backups | VERIFIED | Never the newest seven, never an unencrypted one |
| Restore of accounts, data and documents into a new project | VERIFIED | Between throwaway projects: old password, two-step code and document all worked |
| Restore into a real hosted project | NOT TESTED | Needs a second free Supabase project |
| Daily schedule and a copy in a second place | NEEDS APPROVAL | [Prepared](../runbooks/database-restore.md#every-day), not set up. It stores the database password on a computer |
| Goals for lost work and downtime | NEEDS APPROVAL | [Proposed](../runbooks/database-restore.md#proposed-goals): 24 hours and 4 hours |

The two backups made before today are untouched. **Recovery is not production-ready** before the restore into a real project has passed and the daily backup runs.

## 9. Email and billing readiness

| Item | Status | Note |
|---|---|---|
| Emails for sign-up, password and address change | BLOCKED | Built and tested locally. Supabase's own mail server writes only to your Supabase team. **No customer can register without a mail provider** |
| Invitations by email | BLOCKED | Built and tested locally. Until a provider is set, the inviter shares a link |
| Verification of the sender's domain | BLOCKED | Needs the domain |
| Notices inside the app | VERIFIED | Tested. No email is sent for them |
| Plans and entitlements | VERIFIED | Every workspace gets "Early access" with all six tools, without a price |
| Payment provider, prices, checkout, invoices, tax on them | NOT IMPLEMENTED | Nothing is charged. A signed receiver for payment events exists and is off. No real provider was tried |
| Privacy policy, terms, contact address | NEEDS APPROVAL | Drafts, marked as such. The server stores invoices and working papers, and the policy must say so |

## 10. Hosting and DNS readiness

| Item | Status | Note |
|---|---|---|
| Domain | NEEDS APPROVAL | **`accountskit.com` is not registered** (checked in the registry today), nor is `accountskit.in`. Anyone could take them |
| DNS | BLOCKED | Five names: the domain, `app`, `tools`, `admin`, `api`. `tools` is extra and needed: tools run there, away from the session |
| Release files | VERIFIED | [`deploy/`](../../deploy): one image, five programs, Caddy with automatic certificates. Programs have no rights, cannot write and know only their own secrets |
| Server | NEEDS APPROVAL | None chosen. No host has been tried |

### Options

Prices are from the providers' pages on 2026-12-26, without tax.

| | A. AWS Lightsail, Mumbai | B. DigitalOcean, Bangalore | C. Vercel for the sites, a second host for API and worker |
|---|---|---|---|
| Price a month | $12 (2 GB) or $24 (4 GB) | $12 (2 GB, 1 processor) or $24 (4 GB, 2 processors) | $20 for each person at Vercel, plus the second host |
| Close to the database | Same city | India | Depends |
| Fits the release files | Yes | Yes | No. It would need work and new tests |
| Note | Mumbai includes half of the listed data transfer | Server backups cost 20% more, and are not needed | Vercel's free plan forbids commercial use |

**Recommended: A with 2 GB.** It is the cheapest that fits, and next to the database. The memory limits of all programs add up to 2 GB. It can grow later.

### What a month costs

| Part | To try it with invited people | Before the first paying customer |
|---|---|---|
| Server | $12 | $12 to $24 |
| Supabase | $0. Sleeps after a week without use, no backups, 1 GB of documents | From $25. Never sleeps, daily backups for 7 days, 100 GB |
| Mail provider, Resend | $0 for 100 a day and 3,000 a month | The same, until it is too little |
| Watching | $0, free plans | $0 |
| Domain | About $1 (about $11 a year for a `.com`) | About $1 |
| **Together** | **About $13** | **About $38 to $50** |

Return to any point in time costs $100 a month more at Supabase. It is not needed to start.

Sources: [AWS Lightsail](https://aws.amazon.com/lightsail/pricing), [DigitalOcean](https://www.digitalocean.com/pricing/droplets), [Supabase](https://supabase.com/pricing.md), [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines) and [Vercel Pro](https://vercel.com/docs/plans/pro-plan), [Resend](https://resend.com/pricing.md). The price of the domain is from comparison sites; look at the registrar's own page.

## 11. Monitoring readiness

| Item | Status | Note |
|---|---|---|
| Structured logs without personal data | VERIFIED | Also in the release check |
| Health of the API and the database | VERIFIED | `/api/v1/health/ready` |
| Errors and jobs that failed for good, sent to a chat channel | VERIFIED | New. Tested with a stand-in. Needs the address of a channel |
| Alarm when the worker is silent | VERIFIED | New. Tested with a stand-in. Needs an account at a watching service |
| Restart after a crash, limits for memory and logs | VERIFIED | In the release files. A real crash on a server was not tried |
| Uptime alarm | BLOCKED | Needs the domain and an account |
| Error tracker with history, such as Sentry | NOT IMPLEMENTED | Not needed to start |
| Speed under load | NOT TESTED | Speed of single pages and tools is measured, many people at once are not |
| Empty, loading, error and permission states on phone, tablet and desktop | VERIFIED | Browser tests from 320 to 1440 pixels, in Chrome. **Firefox and Safari are not tested** |

## 12. Deployment status

**NEEDS APPROVAL. Nothing is deployed.** Steps, checks and the way back: [the release runbook](../runbooks/production-release.md).

## 13. Remaining blockers

Nobody can use the product before these are done:

1. Merge of both pull requests, with green CI.
2. Migrations 0005 to 0010.
3. Domain, server and DNS.
4. Mail provider with a verified domain.
5. Site URL, redirect address and email templates in Supabase.

No real customer data before these are done as well:

6. A daily encrypted backup with a copy elsewhere, and one restore into a real project.
7. Approved privacy policy, terms and contact address.
8. A decision about malware scanning.
9. One import of Tool 01 and Tool 02 files into a real Tally Prime.
10. A tax professional's check of Tool 05. Until then its stage can be set to maintenance in the admin app.

## 14. Owner approvals required

| | Approval | What happens |
|---|---|---|
| 1 | Protect `main` on GitHub: pull requests and green checks required | A setting. Free for a public repository |
| 2 | Open the pull request of `feature/accounting-tools` | CI runs. Nothing is merged |
| 3 | Merge pull request 1, then the second one | `main` holds the whole product. Nothing is deployed |
| 4 | Apply 0005 to 0010 to `accountskit-production` | [Plan](PRODUCTION-MIGRATION-PLAN.md#0005-to-0010) |
| 5 | Buy the domain | About $11 a year |
| 6 | Rent the server | From $12 a month |
| 7 | Open an account at a mail provider, and connect it | Free to start |
| 8 | Change Supabase settings: bucket limits, Data API off, site URL, redirect, templates, token life | No cost |
| 9 | Set up the daily backup, and the goals for lost work and downtime | No cost |
| 10 | A second free Supabase project for one restore | No cost, deleted afterwards |
| 11 | Uploads without malware scanning, or with | Scanning needs the 4 GB server |
| 12 | Privacy policy, terms, contact address | A lawyer should read them |
| 13 | Newer PDF.js and SheetJS in Tool 01 | [Trial](../security/tool-01-library-upgrade.md): identical results |
| 14 | Remove the stray mark in Tool 01's scanned names | Changes some ledger names in exports |
| 15 | Deployment, first staff account, open sign-up | Three separate decisions, at the end |

## 15. Recommended next action

1. **Today:** open the pull request of `feature/accounting-tools`, so that CI runs on everything, and protect `main`.
2. **Today:** register the domain before somebody else does.
3. Then approve the merges and the six migrations. Both are prepared, and the project is still empty, so this is the safest moment.
4. Import one Tool 01 file and one Tool 02 file into a real Tally Prime. It takes minutes and closes the most important gap.
