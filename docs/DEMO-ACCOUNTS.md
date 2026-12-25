# Demo accounts

Seven people, three companies and sample data, for trying AccountsKit on your own computer. All of it is made up.

```
npm run stack:up && npm run db:migrate
npm run db:seed:demo
npm run dev
```

**The password is in `.local-files/demo/accounts.json`.** It is random, made on your computer, the same for all seven, and ignored by Git.

## Who is who

| Email | Role | Sign in at | Can open |
|---|---|---|---|
| `superadmin@demo.accountskit.local` | Platform: Super admin | http://localhost:3002 | Everything on the staff side |
| `admin@demo.accountskit.local` | Platform: Operations admin | http://localhost:3002 | Users, workspaces, tools, audit log, jobs |
| `support@demo.accountskit.local` | Platform: Support admin | http://localhost:3002 | Looks up users and workspaces. Changes nothing |
| `owner@demo.accountskit.local` | Workspace: Owner | http://localhost:3001 | Both demo workspaces, all companies |
| `businessadmin@demo.accountskit.local` | Workspace: Admin | http://localhost:3001 | Demo Group, both companies |
| `accountant@demo.accountskit.local` | Workspace: Accountant | http://localhost:3001 | Demo Group, only Demo Trading Company. And Demo Services & Consulting |
| `employee@demo.accountskit.local` | Workspace: Viewer | http://localhost:3001 | Demo Group, read only |

| Workspace | Companies |
|---|---|
| Demo Group | Demo Trading Company, Demo Manufacturing Pvt Ltd |
| Demo Services & Consulting | Demo Services & Consulting |

These are the product's own roles. There is no separate role for demos.

## Signing in as staff

Staff need a code from an authenticator app, in the demo as in production. Get one in either way:

- **From your computer:** `npm run demo:code -- superadmin` (or `admin`, `support`). It shows the code and how long it is valid.
- **On your phone:** in an authenticator app choose "Enter a setup key", and type the secret from `accounts.json`. Choose "time based".

A code works for 30 seconds. Staff must enter a new one every 12 hours. There is no fixed code and no way around it.

## What to try

| As | Do this | You should see |
|---|---|---|
| Owner | Switch workspace at the top left | Other companies, documents and members |
| Owner | Members | Four people in Demo Group and one open invitation |
| Owner | The bell | A notice for each person who joined |
| Business admin | Members | No Change or Remove beside the owner: only owners manage owners |
| Accountant | Documents in Demo Group | The Demo Trading statement, and nothing of Demo Manufacturing |
| Accountant | Download that statement, then drop it into Statement to Tally | 10 rows, "Balanced" |
| Employee | My Tools | The tool is listed but cannot be opened |
| Employee | Type `/members` in the address | No members |
| Super admin | Access and roles | The three staff members |
| Admin | Workspaces, suspend Demo Services | Its owner is locked out at once. Reactivate it again |
| Support | Audit log | Not in the menu, and refused by the API |
| Any customer | Sign in at http://localhost:3002 | "This account has no platform role." |

With `npm run dev`, a yellow **Demo** badge with the role stands in the top bar.

## Passwords and starting again

- **Forgot password** works: ask for a reset and open the message at http://localhost:18025.
- `npm run db:seed:demo` sets the password back to the one in the file, and adds whatever is missing. It never deletes.
- `npm run db:reset:demo` removes the seven accounts, the workspaces they created and the documents in them. Your own local accounts stay. Seed again for a new password and new authenticator secrets.
- If you delete `accounts.json`, reset first and then seed.

## What is real and what is not

The accounts are real: Supabase Auth creates them, and the API gives them their roles, companies, invitations and documents under the normal rules. Two things are written directly to the local database: the first super admin, with the same command as in a new installation, and the past days of the "Tools opened" chart, because the API can only record the present.

## Why this cannot reach production

The demo commands refuse to run unless all of this is true: `NODE_ENV` is not production, the database, the sign-in server and the app are on this computer, the sign-in server uses the published local secret, documents are not in hosted storage, and `DEMO_DATABASE` names this exact database. The addresses end in `.local`, which cannot receive real email. The badge is not in production builds.
