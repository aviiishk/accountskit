-- Tool 05. Its results are working papers, so it needs no table of its own.
insert into ak.tools (slug, name, description, category, icon_key, version, lifecycle, visibility, entry_route, entitlement_key, company_scoped)
values ('tds-assistant', 'TDS Assistant',
  'Check which payments to suppliers need tax deducted at source, compare it with what was deducted, and see until when it has to be paid.',
  'Tax', 'calculator', '1.0.0', 'beta', 'customer', '/tools/tds-assistant', 'tool.tds-assistant', true);
insert into ak.plan_entitlements (plan_id, entitlement_key) select id, 'tool.tds-assistant' from ak.plans where key = 'early_access';
