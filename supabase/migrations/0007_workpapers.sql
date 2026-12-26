-- Working papers: what an assistant tool compared, what people decided about it, and who did so. One table for all of them,
-- because only the content of `data` differs. The API checks that content against the schema of the tool. Tool 03 comes with it.
create table ak.workpapers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  company_id uuid not null,
  tool text not null references ak.tools (slug),
  title text not null check (char_length(title) between 1 and 120),
  status text not null default 'open' check (status in ('open', 'done', 'deleted')),
  summary jsonb not null default '{}',       -- a few figures for the list, calculated by the server
  data jsonb not null,
  version integer not null default 1,        -- goes up with every change, so that two people cannot overwrite each other
  created_by uuid not null references ak.profiles (id),
  created_at timestamptz not null default now(),
  updated_by uuid not null references ak.profiles (id),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, company_id) references ak.companies (workspace_id, id)
);
create index workpapers_list_idx on ak.workpapers (company_id, tool, created_at desc, id desc) where status <> 'deleted';

create table ak.workpaper_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  workpaper_id uuid not null,
  occurred_at timestamptz not null default clock_timestamp(),
  actor_id uuid not null references ak.profiles (id),
  action text not null check (action in ('created', 'changed', 'finished', 'reopened', 'exported', 'deleted')),
  foreign key (workspace_id, workpaper_id) references ak.workpapers (workspace_id, id)
);
create index workpaper_events_idx on ak.workpaper_events (workpaper_id, occurred_at desc);

-- A finished paper stays as it is until somebody opens it again. That holds whatever the application does.
create function ak.guard_workpaper() returns trigger language plpgsql set search_path = '' as $$ begin
  if old.status = 'deleted' then raise exception 'AK_NOT_FOUND' using errcode = 'P0001'; end if;
  if old.status = 'done' and (new.title, new.summary, new.data) is distinct from (old.title, old.summary, old.data) then
    raise exception 'AK_WORKPAPER_DONE' using errcode = 'P0001';
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;
create trigger guard before update on ak.workpapers for each row execute function ak.guard_workpaper();

alter table ak.workpapers enable row level security;
alter table ak.workpaper_events enable row level security;
grant select on ak.workpapers, ak.workpaper_events to ak_api;
grant insert (workspace_id, company_id, tool, title, summary, data, created_by, updated_by), update (title, status, summary, data, updated_by) on ak.workpapers to ak_api;
grant insert (workspace_id, workpaper_id, actor_id, action) on ak.workpaper_events to ak_api;

create policy read on ak.workpapers for select to ak_api using (ak.can_company(workspace_id, company_id, 'documents.read'));
create policy add on ak.workpapers for insert to ak_api with check (created_by = ak.uid() and updated_by = ak.uid() and ak.can_company(workspace_id, company_id, 'tools.launch'));
create policy edit on ak.workpapers for update to ak_api using (ak.can_company(workspace_id, company_id, 'tools.launch')) with check (updated_by = ak.uid());
-- The inner query is held to the policies above.
create policy read on ak.workpaper_events for select to ak_api using (exists (select 1 from ak.workpapers w where w.id = workpaper_id));
create policy add on ak.workpaper_events for insert to ak_api with check (actor_id = ak.uid() and exists (select 1 from ak.workpapers w where w.id = workpaper_id and ak.can_company(w.workspace_id, w.company_id, 'tools.launch')));

insert into ak.tools (slug, name, description, category, icon_key, version, lifecycle, visibility, entry_route, entitlement_key, company_scoped)
values ('gst-reconciliation', 'GST Reconciliation Assistant',
  'Compare your purchases with GSTR-2B, see what is missing or different on either side, and keep track of what to do about it.',
  'Tax', 'scale', '1.0.0', 'beta', 'customer', '/tools/gst-reconciliation', 'tool.gst-reconciliation', true);
insert into ak.plan_entitlements (plan_id, entitlement_key) select id, 'tool.gst-reconciliation' from ak.plans where key = 'early_access';

revoke all on all functions in schema ak from public;
