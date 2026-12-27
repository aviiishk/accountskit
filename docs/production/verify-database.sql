-- Read-only check of a migrated database. Paste it into the SQL editor of Supabase, or run it with psql as the owner.
-- Every line must say ok = true. A test runs this file, so the expected numbers follow the migrations.
with t as (
  select c.oid, c.relname, c.relrowsecurity, c.relowner from pg_class c where c.relnamespace = 'ak'::regnamespace and c.relkind in ('r', 'p')
), f as (
  select p.oid, p.proname, p.prosecdef, p.proconfig from pg_proc p where p.pronamespace = 'ak'::regnamespace
), outsiders as ( -- roles that a browser or a leaked API key could act as
  select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role', 'authenticator')
), checks (what, expected, found) as (
  select 'migrations applied', 11, (select count(*) from public.ak_migrations)
  union all select 'tables', 33, (select count(*) from t)
  union all select 'tables without row-level security', 0, (select count(*) from t where not relrowsecurity)
  union all select 'policies', 73, (select count(*) from pg_policies where schemaname = 'ak')
  union all select 'policies for anyone but the two runtime roles', 0, (select count(*) from pg_policies where schemaname = 'ak' and not roles <@ array['ak_api', 'ak_worker']::name[])
  union all select 'functions', 36, (select count(*) from f)
  union all select 'functions with owner rights and no fixed search_path', 0, (select count(*) from f where prosecdef and not coalesce(proconfig @> array['search_path=""'], false))
  union all select 'functions that everybody may run', 0, (select count(*) from f where has_function_privilege('public', oid, 'execute'))
  union all select 'triggers', 16, (select count(*) from pg_trigger g join t on t.oid = g.tgrelid where not g.tgisinternal)
  union all select 'outside roles that can enter schema ak', 0, (select count(*) from outsiders where has_schema_privilege(rolname, 'ak', 'usage'))
  union all select 'outside roles that can reach a table', 0, (select count(*) from outsiders o, t where has_table_privilege(o.rolname, t.oid, 'select, insert, update, delete, truncate'))
  union all select 'outside roles that can reach the list of migrations', 0, (select count(*) from outsiders where has_table_privilege(rolname, 'public.ak_migrations', 'select, insert, update, delete, truncate'))
  union all select 'runtime roles', 2, (select count(*) from pg_roles where rolname in ('ak_api', 'ak_worker'))
  union all select 'runtime roles that skip or rewrite the rules', 0, (select count(*) from pg_roles where rolname in ('ak_api', 'ak_worker') and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb))
  union all select 'runtime roles that belong to another role', 0, (select count(*) from pg_auth_members m join pg_roles r on r.oid = m.member where r.rolname in ('ak_api', 'ak_worker'))
  union all select 'runtime roles with both time limits', 2, (select count(*) from pg_roles where rolname in ('ak_api', 'ak_worker') and rolconfig::text like '%statement_timeout=10000%' and rolconfig::text like '%idle_in_transaction_session_timeout=15000%')
  union all select 'tables that a runtime role owns', 0, (select count(*) from t join pg_roles r on r.oid = t.relowner where r.rolname in ('ak_api', 'ak_worker'))
  union all select 'audit events that the API may change', 0, (select count(*) from t where relname = 'audit_events' and has_any_column_privilege('ak_api', oid, 'insert, update'))
  union all select 'customer tables with rows (0 right after the first migration)', 0, (select count(*) from ak.workspaces)
)
select what, expected, found, expected = found as ok from checks;
