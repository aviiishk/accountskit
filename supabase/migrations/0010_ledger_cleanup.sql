-- Tool 06. Its results are working papers, so it needs no table of its own.
insert into ak.tools (slug, name, description, category, icon_key, version, lifecycle, visibility, entry_route, entitlement_key, company_scoped)
values ('ledger-cleanup', 'Ledger Cleanup Assistant',
  'Find ledgers that exist twice, stand in the wrong group or are not used, and make a plan for cleaning them up.',
  'Accounting', 'list-checks', '1.0.0', 'beta', 'customer', '/tools/ledger-cleanup', 'tool.ledger-cleanup', true);
insert into ak.plan_entitlements (plan_id, entitlement_key) select id, 'tool.ledger-cleanup' from ak.plans where key = 'early_access';
