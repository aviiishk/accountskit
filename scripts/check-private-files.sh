#!/usr/bin/env bash
# Fails when git tracks a file that can hold customer data or a secret, or a file with something that looks like a key.
set -euo pipefail
bad=$(git ls-files | grep -E '(^|/)node_modules/|\.pdf$|(^|/)\.env($|\.)|\.(pem|key|p12|pfx)$|(^|/)\.local-files/|^statement-to-tally/tests/(real|golden|out|ui-screenshots)/' | grep -vE '(^|/)\.env(\.[a-z]+)?\.example$' || true)
if [ -n "$bad" ]; then echo "These files must not be committed:"; echo "$bad"; exit 1; fi

# The keys of the services this project may use. Only names of files are shown, never the match.
keys='sb_secret_[A-Za-z0-9_-]{20}|re_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16}|cloudinary://[0-9]{6,}:|eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.|-----BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40}|rzp_live_[A-Za-z0-9]{10}|postgres(ql)?://[^ ]+:[^ @]+@[^ ]*supabase\.(co|com)'
# Tool 01's bundled libraries are left out: megabytes of base64 contain every short pattern by chance.
found=$(git grep -lIE -e "$keys" -- ':!scripts/check-private-files.sh' ':!statement-to-tally/lib' || true)
if [ -n "$found" ]; then echo "These files contain something that looks like a key:"; echo "$found"; exit 1; fi
echo "No private files or keys are tracked."
