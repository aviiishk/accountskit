# Threat model

An internal review made while building. It is not an independent security audit.

**Worth protecting:** bank statements, uploaded documents, accounts, the separation between firms, Tally output, the audit log.

| Threat | What stops it | What remains |
|---|---|---|
| One firm reads another's data | Permission check in the API, then row-level security under a role that cannot bypass it | A mistake in both layers at once |
| Someone raises their own role | Database functions refuse it; catalog and code are compared by a test | - |
| Session theft by an injected script | httpOnly, `Secure`, `SameSite` cookies; page policy with a fresh nonce | A script could still act while the page is open |
| Requests forged from another site | Origin and `Sec-Fetch-Site` checks on every change | - |
| A hostile statement attacks the page | The tool's policy allows no inline script and lets it fetch only its own files, not other sites or the API | The tool shares the app's origin. Serving tools from their own domain would be stronger |
| Password guessing | Limits in the apps, the API and Supabase Auth; the same answer for known and unknown emails | App and API limits count per server process |
| Stolen staff account | Two-step verification; staff cannot read customer documents; reasons and audit entries | A super admin can suspend people and grant roles |
| Misuse of support access | Off by default; second person, time limit, names only, customer is told | Needs an approved policy (A-005) |
| Harmful uploads | Type checked by content, size limit, forced download, sandbox policy | **Files are not scanned for malware** |
| Leaked download link | Signed, short-lived, tied to a person whose access is checked again | - |
| Fake or repeated billing events | Signature, time window, unique event ID, order check | - |
| Data in logs | Redaction; statement contents never reach the server | Hosting providers keep their own logs |
| Someone rewrites the audit log | A trigger refuses updates and deletes, even for the schema owner | A database superuser can remove the trigger. Export the log elsewhere if that matters |
| Vulnerable packages | Lockfile and `npm audit` in CI | Tool 01 bundles pdf.js 3.11.174 and SheetJS 0.18.5, which are old. See below |
| Private statements reach the public repository | `.gitignore` and a CI check | Statements in a new folder with an unusual name |

## Findings to act on

1. **Old libraries in Tool 01.** pdf.js 3.11.174 is affected by CVE-2024-4367 (script execution through a crafted font). Tool 01 already switches off the feature it relies on (`isEvalSupported: false`), and the platform's policy forbids `eval` as well. SheetJS 0.18.5 is affected by CVE-2023-30533 (prototype pollution) and CVE-2024-22363 (a crafted file can hang the page). The harm is limited to the person's own tab, but an update is sensible. It touches the reader, so it needs the owner's approval and a full regression run.
2. **Rate limits are per process.** Use a shared limiter at the edge before running more than one instance.
3. **No malware scanning** of uploads.
4. **The website allows inline scripts**, because its pages are static. It has no session, form or user content.
5. **Signing out** ends the session at once in the browser. A stolen access token would work until it expires (10 minutes locally; set the same in production). Suspension takes effect immediately.
