# Changelog

## 2026-12-25

- Repository created with Tool 01, both specifications and the brand assets. Private statements are kept out by `.gitignore` and a CI check.
- Database schema with row-level security, API, worker, and tenant isolation tests.
- Customer app: accounts, two-step verification, workspaces, companies, members, documents, notifications, activity log.
- Statement to Tally runs inside the customer app. Its files are unchanged, and its XML is identical to the original's.
- Admin app: users, workspaces, entitlements, tool registry, roles, audit log, jobs, support access (off).
- Public website.
- Browser tests for all three sites, in CI.
- Hosted tools can no longer contact the platform API, only their own files.
- Forms use POST, so that a submit before the page is ready cannot put a password in the address.
- Fixed: tables made small screens scroll sideways.
- Runbooks, threat model and a tested restore drill.
