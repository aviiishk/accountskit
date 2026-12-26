# Threat model

An internal review made while building. It is not an independent security audit.

**Worth protecting:** bank statements, invoices, tax comparisons, uploaded documents, accounts, the separation between firms, Tally output, the audit log.

| Threat | What stops it | What remains |
|---|---|---|
| One firm reads another's data | Permission check in the API, then row-level security under a role that cannot bypass it | A mistake in both layers at once |
| Someone raises their own role | Database functions refuse it; catalog and code are compared by a test | - |
| Session theft by an injected script | httpOnly, `Secure`, `SameSite` cookies; page policy with a fresh nonce | A script could still act while the page is open |
| Requests forged from another site | Origin and `Sec-Fetch-Site` checks on every change | - |
| A hostile statement attacks the page | Tools run on an origin of their own (`TOOL_ORIGIN`), in a sandboxed frame. That origin holds no session, and the browser keeps it away from the app's page, storage and API. The tool's policy allows no inline script and no contact with other sites. A browser test attacks it from inside the frame | A script could still read or change the statement that is open at that moment |
| A hostile spreadsheet attacks the person who opens it | SheetJS runs only in the sheet reader, in the same kind of sandboxed frame. The app takes plain text cells from it, with limits on rows, columns and size, and shows them as text. Exports escape cells that a spreadsheet would run as a formula | The copy of SheetJS is old (A-013) |
| A hostile invoice attacks the colleague who opens it | It is opened only in the document reader, in the same kind of sandboxed frame on the tools' origin. The app checks every value that the reader sends, and shows it as text | A misleading document can still show wrong figures. A person compares and approves |
| Spreadsheet formulas hidden in a supplier's name | Text that begins like a formula is written as text in the CSV | - |
| A stolen customer password | With two-step verification on, the API and the database refuse password-only sessions. Password reset needs the code too | It is optional for customers |
| Password guessing | Limits in the apps, the API and Supabase Auth; the same answer for known and unknown emails | App and API limits count per server process |
| Stolen staff account | Two-step verification must be on before a role can be granted and cannot be switched off while the role lasts; a new code every 12 hours; staff cannot read customer documents; reasons and audit entries | A super admin can suspend people and grant roles |
| Misuse of support access | Off by default; second person, time limit, names only, customer is told | Needs an approved policy (A-005) |
| Harmful uploads | Type checked by content, size limit, forced download, sandbox policy | **Files are not scanned for malware** |
| Leaked download link | Signed, short-lived, tied to a person whose access is checked again | - |
| An invitation outlives its sender | It stops working when the sender is removed, demoted or suspended | - |
| One workspace fills the storage | A limit for each workspace (`WORKSPACE_STORAGE_MB`), which counts deleted documents until they are removed | - |
| Fake or repeated billing events | Signature, time window, unique event ID, order check | - |
| Data in logs | Redaction; statement contents never reach the server | Hosting providers keep their own logs |
| Someone rewrites the audit log | Triggers refuse updates, deletes and emptying the table, even for the schema owner | A database superuser can remove the trigger. Export the log elsewhere if that matters |
| Vulnerable packages | Lockfile and `npm audit` in CI | Tool 01 bundles pdf.js 3.11.174 and SheetJS 0.18.5, which are old, and the document reader uses the same pdf.js. See below |
| A stolen backup opens every account | Encrypted with a passphrase that is kept elsewhere; without open sessions | A lost passphrase makes all backups useless |
| A stolen web server | Programs cannot write or gain rights, and each knows only its own secrets. The owner's database password and the backup passphrase are never there | The API's own secrets: they open what the API opens |
| Private statements reach the public repository | `.gitignore` and a CI check | Statements in a new folder with an unusual name |

## Findings to act on

1. **Old libraries in Tool 01 and the document reader.** PDF.js 3.11.174 and SheetJS 0.18.5 have published weaknesses. A trial shows that newer versions give identical results: see [the upgrade report](tool-01-library-upgrade.md). It waits for the owner's approval.
2. **Rate limits are per process.** Use a shared limiter at the edge before running more than one instance.
3. **No malware scanning** of uploads.
4. **The website allows inline scripts**, because its pages are static. It has no session, and nothing typed into its one text box leaves the page.
5. **Signing out** ends the session at once in the browser. A stolen access token would work until it expires (10 minutes locally; set the same in production). Suspension takes effect immediately.
