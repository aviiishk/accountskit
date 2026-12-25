#!/usr/bin/env bash
# Proves that a backup can be restored: dumps the local database, restores it under another name, and compares the
# two. It never touches the source database, and removes only the copy it made. Needs `npm run stack:up`.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows must not rewrite paths that are inside the container
copy="restore_drill_$(date +%s)"
in_db() { docker compose exec -T db "$@"; }
trap 'in_db psql -qU postgres -c "drop database if exists $copy" >/dev/null; in_db rm -f "/tmp/$copy.dump"' EXIT
in_db pg_dump -U postgres -Fc -f "/tmp/$copy.dump" accountskit
in_db createdb -U postgres "$copy"
in_db pg_restore -U postgres --exit-on-error -d "$copy" "/tmp/$copy.dump"
check="select 'policies', count(*) from pg_policies where schemaname = 'ak'
  union all select 'tables without row-level security', count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'ak' and c.relkind = 'r' and not c.relrowsecurity
  union all select 'triggers', count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'ak' and not t.tgisinternal
  union all select 'grants to ak_api', count(*) from information_schema.role_table_grants where grantee = 'ak_api'
  union all select 'users', count(*) from auth.users
  union all select 'workspaces', count(*) from ak.workspaces
  union all select 'companies', count(*) from ak.companies
  union all select 'audit events', count(*) from ak.audit_events
  union all select 'migrations', count(*) from public.ak_migrations"
before="$(in_db psql -U postgres -At accountskit -c "$check")"
after="$(in_db psql -U postgres -At "$copy" -c "$check")"
echo "$after"
[ "$before" = "$after" ] || { echo "MISMATCH. Source:"; echo "$before"; exit 1; }
echo "Restore drill passed: the copy matches the source."
