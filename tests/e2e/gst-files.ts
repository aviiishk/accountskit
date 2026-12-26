import { createRequire } from 'node:module';
import { gstinCheckDigit } from '@accountskit/accounting';

/**
 * A synthetic month: a GSTR-2B file, as JSON and as Excel, and the purchase register of the same company. Every name,
 * number and amount is invented. Each document says what a correct comparison must find, and the totals are added up here.
 */
const X = createRequire(import.meta.url)('../../statement-to-tally/lib/xlsx.full.min.js') as {
  utils: {
    book_new(): object;
    aoa_to_sheet(rows: unknown[][], o?: object): object;
    book_append_sheet(book: object, sheet: object, name: string): void;
  };
  write(book: object, o: object): Buffer;
};
const gstin = (v: string) => v + gstinCheckDigit(v);
export const OWN_GSTIN = gstin('27AAGCD5678K1Z');
const SUPPLIERS = [
  ['Sahyadri Stationers Pvt Ltd', gstin('27AABCS1429B1Z')],
  ['Nandi Software Services LLP', gstin('29AAFCN9012M1Z')],
  ['Godavari Hardware Mart', gstin('27ABCPG4567H1Z')],
  ['Konkan Logistics', gstin('27AAECK7788P1Z')],
] as const;

export type Found = 'match' | 'different' | 'possible' | 'books' | 'portal';
export interface GstCase {
  found: Found;
  supplier: string;
  gstin: string;
  credit: boolean;
  /** Taxable paise and tax paise on each side; null where the document is missing. */
  books: { number: string; day: number; taxable: number; tax: number } | null;
  portal: { number: string; day: number; taxable: number; tax: number; itc?: 'N' } | null;
}
const cases: GstCase[] = [];
function add(
  found: Found,
  s: number,
  n: number,
  taxable: number,
  change: Partial<GstCase> = {},
  credit = false,
) {
  const [supplier, id] = SUPPLIERS[s]!;
  const one = {
    number: `${supplier.slice(0, 2).toUpperCase()}/26-27/${n}`,
    day: 1 + (n % 28),
    taxable,
    // CGST and SGST are one amount twice, so their sum is even.
    tax: id.startsWith('27') ? 2 * Math.round(taxable * 0.09) : Math.round(taxable * 0.18),
  };
  cases.push({
    found,
    supplier,
    gstin: id,
    credit,
    books: found === 'portal' ? null : one,
    portal: found === 'books' ? null : one,
    ...change,
  });
  return one;
}
for (let n = 100; n < 130; n++) add('match', n % 4, n, 100_000 + n * 3750);
{
  // The same number written in another way, and half a rupee of rounding: still a match.
  const o = add('match', 0, 131, 250_000);
  cases.at(-1)!.books = { ...o, number: 'sa 26 27 131', taxable: 250_050 };
  const p = add('different', 1, 132, 480_000);
  cases.at(-1)!.books = { ...p, taxable: 430_000, tax: 77_400 };
  const q = add('different', 2, 133, 90_000);
  cases.at(-1)!.books = { ...q, day: q.day + 1 };
  const r = add('possible', 3, 134, 615_000);
  cases.at(-1)!.books = { ...r, number: '134' };
  add('books', 0, 135, 77_000);
  add('books', 2, 136, 12_300);
  add('portal', 1, 137, 330_000);
  const s = add('portal', 3, 138, 45_000);
  cases.at(-1)!.portal = { ...s, itc: 'N' };
  add('match', 0, 139, 20_000, {}, true);
}
export const GST_CASES: readonly GstCase[] = cases;
export const counted = (f: Found) => cases.filter((c) => c.found === f).length;
export const taxIn = (side: 'books' | 'portal') =>
  cases.reduce((n, c) => n + (c.credit ? -1 : 1) * (c[side]?.tax ?? 0), 0);

const two = (n: number) => String(n).padStart(2, '0');
const rupees = (n: number) => n / 100;
const split = (c: GstCase, tax: number) =>
  c.gstin.startsWith('27')
    ? { igst: 0, cgst: rupees(tax) / 2, sgst: rupees(tax) / 2 }
    : { igst: rupees(tax), cgst: 0, sgst: 0 };
const file = (name: string, mimeType: string, content: string | Buffer) => ({
  name,
  mimeType,
  buffer: Buffer.from(content),
});
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const book = (sheets: [string, unknown[][]][]) => {
  const b = X.utils.book_new();
  for (const [name, rows] of sheets)
    X.utils.book_append_sheet(b, X.utils.aoa_to_sheet(rows, { cellDates: false }), name);
  return X.write(b, { type: 'buffer', bookType: 'xlsx' });
};

export function gstr2bJson() {
  const of = (credit: boolean) =>
    SUPPLIERS.map(([trdnm, ctin]) => ({
      ctin,
      trdnm,
      supfildt: '11-12-2026',
      supprd: '112026',
      [credit ? 'nt' : 'inv']: cases
        .filter((c) => c.portal && c.credit === credit && c.gstin === ctin)
        .map((c) => {
          const p = c.portal!;
          const amounts = { txval: rupees(p.taxable), ...split(c, p.tax), cess: 0 };
          const common = {
            dt: `${two(p.day)}-11-2026`,
            val: rupees(p.taxable + p.tax),
            pos: '27',
            rev: 'N',
            itcavl: p.itc ?? 'Y',
            rsn: p.itc ? 'P' : '',
            ...amounts,
          };
          return credit
            ? { ntnum: p.number, typ: 'C', suptyp: 'R', ...common }
            : { inum: p.number, typ: 'R', ...common };
        }),
    })).filter((s) => (s[credit ? 'nt' : 'inv'] as unknown[]).length);
  const data = {
    gstin: OWN_GSTIN,
    rtnprd: '112026',
    version: '1.0',
    gendt: '14-12-2026',
    docdata: { b2b: of(false), cdnr: of(true), impg: [{ boenum: 7 }] },
  };
  return file('GSTR2B_Nov.json', 'application/json', JSON.stringify({ chksum: 'synthetic', data }));
}
export function gstr2bExcel() {
  const title = [['Goods and Services Tax - GSTR-2B (synthetic)'], [], []];
  const rows = (credit: boolean) =>
    cases
      .filter((c) => c.portal && c.credit === credit)
      .map((c) => {
        const p = c.portal!;
        const t = split(c, p.tax);
        return [
          c.gstin,
          c.supplier,
          p.number,
          credit ? 'Credit Note' : 'Regular',
          ...(credit ? ['Regular'] : []),
          `${two(p.day)}/11/2026`,
          rupees(p.taxable + p.tax),
          'Maharashtra',
          'No',
          rupees(p.taxable),
          t.igst,
          t.cgst,
          t.sgst,
          0,
          "Nov'26",
          '11/12/2026',
          p.itc ? 'No' : 'Yes',
          p.itc ? 'Late' : '',
        ];
      });
  const heads = (credit: boolean) => {
    const what = credit ? 'Note' : 'Invoice';
    const own = credit
      ? ['Note number', 'Note type', 'Note Supply type', 'Note date', 'Note Value (₹)']
      : ['Invoice number', 'Invoice type', 'Invoice Date', 'Invoice Value(₹)'];
    const blank = Array<string>(own.length - 1).fill('');
    return [
      [
        'GSTIN of supplier',
        'Trade/Legal name',
        `${what} Details`,
        ...blank,
        'Place of supply',
        'Supply Attract Reverse Charge',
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
        ...own,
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
    ];
  };
  return file(
    'GSTR2B_Nov.xlsx',
    XLSX,
    book([
      [
        'Read me',
        [
          ['Financial Year', '', '2026-27'],
          ['Tax Period', '', 'November'],
          ['GSTIN', '', OWN_GSTIN],
        ],
      ],
      ['B2B', [...title, ...heads(false), ...rows(false)]],
      ['B2B-CDNR', [...title, ...heads(true), ...rows(true)]],
    ]),
  );
}
/** As Tally exports it: titles, two pairs of number and date, dates as real Excel days, returns below zero, a total. */
export function registerExcel(own = 'Supplier Invoice No.') {
  const serial = (day: number) => ({
    t: 'n',
    v: Math.round(Date.UTC(2026, 10, day) / 86_400_000) + 25_569,
    z: 'd-mmm-yy',
  });
  const rows = cases
    .filter((c) => c.books)
    .map((c, i) => {
      const b = c.books!;
      const sign = c.credit ? -1 : 1;
      const t = split(c, b.tax);
      return [
        serial(Math.min(30, b.day + 1)),
        c.supplier,
        c.credit ? 'Debit Note' : 'Purchase',
        i + 1,
        b.number,
        serial(b.day),
        c.gstin,
        sign * rupees(b.taxable + b.tax),
        sign * rupees(b.taxable),
        sign * t.cgst,
        sign * t.sgst,
        sign * t.igst,
      ];
    });
  return file(
    'Purchase register.xlsx',
    XLSX,
    book([
      [
        'Purchase Register',
        [
          ['Demo Traders Pvt Ltd'],
          ['Purchase Register'],
          ['1-Nov-26 to 30-Nov-26'],
          [],
          [
            'Date',
            'Particulars',
            'Voucher Type',
            'Voucher No.',
            own,
            'Supplier Invoice Date',
            'GSTIN/UIN',
            'Gross Total',
            'Taxable Value',
            'Input CGST',
            'Input SGST',
            'Input IGST',
          ],
          ...rows,
          [serial(30), 'Cash purchase', 'Purchase', 99, 'C-1', serial(30), '', 118, 100, 9, 9, 0],
          ['', 'Grand Total', '', '', '', '', '', 1],
        ],
      ],
    ]),
  );
}
