# Authorization matrix

The source is `packages/contracts`. A test fails if the database catalog differs from it.

## Customer roles

| Permission | Owner | Admin | Company admin | Accountant | Auditor | Viewer |
|---|---|---|---|---|---|---|
| `workspace.read` | Yes | Yes | Yes | Yes | Yes | Yes |
| `workspace.update` | Yes | Yes | - | - | - | - |
| `workspace.members.read` | Yes | Yes | Yes | - | Yes | - |
| `workspace.members.invite` | Yes | Yes | - | - | - | - |
| `workspace.members.manage` | Yes | Yes | - | - | - | - |
| `company.read` | Yes | Yes | Yes | Yes | Yes | Yes |
| `company.create` | Yes | Yes | - | - | - | - |
| `company.update` | Yes | Yes | Yes | - | - | - |
| `documents.read` | Yes | Yes | Yes | Yes | Yes | Yes |
| `documents.upload` | Yes | Yes | Yes | Yes | - | - |
| `documents.delete` | Yes | Yes | Yes | - | - | - |
| `integrations.read` | Yes | Yes | Yes | Yes | Yes | Yes |
| `integrations.manage` | Yes | Yes | Yes | - | - | - |
| `tools.read` | Yes | Yes | Yes | Yes | Yes | Yes |
| `tools.launch` | Yes | Yes | Yes | Yes | - | - |
| `tools.manage` | Yes | Yes | - | - | - | - |
| `billing.read` | Yes | Yes | - | - | Yes | - |
| `audit.read` | Yes | Yes | - | - | Yes | - |

Company admins and accountants can be limited to chosen companies. The limit applies to companies, documents, invoices, working papers and tool launches.

Invoices use the same permissions: `documents.read` to look, `tools.launch` to add, correct, approve, export, delete and set ledger names. Invoice to Accounting must also be on for the workspace.

Working papers, the saved results of the assistant tools, follow the same rule: `documents.read` to look, `tools.launch` to make, change, finish, reopen, export and delete them, and the tool must be on.

## Platform roles

Platform permissions work only in a session with two-step verification (`aal2`) whose code is at most 12 hours old, which the database checks as well. A role can be granted only to someone who already has two-step verification on.

| Permission | Super admin | Operations admin | Support admin | Billing admin | Security reviewer |
|---|---|---|---|---|---|
| `admin.access` | Yes | Yes | Yes | Yes | Yes |
| `admin.users.read` | Yes | Yes | Yes | - | Yes |
| `admin.users.manage` | Yes | Yes | - | - | - |
| `admin.workspaces.read` | Yes | Yes | Yes | Yes | Yes |
| `admin.workspaces.manage` | Yes | Yes | - | - | - |
| `admin.tools.manage` | Yes | Yes | - | - | - |
| `admin.entitlements.manage` | Yes | - | - | Yes | - |
| `admin.billing.read` | Yes | - | - | Yes | - |
| `admin.access.manage` | Yes | - | - | - | - |
| `admin.audit.read` | Yes | Yes | - | - | Yes |
| `admin.ops.read` | Yes | Yes | - | - | - |
| `admin.ops.manage` | Yes | Yes | - | - | - |
| `admin.support_access.request` | Yes | - | Yes | - | - |
| `admin.support_access.approve` | Yes | - | - | - | Yes |

## Rules that no role can override

- Customer roles give nothing on the platform side, and platform roles give no access to customer documents.
- Nobody can change their own role, on either side.
- Admins cannot change owners, and a workspace always keeps at least one owner.
- Nobody can approve their own support request.
- Audit events cannot be edited or deleted.
- Suspended people and workspaces are refused by the database, not only by the interface.
