-- The same rules as before, decided once for a query instead of once for each row.
-- A plain call such as ak.platform_can('x') in a policy runs for every row it looks at. With about 27,000 tool launches the
-- staff overview needed more than the 10 seconds that a query may take. Inside "(select ...)" it runs once.
-- It also stands first, because the other half of each rule asks about one row and cannot be shared.
alter policy read on ak.profiles using ((select ak.platform_can('admin.users.read')) or id = ak.uid() or ak.shares_workspace(id));
alter policy read on ak.workspaces using ((select ak.platform_can('admin.workspaces.read')) or ak.is_member(id));
alter policy read on ak.companies using ((select ak.platform_can('admin.workspaces.read')) or ak.can_company(workspace_id, id, 'company.read'));
alter policy read on ak.memberships using ((select ak.platform_can('admin.workspaces.read')) or user_id = ak.uid() or ak.can(workspace_id, 'workspace.members.read'));
alter policy read on ak.tool_installations using ((select ak.platform_can('admin.workspaces.read')) or ak.can(workspace_id, 'tools.read'));
alter policy read on ak.subscriptions using ((select ak.platform_can('admin.billing.read')) or (select ak.platform_can('admin.workspaces.read')) or ak.can(workspace_id, 'billing.read'));
alter policy read on ak.audit_events using ((select ak.platform_can('admin.audit.read')) or (workspace_id is not null and ak.can(workspace_id, 'audit.read')));
alter policy read on ak.integrations using ((select ak.platform_can('admin.ops.read')) or ak.can_company(workspace_id, company_id, 'integrations.read'));
alter policy read on ak.jobs using ((select ak.platform_can('admin.ops.read')));

-- Launches, documents, invoices and working papers are added up on a customer's own pages, and grow with every use. So the
-- companies that the person may read are found once as well. A row without a company belongs to the whole workspace: only
-- those who see every company qualify, as in ak.can_company.
create function ak.readable_companies(perm text) returns table (workspace_id uuid, company_id uuid)
language sql stable security definer set search_path = '' as $$
  select m.workspace_id, c.id from ak.memberships m
    join ak.profiles p on p.id = m.user_id and p.status = 'active'
    join ak.workspaces w on w.id = m.workspace_id and w.status = 'active'
    join ak.role_permissions rp on rp.role_key = m.role_key and rp.permission_key = perm
    join lateral (select co.id from ak.companies co where co.workspace_id = m.workspace_id
        and (m.all_companies or exists (select 1 from ak.membership_companies mc where mc.membership_id = m.id and mc.company_id = co.id))
      union all select '00000000-0000-0000-0000-000000000000'::uuid where m.all_companies) c on true
    where m.user_id = ak.uid() and m.status = 'active' $$;
revoke all on function ak.readable_companies(text) from public;
grant execute on function ak.readable_companies(text) to ak_api;
alter policy read on ak.tool_usage_events using ((select ak.platform_can('admin.ops.read'))
  or (workspace_id, coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid)) in (select r.workspace_id, r.company_id from ak.readable_companies('tools.read') r));
alter policy read on ak.files using (
  (workspace_id, coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid)) in (select r.workspace_id, r.company_id from ak.readable_companies('documents.read') r)
  or ak.support_can_read(workspace_id, 'documents.metadata'));
alter policy read on ak.invoices using ((workspace_id, company_id) in (select r.workspace_id, r.company_id from ak.readable_companies('documents.read') r));
alter policy read on ak.workpapers using ((workspace_id, company_id) in (select r.workspace_id, r.company_id from ak.readable_companies('documents.read') r));
