# Assumptions and open questions

| ID | Question or assumption | Evidence | Status | Who decides | Effect |
|---|---|---|---|---|---|
| A-001 | Tool 01 has no framework | Source inspection | Closed | - | It can be served as static files |
| A-002 | No database or identity provider existed | Source inspection | Closed: PostgreSQL and Supabase Auth, as the directive prefers | - | ADR-0002, ADR-0003 |
| A-003 | Hosting and DNS | Nothing configured. `accountskit.com` is not registered | **Open.** The owner decided on 2026-12-26 to go without staging. [Options and prices](../production/DIRECT-PRODUCTION-LAUNCH-REPORT.md#10-hosting-and-dns-readiness) | Owner | Needed before launch |
| A-004 | Plans, prices and payment provider | None approved | **Open.** A plan called "Early access", with no price, gives every new workspace all released tools | Owner | No price is shown and no payment is taken |
| A-005 | Customer consent policy for support access | None approved | **Open.** Built and tested, but off (`SUPPORT_ACCESS_ENABLED=false`) | Owner, legal | Admin operations |
| A-006 | Moving Tool 01 data to the server | Rules and ledger names are personal and financial | Decided for now: they stay in the browser | Owner, for any later sync | Data does not follow a person to another computer |
| A-007 | Repository address | `aviishk/accountskit` does not exist; `aviiishk/accountskit` does | Closed: the owner confirmed `aviiishk`, public, on 2026-12-25 | - | All code and both specifications are public |
| A-008 | Deleted documents are kept for 30 days, then removed | No policy given | **Open** (`FILE_RETENTION_DAYS`) | Owner, legal | Storage |
| A-009 | Audit events are kept without a time limit | No policy given | **Open** | Owner, legal | Storage, privacy |
| A-010 | Privacy policy and terms | No approved text | **Open.** The pages are marked as drafts | Owner, legal | Must be done before launch |
| A-011 | Email delivery for invitations | No provider for production | Built and tested with the local mailbox. Without `SMTP_URL` the inviter gets a link to share | Owner chooses the provider | Convenience |
| A-012 | Contact address | None given | **Open** | Owner | The contact page says so |
| A-014 | How support checks who someone is before resetting two-step verification | No policy given. The command exists and is audited | **Open** | Owner | A person who loses their phone is locked out until then |
| A-015 | Charts of revenue, expenses, cash flow and profit | Statements stay in the customer's browser, so the server has no such figures | **Open.** Not built, because the numbers would be invented. The dashboards show tool use, storage and growth, which are real | Owner, together with A-006 | Product scope, privacy |
| A-016 | Row-level security checks the staff permission again for every row | Counting 500 launches as an admin takes 411 ms. With the same rule evaluated once per query it takes 0.7 ms and returns the same rows (measured on 2026-12-25, then rolled back) | **Open.** The rules were not changed. It needs a new migration and a full run of the isolation tests | Owner | Speed: harmless now, too slow with thousands of customers |
| A-017 | Invoice figures are stored on the server, unlike statements | Review by several people needs one shared record | Built that way, for members with access to the company only | Owner, legal: the privacy text (A-010) must say so | Privacy |
| A-018 | Tally ledger names for purchases and taxes | They differ from company to company | Common names are proposed, and each company can change them | Customer | Export |
| A-019 | How much work may be lost, and how fast people can work again | None given | **Open.** Proposed: 24 hours and 4 hours ([backups](../runbooks/database-restore.md#proposed-goals)) | Owner | Backup plan, Supabase plan |
| A-013 | Tool 01 bundles older versions of pdf.js and SheetJS with known weaknesses | [Upgrade report](../security/tool-01-library-upgrade.md) | **Open.** Newer versions gave identical results in a trial. Approval needed to apply them | Owner | Security |
