import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gstinCheckDigit } from '@accountskit/accounting';
import { startPlatform, type Platform, type TestUser } from './harness.ts';

let p: Platform;
let A: Awaited<ReturnType<Platform['workspace']>>;
let B: typeof A;
let accountant: TestUser, viewer: TestUser;
beforeAll(async () => {
  p = await startPlatform();
  [A, B] = [await p.workspace('InvA'), await p.workspace('InvB')];
  accountant = await p.join(A, 'accountant');
  viewer = await p.join(A, 'viewer');
});
afterAll(() => p.stop());

const gstin = (v: string) => v + gstinCheckDigit(v);
const SUPPLIER = gstin('27AABCS1429B1Z');
let serial = 0;
/** A synthetic invoice for 1,000.00 plus 18%. */
const invoice = (change: object = {}) => ({
  supplierName: 'Sahyadri Stationers Pvt Ltd',
  supplierGstin: SUPPLIER,
  buyerGstin: null,
  invoiceNumber: `SS/${++serial}`,
  invoiceDate: '2026-12-05',
  dueDate: null,
  placeOfSupply: '27',
  currency: 'INR',
  lines: [
    {
      description: 'A4 paper',
      hsn: '4802',
      quantity: '4.0000',
      unit: 'Nos',
      unitPrice: '250.00',
      amount: 100000,
      gstRate: '18',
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
const at = (path = '', w = A) => `/workspaces/${w.id}/companies/${w.company}/invoices${path}`;
const add = async (data: object = invoice(), more: object = {}, u = accountant) => {
  const r = await p.call(u, 'POST', at(), { fileId: null, data, reading: {}, ...more });
  expect(r.body).toMatchObject({ id: expect.any(String) });
  return r.body.id as string;
};
const get = async (id: string, u = accountant) => (await p.call(u, 'GET', at(`/${id}`))).body;
const approve = (id: string, version = 1, more: object = {}) =>
  p.call(accountant, 'POST', at(`/${id}/approve`), { version, ...more });

describe('from review to export', () => {
  it('keeps every figure exactly and records what was changed', async () => {
    const data = invoice();
    const id = await add(data);
    const one = await get(id);
    expect(one).toMatchObject({ status: 'review', version: 1, unchecked: [], duplicates: [], file: null });
    expect(one.data).toEqual({
      ...data,
      lines: [{ ...data.lines[0], quantity: '4', unitPrice: '250' }],
    });
    const changed = { ...one.data, supplierName: 'Sahyadri Stationers', note: '=1+1' };
    changed.lines = [{ ...changed.lines[0], ledger: 'Office expenses' }];
    expect(
      (await p.call(accountant, 'PUT', at(`/${id}`), { version: 1, data: changed, unchecked: [] })).body,
    ).toEqual({ version: 2 });
    const two = await get(id);
    expect(two.data).toEqual(changed);
    expect(two.events.map((e: any) => e.action)).toEqual(['changed', 'created']);
    expect(two.events[0].changes).toEqual([
      { field: 'supplierName', from: 'Sahyadri Stationers Pvt Ltd', to: 'Sahyadri Stationers' },
      { field: 'note', from: null, to: '=1+1' },
      { field: 'lines.0.ledger', from: null, to: 'Office expenses' },
    ]);
    // Saving without a change leaves no trace.
    await p.call(accountant, 'PUT', at(`/${id}`), { version: 2, data: changed, unchecked: [] });
    expect((await get(id)).events).toHaveLength(2);

    expect((await approve(id, 2)).body).toEqual({ version: 3 });
    const tally = (await p.call(accountant, 'POST', at('/export'), { ids: [id], format: 'tally' })).body;
    expect(tally).toMatchObject({ count: 1, more: 0 });
    expect(tally.files.map((f: any) => f.name)).toEqual([
      expect.stringMatching(/^1-ledgers-/),
      expect.stringMatching(/^2-purchases-/),
    ]);
    const xml = tally.files[1].content;
    expect(xml).toContain(`<GUID>accountskit-invoice-${id}</GUID>`);
    expect(xml).toMatch(/<LEDGERNAME>Office expenses<\/LEDGERNAME>[\s\S]*?<AMOUNT>-1000.00<\/AMOUNT>/);
    expect(xml).toMatch(/<LEDGERNAME>Sahyadri Stationers<\/LEDGERNAME>[\s\S]*?<AMOUNT>1180.00<\/AMOUNT>/);
    expect(await get(id)).toMatchObject({ status: 'exported', exportedAt: expect.any(String) });
    // Exporting again gives the same voucher, so Tally replaces it.
    const csv = (await p.call(accountant, 'POST', at('/export'), { ids: [id], format: 'csv' })).body;
    expect(csv.files[0].content).toContain(
      `2026-12-05,${data.invoiceNumber},Sahyadri Stationers,${SUPPLIER}`,
    );
    expect(csv.files[0].content).toContain("1000.00,90.00,90.00,0.00,0.00,0.00,1180.00,'=1+1");
    expect(csv.files[1].content).toContain('A4 paper,4802,4,Nos,250,1000.00,18,Office expenses');
    const audit = (await p.call(A.owner, 'GET', `/workspaces/${A.id}/audit?targetId=${id}`)).body.items;
    expect(audit.map((e: any) => e.action)).toEqual(['invoice.approved', 'invoice.created']);
    expect(JSON.stringify(audit)).not.toMatch(/Sahyadri|1180|118000/);
  });

  it('approves only what is complete, and explains why not', async () => {
    const wrong = await add(invoice({ total: 118100 }));
    expect((await approve(wrong)).body.error).toMatchObject({
      code: 'INVOICE_HAS_ERRORS',
      message: expect.stringContaining('1,180.00'),
    });
    const lines = invoice();
    lines.lines[0]!.amount = 99900;
    expect((await approve(await add(lines))).body.error.code).toBe('INVOICE_HAS_ERRORS');
    expect((await approve(await add(invoice({ currency: 'USD' })))).body.error.code).toBe(
      'INVOICE_HAS_ERRORS',
    );
    expect(
      (await p.call(accountant, 'POST', at('/export'), { ids: [wrong], format: 'tally' })).body.error.code,
    ).toBe('NOT_APPROVED');
  });

  it('asks for a comparison of every doubtful field, and lets nobody add or invent one', async () => {
    const box = [0.1, 0.1, 0.2, 0.02];
    const reading = {
      invoiceNumber: { confidence: 0.5, page: 0, box },
      total: { confidence: 0.79, page: 0, box },
      invoiceDate: { confidence: 0.95, page: 0, box },
    };
    const data = invoice();
    const id = await add(data, { reading });
    expect((await get(id)).unchecked.sort()).toEqual(['invoiceNumber', 'total']);
    expect((await approve(id)).body.error.code).toBe('INVOICE_NOT_COMPARED');
    const save = (version: number, unchecked: string[]) =>
      p.call(accountant, 'PUT', at(`/${id}`), { version, data, unchecked });
    await save(1, ['total', 'invoiceDate']);
    const now = await get(id);
    expect(now.unchecked).toEqual(['total']);
    expect(now.events[0].changes).toEqual([{ field: 'compared', from: null, to: 'invoiceNumber' }]);
    await save(2, []);
    await save(3, ['total']); // it cannot come back
    expect((await approve(id, 3)).status).toBe(200);
  });

  it('locks an approved invoice, also against direct SQL', async () => {
    const data = invoice();
    const id = await add(data);
    await approve(id);
    const put = await p.call(accountant, 'PUT', at(`/${id}`), { version: 2, data, unchecked: [] });
    expect([put.status, put.body.error.code]).toEqual([409, 'INVOICE_LOCKED']);
    expect((await p.call(accountant, 'DELETE', at(`/${id}`))).body.error.code).toBe('INVOICE_LOCKED');
    for (const sql of [
      'update ak.invoices set total = total + 1, round_off = round_off + 1 where id = $1',
      'delete from ak.invoice_lines where invoice_id = $1',
    ])
      await expect(p.owner.query(sql, [id])).rejects.toThrow('AK_INVOICE_LOCKED');
    await expect(
      p.owner.query("update ak.invoices set status = 'approved' where id = $1", [
        await add(invoice({ total: 5 })),
      ]),
    ).rejects.toThrow('invoices_approved_is_complete');
    expect((await p.call(accountant, 'POST', at(`/${id}/reopen`), { version: 2 })).status).toBe(204);
    expect(await get(id)).toMatchObject({ status: 'review', approvedBy: null, version: 3 });
    expect((await p.call(accountant, 'DELETE', at(`/${id}`))).status).toBe(204);
    expect((await p.call(accountant, 'GET', at(`/${id}`))).status).toBe(404);
    // The history of a deleted invoice stays.
    const kept = await p.owner.query('select action from ak.invoice_events where invoice_id = $1', [id]);
    expect(kept.rows.map((r) => r.action)).toEqual(['created', 'approved', 'reopened', 'deleted']);
  });

  it('refuses to overwrite a change that somebody else made', async () => {
    const data = invoice();
    const id = await add(data);
    const save = (u: TestUser, note: string) =>
      p.call(u, 'PUT', at(`/${id}`), { version: 1, data: { ...data, note }, unchecked: [] });
    const both = await Promise.all([save(accountant, 'first'), save(A.owner, 'second')]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(both.find((r) => r.status === 409)!.body.error.code).toBe('INVOICE_CHANGED');
    expect((await approve(id, 1)).body.error.code).toBe('INVOICE_CHANGED');
  });
});

describe('duplicates', () => {
  /** Without the hints: nearly all invoices of this file have the same day and total. */
  const firm = async (id: string) => (await get(id)).duplicates.filter((d: any) => d.why !== 'amount');
  it('finds the same number in another spelling, only within the financial year', async () => {
    const first = await add(invoice({ invoiceNumber: 'INV/77-26' }));
    const again = await add(invoice({ invoiceNumber: 'inv 7726', supplierName: 'SAHYADRI STATIONERS LTD.' }));
    const nextYear = await add(invoice({ invoiceNumber: 'INV/77-26', invoiceDate: '2026-03-31' }));
    const other = await add(
      invoice({ invoiceNumber: 'INV/77-26', supplierName: 'Another Shop', supplierGstin: null }),
    );
    expect(await firm(again)).toEqual([
      expect.objectContaining({ id: first, status: 'review', why: 'number' }),
    ]);
    for (const id of [nextYear, other]) expect(await firm(id)).toEqual([]);
    expect((await approve(first)).status).toBe(200); // the other one is not approved yet
    const refused = await approve(again);
    expect([refused.status, refused.body.error.code]).toEqual([409, 'DUPLICATE_INVOICE']);
    expect((await approve(again, 1, { acceptDuplicate: true })).status).toBe(200);
    expect((await get(again)).events[0].changes).toEqual([
      { field: 'duplicateAccepted', from: null, to: 'INV/77-26' },
    ]);
  });
  it('lets only one of two approvals at the same moment through', async () => {
    const ids = [
      await add(invoice({ invoiceNumber: 'RACE-1' })),
      await add(invoice({ invoiceNumber: 'RACE-1' })),
    ];
    const r = await Promise.all(ids.map((id) => approve(id)));
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
  });
  it('points at the same supplier, day and total under another number, without blocking', async () => {
    const same = { invoiceDate: '2026-10-17', supplierGstin: gstin('27AAKFG3344P1Z') };
    const first = await add(invoice({ ...same, invoiceNumber: 'SS-5' }));
    await approve(first);
    const misread = await add(invoice({ ...same, invoiceNumber: 'S5-5' }));
    expect((await get(misread)).duplicates).toEqual([expect.objectContaining({ id: first, why: 'amount' })]);
    expect((await approve(misread)).status).toBe(200);
  });
  it('recognises the same document', async () => {
    const pdf = '%PDF-1.4\n%synthetic\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n';
    const file = async () => (await p.upload(accountant, A.id, A.company, 'bill.pdf', pdf)).body.id as string;
    const first = await add(invoice(), { fileId: await file() });
    const second = await add(invoice(), { fileId: await file() });
    expect(await firm(second)).toEqual([expect.objectContaining({ id: first, why: 'file' })]);
    expect((await get(second)).file).toMatchObject({ name: 'bill.pdf', available: true });
  });
});

describe('who may do what', () => {
  it('lets a viewer read, and nothing else', async () => {
    const id = await add();
    expect((await get(id, viewer)).id).toBe(id);
    expect((await p.call(viewer, 'GET', at())).body.items.length).toBeGreaterThan(0);
    const settings = `/workspaces/${A.id}/companies/${A.company}/invoice-settings`;
    const s = (await p.call(viewer, 'GET', settings)).body;
    expect(s.purchaseLedger).toBe('Purchases');
    for (const [method, path, body] of [
      ['POST', at(), { fileId: null, data: invoice(), reading: {} }],
      ['PUT', at(`/${id}`), { version: 1, data: invoice(), unchecked: [] }],
      ['POST', at(`/${id}/approve`), { version: 1 }],
      ['POST', at(`/${id}/reopen`), { version: 1 }],
      ['DELETE', at(`/${id}`), undefined],
      ['POST', at('/export'), { ids: 'approved', format: 'csv' }],
      ['PUT', settings, s],
    ] as const)
      expect([method, path, (await p.call(viewer, method, path, body)).status]).toEqual([method, path, 403]);
  });

  it('keeps workspaces, companies and documents apart', async () => {
    const id = await add();
    const foreign = `/workspaces/${B.id}/companies/${A.company}/invoices/${id}`;
    expect((await p.call(B.owner, 'GET', at(`/${id}`))).status).toBe(404);
    expect((await p.call(B.owner, 'GET', foreign)).status).toBe(404);
    expect((await p.call(B.owner, 'POST', at(), { fileId: null, data: invoice(), reading: {} })).status).toBe(
      404,
    );
    expect((await p.call(B.owner, 'POST', at('/export', B), { ids: [id], format: 'csv' })).status).toBe(409);
    const theirs = (await p.upload(B.owner, B.id, B.company)).body.id;
    const taken = await p.call(accountant, 'POST', at(), { fileId: theirs, data: invoice(), reading: {} });
    expect(taken.body.error.code).toBe('INVALID_REFERENCE');

    // An accountant of one company does not see the invoices of the next one, by either path.
    const second = (
      await p.call(A.owner, 'POST', `/workspaces/${A.id}/companies`, {
        name: 'Second Company',
        countryCode: 'IN',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        fyStartMonth: 4,
      })
    ).body.id;
    const limited = await p.join(A, 'accountant');
    await p.call(A.owner, 'PATCH', `/workspaces/${A.id}/members/${await p.memberId(A, limited)}`, {
      companyIds: [second],
    });
    const status = async (path: string) => (await p.call(limited, 'GET', path)).status;
    expect(await status(at(`/${id}`))).toBe(404);
    expect(await status(`/workspaces/${A.id}/companies/${second}/invoices/${id}`)).toBe(404);
    expect(await status(`/workspaces/${A.id}/companies/${second}/invoices`)).toBe(200);
  });

  it('stops when the tool is switched off, but still shows what is there', async () => {
    const id = await add();
    const put = (enabled: boolean) =>
      p.call(A.owner, 'PUT', `/workspaces/${A.id}/tools/invoice-to-accounting/installation`, { enabled });
    await put(false);
    const r = await p.call(accountant, 'POST', at(), { fileId: null, data: invoice(), reading: {} });
    expect(r.body.error.code).toBe('TOOL_NOT_INSTALLED');
    expect((await get(id)).id).toBe(id);
    await put(true);
  });
});

describe('list, settings and input', () => {
  it('filters, counts and pages', async () => {
    const id = await add(invoice({ supplierName: 'Zebra 100% Prints' }));
    const list = async (q: string) => (await p.call(accountant, 'GET', at(`?${q}`))).body;
    expect((await list('q=100%25')).items.map((i: any) => i.id)).toEqual([id]);
    const all = await list('limit=100');
    expect(all.counts.review + all.counts.approved + all.counts.exported).toBe(all.items.length);
    const first = await list('limit=2');
    const next = await list(`limit=2&cursor=${first.nextCursor}`);
    expect([...first.items, ...next.items].map((i: any) => i.id)).toEqual(
      all.items.slice(0, 4).map((i: any) => i.id),
    );
    expect((await list('status=approved')).items.every((i: any) => i.status === 'approved')).toBe(true);
  });
  it('uses the ledger names and the GSTIN of the company', async () => {
    const path = `/workspaces/${A.id}/companies/${A.company}/invoice-settings`;
    const s = {
      ...(await p.call(accountant, 'GET', path)).body,
      purchaseLedger: 'Stationery',
      companyGstin: SUPPLIER,
    };
    expect((await p.call(accountant, 'PUT', path, s)).status).toBe(204);
    const id = await add();
    expect((await approve(id)).body.error.message).toContain('own GSTIN');
    await p.call(accountant, 'PUT', path, { ...s, companyGstin: null, tallyCompany: 'Demo & Co' });
    await approve(id);
    const r = (await p.call(accountant, 'POST', at('/export'), { ids: [id], format: 'tally' })).body;
    expect(r.files[0].content).toContain('<LEDGER NAME="Stationery"');
    expect(r.files[1].content).toContain('Demo &amp; Co');
  });
  it('refuses input that is not an invoice', async () => {
    const send = async (data: object, more: object = {}) =>
      (await p.call(accountant, 'POST', at(), { fileId: null, data, reading: {}, ...more })).status;
    expect(await send(invoice({ total: 1.5 }))).toBe(400);
    expect(await send(invoice({ total: 1e300 }))).toBe(400);
    expect(await send(invoice({ invoiceDate: '2026-02-31' }))).toBe(400);
    expect(await send(invoice({ extra: 1 }))).toBe(400);
    expect(await send(invoice(), { reading: { other: { confidence: 1, page: 0, box: [0, 0, 0, 0] } } })).toBe(
      400,
    );
    const lines = Array.from({ length: 200 }, () => ({
      ...invoice().lines[0],
      description: 'x'.repeat(300),
      amount: 500,
    }));
    expect(await send(invoice({ lines }))).toBe(201); // the largest one that is allowed
    expect(await send(invoice({ lines: [...lines, lines[0]] }))).toBe(400);
  });
});
