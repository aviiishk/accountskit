import { createRequire } from 'node:module';

/**
 * A synthetic list of payments of the tax year 2026-27. Every name, PAN and amount is invented. What should be deducted
 * was worked out by hand for each payee and is written beside it.
 */
const X = createRequire(import.meta.url)('../../statement-to-tally/lib/xlsx.full.min.js') as {
  utils: {
    book_new(): object;
    aoa_to_sheet(rows: unknown[][]): object;
    book_append_sheet(book: object, sheet: object, name: string): void;
  };
  write(book: object, o: object): Buffer;
};
export interface TdsCase {
  name: string;
  pan: string;
  ledger: string;
  /** Day, amount, deducted, paid to the government on. Rupees. */
  bills: [string, number, number, string?][];
  kind: string;
  expected: number;
  result: string;
}
export const TDS_CASES: TdsCase[] = [
  {
    name: 'Rao Audit LLP',
    pan: 'AAFFR1234C',
    ledger: 'Audit Fees',
    bills: [
      ['30/04/2026', 40_000, 0],
      ['15/07/2026', 30_000, 7_000, '07/08/2026'],
    ],
    kind: 'Professional fees',
    expected: 7_000, // 10% of 70,000, because the second bill passes 50,000
    result: 'As expected',
  },
  {
    name: 'Kaveri Transport',
    pan: 'ABCPK2345D',
    ledger: 'Freight Inward',
    bills: [
      ['05/05/2026', 28_000, 0],
      ['05/06/2026', 35_000, 350],
      ['05/08/2026', 40_000, 400],
    ],
    kind: 'Contract work',
    expected: 1_030, // 1% of 35,000; then together 1,03,000, so also 1% of 68,000
    result: 'Too little deducted',
  },
  {
    name: 'Konkan Builders Pvt Ltd',
    pan: 'AAECK7788P',
    ledger: 'Office Rent',
    bills: [
      ['01/04/2026', 60_000, 6_000, '07/05/2026'],
      ['01/05/2026', 60_000, 6_000, '10/06/2026'], // three days late: 1.5% for May and for June, 180
    ],
    kind: 'Rent of land or building',
    expected: 12_000,
    result: 'As expected',
  },
  {
    name: 'Nandi Brokers',
    pan: '',
    ledger: 'Brokerage',
    bills: [['11/06/2026', 25_000, 500]],
    kind: 'Commission or brokerage',
    expected: 5_000, // no PAN: 20%
    result: 'Too little deducted',
  },
  {
    name: 'Godavari Hardware Mart Ltd',
    pan: 'AABCG4567H',
    ledger: 'Purchases',
    bills: [['20/06/2026', 52_00_000, 200]],
    kind: 'Purchase of goods',
    expected: 200, // 0.1% of what is above 50 lakh
    result: 'As expected',
  },
  {
    name: 'Sahyadri Stationers Pvt Ltd',
    pan: 'AABCS1429B',
    ledger: 'Printing and Stationery',
    bills: [['02/07/2026', 12_000, 0]],
    kind: 'Contract work',
    expected: 0,
    result: 'Below the limit',
  },
  {
    name: 'Mehta Consultants',
    pan: 'ABCPM5678E',
    ledger: 'Consulting',
    bills: [['09/09/2026', 60_000, 6_500]],
    kind: 'Professional fees',
    expected: 6_000,
    result: 'Too much deducted',
  },
  {
    name: 'Asha Tiffin',
    pan: '',
    ledger: 'Staff Welfare',
    bills: [['10/09/2026', 8_000, 0]],
    kind: 'none',
    expected: 0,
    result: 'No TDS',
  },
];
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0) * 100;
const taken = (c: TdsCase) => sum(c.bills.map((b) => b[2])) / 100;
/** Paise. */
export const TDS_TOTALS = {
  expected: sum(TDS_CASES.map((c) => c.expected)),
  deducted: sum(TDS_CASES.map(taken)),
  missing: sum(TDS_CASES.map((c) => (c.result === 'Too little deducted' ? c.expected - taken(c) : 0))),
  interest: 180_00,
};
export function paymentsFile() {
  const book = X.utils.book_new();
  let bill = 0;
  const rows = TDS_CASES.flatMap((c) =>
    c.bills.map(([date, amount, tds, paid]) => [
      date,
      c.name,
      c.pan,
      c.ledger,
      ++bill,
      amount,
      tds || '',
      paid ?? '',
    ]),
  );
  X.utils.book_append_sheet(
    book,
    X.utils.aoa_to_sheet([
      ['Demo Traders Pvt Ltd'],
      ['Payments to suppliers'],
      [],
      [
        'Date',
        'Party Name',
        'PAN',
        'Expense Ledger',
        'Bill No',
        'Taxable Amount',
        'TDS Amount',
        'Challan Date',
      ],
      ...rows,
      ['20/03/2026', 'Last Year Ltd', 'AABCL1111A', 'Audit Fees', 99, 90_000, 9_000, ''],
      ['', 'Undated Services', '', 'Repairs', 100, 500, '', ''],
      ['', 'Total', '', '', '', sum(rows.map((r) => Number(r[5]))) / 100, '', ''],
    ]),
    'Payments',
  );
  return {
    name: 'Payments 2026-27.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(X.write(book, { type: 'buffer', bookType: 'xlsx' })),
  };
}
