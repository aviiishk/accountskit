# Incident response

Contacts, on-call duty and legal deadlines are **not decided yet**. The owner must add them before launch.

1. **Limit the damage.** Pick from the table.
2. **Write down** the time, who noticed, and what was seen. Keep logs and the audit log.
3. **Find the extent**: which workspaces, which data, since when. Admin, Audit log can filter by person, target, action and date.
4. **Fix, check, and reopen.**
5. **Tell people.** The owner and a lawyer decide who must be informed, and when.
6. **Afterwards**, write what happened and add a test that would have caught it.

| Problem | First action |
|---|---|
| A customer account is taken over | Admin, Users, Suspend. It takes effect on the next request |
| A staff account is taken over | Revoke its roles in Access and roles, and suspend it |
| Someone lost their authenticator app | A customer who saved recovery codes signs in with one, and turns two-step verification off or on again in Settings. Staff roles do not accept a recovery code. For everyone else: check who they are first, in a way the owner has approved: whoever convinces you gets the account. Then `npm run two-step:reset -- <email> "<how you checked>"`. It is audited, tells the person, and revokes any platform role |
| Trouble in one workspace | Admin, Workspaces, Suspend. Data is kept and members are told |
| Tool 01 gives wrong results | Tool registry, set the stage to maintenance. New launches stop |
| `SIGNING_SECRET` leaked | Replace it and restart the API. Old download links stop working |
| `TOOL_TICKET_SECRET` leaked | Replace it on the API and the customer app together. People reopen their tools |
| A database password leaked | Change it, restart the API or worker, review the audit log |
| Token signing key leaked | Rotate it in Supabase Auth. Everyone signs in again |
| Private data was committed | Treat it as public. Rotate or notify first; removing it from history needs the owner's approval |

| Symptom | Look at |
|---|---|
| "AccountsKit is not reachable" | API process, `/health/ready`, database |
| Sign-in is not available | Supabase Auth status, `AUTH_URL` |
| Everyone gets "session has expired" | `AUTH_ISSUER` and `AUTH_JWKS_URL` must match the tokens |
| Jobs waiting for a long time | Is the worker running? Admin, Jobs |
| Failed jobs | The error code in Admin, Jobs. Fix the cause, then retry |

People can quote a request ID from an error message. Every API log line has it.
