-- A member may leave a workspace without holding the permission to manage members. The guard on memberships still applies:
-- the last owner has to name another owner first.
create function ak.leave_workspace(p_ws uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r text; begin
  update ak.memberships set status = 'revoked' where workspace_id = p_ws and user_id = ak.uid() and status = 'active' returning role_key into r;
  if not found then raise exception 'AK_NOT_FOUND' using errcode = 'P0001'; end if;
  perform ak.audit('membership.left', 'user', ak.uid()::text, p_ws, null, null, jsonb_build_object('role', r));
end $$;

revoke all on all functions in schema ak from public;
grant execute on function ak.leave_workspace to ak_api;
