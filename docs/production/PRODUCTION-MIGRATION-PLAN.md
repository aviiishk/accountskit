# Production migration plan

For the first migration of `accountskit-production`.

> **NOT APPROVED AND NOT APPLIED.** Do not run step 5 before the owner has approved this plan in writing. Everything before it is safe: it only reads.

The four files were applied to Supabase's own Postgres image `17.6.1.136`, as its non-superuser `postgres` role, on 2026-12-25. They have never been applied to the hosted project, whose exact version we do not know.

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

3. **Make a backup** ([below](#backup)). The project is empty today, so it answers that there is nothing to back up. That already proves that the connection works.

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

It makes three files under `.local-files/backups`, which Git ignores: the schema `ak`, the list of migrations, and the sign-in accounts. It stops with an error if a file holds no table. The files hold personal data: encrypt them, move them off the computer, and limit who has them.

If you use `pg_dump` yourself, never combine `-n ak` with `-t public.ak_migrations`. It then ignores `-n` without a warning, and the backup holds **no customer data**.

The first two were restored into an empty database on the test stack: rows, policies, grants, triggers and functions were equal. **Not proven:** bringing the sign-in accounts (`auth-data.dump`) into a new Supabase project. Try it on staging before you rely on it. Stored documents are not in any of these files and need their own copy.

Restore steps: [the runbook](../runbooks/database-restore.md).

## Repeat the compatibility test

With Docker, on this computer, without touching the hosted project:

```
docker run -d --rm --name ak-supabase-pg -e POSTGRES_PASSWORD=test-only -p 127.0.0.1:56432:5432 supabase/postgres:17.6.1.136
TEST_ADMIN_DATABASE_URL=postgres://postgres:test-only@127.0.0.1:56432/postgres npx vitest run tests/integration
docker stop ak-supabase-pg
```

Use the version that the dashboard shows for your project, if Supabase publishes an image for it.
