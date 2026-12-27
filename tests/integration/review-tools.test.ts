import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkRegister, findDuplicates, reconcileParty } from '@accountskit/accounting';
import { startPlatform, type Platform, type TestUser } from './harness.ts';

let p: Platform;
let A: Awaited<ReturnType<Platform['workspace']>>;
let B: typeof A;
let accountant: TestUser, viewer: TestUser;
beforeAll(async () => {
  p = await startPlatform();
  [A, B] = [await p.workspace('RevA'), await p.workspace('RevB')];
  accountant = await p.join(A, 'accountant');
  viewer = await p.join(A, 'viewer');
});
afterAll(() => p.stop());
const at = (path = '', w = A) => `/workspaces/${w.id}/companies/${w.company}/workpapers${path}`;
const add = async (tool: string, data: object) =>
  (await p.call(accountant, 'POST', at(), { tool, title: 'T', data })).body.id as string;
const refused = async (tool: string, list: object[]) => {
  for (const data of list)
    expect(
      (await p.call(accountant, 'POST', at(), { tool, title: 'T', data })).status,
      JSON.stringify(data).slice(0, 200),
    ).toBe(400);
};
const summary = async (tool: string, id: string) =>
  (await p.call(viewer, 'GET', at(`?tool=${tool}`))).body.items.find((i: { id: string }) => i.id === id)
    .summary;
const files = async (id: string) =>
  (await p.call(accountant, 'POST', at(`/${id}/export`))).body.files as { name: string; content: string }[];
const names = (f: { name: string }[]) => f.map((x) => x.name.replace(/-20\d\d.*/, ''));

const side = (entries: object[], opening = 0) => ({ source: 'a.csv', opening, closing: null, entries });
const party = (more: object = {}) => ({
  party: 'Rao Traders',
  from: '2026-04-01',
  to: '2026-06-30',
  days: 7,
  tolerance: 0,
  ours: side([
    { date: '2026-04-05', text: 'Sales', ref: 'INV-41', amount: 1000_00 },
    { date: '2026-04-20', text: 'Bank', ref: '', amount: -400_00 },
  ]),
  theirs: side([{ date: '2026-04-06', text: 'Purchase', ref: 'INV-41', amount: 1000_00 }]),
  groups: [],
  rejected: [],
  notes: {},
  ...more,
});
const invoice = (row: number, number: string, total = 1180_00) => ({
  row,
  name: 'Rao',
  gstin: '',
  number,
  date: '2026-11-05',
  total,
});
const list = (more: object = {}) => ({
  source: 'r.csv',
  side: 'purchase',
  days: 3,
  docs: [invoice(2, 'INV-7'), invoice(3, 'inv 7'), invoice(4, 'INV-9', 90)],
  choices: {},
  ...more,
});
const line = (name: string, main: string, closing: number) => ({
  name,
  group: main,
  main,
  opening: null,
  closing,
});
const trial = (more: object = {}) => ({
  source: 't.csv',
  asOf: '2027-03-31',
  lines: [line('Rent', 'Indirect Expenses', 100_00), line('Rao', 'Sundry Debtors', -60_00)],
  notes: {},
  ...more,
});
const reg = (row: number, more: object = {}) => ({
  row,
  date: '2026-11-05',
  name: 'Rao',
  gstin: '',
  number: `S-${row}`,
  note: false,
  taxable: 1000_00,
  igst: 0,
  cgst: 90_00,
  sgst: 90_00,
  cess: 0,
  total: 1180_00,
  ...more,
});
const register = (more: object = {}) => ({
  source: 's.csv',
  side: 'sales',
  gstin: '',
  from: '2026-11-01',
  to: '2026-11-30',
  tolerance: 100,
  docs: [reg(2), reg(3, { total: 1190_00 })],
  fixes: {},
  accepted: {},
  ...more,
});

describe('Party Ledger Reconciliation', () => {
  it('calculates both balances, keeps notes and exports two files', async () => {
    const id = await add('party-reconciliation', party());
    expect(await summary('party-reconciliation', id)).toMatchObject({
      party: 'Rao Traders',
      ours: 600_00,
      theirs: 1000_00,
      difference: -400_00,
      open: 1,
    });
    const open = reconcileParty(party() as never).find((r) => r.status === 'ours')!;
    const r = await p.call(accountant, 'PATCH', at(`/${id}`), {
      version: 1,
      data: { notes: { [open.key]: { action: 'send', text: 'receipt 20 April' } } },
    });
    expect(r.status).toBe(200);
    const f = await files(id);
    expect(names(f)).toEqual(['party-reconciliation', 'party-entries']);
    expect(f[1]!.content).toContain('Send them a copy,receipt 20 April');
  });
  it('refuses what is not a ledger', () =>
    refused('party-reconciliation', [
      party({ party: '' }),
      party({ from: '2026-07-01' }),
      party({ days: 90 }),
      party({ ours: side([{ date: '2026-04-05', text: '', ref: '', amount: 0 }]) }),
      party({ groups: [{ ours: [], theirs: ['x'] }] }),
    ]));
});
describe('Duplicate Invoice Detector', () => {
  it('counts what is open, and leaves confirmed duplicates out of the new list', async () => {
    const id = await add('duplicate-invoices', list());
    expect(await summary('duplicate-invoices', id)).toMatchObject({
      invoices: 3,
      pairs: 1,
      open: 1,
      openAmount: 1180_00,
      confirmed: 0,
    });
    const [pair] = findDuplicates(list().docs, 3);
    await p.call(accountant, 'PATCH', at(`/${id}`), {
      version: 1,
      data: { choices: { [pair!.key]: { do: 'duplicate', text: '' } } },
    });
    expect(await summary('duplicate-invoices', id)).toMatchObject({
      open: 0,
      confirmed: 1,
      confirmedAmount: 1180_00,
    });
    const f = await files(id);
    expect(names(f)).toEqual(['duplicate-invoices', 'invoices-without-duplicates']);
    expect(f[1]!.content.trim().split('\r\n')).toHaveLength(3);
  });
  it('refuses empty lists, a row twice, and unknown decisions', () =>
    refused('duplicate-invoices', [
      list({ docs: [] }),
      list({ docs: [invoice(2, 'a'), invoice(2, 'b')] }),
      list({ choices: { a: { do: 'maybe', text: '' } } }),
    ]));
});
describe('Trial Balance Analyzer', () => {
  it('adds up both sides and counts the open questions', async () => {
    const id = await add('trial-balance', trial());
    expect(await summary('trial-balance', id)).toEqual({
      asOf: '2027-03-31',
      ledgers: 2,
      debit: 100_00,
      credit: 60_00,
      difference: 40_00,
      open: 1,
    });
    await p.call(accountant, 'PATCH', at(`/${id}`), {
      version: 1,
      data: { notes: { 'side|rao': { action: 'explained', text: 'advance' } } },
    });
    expect(await summary('trial-balance', id)).toMatchObject({ open: 0 });
    expect(names(await files(id))).toEqual(['trial-balance-review', 'trial-balance-grouped']);
  });
  it('refuses empty lists and the same ledger twice', () =>
    refused('trial-balance', [
      trial({ lines: [] }),
      trial({ lines: [line('Rent', '', 1), line('RENT', '', 1)] }),
      trial({ asOf: 'today' }),
    ]));
});
describe('Sales & Purchase Register Analyzer', () => {
  it('keeps the values of the file beside the corrections', async () => {
    const id = await add('register-analyzer', register());
    expect(await summary('register-analyzer', id)).toEqual({
      side: 'sales',
      from: '2026-11-01',
      to: '2026-11-30',
      invoices: 2,
      taxable: 2000_00,
      open: 1,
      corrected: 0,
    });
    const key = checkRegister(register() as never).find((r) => r.status === 'open')!.key;
    await p.call(accountant, 'PATCH', at(`/${id}`), {
      version: 1,
      data: { fixes: { [key]: { total: 1180_00 } } },
    });
    const paper = (await p.call(viewer, 'GET', at(`/${id}`))).body;
    expect(paper.data.docs[1].total).toBe(1190_00);
    expect(await summary('register-analyzer', id)).toMatchObject({ open: 0, corrected: 1 });
    const f = await files(id);
    expect(names(f)).toEqual(['sales-register-checked', 'register-findings', 'register-changes']);
    expect(f[2]!.content).toContain('Invoice total,1190.00,1180.00');
  });
  it('refuses unknown fields, a wrong GSTIN length and negative amounts', () =>
    refused('register-analyzer', [
      register({ gstin: '27A' }),
      register({ docs: [reg(2, { taxable: -1 })] }),
      register({ fixes: { a: { row: 5 } } }),
      register({ docs: [] }),
    ]));
});
describe('all four', () => {
  it('are listed together with the tool of each, the newest first, and never for another workspace', async () => {
    const { items } = (await p.call(viewer, 'GET', at('?limit=50'))).body;
    expect(new Set(items.map((i: { tool: string }) => i.tool)).size).toBe(4);
    expect(items[0].tool).toBe('register-analyzer');
    expect((await p.call(B.owner, 'GET', at())).status).toBe(404);
    expect((await p.call(B.owner, 'GET', at('', B))).body.items).toEqual([]);
  });
  it('can be read by a viewer and changed only by people who work on the books', async () => {
    expect(
      (await p.call(viewer, 'POST', at(), { tool: 'trial-balance', title: 'T', data: trial() })).status,
    ).toBe(403);
  });
});
