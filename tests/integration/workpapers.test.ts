import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gstinCheckDigit, TDS_RULES, tdsGroup } from '@accountskit/accounting';
import { startPlatform, type Platform, type TestUser } from './harness.ts';

let p: Platform;
let A: Awaited<ReturnType<Platform['workspace']>>;
let B: typeof A;
let accountant: TestUser, viewer: TestUser;
beforeAll(async () => {
  p = await startPlatform();
  [A, B] = [await p.workspace('PapA'), await p.workspace('PapB')];
  accountant = await p.join(A, 'accountant');
  viewer = await p.join(A, 'viewer');
});
afterAll(() => p.stop());

const SUPPLIER = '27AABCS1429B1Z' + gstinCheckDigit('27AABCS1429B1Z');
const doc = (number: string, taxable = 100000, more: object = {}) => ({
  gstin: SUPPLIER,
  name: 'Sahyadri Stationers',
  kind: 'invoice',
  number,
  date: '2026-11-05',
  taxable,
  igst: 0,
  cgst: taxable * 0.09,
  sgst: taxable * 0.09,
  cess: 0,
  total: taxable * 1.18,
  ...more,
});
const gst = (data: object = {}, more: object = {}) => ({
  tool: 'gst-reconciliation',
  title: 'November 2026',
  data: {
    period: '2026-11',
    tolerance: 100,
    books: { source: 'register.csv', docs: [doc('1'), doc('2'), doc('3', 50000)] },
    portal: {
      source: '2b.json',
      docs: [doc('1'), doc('3', 60000), doc('4', 10000, { itc: false, reason: 'late' })],
    },
    confirmed: [],
    rejected: [],
    notes: {},
    ...data,
  },
  ...more,
});
const at = (path = '', w = A) => `/workspaces/${w.id}/companies/${w.company}/workpapers${path}`;
const add = async (b: object = gst(), u = accountant) => {
  const r = await p.call(u, 'POST', at(), b);
  expect(r.body).toEqual({ id: expect.any(String) });
  return r.body.id as string;
};
const get = async (id: string, u = accountant) => (await p.call(u, 'GET', at(`/${id}`))).body;

describe('a working paper', () => {
  it('keeps what was sent and calculates its own summary', async () => {
    const id = await add();
    expect((await get(id)).data).toEqual(gst().data);
    const list = (await p.call(viewer, 'GET', at('?tool=gst-reconciliation'))).body;
    expect(list.items.find((i: any) => i.id === id)).toMatchObject({
      title: 'November 2026',
      status: 'open',
      // Books 180 + 180 + 90 of tax, GSTR-2B 180 + 108 + 18.
      summary: { period: '2026-11', matched: 1, open: 3, difference: 14400 },
    });
    expect(JSON.stringify(list)).not.toContain(SUPPLIER);
  });
  it('refuses content that the tool does not know', async () => {
    for (const b of [
      gst({ period: '2026-13' }),
      gst({ extra: 1 }),
      gst({ books: { source: 'x', docs: [doc('1', -5)] } }),
      gst({ books: { source: 'x', docs: [doc('1', 1.5)] } }),
      gst({ notes: { a: { action: 'pay', text: '' } } }),
      { ...gst(), tool: 'statement-to-tally' },
      gst({}, { title: ' ' }),
    ])
      expect((await p.call(accountant, 'POST', at(), b)).status).toBe(400);
  });
  it('is saved by one person at a time, and locked when it is finished', async () => {
    const id = await add();
    const notes = { [`${SUPPLIER}|invoice|2`]: { action: 'ask_supplier', text: 'called on Monday' } };
    const save = (version: number, u = accountant) =>
      p.call(u, 'PATCH', at(`/${id}`), { version, title: 'Nov', data: { notes } });
    for (const data of [{ notes: { a: 1 } }, { unknown: 1 }, { books: null }])
      expect((await p.call(accountant, 'PATCH', at(`/${id}`), { version: 1, data })).status).toBe(400);
    expect((await save(1)).body).toEqual({ version: 2 });
    expect(await save(1, A.owner)).toMatchObject({
      status: 409,
      body: { error: { code: 'WORKPAPER_CHANGED' } },
    });
    expect((await p.call(accountant, 'POST', at(`/${id}/finish`), { version: 2 })).status).toBe(204);
    expect(await save(3)).toMatchObject({ status: 409, body: { error: { code: 'WORKPAPER_DONE' } } });
    expect((await p.call(accountant, 'DELETE', at(`/${id}`))).status).toBe(409);
    // The database holds the same line on its own.
    await expect(p.owner.query("update ak.workpapers set title = 'x' where id = $1", [id])).rejects.toThrow(
      'AK_WORKPAPER_DONE',
    );
    expect((await p.call(A.owner, 'POST', at(`/${id}/reopen`), { version: 3 })).status).toBe(204);
    const now = await get(id);
    expect(now).toMatchObject({ title: 'Nov', status: 'open', data: { notes } });
    expect(now.events.map((e: any) => e.action)).toEqual(['reopened', 'finished', 'changed', 'created']);
    expect((await p.call(accountant, 'DELETE', at(`/${id}`))).status).toBe(204);
    expect((await p.call(accountant, 'GET', at(`/${id}`))).status).toBe(404);
    const audit = await p.owner.query(
      'select action, actor_id, metadata from ak.audit_events where target_id = $1 order by occurred_at',
      [id],
    );
    expect(audit.rows.map((r) => r.action)).toEqual([
      'workpaper.created',
      'workpaper.finished',
      'workpaper.reopened',
      'workpaper.deleted',
    ]);
    expect(JSON.stringify(audit.rows)).not.toContain('Sahyadri');
  });
  it('exports what the server calculates', async () => {
    const id = await add(gst({ notes: { [`${SUPPLIER}|invoice|2`]: { action: 'ask_supplier', text: '' } } }));
    const { files } = (await p.call(accountant, 'POST', at(`/${id}/export`))).body;
    expect(files.map((f: any) => f.name)).toEqual([
      expect.stringMatching(/^gst-reconciliation-2026-11-\d{4}-\d\d-\d\d\.csv$/),
      expect.stringMatching(/^gst-suppliers-2026-11-/),
    ]);
    const lines = files[0].content.trim().split('\r\n');
    expect(lines).toHaveLength(5);
    expect(lines.find((l: string) => l.startsWith('Only in the books'))).toContain('Ask the supplier');
    expect(files[1].content).toContain(`Sahyadri Stationers,${SUPPLIER},450.00,306.00,144.00,3`);
  });
  it('holds as many documents as a large firm has in a month', async () => {
    const docs = Array.from({ length: 10_000 }, (_, i) => doc(`INV/2026-27/${i}`));
    const start = Date.now();
    const id = await add(gst({ books: { source: 'x', docs }, portal: { source: 'y', docs } }));
    const list = (await p.call(accountant, 'GET', at('?tool=gst-reconciliation'))).body;
    expect(list.items.find((i: any) => i.id === id).summary).toMatchObject({ matched: 10_000, open: 0 });
    expect(Date.now() - start).toBeLessThan(8000);
    expect(
      (
        await p.call(
          accountant,
          'POST',
          at(),
          gst({ books: { source: 'x', docs: [...docs, doc('one more')] } }),
        )
      ).status,
    ).toBe(400);
  });
});

describe('who may use it', () => {
  it('lets a viewer read, and nobody from outside see anything', async () => {
    const id = await add();
    expect((await get(id, viewer)).title).toBe('November 2026');
    for (const [method, path, b] of [
      ['POST', '', gst()],
      ['PATCH', `/${id}`, { version: 1, title: 'x' }],
      ['POST', `/${id}/finish`, { version: 1 }],
      ['POST', `/${id}/export`, undefined],
      ['DELETE', `/${id}`, undefined],
    ] as const) {
      expect([method, path, (await p.call(viewer, method, at(path), b)).status]).toEqual([method, path, 403]);
      expect([method, path, (await p.call(B.owner, method, at(path), b)).status]).toEqual([
        method,
        path,
        404,
      ]);
      // A's paper through B's own address.
      if (path) expect((await p.call(B.owner, method, at(path, B), b)).status).toBe(404);
    }
  });
  it('stops when the workspace switches the tool off', async () => {
    const id = await add();
    const tool = `/workspaces/${A.id}/tools/gst-reconciliation/installation`;
    await p.call(A.owner, 'PUT', tool, { enabled: false });
    expect((await p.call(accountant, 'POST', at(), gst())).status).toBe(409);
    expect((await p.call(accountant, 'PATCH', at(`/${id}`), { version: 1, title: 'x' })).status).toBe(409);
    expect((await get(id)).title).toBe('November 2026'); // reading stays possible
    await p.call(A.owner, 'PUT', tool, { enabled: true });
  });
});

describe('approved invoices as a register', () => {
  it('gives the approved ones of the chosen days, and counts the others', async () => {
    const books = `/workspaces/${A.id}/companies/${A.company}/invoices`;
    const invoice = (invoiceNumber: string, change: object = {}) => ({
      supplierName: 'Sahyadri Stationers',
      supplierGstin: SUPPLIER,
      buyerGstin: null,
      invoiceNumber,
      invoiceDate: '2026-11-05',
      dueDate: null,
      placeOfSupply: '27',
      currency: 'INR',
      lines: [
        {
          description: 'Paper',
          hsn: null,
          quantity: null,
          unit: null,
          unitPrice: null,
          amount: 100000,
          gstRate: null,
          ledger: null,
        },
      ],
      taxable: 100000,
      cgst: 9000,
      sgst: 9000,
      igst: 0,
      cess: 0,
      roundOff: 0,
      total: 118000,
      supplierLedger: null,
      purchaseLedger: null,
      note: null,
      ...change,
    });
    for (const [n, change, approve] of [
      ['R1', {}, true],
      ['R2', {}, false],
      ['R3', { supplierGstin: null, cgst: 0, sgst: 0, total: 100000 }, true],
      ['R4', { invoiceDate: '2026-12-01' }, true],
    ] as const) {
      const { id } = (
        await p.call(accountant, 'POST', books, { fileId: null, data: invoice(n, change), reading: {} })
      ).body;
      if (approve)
        expect((await p.call(accountant, 'POST', `${books}/${id}/approve`, { version: 1 })).status).toBe(200);
    }
    const r = await p.call(viewer, 'GET', `${books}/register?from=2026-11-01&to=2026-11-30`);
    expect(r.body).toEqual({ docs: [doc('R1')], unregistered: 1, waiting: 1 });
    const all = await p.call(viewer, 'GET', `${books}/register?from=2026-11-01&to=2026-11-30&all=1`);
    expect(all.body.docs.map((d: { number: string }) => d.number).sort()).toEqual(['R1', 'R3']);
  });
});

describe('a bank reconciliation', () => {
  const entry = (date: string, amount: number, text = 'x', more: object = {}) => ({
    date,
    amount,
    text,
    ref: '',
    ...more,
  });
  const paper = (data: object = {}) => ({
    tool: 'bank-reconciliation',
    title: 'Example Bank, November 2026',
    data: {
      account: 'Example Bank',
      from: '2026-11-01',
      to: '2026-11-30',
      days: 5,
      bank: {
        source: 'statement.csv',
        opening: 100000,
        entries: [entry('2026-11-03', 5000, 'Rao'), entry('2026-11-30', -590, 'Charges')],
      },
      books: { source: 'ledger.csv', opening: 90000, entries: [entry('2026-11-02', 5000, 'Rao')] },
      groups: [],
      rejected: [],
      notes: {},
      ...data,
    },
  });
  it('keeps its own summary and never mixes with another tool', async () => {
    const id = await add(paper());
    const of = async (tool: string) =>
      (await p.call(viewer, 'GET', at(`?tool=${tool}`))).body.items as { id: string; summary: object }[];
    expect((await of('bank-reconciliation')).find((i) => i.id === id)!.summary).toEqual({
      account: 'Example Bank',
      from: '2026-11-01',
      to: '2026-11-30',
      matched: 1,
      open: 1,
      difference: 10000,
    });
    expect((await of('gst-reconciliation')).some((i) => i.id === id)).toBe(false);
    const r = await p.call(accountant, 'PATCH', at(`/${id}`), { version: 1, data: { confirmed: [] } });
    expect(r.status).toBe(400); // a part that only the other tool has
  });
  it('exports the statement, all entries and what the books lack', async () => {
    const id = await add(paper());
    const { files } = (await p.call(accountant, 'POST', at(`/${id}/export`))).body;
    expect(files.map((f: { name: string }) => f.name.replace(/-2026.*/, ''))).toEqual([
      'bank-reconciliation',
      'bank-entries',
      'bank-not-in-books',
    ]);
    expect(files[0].content).toContain('Difference without an explanation,,,,100.00');
    expect(files[2].content).toContain('30/11/2026,Charges,,5.90,');
  });
  it('refuses days in the wrong order, empty amounts and sums that a number cannot hold', async () => {
    const side = (amount: number) => ({ source: 'x', opening: 0, entries: [entry('2026-11-02', amount)] });
    for (const data of [
      { from: '2026-12-01' },
      { books: side(0) },
      { books: side(1e15) },
      { books: side(0.5) },
      { account: ' ' },
    ])
      expect((await p.call(accountant, 'POST', at(), paper(data))).status, JSON.stringify(data)).toBe(400);
    const id = await add(paper());
    expect(
      (await p.call(accountant, 'PATCH', at(`/${id}`), { version: 1, data: { to: '2026-10-01' } })).status,
    ).toBe(400);
  });
});

describe('a TDS check', () => {
  const payment = (date: string, amount: number, tds = 0, more: object = {}) => ({
    date,
    name: 'Rao Audit LLP',
    pan: 'AAFFR1234C',
    nature: 'Audit Fees',
    number: '1',
    amount,
    tds,
    ...more,
  });
  const paper = (data: object = {}) => ({
    tool: 'tds-assistant',
    title: 'TDS 2026-27',
    data: {
      year: 2026,
      source: 'payments.csv',
      payments: [payment('2026-04-30', 40_000_00), payment('2026-07-15', 30_000_00, 5_000_00)],
      rules: TDS_RULES,
      checked: false,
      choices: { [tdsGroup(payment('2026-04-30', 0))]: { kind: 'professional', rate: null } },
      notes: {},
      ...data,
    },
  });
  it('calculates the tax itself and exports payees, payments and months', async () => {
    const id = await add(paper());
    const { items } = (await p.call(viewer, 'GET', at('?tool=tds-assistant'))).body;
    expect(items.find((i: { id: string }) => i.id === id).summary).toEqual({
      year: 2026,
      expected: 7_000_00,
      deducted: 5_000_00,
      open: 1,
      payments: 2,
    });
    expect((await p.call(viewer, 'POST', at(`/${id}/export`))).status).toBe(403);
    const { files } = (await p.call(accountant, 'POST', at(`/${id}/export`))).body;
    expect(files.map((f: { name: string }) => f.name.replace(/-20\d\d-\d\d-\d\d\.csv$/, ''))).toEqual([
      'tds-payees-2026-27',
      'tds-payments-2026-27',
      'tds-months-2026-27',
    ]);
    expect(files[0].content).toContain('Too little deducted,Rao Audit LLP,AAFFR1234C,Professional fees');
    expect(files[2].content).toContain('2026-07,5000.00,2026-08-07');
  });
  it('refuses other years, unknown kinds, wrong rates and PANs, and missing rules', async () => {
    const { goods: _goods, ...fewer } = TDS_RULES;
    for (const data of [
      { payments: [payment('2026-03-31', 100)] },
      { payments: [payment('2027-04-01', 100)] },
      { payments: [payment('2026-05-01', 100, 0, { pan: 'ABC' })] },
      { payments: [payment('2026-05-01', 0.5)] },
      { year: 2025, payments: [] },
      { choices: { x: { kind: 'salary', rate: null } } },
      { choices: { x: { kind: 'goods', rate: '-1' } } },
      { rules: { ...TDS_RULES, goods: { ...TDS_RULES.goods, other: 'ten' } } },
      { rules: fewer },
    ])
      expect((await p.call(accountant, 'POST', at(), paper(data))).status, JSON.stringify(data)).toBe(400);
  });
});

describe('a ledger cleanup', () => {
  const ledger = (name: string, closing: number, more: object = {}) => ({
    name,
    group: 'Sundry Creditors',
    main: 'Sundry Creditors',
    gstin: '',
    pan: '',
    opening: 0,
    closing,
    moved: closing !== 0,
    ...more,
  });
  const plan = (to: string) => ({ do: 'merge', to, group: null, note: '' });
  const paper = (data: object = {}) => ({
    tool: 'ledger-cleanup',
    title: 'Ledgers',
    data: {
      source: 'ledgers.csv',
      sided: true,
      ledgers: [ledger('Rao Traders', -100_00), ledger('Rao Traders.', -25_00), ledger('Old', 0)],
      plans: { 'Rao Traders.': plan('Rao Traders') },
      ...data,
    },
  });
  it('counts what is open and planned, and exports the plan', async () => {
    const id = await add(paper());
    const { items } = (await p.call(viewer, 'GET', at('?tool=ledger-cleanup'))).body;
    expect(items.find((i: { id: string }) => i.id === id).summary).toEqual({
      source: 'ledgers.csv',
      ledgers: 3,
      open: 1,
      planned: 1,
      after: 2,
      done: 0,
    });
    const { files } = (await p.call(accountant, 'POST', at(`/${id}/export`))).body;
    expect(files.map((f: { name: string }) => f.name.replace(/-2026.*/, ''))).toEqual([
      'ledger-plan',
      'ledger-findings',
      'ledgers-after',
    ]);
    expect(files[0].content).toContain('Merge,Rao Traders.,Sundry Creditors,,-25.00,,,Rao Traders');
    expect(files[2].content).toContain('Rao Traders,Sundry Creditors,,-125.00,Rao Traders.');
    // What cannot work is kept, but not exported as a step.
    const change = {
      version: 1,
      data: { plans: { 'Rao Traders.': { ...plan('x'), do: 'delete', to: null } } },
    };
    expect((await p.call(accountant, 'PATCH', at(`/${id}`), change)).status).toBe(200);
    const again = (await p.call(accountant, 'POST', at(`/${id}/export`))).body.files;
    expect(again[0].content.trim().split('\r\n')).toHaveLength(1);
    expect(again[1].content).toContain('Not possible,Rao Traders.');
  });
  it('refuses empty lists, the same ledger twice, and plans without an aim', async () => {
    for (const data of [
      { ledgers: [] },
      { ledgers: [ledger('Rao', 1), ledger('RAO', 1)] },
      { ledgers: [ledger('Rao', 0.5)] },
      { plans: { Old: { ...plan('x'), to: null } } },
      { plans: { Old: { do: 'change', to: null, group: null, note: '' } } },
      { plans: { Old: { do: 'delete', to: null, group: 'Provisions', note: '' } } },
      { plans: { Old: { do: 'burn', to: null, group: null, note: '' } } },
    ])
      expect((await p.call(accountant, 'POST', at(), paper(data))).status, JSON.stringify(data)).toBe(400);
  });
});
