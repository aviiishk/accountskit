-- Fixes from the production-readiness review. Nothing here removes data or an existing feature.

-- ---------------------------------------------------------------- two-step verification
-- Set by the person themselves in a session that used a code. From then on the API refuses their password-only sessions.
alter table ak.profiles add column two_step_since timestamptz;

create function ak.set_two_step(p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if ak.uid() is null or coalesce(current_setting('ak.aal', true), '') <> 'aal2' then raise exception 'a code is required' using errcode = '42501'; end if;
  if not p_on and exists (select 1 from ak.platform_assignments where user_id = ak.uid() and revoked_at is null) then
    raise exception 'AK_STAFF_TWO_STEP' using errcode = 'P0001'; end if;
  update ak.profiles set two_step_since = case when p_on then now() end where id = ak.uid() and (two_step_since is not null) <> p_on;
  if not found then return; end if; -- it was already so
  perform ak.audit('account.two_step_' || case when p_on then 'on' else 'off' end, 'user', ak.uid()::text);
  if not p_on then
    insert into ak.notifications (user_id, type, title, body, link) values (ak.uid(), 'security.two_step', 'Two-step verification was turned off',
      'If this was not you, change your password and sign out everywhere.', '/settings');
  end if;
end $$;

-- Without this, whoever knows a new colleague's password could register their own phone and take the role.
create or replace function ak.admin_grant_role(p_user uuid, p_role text, p_reason text) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid; begin
  perform ak.require_platform('admin.access.manage');
  if p_user = ak.uid() then raise exception 'AK_SELF_ACTION' using errcode = 'P0001'; end if;
  if not exists (select 1 from ak.profiles where id = p_user and two_step_since is not null) then raise exception 'AK_TWO_STEP_FIRST' using errcode = 'P0001'; end if;
  insert into ak.platform_assignments (user_id, role_key, reason, granted_by) values (p_user, p_role, p_reason, ak.uid()) returning id into r;
  perform ak.audit('platform_role.granted', 'user', p_user::text, null, null, p_reason, jsonb_build_object('role', p_role), 'platform');
  return r;
end $$;

-- ---------------------------------------------------------------- invitations
-- Null means every company, as for memberships.
alter table ak.invitations add column company_ids uuid[],
  add check (company_ids is null or role_key not in ('workspace_owner', 'workspace_admin'));
grant insert (company_ids) on ak.invitations to ak_api;

-- Whether this person may still hand out this role. An invitation is worth no more than its sender is now.
create function ak.may_invite(ws uuid, who uuid, wanted text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ak.memberships m
    join ak.profiles p on p.id = m.user_id and p.status = 'active'
    join ak.role_permissions rp on rp.role_key = m.role_key and rp.permission_key = 'workspace.members.invite'
    where m.workspace_id = ws and m.user_id = who and m.status = 'active' and (wanted <> 'workspace_owner' or m.role_key = 'workspace_owner')) $$;

create function ak.withdraw_lost_invitations() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update ak.invitations set revoked_at = now() where workspace_id = new.workspace_id and invited_by = new.user_id
    and accepted_at is null and revoked_at is null and not ak.may_invite(workspace_id, invited_by, role_key);
  return null;
end $$;
create trigger withdraw_lost_invitations after update of role_key, status on ak.memberships for each row execute function ak.withdraw_lost_invitations();

create or replace function ak.guard_invitation() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from unnest(new.company_ids) c where not exists (select 1 from ak.companies where id = c and workspace_id = new.workspace_id)) then
    raise exception 'AK_NOT_FOUND' using errcode = 'P0001'; end if;
  if ak.uid() is null then return new; end if;
  if new.role_key = 'workspace_owner' and not exists (select 1 from ak.memberships where workspace_id = new.workspace_id and user_id = ak.uid() and role_key = 'workspace_owner' and status = 'active') then
    raise exception 'AK_OWNER_ONLY' using errcode = 'P0001'; end if;
  return new;
end $$;

create or replace function ak.accept_invitation(p_token_hash text) returns uuid language plpgsql security definer set search_path = '' as $$
declare i ak.invitations; m uuid; begin
  select inv.* into i from ak.invitations inv join ak.profiles p on p.id = ak.uid() and p.status = 'active' and lower(p.email) = lower(inv.email)
    join ak.workspaces w on w.id = inv.workspace_id and w.status = 'active'
    where inv.token_hash = p_token_hash and inv.accepted_at is null and inv.revoked_at is null and inv.expires_at > now()
      and ak.may_invite(inv.workspace_id, inv.invited_by, inv.role_key) for update of inv;
  if not found then raise exception 'AK_INVITATION_INVALID' using errcode = 'P0001'; end if;
  perform set_config('ak.via_invitation', 'on', true);
  insert into ak.memberships (workspace_id, user_id, role_key, all_companies) values (i.workspace_id, ak.uid(), i.role_key, i.company_ids is null)
    on conflict (workspace_id, user_id) do update set role_key = excluded.role_key, all_companies = excluded.all_companies, status = 'active'
    where ak.memberships.status = 'revoked' returning id into m;
  perform set_config('ak.via_invitation', '', true);
  if m is not null then -- null: they are a member already, and nothing about their access changes
    delete from ak.membership_companies where membership_id = m;
    insert into ak.membership_companies (workspace_id, membership_id, company_id) select distinct i.workspace_id, m, c from unnest(i.company_ids) c;
  end if;
  update ak.invitations set accepted_at = now() where id = i.id;
  perform ak.audit('membership.accepted', 'user', ak.uid()::text, i.workspace_id, null, null,
    jsonb_build_object('role', i.role_key, 'companies', coalesce(to_jsonb(i.company_ids), '"all"'::jsonb)));
  insert into ak.notifications (user_id, workspace_id, type, title, body, link, dedupe_key)
    select i.invited_by, i.workspace_id, 'membership.accepted', 'Invitation accepted', i.email || ' joined your workspace.', '/members', 'invite:' || i.id
    where not exists (select 1 from ak.notification_preferences np where np.user_id = i.invited_by and np.type = 'membership.accepted' and not np.in_app)
    on conflict do nothing;
  return i.workspace_id;
end $$;

-- ---------------------------------------------------------------- documents
-- Deleted documents count until the worker has removed them, so that uploading and deleting in turn cannot fill the disk.
-- The lock makes uploads to one workspace take turns, so that several at once cannot pass the limit together.
create function ak.storage_used(ws uuid) returns bigint language plpgsql security definer set search_path = '' as $$
begin
  if not ak.can(ws, 'documents.upload') then raise exception 'not allowed' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ak.storage:' || ws, 0));
  return (select coalesce(sum(size_bytes), 0) from ak.files where workspace_id = ws and status in ('ready', 'deleted'));
end $$;

-- ---------------------------------------------------------------- accounts and audit
create or replace function ak.ensure_profile(p_email text) returns ak.profiles language plpgsql security definer set search_path = '' as $$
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
exception when unique_violation then raise exception 'AK_EMAIL_IN_USE' using errcode = 'P0001';
end $$;

create trigger audit_no_truncate before truncate on ak.audit_events for each statement execute function ak.audit_is_append_only();

-- PostgreSQL lets everyone run a new function, and a default for one schema cannot take that away: each migration must.
revoke all on all functions in schema ak from public;
grant execute on function ak.set_two_step, ak.may_invite, ak.storage_used to ak_api;
