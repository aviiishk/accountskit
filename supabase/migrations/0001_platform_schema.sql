-- AccountsKit platform schema. Everything lives in schema "ak", which must NOT be exposed through PostgREST.
-- Row-level security is the second line of defence: the API checks the same rules first.
create schema ak;

do $$ begin
  if not exists (select from pg_roles where rolname = 'ak_api') then create role ak_api nologin nobypassrls; end if;
  if not exists (select from pg_roles where rolname = 'ak_worker') then create role ak_worker nologin nobypassrls; end if;
end $$;
grant usage on schema ak to ak_api, ak_worker;

create function ak.touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ---------------------------------------------------------------- identity
create table ak.profiles (
  id uuid primary key,                       -- the identity provider's user id
  email text not null,
  full_name text check (char_length(full_name) <= 120),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create unique index profiles_email_key on ak.profiles (lower(email));

-- ---------------------------------------------------------------- access model
create table ak.permissions (
  key text primary key,
  domain text not null check (domain in ('customer', 'platform')),
  unique (key, domain)
);
create table ak.roles (
  key text primary key,
  domain text not null check (domain in ('customer', 'platform')),
  name text not null,
  description text not null,
  unique (key, domain)
);
-- The composite keys make it impossible to put a platform permission in a customer role.
create table ak.role_permissions (
  role_key text not null,
  permission_key text not null,
  domain text not null,
  primary key (role_key, permission_key),
  foreign key (role_key, domain) references ak.roles (key, domain),
  foreign key (permission_key, domain) references ak.permissions (key, domain)
);

-- ---------------------------------------------------------------- tenancy
create table ak.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_by uuid not null references ak.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table ak.companies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references ak.workspaces (id),
  name text not null check (char_length(name) between 2 and 120),
  legal_name text check (char_length(legal_name) <= 200),
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  timezone text not null check (char_length(timezone) <= 64),
  fy_start_month smallint not null check (fy_start_month between 1 and 12),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid not null references ak.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);
create unique index companies_name_key on ak.companies (workspace_id, lower(name));

create table ak.memberships (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references ak.workspaces (id),
  user_id uuid not null references ak.profiles (id),
  role_key text not null,
  role_domain text not null default 'customer' check (role_domain = 'customer'),
  all_companies boolean not null default true,
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id),
  unique (workspace_id, id),
  foreign key (role_key, role_domain) references ak.roles (key, domain),
  check (all_companies or role_key not in ('workspace_owner', 'workspace_admin'))
);
create index memberships_user_idx on ak.memberships (user_id) where status = 'active';
create table ak.membership_companies (
  workspace_id uuid not null,
  membership_id uuid not null,
  company_id uuid not null,
  primary key (membership_id, company_id),
  foreign key (workspace_id, membership_id) references ak.memberships (workspace_id, id) on delete cascade,
  foreign key (workspace_id, company_id) references ak.companies (workspace_id, id)
);
create index membership_companies_company_idx on ak.membership_companies (workspace_id, company_id);

create table ak.invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references ak.workspaces (id),
  email text not null,
  role_key text not null,
  role_domain text not null default 'customer' check (role_domain = 'customer'),
  token_hash text not null unique,           -- the token itself is never stored
  invited_by uuid not null references ak.profiles (id),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (role_key, role_domain) references ak.roles (key, domain)
);
create unique index invitations_open_key on ak.invitations (workspace_id, lower(email))
  where accepted_at is null and revoked_at is null;

create table ak.platform_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references ak.profiles (id),
  role_key text not null,
  role_domain text not null default 'platform' check (role_domain = 'platform'),
  reason text not null check (char_length(reason) >= 5),
  granted_by uuid references ak.profiles (id),   -- null only for the command-line bootstrap
  granted_at timestamptz not null default now(),
  revoked_by uuid references ak.profiles (id),
  revoked_at timestamptz,
  foreign key (role_key, role_domain) references ak.roles (key, domain)
);
create unique index platform_assignments_active_key on ak.platform_assignments (user_id, role_key) where revoked_at is null;

-- ---------------------------------------------------------------- tools, plans, entitlements
create table ak.tools (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 2 and 80),
  description text not null check (char_length(description) <= 500),
  category text not null check (char_length(category) <= 40),
  icon_key text not null check (icon_key ~ '^[a-z0-9-]+$'),
  version text not null default '1.0.0',
  lifecycle text not null default 'draft'
    check (lifecycle in ('draft', 'internal', 'beta', 'active', 'maintenance', 'deprecated', 'retired')),
  visibility text not null default 'hidden' check (visibility in ('customer', 'internal', 'hidden')),
  entry_route text not null check (entry_route ~ '^/tools/[a-z0-9/-]+$'),
  required_permission text not null default 'tools.launch' references ak.permissions (key),
  entitlement_key text not null check (entitlement_key ~ '^[a-z0-9.-]+$'),
  company_scoped boolean not null default true,
  config_schema jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table ak.tool_installations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references ak.workspaces (id),
  tool_id uuid not null references ak.tools (id),
  status text not null default 'enabled' check (status in ('enabled', 'disabled')),
  config jsonb not null default '{}'::jsonb,
  changed_by uuid references ak.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, tool_id)
);
create table ak.tool_usage_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references ak.workspaces (id),
  company_id uuid,
  tool_id uuid not null references ak.tools (id),
  user_id uuid not null references ak.profiles (id),
  event text not null check (event in ('launched')),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, company_id) references ak.companies (workspace_id, id)
);
create index tool_usage_ws_idx on ak.tool_usage_events (workspace_id, created_at desc);

create table ak.plans (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]+$'),
  name text not null,
  description text not null default '',
  status text not null default 'draft' check (status in ('draft', 'active', 'retired')),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index plans_one_default on ak.plans (is_default) where is_default;
create table ak.plan_prices (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references ak.plans (id),
  version integer not null check (version > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  amount_minor bigint not null check (amount_minor >= 0),   -- integer minor units, never floating point
  billing_interval text not null check (billing_interval in ('month', 'year')),
  active boolean not null default false,
  created_at timestamptz not null default now(),
  unique (plan_id, currency, billing_interval, version)
);
create table ak.plan_entitlements (
  plan_id uuid not null references ak.plans (id),
  entitlement_key text not null,
  usage_limit integer check (usage_limit > 0),
  primary key (plan_id, entitlement_key)
);
create table ak.subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references ak.workspaces (id),
  plan_id uuid not null references ak.plans (id),
  status text not null check (status in ('trialing', 'active', 'past_due', 'canceled')),
  current_period_end timestamptz,
  provider text,
  provider_ref text,
  provider_event_at timestamptz,             -- ignores webhooks that arrive out of order
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_ref)
);
create table ak.entitlement_overrides (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references ak.workspaces (id),
  entitlement_key text not null,
  granted boolean not null,
  reason text not null check (char_length(reason) >= 5),
  expires_at timestamptz,
  created_by uuid not null references ak.profiles (id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index entitlement_overrides_open_key on ak.entitlement_overrides (workspace_id, entitlement_key) where revoked_at is null;

-- ---------------------------------------------------------------- audit, notifications, files
create table ak.audit_events (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_type text not null check (actor_type in ('user', 'platform', 'system')),
  action text not null,
  target_type text not null,
  target_id text,
  workspace_id uuid references ak.workspaces (id),
  company_id uuid,
  result text not null default 'success' check (result in ('success', 'denied', 'failure')),
  reason text,
  request_id text,
  metadata jsonb not null default '{}'::jsonb
);
create index audit_time_idx on ak.audit_events (occurred_at desc, id desc);
create index audit_ws_idx on ak.audit_events (workspace_id, occurred_at desc, id desc);
create index audit_actor_idx on ak.audit_events (actor_id, occurred_at desc);
create function ak.audit_is_append_only() returns trigger language plpgsql as $$
begin raise exception 'audit events are append-only'; end $$;
create trigger audit_append_only before update or delete on ak.audit_events
  for each row execute function ak.audit_is_append_only();

create table ak.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references ak.profiles (id),
  workspace_id uuid references ak.workspaces (id),
  type text not null,
  title text not null,
  body text not null default '',
  link text check (link is null or link ~ '^/[^/]'),
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on ak.notifications (user_id, created_at desc, id desc);
create table ak.notification_preferences (
  user_id uuid not null references ak.profiles (id),
  type text not null,
  in_app boolean not null,
  primary key (user_id, type)
);

create table ak.files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references ak.workspaces (id),
  company_id uuid,
  object_key text not null unique,
  name text not null check (char_length(name) between 1 and 200),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  sha256 text not null,
  status text not null default 'ready' check (status in ('ready', 'deleted', 'purged')),
  uploaded_by uuid not null references ak.profiles (id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (workspace_id, company_id) references ak.companies (workspace_id, id)
);
create index files_ws_idx on ak.files (workspace_id, created_at desc, id desc);

-- ---------------------------------------------------------------- integrations, jobs, webhooks, support
create table ak.integrations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references ak.workspaces (id),
  company_id uuid,
  provider text not null,
  status text not null default 'connected' check (status in ('connected', 'disconnected', 'error')),
  secret_ref text,                           -- a reference into a secret store, never the secret
  last_synced_at timestamptz,
  created_by uuid not null references ak.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, company_id) references ak.companies (workspace_id, id)
);
create table ak.sync_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  integration_id uuid not null,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed')),
  cursor text,
  records_ok integer not null default 0,
  records_failed integer not null default 0,
  error_code text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, integration_id) references ak.integrations (workspace_id, id)
);
create index sync_runs_idx on ak.sync_runs (workspace_id, integration_id, created_at desc);

create table ak.jobs (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  schema_version integer not null default 1,
  workspace_id uuid references ak.workspaces (id),
  initiated_by uuid,
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'dead')),
  attempts integer not null default 0,
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  available_at timestamptz not null default now(),
  locked_until timestamptz,
  locked_by text,
  last_error text,
  correlation_id text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index jobs_ready_idx on ak.jobs (available_at) where status in ('queued', 'running');
create index jobs_status_idx on ak.jobs (status, created_at desc);

create table ak.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  type text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, provider_event_id)       -- a redelivered event is stored once
);

create table ak.support_access (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references ak.workspaces (id),
  operator_id uuid not null references ak.profiles (id),
  scope text not null default 'documents.metadata' check (scope in ('documents.metadata')),
  reason text not null check (char_length(reason) >= 10),
  duration_minutes integer not null check (duration_minutes between 5 and 240),
  approved_by uuid references ak.profiles (id),
  approved_at timestamptz,
  expires_at timestamptz,
  revoked_by uuid references ak.profiles (id),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (approved_by is null or approved_by <> operator_id),   -- nobody approves their own request
  check ((approved_at is null) = (expires_at is null))
);
create index support_access_idx on ak.support_access (workspace_id, operator_id);

do $$ declare t text; begin
  foreach t in array array['profiles','workspaces','companies','memberships','tools','tool_installations','subscriptions','integrations'] loop
    execute format('create trigger touch before update on ak.%I for each row execute function ak.touch()', t);
  end loop;
end $$;
