# Data ownership

| Data | Where it lives | Who can read it | Kept for |
|---|---|---|---|
| Bank statements opened in Tool 01 | The person's browser, in memory | That person | Until the page closes |
| Tool 01 rules, profiles, ledger names | That browser's `localStorage`, per person and company | That browser profile | Until cleared |
| Exported XML, CSV, Excel | The person's downloads | That person | Their choice |
| Passwords, two-step secrets | Supabase Auth (`auth` schema) | Nobody through AccountsKit | Life of the account |
| Names and emails | `ak.profiles` | The person, members of a shared workspace with permission, staff with `admin.users.read` | Open (A-009) |
| Workspaces, companies, members, invitations | `ak.*` | Members by role; staff by permission. Only a hash of an invitation token is stored | Open |
| Uploaded documents | File storage; details in `ak.files` | Members with `documents.read` and access to the company. Not staff | 30 days after deletion (A-008) |
| Tool launches | `ak.tool_usage_events`, `ak.audit_events` | Members with permission; staff. Never statement contents | Open |
| Subscriptions, webhook events | `ak.*` | Members with `billing.read`; staff with `admin.billing.read` | Open |

Money is stored as integer minor units with a currency. Tool 01's own arithmetic is not touched.

One domain writes each table, through `platform-core` or a database function. The worker's role can write only what its jobs need.
