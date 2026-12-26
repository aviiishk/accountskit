import { describe, expect, it } from 'vitest';
import {
  FileProblem,
  gstCsv,
  gstinCheckDigit,
  gstSuppliers,
  gstTotals,
  guessLayout,
  parseAmount,
  parseCsv,
  parseDay,
  readGstr2bJson,
  readGstr2bSheets,
  readRegister,
  reconcileGst,
  REGISTER_COLUMNS,
  type GstDoc,
} from '@accountskit/accounting';

const gstin = (v: string) => v + gstinCheckDigit(v);
const [PAPER, SOFT, PAPER_KA] = [gstin('27AABCS1429B1Z'), gstin('29AAFCN9012M1Z'), gstin('29AABCS1429B1Z')];
const NONE = { tolerance: 100, confirmed: [], rejected: [] };
const doc = (change: Partial<GstDoc> = {}): GstDoc => ({
  gstin: PAPER,
  name: 'Sahyadri Stationers',
  kind: 'invoice',
  number: 'SS/26-27/0148',
  date: '2026-11-05',
  taxable: 100000,
  igst: 0,
  cgst: 9000,
  sgst: 9000,
  cess: 0,
  total: 118000,
  ...change,
});

describe('tables that people export', () => {
  it('reads CSV with quotes, line breaks in cells and other separators', () => {
    expect(parseCsv('\ufeffa,"b, c","say ""hi"""\r\n1,,"x\ny"\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '', 'x\ny'],
    ]);
    expect(parseCsv('a;b\n"1,5";2')).toEqual([
      ['a', 'b'],
      ['1,5', '2'],
    ]);
  });
  it('reads days with the day first, and refuses days that do not exist', () => {
    for (const t of [
      '05/11/2026',
      '5-11-26',
      '05-Nov-2026',
      '5 November 2026',
      '2026-11-05',
      '20261105',
      '05.11.2026',
    ])
      expect(parseDay(t), t).toBe('2026-11-05');
    for (const t of ['31/02/2026', '13/13/2026', '', 'total', '1,234.00', '12'])
      expect(parseDay(t), t).toBeNull();
  });
  it('reads amounts exactly', () => {
    const cases: [string, number | null][] = [
      ['1,18,000.10', 11800010],
      ['₹ 99', 9900],
      ['(500.00)', -50000],
      ['1,200.00 Cr', -120000],
      ['1,200.00 Dr', 120000],
      ['-', 0],
      ['', 0],
      ['0.333333', 33],
      ['1.005', 101],
      ['12a', null],
      ['1.2.3', null],
    ];
    for (const [t, n] of cases) expect(parseAmount(t), t).toBe(n);
  });
});

const register = `Demo Traders Pvt Ltd
Purchase Register,1-Nov-2026 to 30-Nov-2026

Date,Particulars,Voucher No.,Supplier Invoice No.,Supplier Invoice Date,GSTIN/UIN,Rate,Taxable Value,Input CGST,Input SGST,Input IGST,Gross Total
06-Nov-2026,Sahyadri Stationers,12,SS/26-27/0148,05-Nov-2026,${PAPER},18,"1,000.00",90.00,90.00,,"1,180.00"
06-Nov-2026,Sahyadri Stationers,12,SS/26-27/0148,05-Nov-2026,${PAPER},5,200.00,5.00,5.00,,"1,390.00"
08-Nov-2026,Asha Stores,13,77,08-Nov-2026,,18,50.00,,,,50.00
09-Nov-2026,Nandi,14,NSS-771,09-Nov-2026,${SOFT.slice(0, 14)}?,18,100.00,,,18.00,118.00
10-Nov-2026,Nandi,15,NSS-772,10-Nov-2026,${SOFT},18,abc,,,18.00,118.00
11-Nov-2026,Nandi,16,NSS-773,11-Nov-2026,${SOFT},18,100.00,,,18.00,118.00
11-Nov-2026,Nandi,17,NSS-773,11-Nov-2026,${SOFT},18,100.00,,,18.00,118.00
,,,Total,,,,1650.00,,,,`;

describe('the purchase register', () => {
  const rows = parseCsv(register);
  const layout = guessLayout(rows, REGISTER_COLUMNS);
  it("finds the supplier's own number and date, not the voucher's", () => {
    expect(layout.header).toBe(3);
    expect(layout.columns).toMatchObject({
      number: 3,
      date: 4,
      gstin: 5,
      taxable: 7,
      cgst: 8,
      igst: 10,
      total: 11,
      name: 1,
    });
  });
  it('joins two rates of one invoice, keeps a repeated one, and says what it could not use', () => {
    const r = readRegister(rows, layout);
    expect(r.docs.map((d) => [d.number, d.taxable, d.cgst, d.igst, d.total])).toEqual([
      ['SS/26-27/0148', 120000, 9500, 0, 139000],
      ['NSS-773', 10000, 0, 1800, 11800],
      ['NSS-773', 10000, 0, 1800, 11800],
    ]);
    expect(r.unregistered).toBe(1);
    expect(r.problems.map((p) => p.row)).toEqual([8, 9]);
  });
  it('asks for the columns that it cannot find', () => {
    const plain = parseCsv('a,b\n1,2');
    expect(() => readRegister(plain, guessLayout(plain, REGISTER_COLUMNS))).toThrow(
      /Supplier GSTIN, Supplier invoice number/,
    );
  });
  it('takes a purchase below zero as a credit note', () => {
    const t = parseCsv(`GSTIN,Invoice No,Date,Taxable Value,IGST\n${SOFT},CN-1,01/11/2026,-100.00,-18.00`);
    expect(readRegister(t, guessLayout(t, REGISTER_COLUMNS)).docs[0]).toMatchObject({
      kind: 'credit',
      taxable: 10000,
      igst: 1800,
    });
  });
});

describe('GSTR-2B', () => {
  const inv = (inum: string, more: object = {}) => ({
    inum,
    typ: 'R',
    dt: '05-11-2026',
    val: 1180,
    pos: '27',
    rev: 'N',
    itcavl: 'Y',
    rsn: '',
    txval: 1000,
    cgst: 90,
    sgst: 90,
    igst: 0,
    cess: 0,
    ...more,
  });
  const file = (docdata: object) =>
    JSON.stringify({
      chksum: 'x',
      data: {
        gstin: gstin('27AAGCD5678K1Z'),
        rtnprd: '112026',
        version: '1.0',
        gendt: '14-12-2026',
        docdata,
      },
    });
  it('reads invoices, notes and amendments from the JSON file', () => {
    const r = readGstr2bJson(
      file({
        b2b: [
          {
            ctin: PAPER,
            trdnm: 'SAHYADRI',
            supfildt: '11-12-2026',
            supprd: '112026',
            inv: [
              inv('A1'),
              inv('A2', { itcavl: 'N', rsn: 'P', rev: 'Y' }),
              inv('A3', {
                txval: undefined,
                cgst: undefined,
                sgst: undefined,
                items: [
                  { rt: 5, txval: 100.1, cgst: 2.5, sgst: 2.5 },
                  { rt: 18, txval: 200.2, cgst: 18.02, sgst: 18.02 },
                ],
              }),
            ],
          },
        ],
        b2ba: [{ ctin: PAPER, trdnm: 'SAHYADRI', inv: [inv('A1', { txval: 900, oinum: 'A1' })] }],
        cdnr: [
          {
            ctin: SOFT,
            trdnm: 'NANDI',
            nt: [
              { ntnum: 'C1', typ: 'C', dt: '06-11-2026', val: 118, txval: 100, igst: 18 },
              { ntnum: 'D1', typ: 'D', dt: '06-11-2026', val: 118, txval: 100, igst: 18 },
            ],
          },
        ],
        impg: [{ boenum: 1 }, { boenum: 2 }],
      }),
    );
    expect(r).toMatchObject({
      period: '2026-11',
      gstin: gstin('27AAGCD5678K1Z'),
      leftOut: [{ what: 'for imported goods', count: 2 }],
    });
    expect(r.docs.map((d) => [d.number, d.kind, d.taxable, d.cgst + d.igst])).toEqual([
      ['A1', 'invoice', 90000, 9000],
      ['A2', 'invoice', 100000, 9000],
      ['A3', 'invoice', 30030, 2052],
      ['C1', 'credit', 10000, 1800],
      ['D1', 'debit', 10000, 1800],
    ]);
    expect(r.docs[0]).toMatchObject({ amended: true });
    expect(r.docs[1]).toMatchObject({
      itc: false,
      reverse: true,
      filed: '2026-12-11',
      reason: expect.stringContaining('place of supply'),
    });
  });
  it('refuses other files with a reason', () => {
    expect(() => readGstr2bJson('{')).toThrow(FileProblem);
    expect(() => readGstr2bJson('{"data":{"itcsumm":{}}}')).toThrow(/only the summary/);
    expect(() => readGstr2bJson('[1]')).toThrow(/not a GSTR-2B/);
    expect(() => readGstr2bSheets([{ name: 'Sheet1', rows: [['a']] }])).toThrow(/no sheet called B2B/);
  });
  it('reads the Excel file with its headings in two rows', () => {
    const top = [['Goods and Services Tax  - GSTR-2B'], [], []];
    const r = readGstr2bSheets([
      {
        name: 'Read me',
        rows: [
          ['Financial Year', '', '2026-27'],
          ['Tax Period', '', 'November'],
          ['GSTIN', '', gstin('27AAGCD5678K1Z')],
        ],
      },
      {
        name: 'B2B',
        rows: [
          ...top,
          [
            'GSTIN of supplier',
            'Trade/Legal name',
            'Invoice Details',
            '',
            '',
            '',
            'Place of supply',
            'Supply Attract Reverse Charge',
            'Rate(%)',
            'Taxable Value (₹)',
            'Tax Amount',
            '',
            '',
            '',
            'GSTR-1/IFF/GSTR-5 Period',
            'GSTR-1/IFF/GSTR-5 Filing Date',
            'ITC Availability',
            'Reason',
          ],
          [
            '',
            '',
            'Invoice number',
            'Invoice type',
            'Invoice Date',
            'Invoice Value(₹)',
            '',
            '',
            '',
            '',
            'Integrated Tax(₹)',
            'Central Tax(₹)',
            'State/UT Tax(₹)',
            'Cess(₹)',
            '',
            '',
            '',
            '',
          ],
          [
            PAPER,
            'SAHYADRI',
            'A1',
            'Regular',
            '05/11/2026',
            '1180',
            'Maharashtra',
            'No',
            '18',
            '1000',
            '0',
            '90',
            '90',
            '0',
            "Nov'26",
            '11/12/2026',
            'Yes',
            '-',
          ],
          [
            PAPER,
            'SAHYADRI',
            'A1',
            'Regular',
            '05/11/2026',
            '1180',
            'Maharashtra',
            'No',
            '5',
            '100',
            '0',
            '2.5',
            '2.5',
            '0',
            "Nov'26",
            '11/12/2026',
            'Yes',
            '-',
          ],
        ],
      },
      {
        name: 'B2BA',
        rows: [
          ...top,
          [
            'Original Details',
            '',
            'GSTIN of supplier',
            'Trade/Legal name',
            'Invoice Details',
            '',
            '',
            '',
            'Taxable Value (₹)',
            'Tax Amount',
            '',
            '',
            '',
          ],
          [
            'Invoice number',
            'Invoice Date',
            '',
            '',
            'Invoice number',
            'Invoice type',
            'Invoice Date',
            'Invoice Value(₹)',
            '',
            'Integrated Tax(₹)',
            'Central Tax(₹)',
            'State/UT Tax(₹)',
            'Cess(₹)',
          ],
          [
            'OLD',
            '01/10/2026',
            SOFT,
            'NANDI',
            'NEW',
            'Regular',
            '02/10/2026',
            '118',
            '100',
            '18',
            '0',
            '0',
            '0',
          ],
        ],
      },
    ]);
    expect(r).toMatchObject({ period: '2026-11', gstin: gstin('27AAGCD5678K1Z') });
    expect(r.docs).toMatchObject([
      {
        number: 'A1',
        date: '2026-11-05',
        taxable: 110000,
        cgst: 9250,
        total: 118000,
        itc: true,
        reason: null,
        reverse: false,
        filed: '2026-12-11',
      },
      { number: 'NEW', date: '2026-10-02', taxable: 10000, igst: 1800, amended: true },
    ]);
  });
});

describe('comparing the books with GSTR-2B', () => {
  const run = (books: GstDoc[], portal: GstDoc[], c: object = {}) =>
    reconcileGst(books, portal, { ...NONE, ...c });
  const brief = (list: ReturnType<typeof run>) =>
    list.map((p) => [p.status, p.books?.number ?? null, p.portal?.number ?? null, p.differences.join()]);
  it('pairs the same number however it is written, within the tolerance', () => {
    expect(brief(run([doc()], [doc({ number: 'ss-26-27-0148', taxable: 100050 })]))).toEqual([
      ['match', 'SS/26-27/0148', 'ss-26-27-0148', ''],
    ]);
    expect(brief(run([doc()], [doc({ taxable: 100101, date: '2026-11-06' })]))).toEqual([
      ['different', 'SS/26-27/0148', 'SS/26-27/0148', 'date,taxable'],
    ]);
  });
  it('never pairs another supplier, or a note with an invoice', () => {
    expect(
      run([doc()], [doc({ gstin: SOFT, number: 'X' }), doc({ kind: 'credit' })]).map((p) => p.status),
    ).toEqual(['books', 'portal', 'portal']);
  });
  it('only suggests a pair when the number or the GSTIN is different', () => {
    expect(brief(run([doc({ number: '148' })], [doc()]))).toEqual([
      ['possible', '148', 'SS/26-27/0148', 'number'],
    ]);
    expect(brief(run([doc()], [doc({ gstin: PAPER_KA })]))).toEqual([
      ['possible', 'SS/26-27/0148', 'SS/26-27/0148', 'gstin'],
    ]);
    // Neither the amounts nor the number are alike.
    expect(
      run([doc({ number: '9' })], [doc({ taxable: 5000, cgst: 450, sgst: 450 })]).map((p) => p.status),
    ).toEqual(['books', 'portal']);
  });
  it('follows what a person confirmed or took apart', () => {
    const [b, p] = [doc({ number: '148' }), doc()];
    const [pair] = run([b], [p]);
    const keys: [string, string] = [pair!.key, pair!.portalKey!];
    expect(brief(run([b], [p], { confirmed: [keys] }))).toEqual([
      ['different', '148', 'SS/26-27/0148', 'number'],
    ]);
    expect(run([b], [p], { rejected: [keys] }).map((x) => x.status)).toEqual(['books', 'portal']);
    // A decision about a document that is no longer in the files changes nothing.
    expect(run([doc()], [p], { confirmed: [keys], rejected: [['x', 'y']] }).map((x) => x.status)).toEqual([
      'match',
    ]);
  });
  it('gives the pair to the right one of two entries and marks both as repeated', () => {
    const r = run([doc({ taxable: 5000 }), doc()], [doc()]);
    expect(r.map((x) => [x.status, x.repeated, x.books!.taxable])).toEqual([
      ['books', true, 5000],
      ['match', true, 100000],
    ]);
    expect(new Set(r.map((x) => x.key)).size).toBe(2);
  });
  it('uses every document once, and the totals add up to both files', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 60; round++) {
      const some = () =>
        Array.from({ length: random(12) }, () => {
          const tax = random(4) * 500;
          return doc({
            number: String(random(6)),
            gstin: [PAPER, SOFT, PAPER_KA][random(3)]!,
            kind: random(5) ? 'invoice' : 'credit',
            taxable: random(3) * 10000,
            cgst: tax,
            sgst: tax,
            date: `2026-11-0${1 + random(3)}`,
          });
        });
      const [books, portal] = [some(), some()];
      const r = run(books, portal);
      expect(r.flatMap((x) => (x.books ? [x.books] : [])).sort()).toHaveLength(books.length);
      expect(new Set(r.flatMap((x) => (x.portal ? [x.portal] : []))).size).toBe(portal.length);
      expect(r.filter((x) => x.portal)).toHaveLength(portal.length);
      expect(new Set(r.map((x) => `${x.books ? 'b' : 'p'}${x.key}`)).size).toBe(r.length);
      const sum = (l: GstDoc[]) =>
        l.reduce((n, d) => n + (d.kind === 'credit' ? -1 : 1) * (d.cgst + d.sgst), 0);
      const totals = Object.values(gstTotals(r));
      expect(totals.reduce((n, t) => n + t.books, 0)).toBe(sum(books));
      expect(totals.reduce((n, t) => n + t.portal, 0)).toBe(sum(portal));
      expect(gstSuppliers(r).reduce((n, s) => n + s.books - s.portal, 0)).toBe(sum(books) - sum(portal));
    }
  });
  it('writes a CSV in which a credit note is negative and no text is a formula', () => {
    const r = run([doc({ kind: 'credit', name: '=cmd()' })], []);
    const csv = gstCsv(r, { [r[0]!.key]: { action: 'ask_supplier', text: '+1' } });
    expect(csv).toContain("Only in the books,'=cmd()");
    expect(csv).toContain('-1000.00');
    expect(csv).toContain("Ask the supplier,'+1");
  });
});
