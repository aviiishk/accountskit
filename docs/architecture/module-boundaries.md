# Module boundaries

| Package | Owns | May use |
|---|---|---|
| `contracts` | Permissions, roles, input schemas, response types | nothing |
| `design-tokens`, `ui` | Visual values and shared components | `design-tokens` |
| `auth` | Session cookies, sign-in actions, API forwarding | `zod` only |
| `config`, `observability` | Validated settings; redacted logs | nothing |
| `database` | Pool, `withActor` transactions, migrations | nothing |
| `files` | Storage drivers, type detection, signed links | `config` |
| `integrations` | Adapter and billing provider interfaces | nothing |
| `jobs` | Queue and handlers | `database`, `files`, `integrations`, `observability` |
| `platform-core` | Business rules: access, workspaces, tools, records, admin | `contracts`, `database` |

- `apps/api` handles transport only. Rules belong in `platform-core`, and rules that must never fail are also in the database.
- Web apps must not import `database`, `platform-core`, `jobs`, `files` or `pg`. ESLint enforces this.
- Packages never import from `apps/`. ESLint enforces this too.
- `ui` keeps heavy parts in files that load on demand (`bars.tsx`, `calendar.tsx`, `command.tsx`), so that a page downloads only what it shows.
- `contracts` has no side effects. A page that needs a role's name does not download the schemas and Zod.
- The website runs Tool 01's own `party.js` for its narration box. It reads the file and never changes it.
- `statement-to-tally/` is outside the workspace, with its own lockfile and tests.

## Adding a tool

1. An admin adds it in the tool registry. It starts as a hidden draft.
2. A static browser tool gets one line in `apps/app/lib/tool-files.ts` (folder and allowed files), and then runs on the tools' own origin. A React tool gets a page.
3. The website lists it in `apps/website/lib/content.ts` once it works.
4. Include its entitlement in a plan, or grant it to one workspace, then make it visible.
