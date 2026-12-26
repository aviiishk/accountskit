# Owner checklist

**To use AccountsKit on your computer you need nothing from this page.** It is for the day you put it online.

Never paste a key into a chat, an email or GitHub. Put it in `.env.staging` or `.env.production` on your computer, run the check, and then enter it at the host:

```
cp .env.staging.example .env.staging
npm run env:check -- --file .env.staging
```

## 1. Supabase: needed first

**Your project `accountskit-production` exists.** Its steps are in [the readiness report](production/PRODUCTION-READINESS-REPORT.md#what-the-owner-does-next).

For staging, create a second project. Choose the same region.

| Variable | Where in the dashboard | Public? |
|---|---|---|
| `AUTH_URL`, `AUTH_ISSUER` | Your project address (Connect button), with `/auth/v1` at the end | Public |
| `AUTH_JWKS_URL` | The same, with `/auth/v1/.well-known/jwks.json` | Public |
| `SUPABASE_STORAGE_URL` | The same, with `/storage/v1` | Public |
| `AUTH_PUBLISHABLE_KEY` | Settings, API Keys, Publishable key | Public |
| `SUPABASE_STORAGE_KEY` | Settings, API Keys, Secret key | **Server only** |
| `MIGRATION_DATABASE_URL` | Connect button, Session pooler, with the database password you chose | **Server only**, and only while migrating |
| `DATABASE_URL`, `WORKER_DATABASE_URL` | The same address with the users `ak_api.<project>` and `ak_worker.<project>` and the passwords you generate below | **Server only** |

- [ ] Storage: create the bucket `documents`, with "Public bucket" **off**.
- [ ] Authentication: the settings in [the service guide](SERVICE-CONFIGURATION.md#sign-in).
- [ ] Settings, JWT Keys: the project uses signing keys.

| Question | Answer |
|---|---|
| Is the free plan enough? | For staging and a first small group, yes. It has no backups and pauses after a week without activity, so do not keep real customer data on it for long |
| Domain needed? | No |
| Card needed? | Supabase's price page does not say. Stop if it asks for one |
| What could cost money? | Moving the organisation to Pro, and add-ons such as IPv4, more computing power or point-in-time recovery. Do none of these |

## 2. Resend: needed before customers can sign up online

Create an account at resend.com, add your domain, and add the DNS records it shows.

| Value | Where it comes from | Where it goes | Public? |
|---|---|---|---|
| API key | Resend, API Keys. Permission: Sending access | **Supabase dashboard**, Authentication, Email, SMTP Settings, as the password. Not into `.env` | **Server only** |
| Sender address | You choose, for example `no-reply@yourdomain` | The same page | Public |

| Question | Answer |
|---|---|
| Is the free plan enough? | Yes: 100 emails a day, 3,000 a month |
| Domain needed? | **Yes.** You must own one and verify it |
| Card needed? | Resend's pages do not say. Stop if it asks for one |
| What could cost money? | Choosing a paid plan. At the free limit, sending stops |

## 3. Cloudinary: optional, not used yet

Create an account at cloudinary.com only if you want to see its usage in `env:check` or have website pictures moved there.

| Variable | Where in the console | Public? |
|---|---|---|
| `CLOUDINARY_CLOUD_NAME` | Dashboard, Product Environment | Public |
| `CLOUDINARY_API_KEY` | Settings, API Keys | **Server only** |
| `CLOUDINARY_API_SECRET` | Settings, API Keys, reveal | **Server only** |

| Question | Answer |
|---|---|
| Is the free plan enough? | Yes, for website pictures. It has 25 credits for storage, delivery and transformations together, not 25 GB of storage |
| Domain needed? | No |
| Card needed? | No, says its price page |
| What could cost money? | Choosing a paid plan. Its pages do not say clearly what happens above the free limit, so do not add a card |

## 4. A domain and a host: needed to go online

| Value | Variables |
|---|---|
| Website address | `NEXT_PUBLIC_SITE_URL` |
| Customer app address | `APP_ORIGIN`, `NEXT_PUBLIC_APP_URL` |
| A second name for the same app, such as `tools.yourdomain` | `TOOL_ORIGIN` |
| The API's address inside the host | `API_URL` |
| A contact address, if you want one shown | `NEXT_PUBLIC_CONTACT_EMAIL` |

A domain costs money every year. The API and the worker must run all the time, which many free hosting plans do not allow. Compare hosts before you choose; none has been chosen or tested (A-003).

## Who provides what

| Kind | Values |
|---|---|
| **You must supply** | The Supabase values, the Resend key (in Supabase), the domain names |
| **Generated on your computer** | `SIGNING_SECRET`, `TOOL_TICKET_SECRET`, `AK_API_DB_PASSWORD`, `AK_WORKER_DB_PASSWORD`. For each: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. New ones for staging and for production |
| **Made by the application** | Database roles, tables and security rules (`npm run db:migrate`). Demo password and authenticator secrets (`npm run db:seed:demo`, local only) |
| **Already in your `.env`** | Everything for local work |
| **Not needed now** | Cloudinary, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `BILLING_WEBHOOK_SECRET`, Turnstile, Sentry, Redis or Upstash, Amazon S3, Razorpay |

## If a key gets out

Make a new one in the same place in the dashboard, enter it at the host, restart the API and the worker, and delete the old one. For the two generated secrets, generate again. Then read [the incident runbook](runbooks/incident-response.md).
