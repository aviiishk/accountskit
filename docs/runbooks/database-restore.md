# Database backup and restore

**State on 2026-12-26: tested, but not yet on a second hosted project.** Accounts and data move together into a new project, and people sign in there with their old password and authenticator. This was tested between throwaway projects made from Supabase's own images, in the versions that `accountskit-production` runs. A backup of the hosted project itself, which held no customers, was restored the same way. **Do not call this ready for production before step 3 of [the drill](#drill) has passed.**

## Backup

```
node --env-file=.env.production scripts/backup.ts     # the hosted project
npm run db:backup                                     # your local database
```

It needs Docker, only reads the database, and takes about two minutes for a small hosted project. It makes a folder under `.local-files/backups`, which Git ignores and only your user can open:

| File | Holds |
|---|---|
| `auth-data.dump` | People: user ids, email addresses, password hashes, two-step secrets |
| `ak.dump` | Everything of AccountsKit: tables, rules, rights, data |
| `ak-migrations.dump` | Which migrations were applied |
| `manifest.json` | Checksums, rows in each table, and the version of Supabase Auth. No personal data |

All parts show the same moment. **Treat the folder like a list of passwords:** encrypt it, move it off the computer, and limit who has it. The free plan of Supabase makes no backups of its own.

**Not in it, on purpose:**

- Open sessions, refresh tokens and the list of unused email links. Everybody signs in again after a restore, and a stolen backup opens no session.
- `auth.schema_migrations`. It belongs to Supabase, which lets nobody else write it. A new project already has its own.

**Not in it, needs its own copy:** stored documents. The database holds only their details, so without the files a restored document cannot be opened.

How much loss is acceptable, and how long backups are kept, are the owner's decisions.

## Restore

A restore goes into a **new, empty** project, never over the damaged one. The command refuses a project that holds anything, the project that the backup came from, a damaged file, and a project whose Supabase Auth is older than the backup's.

1. Decide who approves it and tell people. Everything after the backup will be lost. Stop the worker and the API.
2. **By hand:** create a new Supabase project. Make the settings of [SUPABASE-CONFIGURATION.md](../production/SUPABASE-CONFIGURATION.md): sign-up closed, "Confirm email" on, private bucket, SSL. No backup holds settings or API keys.
3. **By hand:** make an environment file for it, for example `.env.restore`, which Git ignores. Fill it in like `.env.production`, with the new project's addresses and keys, and **new** passwords for the two database roles.
4. Restore:

   ```
   node --env-file=.env.restore scripts/restore.ts <backup folder> --project <ref of the new project>
   ```

   It must end with `Restored.` It compares the rows of every table with the backup. If it stops, do not use that project: make another one.
5. If it names newer migrations, apply them with `scripts/migrate.ts`.
6. Paste [`verify-database.sql`](../production/verify-database.sql) into the SQL editor. Every line must say `true`, except the last one: it counts workspaces, and there are some now.
7. **By hand:** copy the stored documents into the new bucket under the same names.
8. Run `npm run env:check -- --file .env.restore`. Then point the API and the worker at the new project. Start the API, check `/health/ready`, then start the worker.
9. Sign in as one person of each kind and look at their companies. Tell people that they have to sign in again.
10. Look at Admin, Jobs. Jobs that were running are picked up again and are safe to repeat. Replay billing events from the provider for the lost period. Repeats are ignored.
11. Keep the damaged project until the cause is known.

### Limits

- If the new project's Auth uses another encryption of its own, password hashes or two-step secrets might not work there. Supabase does not document this for hosted projects. Only a restore into a real project shows it.
- People who had only signed in with a provider such as Google need that provider set up in the new project. AccountsKit uses passwords only.
- Links in emails that were sent before the restore no longer work.

## Drill

1. `npm run db:rehearse-restore`: two throwaway projects, three people, two workspaces, one member who sees one company, one person with two-step codes. It takes about a minute and needs Docker. Give it the versions that production runs when they change.
2. `bash scripts/restore-drill.sh`: the local database under another name.
3. **Not done yet:** a restore into a real, empty hosted project, with one test person, followed by a sign-in. The free plan allows two active projects. Delete that project afterwards.

Run the drill each quarter, after a change to roles or policies, and after Supabase updates the project.
