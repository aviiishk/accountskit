-- Tool 04. Its results are working papers, so it needs no table of its own.
insert into ak.tools (slug, name, description, category, icon_key, version, lifecycle, visibility, entry_route, entitlement_key, company_scoped)
values ('bank-reconciliation', 'Bank Reconciliation',
  'Compare a bank statement with the bank ledger in your books, find what is missing on either side, and get a reconciliation statement.',
  'Accounting', 'landmark', '1.0.0', 'beta', 'customer', '/tools/bank-reconciliation', 'tool.bank-reconciliation', true);
insert into ak.plan_entitlements (plan_id, entitlement_key) select id, 'tool.bank-reconciliation' from ak.plans where key = 'early_access';
