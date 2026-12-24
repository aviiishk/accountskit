# Architecture decisions

All dated 2026-12-25. Each can be revisited; none needed a purchase or an irreversible step.

## ADR-0001: One repository, npm workspaces, TypeScript run directly by Node 24

- **Options:** pnpm with Turborepo; npm workspaces; separate repositories.
- **Decision:** npm workspaces. The API and worker run from TypeScript source with Node's built-in type stripping, so they have no build step. TypeScript is 6.0 because typescript-eslint does not support 7 yet.
- **Consequences:** fewer tools. Only erasable TypeScript syntax is allowed (no enums or parameter properties). Tool 01 keeps its own lockfile outside the workspace.

## ADR-0002: PostgreSQL in its own schema, with row-level security under a restricted role

- **Options:** Supabase client from the browser with RLS; an ORM; SQL behind an API.
- **Decision:** plain SQL migrations in schema `ak`. The API connects as `ak_api`, which cannot bypass RLS, and sets the verified user for each transaction. The worker has its own role. Rules that must always hold (last owner, no self-promotion, append-only audit) are database triggers and functions.
- **Security:** two independent layers have to fail before tenants can see each other. No service-role key exists anywhere in the applications.
- **Consequences:** schema `ak` must not be added to Supabase's exposed schemas.

## ADR-0003: Supabase Auth, with sessions held in httpOnly cookies

- **Options:** tokens in the browser through supabase-js; a cookie session behind a same-origin proxy.
- **Decision:** the customer and admin apps talk to Supabase Auth on the server, keep tokens in httpOnly cookies, and forward API calls. The API verifies every token itself. Local development runs the real Supabase Auth server in Docker.
- **Security:** a script injected into a page cannot read a token. State-changing requests must come from the same origin. Platform permissions need a second factor (`aal2`), which the database checks as well.

## ADR-0004: Hono for a separate API; a modular monolith

- **Decision:** `apps/api` holds transport only; rules live in `packages/platform-core`. One API process and one worker process.
- **Consequences:** the API can be hosted anywhere that runs Node 24. Rate limiting is per process (see the deployment runbook).

## ADR-0005: Tool 01 is served unmodified, behind a signed launch ticket

- **Options:** rewrite in React; copy the engine into a package; serve the original.
- **Decision:** serve the original files. A launch passes every server check, then sets an httpOnly ticket for that tool. The host page adds one small script to the served HTML, which gives each user and company its own `localStorage` space. Response headers stop the tool's pages from contacting any other server.
- **Consequences:** the accounting engine and its XML are unchanged by construction, and a test compares every served file with the original.

## ADR-0006: A PostgreSQL job queue

- **Options:** Redis; a hosted queue; a table with `for update skip locked`.
- **Decision:** the table. Jobs are created in the same transaction as the change that causes them. Leases, retries with backoff, and a dead state are tested.
- **Consequences:** no extra service. Revisit if volume passes a few hundred jobs a second.

## ADR-0007: Money

- **Decision:** the platform stores money as integer minor units (`bigint`) with a currency. Tool 01's own arithmetic is not touched.
