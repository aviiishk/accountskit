# Module boundaries

| Package | Owns | May use |
|---|---|---|
| `contracts` | Permissions, roles, input schemas, response types | nothing |
| `accounting` | Money in whole paise, GSTIN form, reading invoice text and tables, checks, comparing with GSTR-2B and bank statements, TDS rules, checks of ledger names and groups, Tally XML and CSV. No screen, network or database | nothing |
| `design-tokens`, `ui` | Visual values and shared components | `design-tokens` |
| `auth` | Session cookies, sign-in actions, API forwarding | `zod` only |
| `config`, `observability` | Validated settings; redacted logs | nothing |
| `database` | Pool, `withActor` transactions, migrations | nothing |
| `files` | Storage drivers, type detection, signed links | `config` |
| `integrations` | Adapter and billing provider interfaces | nothing |
| `jobs` | Queue and handlers | `database`, `files`, `integrations`, `observability` |
| `platform-core` | Business rules: access, workspaces, tools, invoices, working papers, records, admin | `accounting`, `contracts`, `database` |

- `apps/api` handles transport only. Rules belong in `platform-core`, and rules that must never fail are also in the database.
- Web apps must not import `database`, `platform-core`, `jobs`, `files` or `pg`. ESLint enforces this.
- Packages never import from `apps/`. ESLint enforces this too.
- `ui` keeps heavy parts in files that load on demand (`bars.tsx`, `calendar.tsx`, `command.tsx`), so that a page downloads only what it shows.
- `contracts` has no side effects. A page that needs a role's name does not download the schemas and Zod.
- The website runs Tool 01's own `party.js` for its narration box. It reads the file and never changes it.
- `accounting` runs in the browser and in the API, so that both apply the same rules. The API never trusts a result that the browser calculated.
- `tools/document-reader/` is a small page on the tools' own origin that opens a document, reads its text and shows it. The app talks to it through a private message channel.
- `tools/sheet-reader/` does the same for Excel files. CSV and JSON are read by `accounting`.
- `statement-to-tally/` is outside the workspace, with its own lockfile and tests.

## Adding a tool

1. An admin adds it in the tool registry. It starts as a hidden draft.
2. A static browser tool gets one line in `apps/app/lib/tool-files.ts` (folder and allowed files), and then runs on the tools' own origin. A tool that keeps data on the server gets pages in the app, tables with row-level security, and routes that call `requireTool`.
   A tool whose result is one saved table of decisions uses the shared working papers instead of its own tables: a schema in `packages/contracts/src/workpapers.ts`, its summary and export in `packages/platform-core/src/workpapers.ts`, and the parts in `apps/app/components/assistant/`.
3. The website lists it in `apps/website/lib/content.ts` once it works.
4. Include its entitlement in a plan, or grant it to one workspace, then make it visible.
