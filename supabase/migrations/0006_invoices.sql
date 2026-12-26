-- Tool 02, Invoice to Accounting: purchase invoices with their lines, their history, and ledger names for each company.
-- Amounts are whole paise in bigint. Invoices belong to one company, and every rule asks for access to that company.
alter table ak.files add constraint files_tenant_key unique (workspace_id, id);

create table ak.invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  company_id uuid not null,
  file_id uuid,
  status text not null default 'review' check (status in ('review', 'approved', 'exported', 'deleted')),
  supplier_name text not null default '' check (char_length(supplier_name) <= 200),
  supplier_key text not null default '',
  supplier_gstin text check (char_length(supplier_gstin) <= 20),
  buyer_gstin text check (char_length(buyer_gstin) <= 20),
  invoice_number text not null default '' check (char_length(invoice_number) <= 60),
  number_key text not null default '',
  invoice_date date,
  due_date date,
  place_of_supply text check (place_of_supply ~ '^\d{2}$'),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  taxable bigint not null default 0,
  cgst bigint not null default 0,
  sgst bigint not null default 0,
  igst bigint not null default 0,
  cess bigint not null default 0,
  round_off bigint not null default 0,
  total bigint not null default 0,
  supplier_ledger text check (char_length(supplier_ledger) <= 100),
  purchase_ledger text check (char_length(purchase_ledger) <= 100),
  note text check (char_length(note) <= 500),
  reading jsonb not null default '{}',       -- where each field stands on the document and how sure the reader was
  unchecked text[] not null default '{}',    -- fields read with doubt that nobody has compared yet
  version integer not null default 1,        -- goes up with every change, so that two people cannot overwrite each other
  created_by uuid not null references ak.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  approved_by uuid references ak.profiles (id),
  approved_at timestamptz,
  exported_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, company_id) references ak.companies (workspace_id, id),
  foreign key (workspace_id, file_id) references ak.files (workspace_id, id),
  constraint invoices_approved_is_complete check (status not in ('approved', 'exported') or (
    supplier_name <> '' and invoice_number <> '' and invoice_date is not null and total > 0 and unchecked = '{}'
    and total = taxable + cgst + sgst + igst + cess + round_off and approved_by is not null and approved_at is not null))
);
create index invoices_list_idx on ak.invoices (company_id, created_at desc, id desc) where status <> 'deleted';
create index invoices_number_idx on ak.invoices (company_id, number_key) where status <> 'deleted';
create index invoices_file_idx on ak.invoices (file_id);

create table ak.invoice_lines (
  workspace_id uuid not null,
  invoice_id uuid not null,
  position smallint not null check (position between 1 and 200),
  description text not null check (char_length(description) <= 300),
  hsn text check (char_length(hsn) <= 12),
  quantity numeric(18, 4),
  unit text check (char_length(unit) <= 20),
  unit_price numeric(18, 4),
  amount bigint not null,
  gst_rate numeric(6, 3) check (gst_rate between 0 and 100),
  ledger text check (char_length(ledger) <= 100),
  primary key (invoice_id, position),
  foreign key (workspace_id, invoice_id) references ak.invoices (workspace_id, id)
);

-- What happened to an invoice, with old and new values. Everyone who may read the invoice may read this.
create table ak.invoice_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  invoice_id uuid not null,
  occurred_at timestamptz not null default clock_timestamp(),
  actor_id uuid not null references ak.profiles (id),
  action text not null check (action in ('created', 'changed', 'approved', 'reopened', 'exported', 'deleted')),
  changes jsonb not null default '[]',
  foreign key (workspace_id, invoice_id) references ak.invoices (workspace_id, id)
);
create index invoice_events_idx on ak.invoice_events (invoice_id, occurred_at desc);

create table ak.invoice_settings (
  workspace_id uuid not null,
  company_id uuid not null,
  settings jsonb not null,
  updated_by uuid not null references ak.profiles (id),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, company_id),
  foreign key (workspace_id, company_id) references ak.companies (workspace_id, id)
);

-- ---------------------------------------------------------------- rules that hold whatever the application does
-- Figures change only while an invoice is in review. After approval only its state moves on.
create function ak.guard_invoice() returns trigger language plpgsql set search_path = '' as $$
declare state text[] := array['status', 'version', 'updated_at', 'approved_by', 'approved_at', 'exported_at']; begin
  if old.status = 'deleted' then raise exception 'AK_NOT_FOUND' using errcode = 'P0001'; end if;
  if old.status <> 'review' and to_jsonb(new) - state <> to_jsonb(old) - state then
    raise exception 'AK_INVOICE_LOCKED' using errcode = 'P0001';
  end if;
  if new.file_id is distinct from old.file_id or new.created_by <> old.created_by then
    raise exception 'AK_INVOICE_LOCKED' using errcode = 'P0001';
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;
create trigger guard before update on ak.invoices for each row execute function ak.guard_invoice();

create function ak.guard_invoice_line() returns trigger language plpgsql set search_path = '' as $$
declare i uuid := case tg_op when 'DELETE' then old.invoice_id else new.invoice_id end; begin
  if not exists (select 1 from ak.invoices where id = i and status = 'review') then
    raise exception 'AK_INVOICE_LOCKED' using errcode = 'P0001';
  end if;
  return case tg_op when 'DELETE' then old else new end;
end $$;
create trigger guard before insert or delete on ak.invoice_lines for each row execute function ak.guard_invoice_line();

-- ---------------------------------------------------------------- access
alter table ak.invoices enable row level security;
alter table ak.invoice_lines enable row level security;
alter table ak.invoice_events enable row level security;
alter table ak.invoice_settings enable row level security;

grant select on ak.invoices, ak.invoice_lines, ak.invoice_events, ak.invoice_settings to ak_api;
grant insert (workspace_id, company_id, file_id, supplier_name, supplier_key, supplier_gstin, buyer_gstin, invoice_number, number_key, invoice_date, due_date,
  place_of_supply, currency, taxable, cgst, sgst, igst, cess, round_off, total, supplier_ledger, purchase_ledger, note, reading, unchecked, created_by) on ak.invoices to ak_api;
grant update (status, supplier_name, supplier_key, supplier_gstin, buyer_gstin, invoice_number, number_key, invoice_date, due_date,
  place_of_supply, currency, taxable, cgst, sgst, igst, cess, round_off, total, supplier_ledger, purchase_ledger, note, unchecked,
  approved_by, approved_at, exported_at) on ak.invoices to ak_api;
grant insert, delete on ak.invoice_lines to ak_api;
grant insert (workspace_id, invoice_id, actor_id, action, changes) on ak.invoice_events to ak_api;
grant insert (workspace_id, company_id, settings, updated_by), update (settings, updated_by, updated_at) on ak.invoice_settings to ak_api;

create policy read on ak.invoices for select to ak_api using (ak.can_company(workspace_id, company_id, 'documents.read'));
create policy add on ak.invoices for insert to ak_api with check (created_by = ak.uid() and status = 'review' and ak.can_company(workspace_id, company_id, 'tools.launch'));
create policy edit on ak.invoices for update to ak_api using (ak.can_company(workspace_id, company_id, 'tools.launch'));
-- Lines and history follow their invoice: the inner query is held to the policies above.
create policy read on ak.invoice_lines for select to ak_api using (exists (select 1 from ak.invoices i where i.id = invoice_id));
create policy add on ak.invoice_lines for insert to ak_api with check (exists (select 1 from ak.invoices i where i.id = invoice_id and ak.can_company(i.workspace_id, i.company_id, 'tools.launch')));
create policy remove on ak.invoice_lines for delete to ak_api using (exists (select 1 from ak.invoices i where i.id = invoice_id and ak.can_company(i.workspace_id, i.company_id, 'tools.launch')));
create policy read on ak.invoice_events for select to ak_api using (exists (select 1 from ak.invoices i where i.id = invoice_id));
create policy add on ak.invoice_events for insert to ak_api with check (actor_id = ak.uid() and exists (select 1 from ak.invoices i where i.id = invoice_id and ak.can_company(i.workspace_id, i.company_id, 'tools.launch')));
create policy read on ak.invoice_settings for select to ak_api using (ak.can_company(workspace_id, company_id, 'documents.read'));
create policy add on ak.invoice_settings for insert to ak_api with check (updated_by = ak.uid() and ak.can_company(workspace_id, company_id, 'tools.launch'));
create policy edit on ak.invoice_settings for update to ak_api using (ak.can_company(workspace_id, company_id, 'tools.launch')) with check (updated_by = ak.uid());

-- ---------------------------------------------------------------- the tool itself
insert into ak.tools (slug, name, description, category, icon_key, version, lifecycle, visibility, entry_route, entitlement_key, company_scoped)
values ('invoice-to-accounting', 'Invoice to Accounting',
  'Read purchase invoices from PDFs and photos, check them against the document, and export them to Tally Prime or a spreadsheet.',
  'Accounting', 'receipt', '1.0.0', 'beta', 'customer', '/tools/invoice-to-accounting', 'tool.invoice-to-accounting', true);
insert into ak.plan_entitlements (plan_id, entitlement_key) select id, 'tool.invoice-to-accounting' from ak.plans where key = 'early_access';

revoke all on all functions in schema ak from public;
