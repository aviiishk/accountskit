# Production migration plan

For the first migration of `accountskit-production`.

> **APPLIED on 2026-12-26 at 07:30 UTC**, from commit `2aa9aea`, with the owner's written approval. All four files, both roles. `verify-database.sql`: 19 of 19 true. The steps below are kept for staging and as a record. **Do not run them again for production.** The next change is [0005 to 0010](#0005-to-0010), which has its own approval.

Before that, the four files were applied to Supabase's own Postgres images `17.6.1.136` and `17.12.0.013`, as the non-superuser `postgres` role. The hosted project runs `17.12`.

## What will be applied

In this order, each file in one transaction. If one fails, that file leaves nothing behind and the command stops.

| File | sha256 starts with | What it makes |
|---|---|---|
| `0001_platform_schema.sql` | `939aa6c702f6` | Schema `ak`, the roles `ak_api` and `ak_worker` (no sign-in yet, cannot skip row-level security), 27 tables with keys, checks and indexes, 2 trigger functions, the append-only rule of the audit log |
| `0002_access_functions_and_rls.sql` | `99a2e5f6fb34` | Access functions, two guards against self-promotion and a workspace without an owner, row-level security on all tables, 57 policies, and the exact grants of the two roles |
| `0003_catalog.sql` | `f4633904b475` | Reference data: 32 permissions, 11 roles, which role has which permission, Statement to Tally, and the free default plan |
| `0004_hardening.sql` | `5002779ee03a` | Two-step verification on record, invitations that end with their sender's rights, the storage limit, protection of the audit log against emptying |

The command itself also makes `public.ak_migrations`, a list of what was applied. The API roles of Supabase cannot open it. Afterwards it gives `ak_api` and `ak_worker` their passwords and time limits.

**There is no demo or test data in these files.** Demo accounts come from another command, which refuses any database that is not on this computer.

### Fit with hosted Supabase

| Topic | Result |
|---|---|
| Extensions | None needed |
| Supabase's schemas `auth`, `storage`, `public` | Not changed, except for the one list in `public`. `ak` has no foreign key into `auth` |
| Superuser rights | Not needed |
| Storage policies | None made, on purpose. A private bucket without policies is closed |
| Link to Supabase Auth | By the user's id from the checked session. A profile is made at the first request |

### Security effect

- `anon`, `authenticated` and `service_role` get nothing in `ak`.
- `ak_api` sees a row only when a policy allows it for the person named in the current transaction.
- `ak_worker` reads and changes the tables that its jobs need, **for all workspaces**. Its address must never be given to anything but the worker.
- `postgres` skips row-level security. Its address is for commands only, never for a running program.

## Before you start

- [ ] The settings in [SUPABASE-CONFIGURATION.md](SUPABASE-CONFIGURATION.md) are made.
- [ ] `.env.production` is filled in on one trusted computer, with the certificate beside it.
- [ ] The project is empty: under Table Editor, `public` shows no table, and there is no schema `ak`.
- [ ] CI is green for the commit you use.
- [ ] Best: the same steps have worked on a separate staging project first. The free plan allows two active projects.

## Steps

1. **Check the settings.** The two database lines still fail here; the sign-in and storage lines must be fine.

   ```
   npm run env:check -- --file .env.production
   ```

2. **Look at the plan.** This only reads. It must list exactly the four files above, all `pending`, with these checksums.

   ```
   node --env-file=.env.production scripts/migrate.ts --plan
   ```

3. **Make a backup** ([below](#backup)). For an empty project it answers that there is nothing to back up. That already proves that the connection works.

4. **STOP. The owner approves**, with date and commit.

5. **Apply.** The project reference must be typed, and must match the address. Without it the command refuses.

   ```
   node --env-file=.env.production scripts/migrate.ts --project <project-ref>
   ```

   Expected: four lines `applied ...`, then `4 migration(s) applied`.

6. **Check the database.** Paste [`verify-database.sql`](verify-database.sql) into the SQL editor. Every line must say `true`.

7. **Check the connections.** Every line of `env:check` must now be OK. A first `the password is wrong` right after a change of password can come from the pooler, which remembers the old one for a moment. Try once more.

8. **Take the owner's address away.** Delete `MIGRATION_DATABASE_URL` and the two role passwords from `.env.production`. The programs do not need them.

Do not use `npm run db:migrate` here. It reads `.env`, your local settings.

## If something goes wrong

| Situation | What to do |
|---|---|
| A file fails | Nothing of that file stays. Earlier files stay. Read the message, change nothing by hand, and run it again after the cause is fixed |
| `was changed after it was applied` | Stop. The file on this computer is not the one that was applied. Get the right commit |
| Lost connection in the middle | Run `--plan`. It shows what was applied. Running it again is safe |
| Everything worked, but you want it undone | **There is no undo command.** While no customer data exists, delete the Supabase project and start again. Afterwards, only a restore or a new migration can change it |

A migration is never edited after it has been applied. A correction is a new file, `0005_...`.

## Backup

The free plan makes no backups. Do this before each migration, and daily once real data exists. It needs Docker, and only reads the database:

```
node --env-file=.env.production scripts/backup.ts
```

It makes three files and a manifest. They hold personal data and password hashes. Stored documents are not in them.

If you use `pg_dump` yourself, never combine `-n ak` with `-t public.ak_migrations`. It then ignores `-n` without a warning, and the backup holds **no customer data**.

Restore steps: [the runbook](../runbooks/database-restore.md).

## Repeat the compatibility test

With Docker, on this computer, without touching the hosted project:

```
docker run -d --rm --name ak-supabase-pg -e POSTGRES_PASSWORD=test-only -p 127.0.0.1:56432:5432 supabase/postgres:17.6.1.136
TEST_ADMIN_DATABASE_URL=postgres://postgres:test-only@127.0.0.1:56432/postgres npx vitest run tests/integration
docker stop ak-supabase-pg
```

Use the version that the dashboard shows for your project, if Supabase publishes an image for it.

## 0005 to 0010

> **NOT APPLIED. Waits for the owner's approval.** Prepared and rehearsed on 2026-12-26. The programs of the branch `feature/accounting-tools` need them: without them Tools 02 to 06 and "Leave workspace" do not work.

| File | sha256 starts with | What it adds | Touches what exists? |
|---|---|---|---|
| `0005_leave_workspace.sql` | `2d116c558107` | One function: a member can leave a workspace. The last owner cannot | No |
| `0006_invoices.sql` | `7b24e20092c6` | Tool 02: four tables with row-level security, policies, two guards that lock approved invoices | One unique rule on `ak.files` (workspace and id). It is always true, because the id alone is unique already |
| `0007_workpapers.sql` | `d158ca572157` | Tool 03, and the shared storage of the working papers: two tables with row-level security, one guard | No |
| `0008_bank_reconciliation.sql` | `04d894a353a2` | Tool 04: its line in the tool list | No |
| `0009_tds_assistant.sql` | `e653e3878f60` | Tool 05: its line in the tool list | No |
| `0010_ledger_cleanup.sql` | `f588a304db07` | Tool 06: its line in the tool list | No |

Together: 6 tables, 16 policies, 4 functions and 3 triggers. No table, column, rule or right is removed or changed. No file deletes, empties or rewrites a row.

### 0011 to 0013, which came later

**Not applied either.** They belong to the same approval, so nine files are pending.

| File | sha256 starts with | What it adds | Touches what exists? |
|---|---|---|---|
| `0011_review_tools.sql` | `fb7ee090c20c` | Tools 07 to 10: four lines in the tool list and four in the plan | No |
| `0012_company_gstin.sql` | `e2c492135b25` | The company's own GSTIN | One empty column on `ak.companies`, and the API's right to write it |
| `0013_faster_reads.sql` | `e7c3770aa20a` | One function for the companies that a person may read | **Rewrites 11 existing reading rules** with the same conditions in another order. The reading rules of invoices and working papers too, which are new in 0006 and 0007 |

All nine were rehearsed on 28 December 2026 on a copy restored from the production backup: 123 checks, none failed. Of the 577 definitions that existed, only those 11 rules are different. No row changed. Programs from before the change and the current ones both work on the result, and the way back to 0004 was tried on an empty project.


### Rehearsal

On a throwaway project from Supabase's own images (Postgres `17.12.0.013`, Auth `2.200.0`, the versions of production), into which **the real backup of `accountskit-production` was restored** first:

| Check | Result |
|---|---|
| Plan before | 0001 to 0004 applied, 0005 to 0010 pending, the checksums above |
| Applied | 6 of 6, in 0.2 seconds, also with a customer and a document already there |
| Every earlier policy, right, column, function and role compared before and after | None changed or lost |
| `verify-database.sql` | 19 of 19 true |
| The API's role without a person | Sees no row in the new tables |
| Supabase's public roles in `ak` | No rights |
| Running it a second time | Applies nothing |

On `accountskit-production` itself, `verify-database.sql` of this branch now says `true` 14 times. The five others are the counts that these files change. The project holds no user, workspace or document.

### Impact

- **People:** none, because nothing is deployed and nobody has an account.
- **Locks:** `ak.files` is locked for the moment in which the unique rule is made. The table is empty.
- **The programs before it** keep working: nothing they use changes.

### Going back

**There is no undo command.** Each file runs in one transaction, so a file that fails leaves nothing. If all six work and you want them gone, a new migration would have to remove them. While the project is empty, that loses nothing. Later it would delete the invoices and working papers of customers.

### Steps, after approval

1. Check out the approved commit, with green CI.
2. `node --env-file=.env.production scripts/migrate.ts --plan`. It must show the table above: four applied, nine pending, these checksums. If not, stop.
3. Set `BACKUP_PASSPHRASE`, then `node --env-file=.env.production scripts/backup.ts`, and open it once with `--verify <folder>`.
4. `node --env-file=.env.production scripts/migrate.ts --project <project-ref>`. Expected: nine lines `applied ...`.
5. `verify-database.sql`: every line `true`. `env:check`: database lines OK.
6. Write date, commit and result here.
