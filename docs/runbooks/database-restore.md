# Database backup and restore

**State on 2026-12-26: tested, but not yet on a second hosted project.** Accounts and data move together into a new project, and people sign in there with their old password and authenticator. This was tested between throwaway projects made from Supabase's own images, in the versions that `accountskit-production` runs. A backup of the hosted project itself, which held no customers, was restored the same way. **Do not call this ready for production before step 3 of [the drill](#drill) has passed.**

## Backup

```
node --env-file=.env.production scripts/backup.ts     # the hosted project
npm run db:backup                                     # your local database
```

It needs Docker, only reads the database, and takes about two minutes for a small hosted project. **For a hosted project it also needs `BACKUP_PASSPHRASE`**, 32 characters or more, because such a backup is always encrypted. Make one and keep it in your password manager, never beside the backups. **Without it nobody can open them, you included.**

```
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

It makes a folder under `.local-files/backups`, which Git ignores and only your user can open. Encrypted files end in `.enc` (AES-256-GCM, key by scrypt):

| File | Holds |
|---|---|
| `auth-data.dump` | People: user ids, email addresses, password hashes, two-step secrets |
| `ak.dump` | Everything of AccountsKit: tables, rules, rights, data |
| `ak-migrations.dump` | Which migrations were applied |
| `manifest.json` | Checksums, rows in each table, and the version of Supabase Auth. No personal data |

All parts show the same moment. The free plan of Supabase makes no backups of its own.

Stored documents go into a second folder, `<project>-documents`: one encrypted file for each document, copied once, because a document never changes. Every copy is compared with the checksum in the database. If one is missing, the command says so and ends with an error.

A backup made before this existed is not encrypted. The two of 2026-12-26 are such ones; they hold no customer.

**Not in it, on purpose:**

- Open sessions, refresh tokens and the list of unused email links. Everybody signs in again after a restore, and a stolen backup opens no session.
- `auth.schema_migrations`. It belongs to Supabase, which lets nobody else write it. A new project already has its own.

### Every day

**Not set up yet.** It needs the owner, because it stores the database password on a computer. Choose a computer that is on every day and is **not** the public server.

```
node --env-file=.env.production scripts/backup.ts --keep-days 35
```

- It makes a backup, then removes encrypted backups older than 35 days. The newest seven always stay, and so does everything that is not encrypted. Copies of documents that a customer deleted go once no kept backup names them.
- Windows: Task Scheduler, a daily task that starts `node` with these arguments in the folder of the repository. Linux: a line in `crontab`.
- Send the result to a watching service, so that a missing backup raises the alarm: add `&& curl -fsS <address of a check>`. The command ends with an error if anything is missing.
- **Copy both folders to another place each time**, for example a private storage bucket of another provider. They are encrypted before they leave the computer. A backup that exists once is not a backup.
- Once a month: `... scripts/backup.ts --verify <folder>` opens everything and changes nothing.

### Proposed goals

The owner decides. Until then these are proposals:

| | Free plan and a daily backup | Supabase Pro | Pro with point-in-time recovery |
|---|---|---|---|
| Work that can be lost (RPO) | Up to 24 hours | Up to 24 hours, without a computer of yours | About two minutes, as Supabase describes it |
| Time until people can work again (RTO) | 4 hours, by hand. The restore itself takes minutes; the new project, its settings and the check take the rest | Shorter for a damaged database | The same |
| Kept | 35 days | 7 days, plus your own copies | 7 days, plus your own copies |
| Price | 0 | From $25 a month | $100 a month more |

**Advice:** Supabase Pro before the first paying customer, together with the daily encrypted copy. Pro also ends the pause after a week without activity. Its backups do not hold stored documents, so the copy stays necessary.

## Restore

A restore goes into a **new, empty** project, never over the damaged one. The command refuses a project that holds anything, the project that the backup came from, a damaged file, and a project whose Supabase Auth is older than the backup's.

1. Decide who approves it and tell people. Everything after the backup will be lost. Stop the worker and the API.
2. **By hand:** create a new Supabase project. Make the settings of [SUPABASE-CONFIGURATION.md](../production/SUPABASE-CONFIGURATION.md): sign-up closed, "Confirm email" on, private bucket, SSL. No backup holds settings or API keys.
3. **By hand:** make an environment file for it, for example `.env.restore`, which Git ignores. Fill it in like `.env.production`, with the new project's addresses and keys, **new** passwords for the two database roles, and `BACKUP_PASSPHRASE`.
4. Restore:

   ```
   node --env-file=.env.restore scripts/restore.ts <backup folder> --project <ref of the new project>
   ```

   It must end with `Restored.` It compares the rows of every table with the backup. If it stops, do not use that project: make another one.
5. If it names newer migrations, apply them with `scripts/migrate.ts`.
6. Paste [`verify-database.sql`](../production/verify-database.sql) into the SQL editor. Every line must say `true`, except the last one: it counts workspaces, and there are some now.
7. Put the stored documents into the new bucket. It compares each one with the restored database, writes over nothing, and can be repeated:

   ```
   node --env-file=.env.restore scripts/restore-documents.ts .local-files/backups/<old project>-documents --project <ref of the new project>
   ```
8. Run `npm run env:check -- --file .env.restore`. Then point the API and the worker at the new project. Start the API, check `/health/ready`, then start the worker.
9. Sign in as one person of each kind and look at their companies. Tell people that they have to sign in again.
10. Look at Admin, Jobs. Jobs that were running are picked up again and are safe to repeat. Replay billing events from the provider for the lost period. Repeats are ignored.
11. Keep the damaged project until the cause is known.

### Limits

- If the new project's Auth uses another encryption of its own, password hashes or two-step secrets might not work there. Supabase does not document this for hosted projects. Only a restore into a real project shows it.
- People who had only signed in with a provider such as Google need that provider set up in the new project. AccountsKit uses passwords only.
- Links in emails that were sent before the restore no longer work.

## Drill

1. `npm run db:rehearse-restore`: two throwaway projects, three people, two workspaces, one member who sees one company, one person with two-step codes, one stored document, all through an encrypted backup. It takes about a minute and needs Docker. Give it the versions that production runs when they change.
2. `bash scripts/restore-drill.sh`: the local database under another name.
3. **Not done yet:** a restore into a real, empty hosted project, with one test person, followed by a sign-in. The free plan allows two active projects. Delete that project afterwards.

Run the drill each quarter, after a change to roles or policies, and after Supabase updates the project.
