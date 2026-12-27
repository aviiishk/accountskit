# Production release

How to put AccountsKit on one server and keep it running. The owner decided on 2026-12-26 to go to production without a staging environment, so the checks that staging would have done are in steps 2 and 7.

**State: tested on one computer only.** `node deploy/smoke.ts` builds the release image, starts everything behind https with stand-ins for Supabase, and uses it in a browser. No server, no domain and no hosted sign-in has been tried yet.

## What runs where

| Address | Program | Notes |
|---|---|---|
| `<domain>` | Website | Static pages. No sign-in |
| `app.<domain>` | Customer app | |
| `tools.<domain>` | The same app | Tools read files from strangers here, away from the session. **Needed**, although it was not in the first list of names |
| `admin.<domain>` | Admin app | |
| `api.<domain>` | API | Only its health and billing pages. Browsers never call the API, the two apps do so inside the server |
| - | Worker | Reaches out only |

All of it is in [`deploy/`](../../deploy): one image, one `compose.yml`, and Caddy, which gets the certificates by itself. Database, sign-in and documents stay at Supabase, so **the server holds nothing that has to be saved**. A lost server is replaced by repeating steps 3 to 6.

Run one copy of each program. The request limits count in memory, so two copies would allow twice as much.

## Before the first release

Every line needs the owner. None of it has been done.

- [ ] The pull requests are merged into `main`, and CI is green for that commit.
- [ ] Migrations 0005 to 0011 are approved and applied: [plan](../production/PRODUCTION-MIGRATION-PLAN.md#0005-to-0010).
- [ ] A domain is registered.
- [ ] A server is rented: Linux with Docker, 2 GB of memory or more, in or near Mumbai, where the database is.
- [ ] A mail provider is set up, its domain is verified, and Supabase sends through it ([how](../SERVICE-CONFIGURATION.md#email)). **Without this nobody but your Supabase team can confirm an address.**
- [ ] The Supabase settings that name the domain are made: site URL, redirect address and the three email templates ([list](../production/SUPABASE-CONFIGURATION.md#2-sign-in)).
- [ ] Privacy policy, terms and a contact address are approved.
- [ ] Backups run every day: [how](database-restore.md#every-day).

## First release

1. **Settings.** Fill in the addresses in `.env.production`, on your own computer:

   ```
   NEXT_PUBLIC_SITE_URL=https://<domain>
   NEXT_PUBLIC_APP_URL=https://app.<domain>
   APP_ORIGIN=https://app.<domain>
   TOOL_ORIGIN=https://tools.<domain>
   ADMIN_ORIGIN=https://admin.<domain>
   API_ORIGIN=https://api.<domain>
   API_URL=http://api:4000
   ```

   Also set `ALERT_WEBHOOK_URL` and `WORKER_HEARTBEAT_URL`, and `SMTP_URL` with `EMAIL_FROM` for invitations.
2. **Check.** Both must end without a problem:

   ```
   npm run env:check -- --file .env.production
   node deploy/smoke.ts
   ```
3. **Server.** Allow only the ports 22, 80 and 443 in the provider's firewall. Sign in with a key, not a password. Turn on automatic security updates. Copy the folder `deploy/` and two files to it, keeping the layout:

   ```
   /srv/accountskit/deploy/
   /srv/accountskit/.env.production                    owner root, chmod 600
   /srv/accountskit/.local-files/supabase-ca.crt       chmod 644
   ```

   **First take these out of the server's copy:** `MIGRATION_DATABASE_URL`, `AK_API_DB_PASSWORD`, `AK_WORKER_DB_PASSWORD` and `BACKUP_PASSPHRASE`. No program needs them, and with them a stolen server would open everything.
4. **DNS.** Five `A` records, to the address of the server: the domain itself, `app`, `tools`, `admin`, `api`. Do not put a proxy in front, such as the orange cloud of Cloudflare: all visitors would then share one request limit.
5. **Image.** Build it on your computer, because a small server has too little memory for that, and send it over. Name it after the commit:

   ```
   export RELEASE=$(git rev-parse --short HEAD)
   docker compose -f deploy/compose.yml --env-file .env.production build website
   docker save accountskit:$RELEASE | gzip | ssh <server> 'gunzip | docker load'
   ```
6. **Start**, on the server:

   ```
   cd /srv/accountskit
   echo "RELEASE=<commit>" > release
   docker compose -f deploy/compose.yml --env-file .env.production --env-file release up -d --wait
   ```

   If a setting is missing or unsafe, the program says which one and stops: `docker compose ... logs api`.
7. **Try it**, before anybody else does:

   | Check | Expected |
   |---|---|
   | `https://api.<domain>/api/v1/health/ready` | `{"status":"ok"}` |
   | `https://api.<domain>/api/v1/me` | 404 |
   | `https://tools.<domain>/sign-in` | 404 |
   | `https://app.<domain>/companies`, signed out | The sign-in page, still on `app.<domain>` |
   | An account for yourself (create it in the Supabase dashboard while sign-up is closed) | The confirmation email arrives, and its link leads to `app.<domain>` |
   | A workspace, a company, one document up and down | The same file comes back |
   | Each of the six tools with its sample file | Opens and calculates |
   | A password reset, and an invitation to a second address of yours | Both emails arrive |
   | `docker compose ... stop worker` for five minutes | You get an alarm. Start it again |
   | A backup right after that | Holds your account and the document |
8. **First staff account.** Turn on two-step verification in Settings, then run `npm run admin:grant -- <email>` once from your own computer with the owner's address. This needs its own approval. A second person should follow soon.
9. **Open sign-up** in the Supabase dashboard. That is the launch, and a separate decision.

## Later releases

1. CI is green. Read the new migrations, if there are any. They only add things, so apply them **before** the new programs, after a backup and with approval.
2. Repeat step 5, then write the new commit into `release` and repeat step 6. People notice a pause of a few seconds.
3. Check `/health/ready`, sign in, open a tool.

Keep the last three images on the server: `docker images accountskit`.

## Going back

Write the old commit into `release` and repeat step 6. It takes less than a minute. The database stays as it is, because every migration so far works with the programs before it. A wrong migration is repaired by a new one, or by [a restore](database-restore.md#restore) into a new project.

## Watching it

| What | How | Cost |
|---|---|---|
| Is it up? | An uptime service that calls `https://api.<domain>/api/v1/health/ready`, the website and the app every five minutes. The first one also checks the database | Free plans exist |
| Is the worker alive? | It calls `WORKER_HEARTBEAT_URL` every minute, after it reached the database. The service raises the alarm when the calls stop | Free plans exist |
| Errors and jobs that failed for good | `ALERT_WEBHOOK_URL`: a chat channel. Each kind of error once in ten minutes, without personal data | Free |
| Logs | `docker compose ... logs --since 1h api`. One JSON object in each line, with a request id that people can quote. 50 MB for each program, then the oldest go | - |
| Failed and waiting jobs, growth | Admin app, Overview and Jobs | - |
| Database size, connections, slow queries | Supabase dashboard, Reports | - |

Nobody is on call and no response time has been promised. The owner decides that before launch.
