-- Tools 07 to 10. Like Tool 06, their results are working papers, so they need no tables of their own.
insert into ak.tools (slug, name, description, category, icon_key, version, lifecycle, visibility, entry_route, entitlement_key, company_scoped)
values
  ('party-reconciliation', 'Party Ledger Reconciliation',
    'Compare your ledger of a customer or supplier with the one they sent, and see why the two balances differ.',
    'Accounting', 'handshake', '1.0.0', 'beta', 'customer', '/tools/party-reconciliation', 'tool.party-reconciliation', true),
  ('duplicate-invoices', 'Duplicate Invoice Detector',
    'Find invoices that were entered twice, also when the number or the name was typed a little differently.',
    'Accounting', 'copy', '1.0.0', 'beta', 'customer', '/tools/duplicate-invoices', 'tool.duplicate-invoices', true),
  ('trial-balance', 'Trial Balance Analyzer',
    'See whether a trial balance agrees, what it consists of, and which balances to ask about before the accounts are closed.',
    'Accounting', 'columns', '1.0.0', 'beta', 'customer', '/tools/trial-balance', 'tool.trial-balance', true),
  ('register-analyzer', 'Sales & Purchase Register Analyzer',
    'Check a sales or purchase register line by line before a GST return is made from it, and correct what is wrong.',
    'Tax', 'table', '1.0.0', 'beta', 'customer', '/tools/register-analyzer', 'tool.register-analyzer', true);
insert into ak.plan_entitlements (plan_id, entitlement_key)
select p.id, t.entitlement_key from ak.plans p cross join ak.tools t
where p.key = 'early_access' and t.slug in ('party-reconciliation', 'duplicate-invoices', 'trial-balance', 'register-analyzer');
