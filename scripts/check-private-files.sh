#!/usr/bin/env bash
# Fails when a file that can hold customer data or a secret is tracked by git.
set -euo pipefail
bad=$(git ls-files | grep -E '(^|/)node_modules/|\.pdf$|(^|/)\.env($|\.)|\.(pem|key|p12|pfx)$|^statement-to-tally/tests/(real|golden|out|ui-screenshots)/' | grep -vE '(^|/)\.env\.example$' || true)
if [ -n "$bad" ]; then echo "These files must not be committed:"; echo "$bad"; exit 1; fi
echo "No private files are tracked."
