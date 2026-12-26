# Tenant isolation and security tests

All run against a real PostgreSQL database with the real roles. `npm test` creates a separate database for them.

| Requirement | Test |
|---|---|
| 1. No access without signing in | `auth.test.ts`: denies every protected route without a token; rejects forged, expired, foreign and unsigned tokens |
| 2. No access to another workspace | `tenancy.test.ts`: hides every route of workspace B from the owner of A; same answer for foreign and missing workspaces |
| 3. No access to a company without permission | `tenancy.test.ts`: limits an accountant to the companies they are given |
| 4. Viewers cannot write | `roles.test.ts`: lets a viewer read but never write |
| 5. No launch without an entitlement | `roles.test.ts`: checks lifecycle, installation, entitlement and company on every launch |
| 6. Claims made by the client have no effect | `roles.test.ts`: ignores roles, entitlements and identities that the client claims |
| 7. A removed member loses access | `roles.test.ts`: ends access as soon as a membership is revoked, with the same token |
| 8. No download without permission | `tenancy.test.ts`: downloads only with a valid link and current access |
| 9. A repeated webhook has one effect | `jobs.test.ts`: applies a duplicated event once and ignores one that arrives late |
| 10. A repeated job has one effect | `jobs.test.ts`: one job per key with many workers; ignores the late result of a replaced worker |
| 11, 12. Tool 01's results and Tally XML are unchanged | `tool-files.test.ts`: every served file equals the original. `customer.spec.ts`: exported XML equals the committed golden files byte for byte |
| 13. Admin permissions are checked by the server | `admin.test.ts`: each role gets only its own permissions; a second factor is required |
| 14. Support access ends and is audited | `admin.test.ts`: needs a second person, is visible to the customer, shows names only, and expires |
| 15. Hosted sessions (ES256) are checked as strictly as local ones | `jwks.test.ts`: accepts the current and the previous key; refuses other keys, issuers and audiences, and every shared-secret token |
| 16. Every role sees and changes only its own tenant, in every table | `role-matrix.test.ts`: super admin, support, owner, admin, accountant and viewer against all tenant tables, which it finds by itself |
| Invoices belong to one company, and only a role that may use tools can change them | `invoices.test.ts`, and the invoice routes in `tenancy.test.ts`. `invoices.spec.ts` tries it in a browser as a viewer and as a stranger |
| Working papers belong to one company; a role that only reads cannot change them, and a finished one cannot be changed | `workpapers.test.ts`, and their routes in `tenancy.test.ts`. `gst.spec.ts`, `bank.spec.ts`, `tds.spec.ts` and `ledgers.spec.ts` try it in a browser as a viewer and as a stranger |
| 17. Nothing is recorded that did not happen | `roles.test.ts`: reports and records nothing when access is lost between the check and the change |
| 18. The database is what the owner's check expects | `hardening.test.ts` runs `docs/production/verify-database.sql` |

**The database is also tested alone.** With every application check removed, one tenant sees no row of another in any table and cannot write to it.

**The tests can fail.** Four rules were broken on purpose (files readable by everyone, changing your own role, admin without two-step verification, launches without an entitlement). Each caused failures, and the rules were then restored.
