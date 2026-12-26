# Environment setup

How to run AccountsKit on your computer, and what every setting does. For the accounts and keys that only the owner can create, see [the owner checklist](OWNER-ENVIRONMENT-CHECKLIST.md).

## Start in six commands

You need Node 24, Docker and Chrome. You need no account, no key and no payment.

```
npm ci
cp .env.example .env        # skip this if you already have a .env
npm run stack:up            # database, sign-in server and mailbox, in Docker
npm run db:migrate
npm run db:seed:demo        # demo accounts and sample data
npm run dev                 # checks the environment, then runs everything
```

Then open http://localhost:3001 and sign in with [a demo account](DEMO-ACCOUNTS.md).

| Command | What it does |
|---|---|
| `npm run env:check` | Checks every setting and connection. Shows names and results, never values |
| `npm run env:check -- --file .env.staging` | The same for another file |
| `npm run env:check -- --offline` | Settings only, no connections |
| `npm run dev` | Runs `env:check`, then the API, the worker and the three sites. Ctrl C stops them |
| `npm run dev:api`, `dev:worker`, `dev:app`, `dev:admin`, `dev:website` | One program at a time |
| `npm run db:seed:demo` | Adds the demo accounts and data that are missing. Changes nothing else |
| `npm run db:reset:demo` | Removes the demo accounts and their workspaces. Changes nothing else |
| `npm run db:migrate -- --plan` | Lists what a migration would do. Changes nothing |
| `npm run db:backup` | Saves the database into `.local-files/backups` and checks the files |
| `npm run db:rehearse-restore` | Moves test people and data between two throwaway projects and signs in there |
| `npm run stack:down` | Stops the containers. The data stays |

## The files

| File | In Git | Use |
|---|---|---|
| `.env` | No | The settings of your computer. Programs read this one |
| `.env.example` | Yes | Every variable, explained, with local values |
| `.env.development.example` | Yes | The shortest local `.env` that works |
| `.env.staging.example`, `.env.production.example` | Yes | What a hosted environment needs, without values |
| `.env.staging`, `.env.production` | No | Your filled-in copies, for `env:check` only. Delete them after entering the values at the host |

Variables of the process win over the file. Hosted programs should get their values from the host's secret store and have no `.env` file.

## Every variable

**Secret** means server only: never in a browser, a log, a chat or Git. A test fails when this table, the examples and the code disagree.

### Addresses

| Variable | Read by | Secret | What it is |
|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Website, when building | No | Address of the public website. Local port 3000 |
| `NEXT_PUBLIC_APP_URL` | Website, when building | No | Address of the customer app, for the sign-in links |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Website, when building | No | Optional. Shown on the contact page |
| `APP_ORIGIN` | API, customer app | No | Address of the customer app. Local port 3001. Used in invitation links |
| `TOOL_ORIGIN` | Customer app | No | Second address of the customer app, where tools run without access to the session. Never the same as `APP_ORIGIN` |
| `API_URL` | Customer app, admin app | No | Where those two servers reach the API. Browsers never call it |
| `API_PORT` | API | No | Default 4000 |
| `ADMIN_ORIGIN` | Reverse proxy | No | Hosted only. Public address of the admin app |
| `API_ORIGIN` | Reverse proxy | No | Hosted only. Public address of the API's health and billing pages. Everything else of the API stays closed |

The admin app uses port 3002. The worker has no port.

### Database

| Variable | Read by | Secret | What it is |
|---|---|---|---|
| `MIGRATION_DATABASE_URL` | Commands | Yes | The schema owner. For `db:migrate`, `admin:grant`, `two-step:reset` and the demo commands |
| `AK_API_DB_PASSWORD` | `db:migrate` | Yes | Password that the command gives to the role `ak_api` |
| `AK_WORKER_DB_PASSWORD` | `db:migrate` | Yes | Password that the command gives to the role `ak_worker` |
| `DATABASE_URL` | API | Yes | Connection of the role `ak_api`. Row-level security applies to it |
| `WORKER_DATABASE_URL` | Worker | Yes | Connection of the role `ak_worker` |

`env:check` fails if the API or the worker is given a role that skips row-level security, such as `postgres`.

On a hosted Supabase address, the programs and commands also insist on the right role and on `?sslmode=verify-full&sslrootcert=<certificate file>`. Without it the connection would be unencrypted, with no warning. `db:migrate` works on another server only when you name it with `--project`. For the production project, follow [the migration plan](production/PRODUCTION-MIGRATION-PLAN.md).

### Sign-in

| Variable | Read by | Secret | What it is |
|---|---|---|---|
| `AUTH_URL` | Customer app, admin app, demo commands | No | Supabase Auth. Hosted: `https://<project>.supabase.co/auth/v1` |
| `AUTH_PUBLISHABLE_KEY` | Customer app, admin app | No | Hosted only: `sb_publishable_...`. The apps refuse to start with a secret key here |
| `AUTH_ISSUER` | API | No | Who must have signed a session. Hosted: the same as `AUTH_URL` |
| `AUTH_JWKS_URL` | API | No | Hosted: where Supabase publishes its signing keys (ES256). `https` only. Set this or `AUTH_JWT_SECRET`, not both |
| `AUTH_JWT_SECRET` | API, demo commands | Yes | Local: the secret shared with the sign-in container |

### Secrets that you generate

| Variable | Read by | Secret | What it is |
|---|---|---|---|
| `SIGNING_SECRET` | API | Yes | Signs download links. 32 characters or more |
| `TOOL_TICKET_SECRET` | API, customer app | Yes | Signs the ticket that opens a tool. Different from the one above |

Make each one with this command, once for each secret and each environment:

```
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Copy it straight into the secret store. Changing `SIGNING_SECRET` ends open download links, which last a minute anyway. Changing `TOOL_TICKET_SECRET` means open tools must be opened again. Nobody is signed out.

### Documents

| Variable | Read by | Secret | What it is |
|---|---|---|---|
| `FILE_STORAGE_DIR` | API, worker | No | Local folder for documents, default `.local-files` |
| `SUPABASE_STORAGE_URL` | API, worker | No | Hosted: `https://<project>.supabase.co/storage/v1` |
| `SUPABASE_STORAGE_KEY` | API, worker | Yes | Hosted: `sb_secret_...`. Opens every document of every customer |
| `SUPABASE_STORAGE_BUCKET` | API, worker | No | A **private** bucket, default `documents` |
| `WORKSPACE_STORAGE_MB` | API | No | Limit for each workspace, default 1024. On Supabase Free use about 50 |
| `FILE_RETENTION_DAYS` | Worker | No | Days until a deleted document is removed for good, default 30 |

### Switches

| Variable | Read by | Secret | What it is |
|---|---|---|---|
| `SUPPORT_ACCESS_ENABLED` | API | No | Default `false`. Wait for the consent policy (A-005) |
| `WORKER_CONCURRENCY` | Worker | No | Jobs at the same time, default 4 |
| `BILLING_WEBHOOK_SECRET` | API | Yes | Off while empty |
| `DEMO_DATABASE` | Demo commands | No | The one local database that demo commands may touch. **Never set it at a host** |

### Watching and backups

| Variable | Read by | Secret | What it is |
|---|---|---|---|
| `ALERT_WEBHOOK_URL` | API, worker | Yes | Errors are posted to this chat channel, for example an incoming webhook of Slack or Discord. Without names, email addresses or amounts, and each kind of error at most once in ten minutes |
| `WORKER_HEARTBEAT_URL` | Worker | Yes | The worker calls it every minute after it has reached the database. A service such as Healthchecks.io raises the alarm when the calls stop |
| `BACKUP_PASSPHRASE` | `db:backup`, `restore.ts` | Yes | Encrypts backups. 32 characters or more. Never at the host, and never beside the backups |

### Email that the product sends

| Variable | Read by | Secret | What it is |
|---|---|---|---|
| `SMTP_URL` | API | Yes | Mail server for invitations, for example `smtps://user:key@smtp.example.com:465`. Empty: the inviter shares the link |
| `EMAIL_FROM` | API | No | The sender. Needed with `SMTP_URL`, and its domain must be verified with the provider |
| `EMAIL_REPLY_TO` | API | No | Optional |

### Prepared, but not used by any program yet

| Variable | Secret | What happens when you set it |
|---|---|---|
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Yes, except the name | `env:check` shows how much of the free plan is used. Nothing is uploaded |
| `RESEND_API_KEY` | Yes | Nothing. Sign-in email is set up in the Supabase dashboard ([how](SERVICE-CONFIGURATION.md#email)) |

## What protects you from a wrong setting

- The API, the worker, the customer app and the admin app check their settings when they start, and stop with the names of what is missing. The website does so when it is built.
- In production, the API and the worker refuse the published local values. So does the customer app on any address that is not this computer.
- Next.js puts only `NEXT_PUBLIC_` values into pages. `env:check` also searches the built sites for every secret.
- Setting only one of `SUPABASE_STORAGE_URL` and `SUPABASE_STORAGE_KEY` is an error. Documents would otherwise go to the local disk without a word.

There is nothing to configure for cookies, cross-site protection, allowed origins or rate limits. Cookies are `HttpOnly`, `SameSite=Lax` and, in production, `Secure` with the `__Host-` prefix. Changes are accepted only from the app's own pages. The limits are in the code: 300 API requests a minute for each person, 10 sign-in attempts in five minutes. They count for each process, so a hosted environment also needs a limit at the edge.

## When something is wrong

| You see | Do this |
|---|---|
| `unreachable: ECONNREFUSED` | Start Docker, then `npm run stack:up` |
| `reachable, but empty` or `the password is wrong` | `npm run db:migrate` |
| `EADDRINUSE` in `npm run dev` | The program already runs in another window. Close that one |
| A page says that sign-in is not available | `npm run env:check` |
