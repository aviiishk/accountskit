-- Who is asking comes from transaction-local settings that only the API sets, after it has verified the token.
create function ak.uid() returns uuid language sql stable as $$
  select nullif(current_setting('ak.user_id', true), '')::uuid $$;

-- All helpers below are SECURITY DEFINER so that policies can read membership tables without recursion.
create function ak.is_member(ws uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ak.memberships m join ak.profiles p on p.id = m.user_id
    where m.workspace_id = ws and m.user_id = ak.uid() and m.status = 'active' and p.status = 'active') $$;

create function ak.can(ws uuid, perm text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ak.memberships m
    join ak.profiles p on p.id = m.user_id and p.status = 'active'
    join ak.workspaces w on w.id = m.workspace_id and w.status = 'active'
    join ak.role_permissions rp on rp.role_key = m.role_key and rp.permission_key = perm
    where m.workspace_id = ws and m.user_id = ak.uid() and m.status = 'active') $$;

-- company null means "belongs to the whole workspace": only members who see every company qualify.
create function ak.can_company(ws uuid, company uuid, perm text) returns boolean language sql stable security definer set search_path = '' as $$
  select ak.can(ws, perm) and exists (select 1 from ak.memberships m
    where m.workspace_id = ws and m.user_id = ak.uid() and m.status = 'active'
      and (m.all_companies or exists (select 1 from ak.membership_companies mc where mc.membership_id = m.id and mc.company_id = company))) $$;

-- Platform permissions also need a second factor (aal2) in the current session.
create function ak.platform_can(perm text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(current_setting('ak.aal', true), '') = 'aal2' and exists (
    select 1 from ak.platform_assignments a
    join ak.profiles p on p.id = a.user_id and p.status = 'active'
    join ak.role_permissions rp on rp.role_key = a.role_key and rp.permission_key = perm
    where a.user_id = ak.uid() and a.revoked_at is null) $$;

create function ak.support_can_read(ws uuid, wanted text) returns boolean language sql stable security definer set search_path = '' as $$
  select ak.platform_can('admin.support_access.request') and exists (select 1 from ak.support_access s
    where s.workspace_id = ws and s.operator_id = ak.uid() and s.scope = wanted
      and s.approved_at is not null and s.revoked_at is null and s.expires_at > now()) $$;

create function ak.shares_workspace(other uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ak.memberships a join ak.memberships b on b.workspace_id = a.workspace_id
    where a.user_id = ak.uid() and a.status = 'active' and b.user_id = other
      and ak.can(a.workspace_id, 'workspace.members.read')) $$;

create function ak.has_entitlement(ws uuid, key text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select o.granted from ak.entitlement_overrides o where o.workspace_id = ws and o.entitlement_key = key
       and o.revoked_at is null and (o.expires_at is null or o.expires_at > now())),
    exists (select 1 from ak.subscriptions s join ak.plan_entitlements pe on pe.plan_id = s.plan_id and pe.entitlement_key = key
       where s.workspace_id = ws and s.status in ('trialing', 'active')
         and (s.current_period_end is null or s.current_period_end > now()))) $$;

-- The only way to write an audit event. The actor is always the current user; it cannot be supplied.
create function ak.audit(p_action text, p_target_type text, p_target_id text, p_workspace uuid default null,
  p_company uuid default null, p_reason text default null, p_metadata jsonb default '{}'::jsonb,
  p_actor_type text default 'user', p_result text default 'success')
returns void language sql security definer set search_path = '' as $$
  insert into ak.audit_events (actor_id, actor_type, action, target_type, target_id, workspace_id, company_id, reason, metadata, result, request_id)
  values (ak.uid(), case when ak.uid() is null then 'system' else p_actor_type end, p_action, p_target_type, p_target_id,
    p_workspace, p_company, p_reason, coalesce(p_metadata, '{}'::jsonb), p_result, nullif(current_setting('ak.request_id', true), '')) $$;

create function ak.enqueue(p_type text, p_workspace uuid, p_payload jsonb, p_key text, p_max integer default 5)
returns uuid language sql security definer set search_path = '' as $$
  insert into ak.jobs (type, workspace_id, initiated_by, payload, idempotency_key, max_attempts, correlation_id)
  values (p_type, p_workspace, ak.uid(), p_payload, p_key, p_max, nullif(current_setting('ak.request_id', true), ''))
  on conflict (idempotency_key) do nothing returning id $$;

-- ---------------------------------------------------------------- user workflows
create function ak.ensure_profile(p_email text) returns ak.profiles language plpgsql security definer set search_path = '' as $$
declare r ak.profiles; begin
  if ak.uid() is null then raise exception 'no user' using errcode = '28000'; end if;
  select * into r from ak.profiles where id = ak.uid();
  if not found then
    insert into ak.profiles (id, email) values (ak.uid(), p_email) on conflict (id) do nothing;
  elsif r.email <> p_email or r.last_seen_at < now() - interval '5 minutes' then
    update ak.profiles set email = p_email, last_seen_at = now() where id = ak.uid();
  end if;
  select * into r from ak.profiles where id = ak.uid();
  return r;
end $$;

create function ak.create_workspace(p_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare ws uuid; begin
  if not exists (select 1 from ak.profiles where id = ak.uid() and status = 'active') then raise exception 'inactive user' using errcode = '42501'; end if;
  if (select count(*) from ak.workspaces where created_by = ak.uid()) >= 20 then raise exception 'AK_WORKSPACE_LIMIT' using errcode = 'P0001'; end if;
  insert into ak.workspaces (name, created_by) values (p_name, ak.uid()) returning id into ws;
  insert into ak.memberships (workspace_id, user_id, role_key) values (ws, ak.uid(), 'workspace_owner');
  insert into ak.subscriptions (workspace_id, plan_id, status) select ws, id, 'active' from ak.plans where is_default and status = 'active';
  -- Tools the default plan includes are switched on; the owner can switch them off.
  insert into ak.tool_installations (workspace_id, tool_id, changed_by)
    select ws, t.id, ak.uid() from ak.tools t where t.visibility = 'customer' and t.lifecycle in ('beta', 'active') and ak.has_entitlement(ws, t.entitlement_key);
  perform ak.audit('workspace.created', 'workspace', ws::text, ws);
  return ws;
end $$;

create function ak.accept_invitation(p_token_hash text) returns uuid language plpgsql security definer set search_path = '' as $$
declare i ak.invitations; begin
  select inv.* into i from ak.invitations inv join ak.profiles p on p.id = ak.uid() and p.status = 'active' and lower(p.email) = lower(inv.email)
    join ak.workspaces w on w.id = inv.workspace_id and w.status = 'active'
    where inv.token_hash = p_token_hash and inv.accepted_at is null and inv.revoked_at is null and inv.expires_at > now() for update of inv;
  if not found then raise exception 'AK_INVITATION_INVALID' using errcode = 'P0001'; end if;
  perform set_config('ak.via_invitation', 'on', true);
  insert into ak.memberships (workspace_id, user_id, role_key) values (i.workspace_id, ak.uid(), i.role_key)
    on conflict (workspace_id, user_id) do update set role_key = excluded.role_key, all_companies = true, status = 'active'
    where ak.memberships.status = 'revoked';
  perform set_config('ak.via_invitation', '', true);
  update ak.invitations set accepted_at = now() where id = i.id;
  perform ak.audit('membership.accepted', 'user', ak.uid()::text, i.workspace_id, null, null, jsonb_build_object('role', i.role_key));
  insert into ak.notifications (user_id, workspace_id, type, title, body, link, dedupe_key)
    select i.invited_by, i.workspace_id, 'membership.accepted', 'Invitation accepted', i.email || ' joined your workspace.', '/members', 'invite:' || i.id
    where not exists (select 1 from ak.notification_preferences np where np.user_id = i.invited_by and np.type = 'membership.accepted' and not np.in_app)
    on conflict do nothing;
  return i.workspace_id;
end $$;

-- Membership rules that must hold whatever the caller does: no self-promotion, only owners handle owners, never zero owners.
create function ak.guard_membership() returns trigger language plpgsql security definer set search_path = '' as $$
declare actor_role text; begin
  if ak.uid() is null or current_setting('ak.via_invitation', true) = 'on' then return new; end if;
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id or new.workspace_id <> old.workspace_id then raise exception 'membership identity is fixed' using errcode = '42501'; end if;
    if old.user_id = ak.uid() and (new.role_key <> old.role_key or new.all_companies <> old.all_companies or (old.status = 'revoked' and new.status = 'active')) then
      raise exception 'AK_SELF_ROLE_CHANGE' using errcode = 'P0001'; end if;
    select role_key into actor_role from ak.memberships where workspace_id = old.workspace_id and user_id = ak.uid() and status = 'active';
    if (old.role_key = 'workspace_owner' or new.role_key = 'workspace_owner') and actor_role is distinct from 'workspace_owner' then
      raise exception 'AK_OWNER_ONLY' using errcode = 'P0001'; end if;
    if old.role_key = 'workspace_owner' and old.status = 'active' and (new.role_key <> 'workspace_owner' or new.status <> 'active') then
      -- Lock the workspace row so that two owners cannot remove each other at the same moment.
      perform 1 from ak.workspaces where id = old.workspace_id for update;
      if not exists (select 1 from ak.memberships where workspace_id = old.workspace_id and role_key = 'workspace_owner' and status = 'active' and id <> old.id) then
        raise exception 'AK_LAST_OWNER' using errcode = 'P0001'; end if;
    end if;
  end if;
  return new;
end $$;
create trigger guard before insert or update on ak.memberships for each row execute function ak.guard_membership();

-- An invitation cannot carry more power than the inviter has.
create function ak.guard_invitation() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if ak.uid() is null then return new; end if;
  if new.role_key = 'workspace_owner' and not exists (select 1 from ak.memberships where workspace_id = new.workspace_id and user_id = ak.uid() and role_key = 'workspace_owner' and status = 'active') then
    raise exception 'AK_OWNER_ONLY' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger guard before insert on ak.invitations for each row execute function ak.guard_invitation();

-- ---------------------------------------------------------------- platform workflows: check, change and audit in one step
create function ak.require_platform(perm text) returns void language plpgsql security definer set search_path = '' as $$
begin if not ak.platform_can(perm) then raise exception 'platform permission required' using errcode = '42501'; end if; end $$;

create function ak.admin_set_user_status(p_user uuid, p_status text, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ak.require_platform('admin.users.manage');
  if p_user = ak.uid() then raise exception 'AK_SELF_ACTION' using errcode = 'P0001'; end if;
  -- Someone who holds a platform role can be suspended only by a person who manages platform access.
  if exists (select 1 from ak.platform_assignments where user_id = p_user and revoked_at is null) then perform ak.require_platform('admin.access.manage'); end if;
  update ak.profiles set status = p_status where id = p_user;
  if not found then raise exception 'AK_NOT_FOUND' using errcode = 'P0001'; end if;
  perform ak.audit('user.' || case p_status when 'active' then 'reactivated' else 'suspended' end, 'user', p_user::text, null, null, p_reason, '{}', 'platform');
end $$;

create function ak.admin_set_workspace_status(p_ws uuid, p_status text, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ak.require_platform('admin.workspaces.manage');
  update ak.workspaces set status = p_status where id = p_ws;
  if not found then raise exception 'AK_NOT_FOUND' using errcode = 'P0001'; end if;
  perform ak.audit('workspace.' || case p_status when 'active' then 'reactivated' else 'suspended' end, 'workspace', p_ws::text, p_ws, null, p_reason, '{}', 'platform');
end $$;

create function ak.admin_grant_role(p_user uuid, p_role text, p_reason text) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid; begin
  perform ak.require_platform('admin.access.manage');
  if p_user = ak.uid() then raise exception 'AK_SELF_ACTION' using errcode = 'P0001'; end if;
  insert into ak.platform_assignments (user_id, role_key, reason, granted_by) values (p_user, p_role, p_reason, ak.uid()) returning id into r;
  perform ak.audit('platform_role.granted', 'user', p_user::text, null, null, p_reason, jsonb_build_object('role', p_role), 'platform');
  return r;
end $$;

create function ak.admin_revoke_role(p_assignment uuid, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare a ak.platform_assignments; begin
  perform ak.require_platform('admin.access.manage');
  update ak.platform_assignments set revoked_at = now(), revoked_by = ak.uid()
    where id = p_assignment and revoked_at is null and user_id <> ak.uid() returning * into a;
  if not found then raise exception 'AK_NOT_FOUND' using errcode = 'P0001'; end if;
  perform ak.audit('platform_role.revoked', 'user', a.user_id::text, null, null, p_reason, jsonb_build_object('role', a.role_key), 'platform');
end $$;

create function ak.admin_set_entitlement(p_ws uuid, p_key text, p_granted boolean, p_reason text, p_expires timestamptz) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ak.require_platform('admin.entitlements.manage');
  update ak.entitlement_overrides set revoked_at = now() where workspace_id = p_ws and entitlement_key = p_key and revoked_at is null;
  if p_granted is not null then
    insert into ak.entitlement_overrides (workspace_id, entitlement_key, granted, reason, expires_at, created_by) values (p_ws, p_key, p_granted, p_reason, p_expires, ak.uid());
  end if;
  perform ak.audit('entitlement.override', 'workspace', p_ws::text, p_ws, null, p_reason,
    jsonb_build_object('key', p_key, 'granted', p_granted, 'expiresAt', p_expires), 'platform');
end $$;

create function ak.admin_retry_job(p_job uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ak.require_platform('admin.ops.manage');
  update ak.jobs set status = 'queued', attempts = 0, available_at = now(), finished_at = null where id = p_job and status = 'dead';
  if not found then raise exception 'AK_NOT_FOUND' using errcode = 'P0001'; end if;
  perform ak.audit('job.retried', 'job', p_job::text, null, null, null, '{}', 'platform');
end $$;

create function ak.support_request(p_ws uuid, p_reason text, p_minutes integer) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid; begin
  perform ak.require_platform('admin.support_access.request');
  insert into ak.support_access (workspace_id, operator_id, reason, duration_minutes) values (p_ws, ak.uid(), p_reason, p_minutes) returning id into r;
  perform ak.audit('support_access.requested', 'support_access', r::text, p_ws, null, p_reason, jsonb_build_object('minutes', p_minutes), 'platform');
  return r;
end $$;

create function ak.support_approve(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s ak.support_access; begin
  perform ak.require_platform('admin.support_access.approve');
  update ak.support_access set approved_by = ak.uid(), approved_at = now(), expires_at = now() + make_interval(mins => duration_minutes)
    where id = p_id and approved_at is null and revoked_at is null and operator_id <> ak.uid() returning * into s;
  if not found then raise exception 'AK_NOT_FOUND' using errcode = 'P0001'; end if;
  perform ak.audit('support_access.approved', 'support_access', p_id::text, s.workspace_id, null, s.reason, jsonb_build_object('expiresAt', s.expires_at), 'platform');
  -- Never hidden: every owner is told, and the event is in the workspace's own audit log.
  insert into ak.notifications (user_id, workspace_id, type, title, body, link, dedupe_key)
    select m.user_id, s.workspace_id, 'security.support_access', 'AccountsKit support access started',
      'A support operator can see your document list until ' || to_char(s.expires_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC. Reason: ' || s.reason, '/settings', 'support:' || s.id
    from ak.memberships m where m.workspace_id = s.workspace_id and m.role_key = 'workspace_owner' and m.status = 'active' on conflict do nothing;
end $$;

create function ak.support_revoke(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s ak.support_access; begin
  update ak.support_access set revoked_at = now(), revoked_by = ak.uid()
    where id = p_id and revoked_at is null and (ak.platform_can('admin.support_access.approve') or (operator_id = ak.uid() and ak.platform_can('admin.support_access.request'))) returning * into s;
  if not found then raise exception 'AK_NOT_FOUND' using errcode = 'P0001'; end if;
  perform ak.audit('support_access.revoked', 'support_access', p_id::text, s.workspace_id, null, null, '{}', 'platform');
end $$;

-- Called only after the API has verified the provider's signature. False means "already received".
create function ak.record_webhook(p_provider text, p_event text, p_type text, p_payload jsonb) returns boolean language plpgsql security definer set search_path = '' as $$
declare r uuid; begin
  insert into ak.webhook_events (provider, provider_event_id, type, payload) values (p_provider, p_event, p_type, p_payload) on conflict do nothing returning id into r;
  if r is null then return false; end if;
  perform ak.enqueue('billing.webhook', null, jsonb_build_object('webhookId', r), 'webhook:' || r);
  return true;
end $$;

-- ---------------------------------------------------------------- row-level security: on everywhere, deny by default
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'ak' loop
    execute format('alter table ak.%I enable row level security', t);
  end loop;
end $$;
revoke all on all functions in schema ak from public;
grant execute on all functions in schema ak to ak_api;
grant execute on function ak.audit, ak.enqueue, ak.uid to ak_worker;
alter default privileges in schema ak revoke execute on functions from public;

grant select on all tables in schema ak to ak_api;
revoke select on ak.webhook_events from ak_api;
grant update (full_name) on ak.profiles to ak_api;
grant update (name) on ak.workspaces to ak_api;
grant insert (workspace_id, name, legal_name, country_code, currency, timezone, fy_start_month, created_by) on ak.companies to ak_api;
grant update (name, legal_name, country_code, currency, timezone, fy_start_month, status) on ak.companies to ak_api;
grant update (role_key, all_companies, status) on ak.memberships to ak_api;
grant insert, delete on ak.membership_companies to ak_api;
grant insert (workspace_id, email, role_key, token_hash, invited_by, expires_at), update (revoked_at) on ak.invitations to ak_api;
grant insert (slug, name, description, category, icon_key, version, lifecycle, visibility, entry_route, entitlement_key, company_scoped) on ak.tools to ak_api;
grant update (name, description, category, icon_key, version, lifecycle, visibility, company_scoped) on ak.tools to ak_api;
grant insert (workspace_id, tool_id, status, changed_by), update (status, changed_by) on ak.tool_installations to ak_api;
grant insert (workspace_id, company_id, tool_id, user_id, event) on ak.tool_usage_events to ak_api;
grant update (read_at) on ak.notifications to ak_api;
grant insert, update on ak.notification_preferences to ak_api;
grant insert (id, workspace_id, company_id, object_key, name, mime_type, size_bytes, sha256, uploaded_by), update (status, deleted_at) on ak.files to ak_api;
grant insert (workspace_id, company_id, provider, secret_ref, created_by), update (status) on ak.integrations to ak_api;
grant insert (workspace_id, integration_id) on ak.sync_runs to ak_api;

create policy catalog_read on ak.permissions for select to ak_api using (true);
create policy catalog_read on ak.roles for select to ak_api using (true);
create policy catalog_read on ak.role_permissions for select to ak_api using (true);

create policy read on ak.profiles for select to ak_api using (id = ak.uid() or ak.shares_workspace(id) or ak.platform_can('admin.users.read'));
create policy edit_self on ak.profiles for update to ak_api using (id = ak.uid() and status = 'active') with check (id = ak.uid());

create policy read on ak.workspaces for select to ak_api using (ak.is_member(id) or ak.platform_can('admin.workspaces.read'));
create policy edit on ak.workspaces for update to ak_api using (ak.can(id, 'workspace.update'));

create policy read on ak.companies for select to ak_api using (ak.can_company(workspace_id, id, 'company.read') or ak.platform_can('admin.workspaces.read'));
create policy add on ak.companies for insert to ak_api with check (ak.can(workspace_id, 'company.create') and created_by = ak.uid());
create policy edit on ak.companies for update to ak_api using (ak.can_company(workspace_id, id, 'company.update'));

create policy read on ak.memberships for select to ak_api using (user_id = ak.uid() or ak.can(workspace_id, 'workspace.members.read') or ak.platform_can('admin.workspaces.read'));
create policy edit on ak.memberships for update to ak_api using (ak.can(workspace_id, 'workspace.members.manage'));
create policy read on ak.membership_companies for select to ak_api using (ak.can(workspace_id, 'workspace.members.read'));
create policy add on ak.membership_companies for insert to ak_api with check (ak.can(workspace_id, 'workspace.members.manage'));
create policy remove on ak.membership_companies for delete to ak_api using (ak.can(workspace_id, 'workspace.members.manage'));
create policy read on ak.invitations for select to ak_api using (ak.can(workspace_id, 'workspace.members.read'));
create policy add on ak.invitations for insert to ak_api with check (ak.can(workspace_id, 'workspace.members.invite') and invited_by = ak.uid());
create policy edit on ak.invitations for update to ak_api using (ak.can(workspace_id, 'workspace.members.invite'));

create policy read on ak.platform_assignments for select to ak_api using (user_id = ak.uid() or ak.platform_can('admin.access.manage') or ak.platform_can('admin.audit.read'));

create policy read on ak.tools for select to ak_api using ((visibility = 'customer' and lifecycle in ('beta', 'active', 'maintenance', 'deprecated')) or ak.platform_can('admin.access'));
create policy add on ak.tools for insert to ak_api with check (ak.platform_can('admin.tools.manage'));
create policy edit on ak.tools for update to ak_api using (ak.platform_can('admin.tools.manage'));
create policy read on ak.tool_installations for select to ak_api using (ak.can(workspace_id, 'tools.read') or ak.platform_can('admin.workspaces.read'));
create policy add on ak.tool_installations for insert to ak_api with check (ak.can(workspace_id, 'tools.manage') or ak.platform_can('admin.tools.manage'));
create policy edit on ak.tool_installations for update to ak_api using (ak.can(workspace_id, 'tools.manage') or ak.platform_can('admin.tools.manage'));
create policy read on ak.tool_usage_events for select to ak_api using (ak.can_company(workspace_id, company_id, 'tools.read') or ak.platform_can('admin.ops.read'));
create policy add on ak.tool_usage_events for insert to ak_api with check (user_id = ak.uid() and ak.can(workspace_id, 'tools.launch') and (company_id is null or ak.can_company(workspace_id, company_id, 'tools.launch')));

create policy read on ak.plans for select to ak_api using (status = 'active' or ak.platform_can('admin.access'));
create policy read on ak.plan_prices for select to ak_api using (active or ak.platform_can('admin.access'));
create policy read on ak.plan_entitlements for select to ak_api using (true);
create policy read on ak.subscriptions for select to ak_api using (ak.can(workspace_id, 'billing.read') or ak.platform_can('admin.billing.read') or ak.platform_can('admin.workspaces.read'));
create policy read on ak.entitlement_overrides for select to ak_api using (ak.platform_can('admin.workspaces.read'));

create policy read on ak.audit_events for select to ak_api using ((workspace_id is not null and ak.can(workspace_id, 'audit.read')) or ak.platform_can('admin.audit.read'));
create policy read on ak.notifications for select to ak_api using (user_id = ak.uid());
create policy edit on ak.notifications for update to ak_api using (user_id = ak.uid());
create policy own on ak.notification_preferences for all to ak_api using (user_id = ak.uid()) with check (user_id = ak.uid());

create policy read on ak.files for select to ak_api using (ak.can_company(workspace_id, company_id, 'documents.read') or ak.support_can_read(workspace_id, 'documents.metadata'));
create policy add on ak.files for insert to ak_api with check (uploaded_by = ak.uid() and ak.can_company(workspace_id, company_id, 'documents.upload'));
create policy edit on ak.files for update to ak_api using (ak.can_company(workspace_id, company_id, 'documents.delete'));

create policy read on ak.integrations for select to ak_api using (ak.can_company(workspace_id, company_id, 'integrations.read') or ak.platform_can('admin.ops.read'));
create policy add on ak.integrations for insert to ak_api with check (created_by = ak.uid() and ak.can_company(workspace_id, company_id, 'integrations.manage'));
create policy edit on ak.integrations for update to ak_api using (ak.can_company(workspace_id, company_id, 'integrations.manage'));
create policy read on ak.sync_runs for select to ak_api using (exists (select 1 from ak.integrations i where i.id = integration_id) or ak.platform_can('admin.ops.read'));
create policy add on ak.sync_runs for insert to ak_api with check (exists (select 1 from ak.integrations i where i.id = integration_id and ak.can_company(i.workspace_id, i.company_id, 'integrations.manage')));
create policy read on ak.jobs for select to ak_api using (ak.platform_can('admin.ops.read'));
create policy read on ak.support_access for select to ak_api using (ak.platform_can('admin.support_access.request') or ak.platform_can('admin.support_access.approve') or ak.can(workspace_id, 'audit.read'));

-- The worker sees only the tables its jobs need.
grant select, insert, update on ak.jobs to ak_worker;
grant select, insert on ak.notifications to ak_worker;
grant select on ak.notification_preferences, ak.memberships, ak.workspaces, ak.plans to ak_worker;
grant select, update on ak.webhook_events, ak.subscriptions, ak.integrations, ak.sync_runs to ak_worker;
grant select, update (status) on ak.files to ak_worker;
do $$ declare t text; begin
  foreach t in array array['jobs','notifications','notification_preferences','memberships','workspaces','plans','webhook_events','subscriptions','integrations','sync_runs','files'] loop
    execute format('create policy worker on ak.%I to ak_worker using (true) with check (true)', t);
  end loop;
end $$;
