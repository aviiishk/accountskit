# Database backup and restore

**Tested locally on 2026-12-25** with `scripts/restore-drill.sh`: dump, restore under another name, then compare policies, triggers, grants, row-level security and row counts. It took about 4 seconds on a small database. It has not been tested on a hosted project, because none exists.

## Backups

Turn on the provider's daily backups, and point-in-time recovery before real customers join. How much loss is acceptable and how long backups are kept are the owner's decisions. File storage is backed up separately; a database backup holds only file details.

Manual backup: `pg_dump -Fc --file=accountskit.dump "$MIGRATION_DATABASE_URL"`. It contains personal data. Encrypt it, limit who has it, and never put it in this repository.

## Restore

1. Decide who approves it and tell people. Everything after the backup will be lost.
2. Restore into a **new** database, never over the damaged one: `pg_restore --exit-on-error -d <new database> accountskit.dump`. The roles must exist first. On a new server, run `create role ak_api nologin nobypassrls; create role ak_worker nologin nobypassrls;`. After the restore, `npm run db:migrate` sets their passwords and lets them sign in.
3. Compare it, with the same questions that the drill script asks.
4. Stop the worker and the API. Point both at the new database. Start the API, check `/health/ready`, then start the worker.
5. Look at Admin, Jobs. Jobs that were running are picked up again and are safe to repeat.
6. Replay billing events from the provider for the lost period. Repeats are ignored.
7. Keep the damaged database until the cause is known.

Run the drill each quarter and after a change to roles or policies.
