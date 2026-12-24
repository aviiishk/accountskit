# AccountsKit — Master Engineering PRD & Architecture Specification

**Document status:** Engineering source of truth / implementation contract  
**Product:** AccountsKit  
**Primary market:** India  
**Audience:** Claude and other coding agents, engineering, architecture, QA, security, product, operations  
**Version:** 2.0  
**Purpose:** Define the product, architecture, boundaries, safety rules, implementation sequence, and verification requirements for building AccountsKit without inventing requirements or silently replacing existing functionality.

---

## 0. How to use this document

This document is the primary engineering specification for AccountsKit. It is intentionally explicit about what is known, what is a recommendation, and what must be discovered before implementation.

### 0.1 Authority and precedence

When instructions conflict, apply this order:

1. Explicit, current instruction from the product owner.
2. This approved Master Engineering PRD and any later approved amendments.
3. Existing repository behavior and verified tests, where preservation is required.
4. Existing product/design reference files supplied by the owner.
5. Framework/provider documentation for the exact versions actually installed.
6. Engineering judgment, clearly recorded as a decision—not silently treated as a requirement.

Do not treat generated code, old comments, sample data, mock screens, or assumptions as product-owner approval.

### 0.2 Requirement labels

- **MUST** — release-blocking requirement.
- **SHOULD** — expected unless a documented technical reason prevents it.
- **MAY** — optional or future capability.
- **DISCOVERY REQUIRED** — do not implement based on guesswork; inspect the repository or ask the owner.
- **PROPOSED DEFAULT** — recommended starting point, subject to repository inspection and approval.

### 0.3 Non-hallucination contract for the coding agent

The coding agent MUST:

1. Inspect the complete existing repository before changing architecture or replacing code.
2. Read `package.json` files, lockfiles, framework configuration, environment variable examples, migrations, schema, authentication code, API routes, tests, and deployment configuration.
3. Run the existing application and tests where possible before modifying it; record what works and what fails.
4. Never claim a provider integration, feature, test, migration, or security control exists unless it has been implemented and verified.
5. Never invent environment variables, API endpoints, database tables, provider capabilities, package names, CLI commands, or credentials.
6. Verify package and framework APIs against installed versions and official documentation. Do not copy code written for a different major version.
7. Mark missing information as `DISCOVERY REQUIRED`. Ask the owner only when the missing decision blocks safe progress.
8. Prefer a small, reversible change over a large speculative rewrite.
9. Never delete, overwrite, migrate, or transform customer data without a backup, a reviewed migration plan, and explicit approval where the change is destructive.
10. Keep a decision log for architecture choices that are not directly specified here.
11. Add or update tests for every changed behavior.
12. Report completed work separately from proposed, mocked, incomplete, and unverified work.
13. Never put secrets in source code, client bundles, screenshots, logs, fixtures, commits, or generated documentation.
14. Never weaken authorization, RLS, validation, audit, or tenant isolation to make a demo pass.
15. Never create fake production metrics or hardcoded success states. Seed data must be visibly development-only.

### 0.4 Required discovery report before implementation

Before major coding, produce `docs/architecture/repository-discovery.md` containing:

- Repository tree and workspace/package manager.
- Framework and exact versions.
- Build, development, lint, typecheck, and test commands.
- Existing app entry points and deployment targets.
- Existing database, migrations, storage, authentication, and authorization.
- Existing accounting tool workflows, data model, calculations, and integrations.
- Existing UI/design system and reusable components.
- Current environment variables by name only (never values).
- Existing background jobs, webhooks, queues, and scheduled tasks.
- Known security risks and tenant-boundary gaps.
- Baseline test/build results.
- Recommended integration path: direct integration, extraction, or staged migration.
- Explicit unknowns and decisions requiring owner approval.

Do not start a destructive refactor before this report is reviewed.

---

# PART I — PRODUCT DEFINITION

## 1. Executive summary

AccountsKit is a premium, modular, multi-tenant business and accounting software platform. It provides a shared identity, workspace, company, permissions, billing, document, notification, audit, and operational foundation through which customers can access independently modular tools.

AccountsKit has three primary user-facing applications and a set of shared backend services:

1. **Public website** — product information, pricing, trust, help, and conversion.
2. **Customer application** — authenticated workspace for companies, tools, accounting workflows, integrations, documents, reports, and settings.
3. **Super Admin Control Center** — separately protected platform operations and administration.
4. **Backend/API and workers** — authoritative business logic, authorization, integrations, asynchronous jobs, and orchestration. This is a backend system, not a user-facing website.
5. **Independent tool modules** — first tool is the owner's existing simplified accounting application, which must be inspected before integration.

## 2. Vision and principles

### 2.1 Vision

Give businesses one secure place to access a growing set of practical accounting and business tools without forcing every tool to be built as one tightly coupled application.

### 2.2 Product principles

- One identity; explicit workspace and company context.
- Modular tools; shared platform capabilities.
- Secure by default; server/database authorization is authoritative.
- Preserve existing working accounting behavior unless an approved migration says otherwise.
- Financial correctness before visual polish.
- Traceable changes and auditable privileged access.
- Progressive delivery; ship a stable first tool before expanding the catalog.
- Accessible, responsive, premium interface with consistent design tokens.
- No pretend integrations, fake metrics, or unverified security claims.

## 3. Goals

### 3.1 Initial release goals

- Establish AccountsKit's shared identity and tenant foundation.
- Deliver public website, customer application, and protected admin application.
- Integrate the existing accounting tool as Tool 01 after repository discovery.
- Provide tool registry and server-enforced tool entitlements.
- Support workspaces, companies, memberships, roles, and scoped permissions.
- Provide reliable audit logs and operational visibility.
- Establish secure document handling and background job patterns.
- Provide automated tests for tenant isolation, permissions, accounting behavior, and critical workflows.

### 3.2 Future goals

- Add tools without rewriting shared identity or platform core.
- Add accounting-system adapters only when the source platform and access method are validated.
- Expand billing, usage metering, analytics, integrations, and notification channels.
- Support additional markets through explicit localization, tax, currency, and regulatory work.

### 3.3 Non-goals until separately approved

- Rebuilding all features of Tally, BUSY, Marg ERP, Zoho Books, or any other product.
- Claiming compatibility with every accounting product.
- Building microservices for every domain at launch.
- Implementing unrestricted Super Admin access to customer financial data.
- Replacing the existing accounting app before assessing it.
- Building a public plugin marketplace.
- Implementing AI accounting decisions or autonomous financial posting without a separate safety specification.
- Assuming GST, e-invoicing, e-way bill, tax filing, or regulatory compliance is complete merely because accounting screens exist.

## 4. Product surfaces and routes

**Proposed domain mapping; confirm DNS and deployment ownership before release:**

| Surface | Intended host | Trust boundary |
|---|---|---|
| Public website | `accountskit.com` | Public |
| Customer app | `app.accountskit.com` | Authenticated customer |
| Admin app | `admin.accountskit.com` or a protected route | Privileged platform operators |
| API | `api.accountskit.com` or same-origin API routes | Server-to-server and authenticated clients |

The final API hosting arrangement is a discovery/architecture decision. Do not create a separate API deployment if the selected framework and deployment platform make a same-origin server application safer and simpler.

### 4.1 Public website

Required areas:

- Home.
- Product/tool overview.
- Features.
- Pricing (only approved plan information).
- About/contact.
- Help/documentation entry.
- Privacy policy, terms, and legal pages supplied or approved by the owner.
- Sign in and sign up entry points.

Marketing copy must not make unverified security, compliance, uptime, integration, or customer-count claims.

### 4.2 Customer application

Required areas:

- Authentication and account recovery.
- Onboarding.
- Workspace selector.
- Company selector.
- Home/dashboard.
- Tool directory and launch.
- Tool-specific workspaces.
- Members and roles.
- Integrations and sync status.
- Documents.
- Notifications.
- Subscription/plan view.
- Account and workspace settings.
- Help/support.

The active workspace and company must be clearly visible. Context switching must reset or revalidate all relevant data queries. Do not trust a client-side selected ID as proof of access.

### 4.3 Super Admin Control Center

Required areas:

- Admin sign-in boundary and authorization.
- Platform overview.
- User directory and user detail.
- Workspace directory and detail.
- Company directory and detail.
- Tool registry and lifecycle controls.
- Role/permission administration.
- Subscription/entitlement operations.
- Integration and background-job health.
- Audit log search.
- Support access workflow.
- Feature flags and controlled rollout, if implemented.
- Incident/operational status.

Admin UI visibility is not authorization. Every operation must be re-authorized on the server and, where relevant, in the database.

---

# PART II — ARCHITECTURE

## 5. Architecture overview

### 5.1 Recommended initial architecture

Use a **modular monolith with separately deployable web applications and worker process(es)** unless repository discovery identifies a compelling reason otherwise.

A modular monolith is the preferred starting point because it gives strong module boundaries without introducing distributed transactions, service discovery, network failure modes, and operational overhead prematurely.

Logical architecture:

```text
                         INTERNET
                            |
              +-------------+-------------+
              |                           |
       Public Website                Customer App
       apps/website                  apps/app
              |                           |
              +-------------+-------------+
                            |
                     Backend/API
                      apps/api
                            |
       +--------------------+----------------------+
       |                    |                      |
 Platform Core         Tool Modules           Admin API
 packages/*             tools/*               apps/admin
       |                    |                      |
       +--------------------+----------------------+
                            |
               Application/Domain Services
                            |
       +--------------------+----------------------+
       |                    |                      |
   PostgreSQL           Private Storage       Job Queue
   + RLS                + signed URLs         + Workers
       |                    |                      |
       +--------------------+----------------------+
                            |
                External Providers/Adapters
```

This is a logical diagram. It does not imply every box is a separate deployment or microservice.

### 5.2 Core architectural boundaries

- **Frontend applications** render UI and call authorized server operations.
- **API application** owns request handling, input validation, authentication context, authorization orchestration, and response contracts.
- **Domain packages** own reusable business rules and application services.
- **Tool modules** own tool-specific workflows and domain logic.
- **Database** is the durable source of truth for persisted business state.
- **Workers** execute asynchronous and scheduled tasks.
- **Provider adapters** isolate third-party API/protocol details.
- **Supabase** may provide PostgreSQL, Auth, Storage, and Edge Functions if confirmed by repository inspection and selected architecture. Supabase is infrastructure, not a substitute for domain design.

### 5.3 Do not begin with microservices

Do not split modules into separate network services solely because they are separate folders. Extract a service only when there is a demonstrated need such as independent scaling, isolation, release cadence, ownership, or regulatory boundary. Any extraction requires an API contract, reliability plan, observability, and data ownership plan.

## 6. Corrected monorepo structure

Adapt this structure after inspecting the actual repository. Do not create empty packages just to match the tree. Every package must have a defined owner, purpose, public interface, and tests.

```text
accountskit/
├── apps/
│   ├── website/                  # Public marketing site
│   ├── app/                      # Customer application frontend
│   ├── admin/                    # Super Admin frontend
│   ├── api/                      # Backend HTTP/API application
│   └── worker/                   # Background and scheduled job runner
│
├── packages/
│   ├── ui/                       # Shared accessible UI primitives
│   ├── design-tokens/            # Shared design tokens and themes
│   ├── auth/                     # Auth provider integration and session helpers
│   ├── database/                 # DB client, generated types, query helpers
│   ├── permissions/              # Permission definitions and policy helpers
│   ├── platform-core/            # Workspace, company, membership, platform domains
│   ├── tool-registry/            # Tool metadata, lifecycle, entitlements
│   ├── accounting-core/          # Canonical accounting concepts and rules
│   ├── integrations/             # Provider adapter contracts and implementations
│   ├── notifications/            # Notification domain and channel adapters
│   ├── files/                    # File metadata and secure storage abstraction
│   ├── jobs/                     # Job contracts, idempotency, retry policies
│   ├── audit/                    # Audit event contracts and writers
│   ├── observability/            # Structured logging, tracing, metrics helpers
│   ├── validation/               # Shared schemas and input validation
│   ├── config/                   # Typed non-secret configuration
│   └── types/                    # Shared domain/API types where appropriate
│
├── tools/
│   └── accounting-tool/          # Tool 01: existing accounting product integration
│       ├── domain/
│       ├── application/
│       ├── api/
│       ├── ui/
│       ├── adapters/
│       └── tests/
│
├── supabase/                     # Only if Supabase is selected
│   ├── migrations/
│   ├── functions/
│   ├── seed/
│   └── config.toml
│
├── infra/                        # Deployment/IaC/monitoring configuration
├── scripts/                      # Reproducible developer/maintenance scripts
├── docs/
│   ├── architecture/
│   ├── product/
│   ├── security/
│   ├── decisions/
│   ├── runbooks/
│   └── api/
├── tests/
│   ├── e2e/
│   ├── security/
│   └── contracts/
├── .github/                      # CI workflows, if GitHub is used
├── package.json
├── lockfile                      # Actual package manager lockfile
├── workspace config              # Actual package manager workspace config
├── .env.example                  # Variable names and safe placeholders only
└── README.md
```

### 6.1 Folder responsibility rules

- `apps/api` is the backend application. It contains route/controller/transport code and composition wiring. It must not become a dumping ground for domain rules.
- `packages/*` contains reusable modules with explicit public exports. Internal files are not imported across package boundaries.
- `apps/worker` runs background jobs. It must not expose public HTTP endpoints unless a documented health endpoint is required.
- `tools/accounting-tool` contains accounting-tool-specific logic. It must not own shared login, workspace, subscription, or platform-role logic.
- `supabase/migrations` contains ordered, reviewed schema migrations. Never edit an already-applied production migration; add a new migration.
- `infra` contains deployment configuration, not application business logic.
- `docs/decisions` stores Architecture Decision Records (ADRs).
- Avoid circular dependencies. `packages/platform-core` must not import from a specific tool.
- Avoid importing another package's private source paths. Use its declared public entry points.
- Avoid empty folders/packages and speculative abstractions.

### 6.2 Dependency direction

Allowed high-level direction:

```text
apps/website ───────> packages/ui, design-tokens, public contracts
apps/app ───────────> packages/ui, design-tokens, client-safe contracts
apps/admin ─────────> packages/ui, design-tokens, admin-safe contracts
apps/api ───────────> domain packages + tool application interfaces
apps/worker ────────> job contracts + application services
tools/* ────────────> platform public contracts + accounting core as needed
packages/domain ────> types/validation abstractions, not app implementations
```

Forbidden:

- Browser/client bundles importing database service-role clients or secret-bearing modules.
- Shared domain packages importing from `apps/*`.
- One tool reading another tool's private tables directly.
- UI components deciding authorization.
- A client-provided role, price, entitlement, company ID, or user ID being accepted as authoritative without server verification.

## 7. Backend design

### 7.1 Backend responsibilities

The backend is the trusted execution layer. It must:

- Authenticate requests and resolve the actor.
- Resolve active workspace/company from verified membership and scope.
- Validate every input at the boundary.
- Enforce role, permission, entitlement, and resource ownership.
- Execute domain/application use cases.
- Manage database transactions.
- Write audit events for sensitive operations.
- Schedule asynchronous work for long-running tasks.
- Normalize provider errors.
- Return stable, documented API contracts.
- Avoid exposing internal stack traces or secrets.

### 7.2 API organization

Organize endpoints by domain, not by arbitrary screen names. Example logical route groups:

```text
/api/v1/auth/*
/api/v1/me
/api/v1/workspaces/*
/api/v1/companies/*
/api/v1/memberships/*
/api/v1/roles/*
/api/v1/tools/*
/api/v1/accounting/*
/api/v1/integrations/*
/api/v1/files/*
/api/v1/notifications/*
/api/v1/billing/*
/api/v1/admin/*
/api/v1/health/*
```

These are route families, not a command to implement every endpoint immediately. Create only routes required by approved workflows.

### 7.3 API standards

- Version public API contracts (`/api/v1`) when clients or external integrations depend on them.
- Use consistent JSON response shapes and stable error codes.
- Validate request body, query parameters, path parameters, and uploaded metadata.
- Enforce request size and rate limits.
- Use pagination for collections; prefer cursor pagination for large or frequently changing datasets.
- Use explicit sorting and filtering allowlists.
- Use idempotency keys for retryable financial or externally visible write operations.
- Use optimistic concurrency/version checks where conflicting edits are possible.
- Use transactions for multi-record invariants.
- Do not return secrets, raw provider credentials, internal exception messages, or unnecessary personal data.
- Document authorization requirements for each endpoint.
- Generate API types from a single contract source where practical; do not hand-maintain duplicate incompatible request/response types.

### 7.4 Error contract

Define a stable error envelope, for example:

```json
{
  "error": {
    "code": "RESOURCE_FORBIDDEN",
    "message": "You do not have permission to perform this action.",
    "requestId": "server-generated-correlation-id",
    "details": null
  }
}
```

Do not reveal whether another tenant's private resource exists. Use a consistent not-found/forbidden policy that avoids resource enumeration. Validation errors may include safe field-level details. Production responses must not contain stack traces.

### 7.5 Request lifecycle

Every protected request follows this order:

1. Parse request and enforce size/content-type limits.
2. Authenticate session/token.
3. Resolve actor from trusted auth context.
4. Resolve requested workspace/company and verify membership/scope.
5. Validate request schema.
6. Check role, permission, entitlement, and resource-level policy.
7. Execute application use case.
8. Persist domain changes and audit event transactionally where possible.
9. Emit outbox/job event after commit for asynchronous side effects.
10. Return typed response with request/correlation ID.

No handler may skip authorization because a frontend route is hidden.

## 8. Frontend architecture

### 8.1 Application boundaries

- `apps/website`: public, SEO-friendly content and conversion.
- `apps/app`: customer product experience.
- `apps/admin`: privileged control center.
- Shared visual primitives come from `packages/ui`.
- Shared styling values come from `packages/design-tokens`.
- Client-side code may use only public configuration and user-safe API contracts.

### 8.2 UI rules

- Use the existing approved design system and token source.
- Keep business logic out of presentational components.
- Use accessible semantic controls, keyboard navigation, and visible focus.
- Provide loading, empty, error, success, and permission-denied states.
- Never show a successful save until the server confirms success.
- Optimistic UI is permitted only when rollback and error handling are implemented.
- Do not hardcode fake user, company, subscription, or accounting data in production code.
- Do not duplicate the same business workflow separately in app and admin.
- Admin screens must visually distinguish privileged mode and support access/impersonation state.

### 8.3 State management

Choose state tools based on the existing stack. Separate:

- Server state (cached API data).
- Local UI state (open dialogs, selected tab).
- Form state.
- Auth/session state.
- Active workspace/company context.

Do not store authorization truth or secret credentials in client state. Invalidate/refetch context-dependent queries when workspace/company changes. Clear sensitive cached data on logout and account switching.

---

# PART III — IDENTITY, TENANCY, SECURITY

## 9. Identity and authentication

### 9.1 Provider

**Proposed default:** retain Supabase Auth if already present and sound; otherwise evaluate the current identity provider before replacing it. Do not introduce a second identity system without an ADR.

### 9.2 Required capabilities

- Sign up and sign in.
- Email verification where applicable.
- Secure password reset/recovery.
- Session refresh and revocation.
- Logout from current session and, where supported, all sessions.
- MFA for privileged platform roles; SHOULD be available to customer owners/admins.
- Rate limiting and abuse controls.
- Account suspension/disable handling.
- Secure invitation acceptance.
- Session expiry and reauthentication for sensitive actions.

Never implement custom password storage. Use a vetted identity provider.

### 9.3 Platform role separation

Platform roles and customer workspace roles are separate authorization domains. A workspace admin is not a platform admin. Customer role changes must not grant platform privileges.

## 10. Multi-tenancy and resource model

### 10.1 Proposed hierarchy

```text
User
 ├── Memberships
 │    └── Workspace
 │         ├── Workspace members
 │         ├── Companies
 │         │    ├── Accounting data
 │         │    ├── Documents
 │         │    └── Integrations
 │         ├── Enabled tools
 │         └── Subscription/entitlements
 └── Platform role (separate, privileged domain)
```

This hierarchy is a proposed baseline. Confirm whether the existing accounting tool already has organization/company/workspace concepts and map them without data loss.

### 10.2 Scope definitions

- **User:** human identity.
- **Workspace:** customer collaboration and billing boundary, unless business discovery defines another boundary.
- **Company:** legal/business accounting entity within a workspace.
- **Membership:** relationship granting a user scoped access.
- **Tool installation/enablement:** tool availability for a workspace/company.
- **Resource:** record owned by a workspace and, where applicable, company.

Every tenant-owned record must have explicit ownership fields or a documented parent ownership path. Do not rely on inferred ownership from a client route.

### 10.3 Tenant isolation rules

- Database constraints and RLS must enforce tenant boundaries wherever supported.
- API services must enforce the same policy; RLS is defense in depth, not a reason to omit application authorization.
- Never trust a workspace/company ID supplied by a browser without verifying the actor's membership.
- Every query must be scoped before fetching sensitive records.
- Avoid cross-tenant joins unless a privileged, audited platform operation explicitly requires them.
- Service-role/database-owner credentials bypass ordinary RLS and must be server-only, narrowly used, and audited.
- Test both read and write isolation, including nested resources, storage objects, exports, background jobs, and realtime subscriptions.
- Background jobs must carry an explicit tenant scope and revalidate it when executing.

### 10.4 Tenant isolation test matrix

For at least two independent test workspaces A and B:

- User A cannot list/read/update/delete B's workspace.
- User A cannot access B's company by guessing its ID.
- User A cannot access B's invoices/vouchers/ledgers/documents.
- User A cannot download B's files by guessing storage paths.
- User A cannot subscribe to B's realtime events.
- User A cannot launch a tool without entitlement and permission.
- A job for A cannot mutate B's records.
- An export for A cannot contain B's records.
- Workspace switching cannot leave B's cached records visible to A.
- Revoked membership takes effect on subsequent requests and protected data fetches.

All cases must be automated where feasible.

## 11. Authorization model

### 11.1 Model

Use RBAC plus scoped resource checks and entitlements:

`allow = authenticated AND active_membership/scope AND permission_granted AND entitlement_valid AND resource_policy_passes`

The exact policy implementation may vary, but it must be centralized and testable.

### 11.2 Permission format

Use stable permission keys, for example:

```text
workspace.read
workspace.update
workspace.members.read
workspace.members.invite
workspace.members.manage
company.read
company.create
company.update
accounting.ledger.read
accounting.ledger.write
accounting.voucher.read
accounting.voucher.create
accounting.voucher.update
accounting.voucher.approve
accounting.voucher.delete
documents.read
documents.upload
documents.export
integrations.read
integrations.manage
tools.read
tools.launch
billing.read
billing.manage
admin.users.read
admin.users.manage
admin.tools.manage
admin.audit.read
admin.support_access.request
admin.support_access.approve
admin.financial_data.read
```

This is an initial naming proposal, not a complete grant list. Define only permissions used by real routes/use cases. Keep permission keys stable and document them.

### 11.3 Suggested customer roles

- Workspace Owner.
- Workspace Admin.
- Company Admin.
- Accountant/Operator.
- Viewer.
- Auditor/Read-only.
- Custom role only if validated as a launch requirement.

Role labels are not enough. Map each role to explicit permission keys and scopes.

### 11.4 Platform roles

- Super Admin.
- Platform Operations Admin.
- Support Admin.
- Billing Admin.
- Security/Audit Reviewer.

Do not allow self-escalation. Sensitive grants should require a second authorized actor or out-of-band owner approval if the product's operational model supports it.

### 11.5 Authorization enforcement

- Every API use case declares required permission(s).
- Every database access uses tenant-scoped query/RLS.
- Every file operation validates ownership and permission before signing URL.
- Every admin action checks platform permission server-side.
- UI may hide unavailable actions but cannot be the enforcement layer.
- Default deny when role, permission, scope, or entitlement is missing/unknown.

## 12. Super Admin support access and privacy

### 12.1 Default policy

Platform operators may see operational metadata needed to support the service. They do not automatically receive access to customers' financial content.

### 12.2 Controlled support access

Where customer content access is required:

1. Operator has the specific support-access permission.
2. Operator selects the customer/workspace and records a reason/ticket reference.
3. Access is limited in scope and duration.
4. Read-only is the default.
5. Write access requires a separately defined approval.
6. Customer notification/consent policy must be decided and documented before launch.
7. UI clearly indicates support mode.
8. All viewed/exported/changed sensitive records are logged as far as technically feasible.
9. Access automatically expires.
10. Session can be revoked immediately.

Never implement hidden impersonation or an invisible admin bypass. Support access must not reveal passwords, secrets, or provider tokens.

## 13. Audit trail

### 13.1 Events

Audit at minimum:

- Role/permission grants, revocations, and changes.
- Workspace/company membership changes.
- Workspace suspension/reactivation.
- Tool registry and entitlement changes.
- Subscription overrides and billing administration.
- Integration connect/disconnect and credential rotation metadata.
- Support access requests, approvals, starts, ends, and revocations.
- Financial data access by platform operators.
- Sensitive exports/downloads.
- Deletion, restore, and data retention actions.
- Security configuration changes.
- Failed privileged access attempts where useful.

### 13.2 Audit event fields

At minimum:

- Event ID.
- Timestamp from server.
- Actor ID and actor type.
- Action key.
- Target type and target ID.
- Workspace/company scope where applicable.
- Result (success/denied/failure).
- Reason or ticket reference for privileged actions.
- Request/correlation ID.
- Safe metadata/diff.
- Source IP/user-agent only under an approved privacy/retention policy.

Do not store secrets, full credentials, unnecessary financial payloads, or sensitive request bodies in audit metadata.

### 13.3 Integrity and retention

- Application users cannot modify or delete audit events.
- Prefer append-only insert permissions and restricted database roles.
- Protect audit records from ordinary admin mutation.
- Define retention, export, and deletion policy with legal/privacy review.
- Do not claim cryptographic immutability unless an actual tamper-evidence design exists.

---

# PART IV — DOMAIN AND TOOL ARCHITECTURE

## 14. Platform core domains

The platform core owns shared capabilities only:

- Identity references and profile metadata.
- Workspaces.
- Companies.
- Memberships.
- Roles and permissions.
- Tool registry and installations.
- Entitlements.
- Subscription references and billing state.
- Notifications.
- File metadata.
- Audit event contracts.
- Background job contracts.
- Operational events.

It must not absorb every tool's domain-specific business logic.

## 15. Tool Registry

### 15.1 Purpose

A central server-managed registry defines which tools exist and their lifecycle. The registry controls discoverability and launch policy, but it does not replace authorization.

### 15.2 Tool metadata

Recommended fields:

- Stable `id` (UUID or stable internal identifier).
- Unique `slug`.
- `name`.
- `description`.
- `category`.
- `icon_key` (not arbitrary executable code).
- `version`.
- `lifecycle_status`: `draft`, `internal`, `beta`, `active`, `maintenance`, `deprecated`, `retired`.
- `visibility`: internal/customer/hidden as appropriate.
- `entry_route` or registered launch key.
- Required permissions.
- Entitlement key.
- Configuration schema/version.
- Minimum platform version if needed.
- Created/updated timestamps.
- Created/updated actor IDs.

Do not store executable scripts or arbitrary client JavaScript in registry configuration.

### 15.3 Workspace tool installation

Separate global tool definition from per-workspace enablement. A workspace installation/enablement record should track:

- Workspace ID.
- Tool ID.
- Status.
- Entitlement state.
- Configuration validated against a schema.
- Enabled/disabled timestamps and actor.
- Version pin/rollout channel if required.

### 15.4 Launch checks

On every tool launch and protected tool API request, verify:

1. Tool exists and is not retired/blocked.
2. Tool lifecycle permits this user cohort.
3. Workspace installation is enabled.
4. Subscription/entitlement permits use.
5. User membership and required permissions are valid.
6. Company scope is valid if tool is company-scoped.
7. Tool-specific configuration is valid.

Do not trust a menu item or cached client response as authorization.

## 16. Tool module contract

Every tool must provide:

- Stable tool ID and slug.
- Product metadata.
- Route/entry interface.
- Required permissions.
- Entitlement requirements.
- Domain/application services.
- Data ownership/scope declaration.
- Database migration ownership.
- Event/job contracts, if any.
- Health/diagnostic hooks appropriate to the tool.
- Unit, integration, and end-to-end tests.
- Upgrade and data migration plan.
- Deactivation/retirement behavior.

A tool must not directly query another tool's private tables. Cross-tool interaction uses published application interfaces, versioned contracts, or events.

## 17. Tool 01 — Existing accounting application

### 17.1 Critical prerequisite

The source code has not yet been inspected in this specification. The coding agent MUST NOT assume its framework, schema, features, quality, or current security posture.

### 17.2 Discovery checklist

Inspect:

- Source tree and all app entry points.
- Package manifests and lockfile.
- Framework/runtime versions.
- Existing routes/screens and user workflows.
- Authentication/session mechanism.
- Database provider, schema, migrations, and backups.
- Tenant/company model.
- Accounting entities and relationships.
- Calculations, rounding, tax behavior, and financial-year logic.
- Invoice/voucher numbering rules.
- Inventory/stock behavior if present.
- Exports/imports and document storage.
- Integrations and webhooks.
- Tests and sample fixtures.
- Existing bugs and known limitations.
- Deployment process and environment variables.
- License and ownership constraints for dependencies/assets.

### 17.3 Baseline preservation

Before changes:

- Run current app.
- Capture baseline screenshots or workflow notes where useful.
- Run tests/build/lint/typecheck.
- Create representative non-production fixtures.
- Record key accounting calculations and expected results.
- Identify data migration/rollback requirements.

### 17.4 Integration decision

Choose one path and document why:

**A. Direct integration:** retain existing tool code in its current architecture and connect it to AccountsKit shared identity/context through a well-defined adapter.

**B. Extraction:** move tool-specific modules into `tools/accounting-tool` while preserving behavior and tests.

**C. Staged migration:** keep the existing app operational while moving one workflow/data domain at a time.

Do not choose a full rewrite by default. Prefer the lowest-risk path that satisfies tenant isolation and platform integration.

### 17.5 Accounting correctness

- Preserve existing accounting semantics unless an approved requirement changes them.
- Use decimal-safe arithmetic for money; never rely on binary floating-point for persisted monetary calculations.
- Define currency precision and rounding rules explicitly.
- Store amounts with currency context.
- Keep source values and calculated values distinguishable.
- Make voucher posting/reversal behavior explicit.
- Do not silently edit posted transactions; use approved amendment/reversal patterns.
- Keep financial period and timezone rules explicit.
- Add regression tests for every critical calculation.
- Reconcile opening/closing balances and trial balance where applicable.
- Ensure exports match on-screen and stored values.
- Record who created/updated/approved a financial record.

### 17.6 Accounting model

Use a canonical model only where it preserves semantics. Potential concepts include:

- Company/legal entity.
- Financial year and accounting period.
- Chart of accounts.
- Ledger/account.
- Account group.
- Party/contact.
- Voucher/transaction header.
- Voucher lines.
- Invoice/bill.
- Tax component.
- Product/item/service.
- Unit of measure.
- Inventory movement.
- Payment/receipt.
- Bank account and reconciliation.
- Cost centre/project.
- Attachment.
- External system reference.
- Posting status and audit history.

Do not flatten source-specific data into a simplistic schema. Preserve source identifiers, source type, original payload where justified, mapping version, and sync metadata.

## 18. External accounting integrations

### 18.1 No implied support

Potential future integrations may include Tally Prime, BUSY, Marg ERP, Zoho Books, Vyapar, or others. Listing a name here does not mean integration exists or is technically available.

### 18.2 Adapter contract

Each adapter must define:

- Provider and supported versions.
- Authentication/connection flow.
- Credential storage and rotation.
- Supported entities and operations.
- Field mapping and transformation rules.
- Pagination and incremental sync strategy.
- Rate limits and concurrency limits.
- Retry/backoff policy.
- Idempotency strategy.
- Conflict resolution.
- Error normalization.
- Sync cursor/checkpoint.
- Last successful sync and health state.
- Disconnect/revoke process.
- Data deletion/retention behavior.
- Contract and integration tests.

### 18.3 Sync safety

- Long-running sync runs in background workers.
- Every job has a unique ID and idempotency key.
- Use checkpoints/cursors; do not restart from the beginning unnecessarily.
- Store per-record outcomes and actionable failures.
- Retry transient failures with bounded exponential backoff and jitter.
- Do not endlessly retry permanent validation/auth failures.
- Never silently drop a record.
- Avoid duplicate financial postings.
- Reconcile counts/totals where meaningful.
- Make sync direction explicit (import, export, bidirectional).
- Require user confirmation for destructive overwrite/conflict resolution.
- Never expose provider credentials to browser code.

---

# PART V — DATA, INFRASTRUCTURE, RELIABILITY

## 19. Database architecture

### 19.1 Database choice

**Proposed default:** PostgreSQL, with Supabase Postgres if it is already selected and operationally suitable. Confirm actual database and provider before coding.

### 19.2 Schema rules

- Use migrations as the only reviewed schema-change mechanism.
- Use UUID or another consistently chosen stable primary key strategy.
- Add foreign keys and constraints for real invariants.
- Add indexes for tenant-scoped query patterns.
- Use unique constraints for natural uniqueness within the correct tenant scope.
- Include created/updated timestamps and actor fields where appropriate.
- Use soft delete only where justified; define restore and retention semantics.
- Store money as integer minor units or exact decimal types with currency and precision rules; select one consistent model and document it.
- Store timestamps in UTC; render using the user's/company's configured timezone.
- Keep immutable historical financial events where accounting rules require it.
- Never assume an ORM prevents SQL injection or authorization flaws.

### 19.3 Migration rules

Every migration must:

- Be additive/backward-compatible where feasible.
- Include constraints and indexes deliberately.
- Be tested against a representative database.
- Have a rollback/forward-repair plan.
- Avoid locking large tables unnecessarily.
- Be safe to run in CI and documented deployment order.
- Never include production secrets or customer data.
- Never rewrite historical applied migration files.

For destructive changes: backup, dry run, row counts/checksums, approval, maintenance/rollout plan, and tested rollback are required.

### 19.4 Data ownership

Every table must have an identified owning domain/package. Document cross-domain read interfaces. Do not let tools become coupled through undocumented joins into one another's tables.

## 20. Storage and documents

- Financial/customer files are private by default.
- Use private object buckets/containers.
- Store metadata and ownership in the database.
- Authorize before issuing short-lived signed URLs.
- Never accept a client-supplied storage path as sufficient proof of access.
- Validate file size, MIME type, extension, and content where practical.
- Use malware scanning where available and appropriate.
- Restrict upload/download rate and size.
- Use random storage object keys; do not expose sequential IDs or personal information in paths.
- Log sensitive exports/downloads according to policy.
- Public marketing assets must be stored separately from private customer documents.
- Define retention, deletion, backup, and restore policies.

## 21. Background jobs and event processing

### 21.1 Job use cases

Examples:

- Accounting-system synchronization.
- Email/notification delivery.
- Report generation.
- Export creation.
- File scanning.
- Scheduled billing checks.
- Data cleanup under retention policy.
- Webhook processing.

### 21.2 Job contract

Each job should include:

- Job type and schema version.
- Unique job ID.
- Tenant/workspace/company scope where relevant.
- Actor/system initiator.
- Idempotency key.
- Created/available timestamps.
- Attempt count and maximum attempts.
- Correlation/trace ID.
- Safe payload (no secrets).
- Status and last error code.

### 21.3 Reliability

- Jobs must be idempotent or explicitly protected from duplicate execution.
- Use bounded retries and dead-letter handling.
- Distinguish transient and permanent errors.
- Expose job status to authorized operators.
- Support safe replay with deduplication.
- Use an outbox pattern when a database commit must reliably trigger a job/event.
- Never depend on an in-memory process timer for critical scheduled business operations.

Queue provider is a discovery decision. Do not add Redis, a hosted queue, or a vendor without evaluating current infrastructure and operational requirements.

## 22. Webhooks

- Verify signatures using provider-supported methods.
- Reject invalid signatures.
- Enforce timestamp/replay windows where supported.
- Store provider event IDs and deduplicate.
- Acknowledge quickly, then process asynchronously.
- Keep raw payloads only when needed and protect/redact sensitive fields.
- Log failures with correlation IDs.
- Provide retry and dead-letter handling.
- Never trust webhook payloads as authorization for a user action without verification.

## 23. Caching and realtime

- Cache only data whose tenant and permission scope are part of the cache key.
- Invalidate on membership, role, entitlement, and company-context changes.
- Do not cache privileged financial data in shared public caches.
- Realtime channels must enforce tenant authorization server-side.
- Revoke/revalidate subscriptions when access is revoked.
- Realtime is a delivery mechanism, not the source of truth.

## 24. Observability and operations

### 24.1 Required telemetry

- Structured logs.
- Request/correlation IDs.
- Error tracking.
- API latency and request rate.
- Database health and slow query visibility.
- Worker queue depth and job failure rates.
- Integration sync health.
- Storage usage and failures.
- Authentication/authorization failure patterns.
- Deployment/version metadata.

### 24.2 Privacy-safe logging

Never log passwords, access tokens, refresh tokens, provider secrets, full payment data, or complete sensitive financial records. Redact personal/financial values unless a documented operational need and approved policy permit them.

### 24.3 Health endpoints

Separate:

- Liveness: process is running.
- Readiness: required dependencies are available.
- Dependency health: database, queue, storage, and providers.

Do not expose detailed internal diagnostics publicly. Public health responses should be minimal.

### 24.4 Incident readiness

Create runbooks for:

- Database unavailable.
- Queue backlog.
- Failed integration sync.
- Auth provider outage.
- Storage outage.
- Suspected cross-tenant data exposure.
- Credential leak.
- Failed/partial migration.
- Incorrect accounting calculation or posting.
- Restore from backup.

---

# PART VI — BILLING, NOTIFICATIONS, CONFIGURATION

## 25. Billing and entitlements

### 25.1 Separation

Billing state and tool entitlements are separate concepts. A subscription may grant a set of entitlements; a tool launch checks the entitlement service rather than parsing payment-provider data in the frontend.

### 25.2 Required concepts

- Plan.
- Price/version.
- Subscription.
- Subscription item/add-on if needed.
- Trial state.
- Billing customer reference.
- Invoice/payment reference.
- Entitlement key.
- Usage meter/limit where approved.
- Admin override with reason and expiry.
- Billing event/webhook history.

### 25.3 Rules

- Enforce entitlements server-side.
- Keep provider secrets server-only.
- Verify payment webhooks.
- Make webhook processing idempotent.
- Record overrides and actor/reason/expiry.
- Define grace period and failed-payment behavior before launch.
- Do not hardcode plan prices in multiple apps.
- Do not claim a payment integration exists until end-to-end tested.
- Payment provider selection is `DISCOVERY REQUIRED` unless already established.

## 26. Notifications

Initial channel recommendation: in-app notifications. Add email/SMS/WhatsApp/push only after provider, consent, compliance, and delivery requirements are defined.

Notification requirements:

- Typed notification event.
- Recipient and tenant scope.
- Read/unread state.
- Created/delivered timestamps.
- Deduplication key where applicable.
- Retry and failure status for external channels.
- User preferences and opt-out where required.
- No sensitive financial data in notification previews unless explicitly authorized.

Examples: invitation, role change, tool enabled, sync failed/completed, subscription event, security event.

## 27. Configuration and secrets

- Validate configuration at startup.
- Keep `.env.example` limited to variable names and safe placeholders.
- Separate public variables from server-only secrets.
- Never prefix secrets with a framework's public/client exposure prefix.
- Use deployment secret manager/environment injection.
- Rotate credentials after suspected exposure.
- Use separate development, staging, and production credentials/projects.
- Never use production customer data in local fixtures.
- Fail closed when required security configuration is missing.

---

# PART VII — ADMIN, PRODUCT WORKFLOWS, UX

## 28. Super Admin Control Center requirements

### 28.1 Dashboard

Display real data with clear definitions and selected time range:

- Users and account status.
- Workspaces and companies.
- Tool installations and lifecycle state.
- Active subscriptions and entitlement status.
- Recent signups.
- Integration health and sync failures.
- Job queue health.
- API errors/latency.
- Recent privileged actions.
- Incidents or service status if implemented.

Every metric needs a defined query, time window, timezone, and refresh behavior. No placeholder numbers in production.

### 28.2 User management

Authorized operators may search users and inspect safe profile/account metadata, memberships, role assignments, account state, and relevant audit history. Suspension/reactivation must require permission, reason, confirmation, and audit event. Avoid displaying secrets or unnecessary financial records.

### 28.3 Workspace/company management

Search and inspect workspace/company metadata, owner, membership counts, tool installations, entitlements, and operational state. Suspension must have a reason and defined customer impact. Do not delete a workspace as a routine support action.

### 28.4 Tool administration

View and manage tool metadata, lifecycle, visibility, rollout, installation state, entitlement mapping, version, and health. High-impact changes require confirmation and audit. Rollback should be possible for configuration changes where technically safe.

### 28.5 Access administration

Grant/revoke roles through server-side policy. Prevent self-escalation and privilege escalation through race conditions. Require reauthentication or approval for highly privileged changes where appropriate. All changes are audited.

### 28.6 Support access

Use the controlled, time-limited, visible support-access flow described in Section 12. No hidden impersonation.

## 29. Customer workflows

### 29.1 Onboarding

- Create/sign in to account.
- Verify identity as required.
- Create or accept invitation to workspace.
- Create/select company if permitted.
- Set required company context (legal name, country, timezone, currency, financial-year settings as needed).
- Show available tools based on entitlement and permission.
- Provide guided setup for Tool 01.
- Never invent statutory/tax details; collect and validate them with clear guidance.

### 29.2 Workspace and company switching

- Show current context.
- Validate membership on server.
- Clear/re-scope cached data.
- Reset forms that are bound to the previous context.
- Prevent cross-company actions from stale browser state.
- Include context IDs in server request resolution, but validate them against membership.

### 29.3 Tool launch

- Resolve tool metadata from server.
- Check lifecycle, installation, entitlement, user permission, and company scope.
- Route to registered tool entry.
- Record meaningful launch analytics without collecting unnecessary sensitive content.
- Provide clear unavailable/maintenance/upgrade states.

## 30. UX and design system

Use the approved AccountsKit design reference and design-system document as the visual source of truth. Reuse its general visual language, not any unrelated brand name, product content, or domain-specific screens.

### 30.1 Visual direction

- Premium, calm, precise, Apple-inspired restraint.
- Clear hierarchy and generous whitespace.
- Consistent layout grid and responsive behavior.
- Strong typography and legible data density.
- Restrained elevation; avoid decorative gradients.
- One dominant primary action per screen.
- Consistent states for loading, empty, error, success, disabled, and permission denied.

### 30.2 Core palette reference

Use shared semantic tokens rather than hardcoding colors in components:

| Token | Reference value |
|---|---|
| Primary | `#2563EB` |
| Primary pressed | `#1D4ED8` |
| Primary subtle | `#EFF6FF` |
| Ink | `#0F172A` |
| Body | `#1E293B` |
| Muted | `#64748B` |
| Muted soft | `#94A3B8` |
| Border | `#E2E8F0` |
| Border subtle | `#F1F5F9` |
| Canvas | `#FFFFFF` |
| Surface | `#F8FAFC` |
| Sunken surface | `#F1F5F9` |
| Dark surface | `#0F172A` |
| Success | `#22C55E` |
| Success deep | `#15803D` |
| Success subtle | `#DCFCE7` |
| Warning | `#F59E0B` |
| Warning deep | `#B45309` |
| Warning subtle | `#FEF3C7` |
| Destructive | `#EF4444` |
| Destructive pressed | `#DC2626` |
| Destructive subtle | `#FEE2E2` |

These are reference tokens. Define light/dark semantic mappings and contrast-check actual text/background combinations before release.

### 30.3 Shape and spacing

- Input radius: 12px.
- Card radius: 16px.
- Modal/sheet radius: 24px.
- Pill controls: fully rounded where appropriate.
- Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64px.
- System font stack; use platform fonts where available and do not redistribute licensed fonts without permission.

### 30.4 Animated icons and motion

Animated icons are required as a purposeful interaction layer, not decoration.

Use motion for meaningful states/actions such as:

- Navigation selection or tool launch.
- Sync in progress/completed/failed.
- Upload/download progress.
- Save/success/error feedback.
- Notifications.
- Background job/tool loading.
- Expand/collapse and state transitions.

Rules:

- Use one coherent icon family for static icons (Lucide or the existing chosen system).
- Use a motion-capable icon library or selected Lottie/Rive assets only after checking licensing, bundle cost, accessibility, and reduced-motion behavior.
- Prefer CSS/SVG motion for simple transitions.
- Do not animate every icon continuously.
- Do not use motion to imply success before server confirmation.
- Respect `prefers-reduced-motion`; provide static equivalents.
- Keep motion short, purposeful, and consistent.
- Do not add large animation dependencies for one trivial icon.

### 30.5 Accessibility

Target WCAG 2.2 AA where applicable:

- Keyboard operability.
- Visible focus.
- Semantic labels and headings.
- Screen-reader status announcements.
- Contrast compliance.
- Non-color-only status communication.
- Reduced motion.
- Accessible tables/forms/dialogs.
- Responsive zoom and reflow.

---

# PART VIII — QUALITY, SECURITY, RELEASE

## 31. Testing strategy

Testing is a release requirement, not an optional cleanup task.

### 31.1 Test layers

1. **Unit tests:** domain rules, calculations, permission policies, validators.
2. **Integration tests:** database repositories, transactions, RLS, storage, job handlers, provider adapters.
3. **Contract tests:** API schemas, tool contracts, provider adapter contracts, event schemas.
4. **End-to-end tests:** sign-in, onboarding, workspace/company switching, tool launch, accounting workflows, admin workflows.
5. **Security tests:** tenant isolation, privilege escalation, IDOR, CSRF/XSS/SQL injection protections as applicable, file access, secret exposure, webhook verification.
6. **Regression tests:** existing accounting workflows and calculations.
7. **Performance tests:** representative list/report/sync workflows and concurrency.

### 31.2 Mandatory critical test cases

- Unauthenticated user cannot access protected APIs.
- Workspace member cannot access another workspace.
- Company-scoped role cannot access an unauthorized company.
- Viewer cannot perform write operations.
- User without entitlement cannot launch tool or call its API.
- Client cannot grant itself role/entitlement by changing request payload.
- Revoked membership loses access.
- Admin without a specific permission cannot use admin endpoint.
- Support access expires and is auditable.
- File signed URL cannot be issued to unauthorized actor.
- Duplicate webhook/job does not duplicate financial effects.
- Failed sync is visible and retryable.
- Existing accounting calculations remain unchanged unless approved.
- Posted financial transactions follow defined amendment/reversal rules.
- Cross-tenant data never appears in exports, caches, realtime, or search results.

### 31.3 Test data

Use synthetic fixtures with at least two workspaces and multiple companies. Include positive and negative role cases. Never copy production personal or financial data into tests.

## 32. Security baseline

Apply a recognized secure development baseline such as OWASP ASVS appropriate to the app's risk. At minimum:

- Secure cookies/session settings.
- CSRF protection where relevant.
- Output encoding and safe rendering.
- Server-side input validation.
- Parameterized queries.
- Rate limits and abuse controls.
- CORS allowlist.
- Content Security Policy where practical.
- Secure headers.
- Dependency scanning.
- Secret scanning.
- Least-privilege database/service credentials.
- Encryption in transit and provider-managed encryption at rest.
- Backup protection and restore testing.
- Audit for privileged actions.
- MFA for privileged platform accounts.
- Safe error handling.
- Upload validation and private storage.

Do not claim certification or compliance without a formal assessment.

## 33. Performance and scalability

Set measurable budgets after baseline measurement. Initial engineering expectations:

- Avoid unnecessary client JavaScript and large animation bundles.
- Paginate large data sets.
- Index tenant-scoped filters and joins.
- Avoid N+1 queries.
- Use background jobs for long-running work.
- Stream or chunk large exports.
- Apply query timeouts and bounded concurrency.
- Cache only with tenant/permission-aware keys.
- Monitor p50/p95/p99 latency and error rate.
- Load test critical accounting and sync paths before broad release.

Do not invent an SLA until hosting, monitoring, staffing, and incident response are established.

## 34. Backup, recovery, and retention

Define before production:

- Database backup frequency and retention.
- Point-in-time recovery availability.
- Object storage backup/versioning.
- Restore procedure and tested recovery time.
- Recovery point objective (RPO) and recovery time objective (RTO), approved by owner.
- Data export and deletion policy.
- Legal/accounting retention requirements by market.
- Disaster recovery ownership and runbook.

A backup is not proven until restore has been tested.

## 35. Environments and CI/CD

Required environments:

- Local development.
- Shared staging/preview.
- Production.

Rules:

- Separate databases, auth projects, storage buckets, provider credentials, and secrets.
- Production data must not be copied into development.
- CI runs formatting/lint, typecheck, unit/integration tests, build, migration checks, and security scans where configured.
- Deploy backward-compatible database changes before dependent application code.
- Use feature flags or staged rollout for risky changes.
- Provide rollback/forward-fix procedure.
- Record release version and migration version.
- Never bypass failed security or tenant-isolation tests to deploy.

Exact hosting and CI providers are `DISCOVERY REQUIRED` unless already configured.

## 36. Analytics and product instrumentation

Collect only events needed for product decisions and operations. Example events:

- Signup completed.
- Workspace created.
- Company created.
- Tool viewed/launched.
- Onboarding completed.
- Integration connected/disconnected.
- Sync started/completed/failed.
- Subscription state changed.
- Admin action performed.

Do not send financial line items, invoice contents, credentials, or sensitive personal data to general product analytics. Define event schemas and retention.

---

# PART IX — IMPLEMENTATION PLAN

## 37. Delivery phases and gates

Do not attempt the entire platform in one uncontrolled code-generation pass. Complete each phase, run its tests, document results, and only then proceed.

### Phase 0 — Repository discovery and baseline

Deliverables:

- `docs/architecture/repository-discovery.md`
- Baseline run/test/build report.
- Existing accounting tool workflow inventory.
- Data/schema map.
- Security risk register.
- Integration recommendation.
- Decision log for unresolved choices.

**Gate:** owner reviews destructive changes and integration strategy.

### Phase 1 — Architecture foundation

Deliverables:

- Monorepo/workspace configuration aligned to existing repository.
- Explicit app/package boundaries.
- Shared lint/typecheck/test/build conventions.
- Typed configuration validation.
- CI baseline.
- ADRs for major technology choices.

**Gate:** all apps/packages build; no circular dependencies; no secrets in client bundles.

### Phase 2 — Identity and tenant foundation

Deliverables:

- Auth integration.
- User profile.
- Workspace/company model.
- Memberships and invitations.
- Active context resolution.
- Initial RBAC/permission engine.
- Database policies/RLS.
- Tenant isolation test suite.

**Gate:** all negative cross-tenant tests pass.

### Phase 3 — API and platform core

Deliverables:

- API application and error contract.
- Platform domain services.
- Audit event pipeline.
- Tool registry schema and service.
- File metadata/storage abstraction.
- Notification foundation.
- Job contracts and worker skeleton.

**Gate:** authorization and audit tests pass; API contracts documented.

### Phase 4 — Customer app and admin shell

Deliverables:

- Customer app navigation/layout.
- Workspace/company switcher.
- Tool directory.
- Admin app boundary and shell.
- User/workspace/company listing with server-side filters.
- Accessible loading/error/empty states.

**Gate:** route guards and backend authorization verified independently.

### Phase 5 — Tool 01 integration

Deliverables depend on Phase 0 findings:

- Existing accounting app integrated using approved path.
- AccountsKit identity/context connection.
- Tenant ownership mapping.
- Regression tests for calculations/workflows.
- Data migration/rollback plan if required.
- Tool registry entry and launch checks.
- Tool-specific audit and permissions.

**Gate:** owner-approved acceptance test pack passes; no unexplained accounting variance.

### Phase 6 — Admin operations and support

Deliverables:

- Tool lifecycle controls.
- Scoped access management.
- Audit log search.
- Operational dashboard.
- Controlled support-access workflow if approved.
- Suspension/reactivation safeguards.

**Gate:** privileged action tests, audit verification, and access expiry tests pass.

### Phase 7 — Billing and integrations

Deliverables only after provider/business decisions:

- Plan/subscription model.
- Payment provider integration.
- Webhook verification and idempotency.
- Entitlement enforcement.
- First validated accounting-system adapter if selected.
- Sync health and retry UX.

**Gate:** sandbox end-to-end tests and financial reconciliation tests pass.

### Phase 8 — Production hardening

Deliverables:

- Security review.
- Performance baseline.
- Backup/restore drill.
- Incident runbooks.
- Monitoring/alerts.
- Accessibility review.
- Release/rollback plan.
- Privacy/legal content approval.

**Gate:** production readiness checklist signed off.

## 38. Definition of done

A feature is not done because a screen renders.

A feature is done only when:

- Requirement and user workflow are clear.
- Correct domain ownership is identified.
- Inputs are validated.
- Server-side authorization is implemented.
- Tenant scoping is tested.
- Database changes are migrated and reviewed.
- Loading/empty/error/success states exist.
- Audit event exists where required.
- Unit/integration/e2e tests are updated.
- Accessibility is checked.
- Logs are safe and useful.
- Documentation is updated.
- No fake data or unverified integration claims remain.
- Build, typecheck, lint, and relevant tests pass.
- Known limitations are documented.

## 39. Release acceptance checklist

### Product
- [ ] Public website routes and legal pages reviewed.
- [ ] Customer sign-in/onboarding works.
- [ ] Workspace/company context is clear and correct.
- [ ] Tool directory only shows eligible tools.
- [ ] Tool 01 workflows are accepted by owner.

### Backend and data
- [ ] API validates all inputs.
- [ ] Database migrations are reviewed.
- [ ] Tenant isolation tests pass.
- [ ] Financial calculations have regression coverage.
- [ ] Background jobs are idempotent and observable.
- [ ] Private file access is authorized.

### Admin/security
- [ ] Admin application has independent server-side protection.
- [ ] Platform and customer roles are separate.
- [ ] No self-escalation path exists.
- [ ] Sensitive operations are audited.
- [ ] Support access is limited, visible, and expires.
- [ ] Secrets are not exposed in browser/logs.

### Reliability
- [ ] CI checks pass.
- [ ] Monitoring and error tracking are configured.
- [ ] Backup and restore have been tested.
- [ ] Incident and rollback runbooks exist.
- [ ] Staging smoke tests pass.

### UX/accessibility
- [ ] Responsive layouts work.
- [ ] Keyboard and screen-reader basics work.
- [ ] Contrast and focus are checked.
- [ ] Reduced motion is respected.
- [ ] Loading/error/empty states are complete.

---

# PART X — ENGINEERING GOVERNANCE AND CLAUDE EXECUTION PROTOCOL

## 40. Mandatory workflow for Claude

Claude must follow this sequence for every substantial task:

1. **Restate scope:** summarize the requested change and affected surfaces/domains.
2. **Inspect:** read relevant source files, tests, schemas, package versions, and docs.
3. **Map dependencies:** identify callers, data ownership, API contracts, permissions, migrations, and side effects.
4. **Identify unknowns:** list assumptions and mark anything not verified.
5. **Plan:** propose the smallest safe implementation and files likely to change.
6. **Implement incrementally:** avoid broad unrelated refactors.
7. **Test:** run focused tests, then broader relevant checks.
8. **Review security:** tenant scope, authorization, secrets, input validation, audit, logging.
9. **Review regression:** confirm existing accounting workflows are preserved.
10. **Document:** update API/schema/ADR/runbook docs as needed.
11. **Report truthfully:** files changed, behavior implemented, commands run, tests passed/failed, remaining risks, and unimplemented items.

### 40.1 Stop conditions

Claude MUST stop and ask for clarification/approval before proceeding if:

- A destructive data migration is required.
- Existing accounting behavior would change.
- A decision changes tenant/workspace/company ownership.
- A new external provider or paid service is required.
- Production secrets/credentials are needed.
- A compliance or legal claim is requested without evidence.
- A security control must be weakened.
- Two authoritative requirements conflict.
- The repository's actual architecture makes this PRD's proposed default unsafe.
- The change could expose one customer's data to another.

### 40.2 Assumption ledger

Maintain `docs/architecture/assumptions-and-open-questions.md` with:

| ID | Question/assumption | Evidence | Status | Owner/decision | Impact |
|---|---|---|---|---|---|
| A-001 | Existing framework and version | Repository inspection | Open until inspected | Owner/engineering | Stack |
| A-002 | Existing database/auth provider | Repository inspection | Open until inspected | Owner/engineering | Identity/data |
| A-003 | Admin host strategy | Deployment/DNS review | Open | Owner | Security/deployment |
| A-004 | Billing provider and plans | Business decision | Open | Owner | Billing |
| A-005 | Support access consent policy | Privacy/legal decision | Open | Owner | Admin operations |
| A-006 | Existing accounting data migration | Source/schema review | Open | Owner/engineering | Tool 01 |

Do not convert an open question into a hardcoded decision without recording the evidence and approval.

### 40.3 Architecture Decision Records

Create one ADR for material decisions, including:

- Framework/runtime.
- Monorepo/package manager.
- API hosting pattern.
- Database/auth/storage provider.
- Queue/worker technology.
- Tenant boundary and RLS model.
- Money representation and rounding.
- Tool module contract.
- Accounting migration strategy.
- Billing/payment provider.
- Observability provider.
- Deployment and secret management.

Each ADR includes context, options, decision, consequences, security impact, and date.

## 41. Initial implementation task for Claude

Use this as the first coding-agent task. It deliberately prohibits premature implementation.

> You are implementing AccountsKit using this Master Engineering PRD as the approved target architecture.
>
> **First task: repository discovery only. Do not begin a rewrite or destructive refactor.**
>
> 1. Inspect the complete repository and identify all applications, packages, tools, database schemas, migrations, tests, configuration, and deployment files.
> 2. Identify the existing simplified accounting application and map its current screens, workflows, domain entities, calculations, and persistence.
> 3. Run the current project using its documented commands. Run build, lint, typecheck, and tests where available. Record exact commands and outcomes.
> 4. Identify current authentication, authorization, tenant boundaries, storage, integrations, background jobs, and security gaps.
> 5. Compare the actual repository with the target architecture in this PRD. Do not force the repository to match the proposed tree if that would create risk.
> 6. Produce `docs/architecture/repository-discovery.md`, `docs/architecture/assumptions-and-open-questions.md`, and an initial architecture decision log.
> 7. Recommend the safest integration path for Tool 01: direct integration, extraction, or staged migration.
> 8. List any owner decisions required before implementation.
> 9. Do not invent missing details. Mark them `DISCOVERY REQUIRED`.
> 10. Do not delete or alter existing customer data, migrations, authentication, or accounting behavior.
>
> **Completion report:** repository map, stack/version inventory, baseline command results, accounting workflow map, data model map, security findings, target-vs-current gap analysis, recommended phases, and blockers.

## 42. Required documentation files

Maintain these as the project evolves:

```text
docs/
├── architecture/
│   ├── repository-discovery.md
│   ├── system-overview.md
│   ├── module-boundaries.md
│   ├── data-ownership.md
│   ├── assumptions-and-open-questions.md
│   └── decisions/
├── api/
│   ├── conventions.md
│   └── endpoint-catalog.md
├── security/
│   ├── threat-model.md
│   ├── authorization-matrix.md
│   ├── tenant-isolation-tests.md
│   └── incident-response.md
├── product/
│   ├── workflows.md
│   └── acceptance-criteria.md
└── runbooks/
    ├── deployment.md
    ├── database-restore.md
    ├── queue-operations.md
    └── integration-sync.md
```

Only create documents when they can be populated with real information. Do not generate empty documentation to satisfy a tree.

---

# APPENDIX A — PROPOSED CORE DATA ENTITIES

This is a conceptual inventory, not a command to create every table immediately. Confirm actual relationships and existing schema first.

| Domain | Entity | Notes |
|---|---|---|
| Identity | user profile | Identity provider remains source for credentials |
| Platform | workspace | Customer collaboration/billing boundary |
| Platform | company | Accounting/legal entity |
| Platform | membership | User-to-workspace relationship |
| Platform | company membership/scope | Only if workspace role alone is insufficient |
| Authorization | role | Customer or platform role domain |
| Authorization | permission | Stable permission key |
| Authorization | role permission | Explicit grant mapping |
| Authorization | scoped assignment | Role/scope association |
| Tools | tool definition | Global registry metadata |
| Tools | tool installation | Workspace/company enablement |
| Billing | plan | Versioned commercial offering |
| Billing | subscription | Provider-independent state |
| Billing | entitlement | Server-enforced feature access |
| Audit | audit event | Append-only application behavior |
| Files | file metadata | Tenant ownership and object key |
| Jobs | job record/outbox | Idempotent asynchronous execution |
| Notifications | notification | Recipient and tenant scoped |
| Integrations | connection | Provider and tenant scoped; secret reference only |
| Integrations | sync run | Status, cursor, errors, metrics |
| Accounting | chart of accounts | Company scoped |
| Accounting | ledger | Company and account scoped |
| Accounting | voucher | Financial transaction header |
| Accounting | voucher line | Debit/credit or source-specific line |
| Accounting | party | Customer/vendor/other party |
| Accounting | financial period | Company financial year/period |
| Accounting | external reference | Provider/source record mapping |

### Data modeling cautions

- Do not store raw secrets in connection rows. Store a reference to a secrets vault or encrypted credential store with a documented key-management design.
- Do not assume every accounting source uses identical voucher semantics.
- Do not assume every workspace has only one company.
- Do not assume every company uses INR, one timezone, or one financial year.
- Do not infer statutory compliance from schema names.
- Use database constraints to enforce invariants where possible.

# APPENDIX B — SECURITY THREAT CHECKLIST

Threat-model at least:

- Cross-tenant IDOR.
- Broken function-level authorization.
- Privilege escalation and self-role assignment.
- Service-role key leakage.
- Sensitive data in logs/analytics.
- Insecure file upload/download.
- Signed URL leakage or overlong expiry.
- Webhook spoofing and replay.
- Duplicate job execution and duplicate accounting posting.
- CSRF/XSS/SQL injection.
- Session theft and account takeover.
- Support-access abuse.
- Export data leakage.
- Cache/realtime tenant leakage.
- Unsafe migration and backup exposure.
- Dependency/supply-chain compromise.
- Admin account compromise.

For each threat, document asset, attacker capability, attack path, mitigation, test, and residual risk.

# APPENDIX C — FINAL ARCHITECTURE RULES AT A GLANCE

1. `apps/api` is the explicit backend application.
2. `apps/worker` handles asynchronous work; it is not a replacement for the API.
3. `packages/*` contains reusable modules, not arbitrary shared code.
4. `tools/accounting-tool` owns Tool 01-specific behavior.
5. `supabase/*` is infrastructure/configuration only if Supabase is actually selected.
6. Frontend visibility never grants permission.
7. Every tenant-owned record has a verified ownership scope.
8. Every protected request is authenticated, validated, authorized, and tenant-scoped.
9. Every privileged operation is audited.
10. Customer financial data is not automatically visible to platform admins.
11. Financial calculations use exact decimal-safe arithmetic and regression tests.
12. External integrations are not claimed until implemented and tested.
13. Existing accounting functionality is inspected and preserved before refactoring.
14. Destructive migrations require backup, plan, approval, and rollback.
15. Build/test/security results are reported truthfully.
16. Unknowns remain explicit; the agent must not fill them with guesses.
17. Ship in phases with acceptance gates, not one speculative rewrite.

---

**End of Master Engineering PRD.**
