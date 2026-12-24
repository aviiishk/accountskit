-- Local development only: what a hosted Supabase project already provides.
create role supabase_auth_admin login createrole password 'local-dev-only';
create schema auth authorization supabase_auth_admin;
alter role supabase_auth_admin set search_path = auth;
grant create on database accountskit to supabase_auth_admin;
-- GoTrue's own migrations grant to these roles.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
