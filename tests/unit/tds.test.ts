import { describe, expect, it } from 'vitest';
import {
  checkTds,
  isPerson,
  readPan,
  readTds,
  suggestTds,
  taxYearName,
  taxYearOf,
  TDS_COLUMNS,
  TDS_RULES,
  tdsDue,
  tdsGroup,
  tdsMonths,
  tdsMonthsCsv,
  tdsPayeesCsv,
  tdsPaymentsCsv,
  tdsTotals,
  type TdsChoice,
  type TdsKind,
  type TdsPayment,
  type TdsRules,
} from '../../packages/accounting/src/tds.ts';
import { gstinCheckDigit } from '../../packages/accounting/src/gst.ts';
import { guessLayout, parseCsv } from '../../packages/accounting/src/sheet.ts';

const COMPANY = 'AABCS1429B';
const PERSON = 'ABCPG4567H';
/** An amount in rupees on a day of the tax year 2026-27. */
const pay = (date: string, rupees: number, tds = 0, more: Partial<TdsPayment> = {}): TdsPayment => ({
  date,
  name: 'Payee',
  pan: COMPANY,
  nature: 'Expense',
  number: '',
  amount: Math.round(rupees * 100),
  tds: Math.round(tds * 100),
  ...more,
});
const check = (
  kind: TdsKind | 'none',
  payments: TdsPayment[],
  rate: string | null = null,
  rules: TdsRules = TDS_RULES,
) =>
  checkTds({
    rules,
    payments,
    choices: Object.fromEntries(payments.map((p): [string, TdsChoice] => [tdsGroup(p), { kind, rate }])),
  });
/** Rupees: the amount that tax is due on, and the tax, for each payment. */
const lines = (kind: TdsKind, payments: TdsPayment[], rate: string | null = null) =>
  check(kind, payments, rate)[0]!.lines.map((l) => [l.base / 100, l.expected / 100]);

describe('limits', () => {
  it('contract work: 30,000 for one bill, or 1,00,000 in the year, and then on everything', () => {
    // Exactly at a limit is not above it.
    expect(lines('contract', [pay('2026-04-10', 30_000)])).toEqual([[0, 0]]);
    expect(lines('contract', [pay('2026-04-10', 30_001)])).toEqual([[30_001, 600]]);
    expect(
      lines('contract', [
        pay('2026-04-10', 25_000),
        pay('2026-06-10', 40_000),
        pay('2026-08-10', 35_000),
        pay('2026-09-10', 1),
      ]),
    ).toEqual([
      [0, 0],
      [40_000, 800],
      [35_000, 700], // together exactly 1,00,000, so only because of its own size
      [25_001, 500], // now also on the first bill
    ]);
    // An individual: 1%.
    expect(lines('contract', [pay('2026-04-10', 50_000, 0, { pan: PERSON })])).toEqual([[50_000, 500]]);
  });
  it('professional fees: 50,000 in the year', () => {
    expect(
      lines('professional', [pay('2026-05-01', 50_000), pay('2026-06-01', 10_000), pay('2026-07-01', 5_000)]),
    ).toEqual([
      [0, 0],
      [60_000, 6_000],
      [5_000, 500],
    ]);
  });
  it('rent: 50,000 in one month, and each month alone', () => {
    expect(
      lines('rent_land', [
        pay('2026-05-01', 50_000),
        pay('2026-06-01', 30_000),
        pay('2026-06-20', 30_000),
        pay('2026-07-01', 50_000),
      ]),
    ).toEqual([
      [0, 0],
      [0, 0],
      [60_000, 6_000],
      [0, 0],
    ]);
  });
  it('goods: only what is above 50 lakh', () => {
    expect(
      lines('goods', [
        pay('2026-05-01', 49_00_000),
        pay('2026-06-01', 3_00_000),
        pay('2026-07-01', 1_00_000),
      ]),
    ).toEqual([
      [0, 0],
      [2_00_000, 200],
      [1_00_000, 100],
    ]);
  });
  it('fees to a director: from the first rupee', () => {
    expect(lines('director', [pay('2026-05-01', 1_000)])).toEqual([[1_000, 100]]);
  });
  it('a bill that is taken back lowers what is due', () => {
    expect(lines('professional', [pay('2026-05-01', 80_000), pay('2026-05-09', -20_000)])).toEqual([
      [80_000, 8_000],
      [-20_000, -2_000],
    ]);
  });
  it('counts all ledgers of one payee together once their kind is the same', () => {
    const [row, ...rest] = check('professional', [
      pay('2026-05-01', 30_000, 0, { nature: 'Audit' }),
      pay('2026-06-01', 30_000, 0, { nature: 'Legal' }),
    ]);
    expect(rest).toEqual([]);
    expect([row!.base, row!.expected, row!.groups.length]).toEqual([60_000_00, 6_000_00, 2]);
  });
});

describe('rates', () => {
  it('without a PAN: 20%, or 5% for goods', () => {
    expect(lines('contract', [pay('2026-05-01', 40_000, 0, { pan: '' })])).toEqual([[40_000, 8_000]]);
    expect(lines('goods', [pay('2026-05-01', 51_00_000, 0, { pan: '' })])).toEqual([[1_00_000, 5_000]]);
    const dear = { ...TDS_RULES, professional: { ...TDS_RULES.professional, other: '30' } };
    expect(check('professional', [pay('2026-05-01', 60_000, 0, { pan: '' })], null, dear)[0]!.rate).toBe(
      '30',
    );
  });
  it('a certificate or a changed rule goes first', () => {
    expect(lines('professional', [pay('2026-05-01', 60_000)], '4.5')).toEqual([[60_000, 2_700]]);
    const own = { ...TDS_RULES, professional: { ...TDS_RULES.professional, other: '8', year: 70_000_00 } };
    expect(check('professional', [pay('2026-05-01', 60_000)], null, own)[0]!.status).toBe('below');
  });
  it('gives the code for a person and for others', () => {
    expect(check('contract', [pay('2026-05-01', 1)])[0]!.code).toBe('1024');
    expect(check('contract', [pay('2026-05-01', 1, 0, { pan: PERSON })])[0]!.code).toBe('1023');
  });
});

describe('the result', () => {
  const status = (kind: TdsKind | 'none', ...p: TdsPayment[]) => check(kind, p)[0]!.status;
  it('compares with what was deducted, and allows a rupee of rounding for each payment', () => {
    expect(status('professional', pay('2026-05-01', 60_000, 6_000))).toBe('ok');
    expect(status('professional', pay('2026-05-01', 60_000, 5_999))).toBe('ok');
    expect(status('professional', pay('2026-05-01', 60_000, 5_990))).toBe('short');
    expect(status('professional', pay('2026-05-01', 60_000, 6_100))).toBe('excess');
    expect(status('professional', pay('2026-05-01', 10_000))).toBe('below');
    expect(status('professional', pay('2026-05-01', 10_000, 1_000))).toBe('excess');
    expect(status('none', pay('2026-05-01', 10_000))).toBe('none');
    expect(status('none', pay('2026-05-01', 10_000, 5))).toBe('excess');
  });
  it('leaves the kind to a person, and suggests one', () => {
    const [row] = checkTds({
      rules: TDS_RULES,
      choices: {},
      payments: [pay('2026-05-01', 60_000, 0, { nature: 'Audit fees' })],
    });
    expect(row).toMatchObject({ status: 'choose', kind: null, suggestion: 'professional', expected: 0 });
    const of = (nature: string, name = '') => suggestTds({ nature, name });
    expect(
      [
        'Office Rent',
        'Machinery hire',
        'Freight Inward',
        'Brokerage',
        'Legal Charges',
        'Interest on loan',
        'Printing & Stationery',
        'Purchases',
        'Snacks',
      ].map((x) => of(x)),
    ).toEqual([
      'rent_land',
      'rent_machine',
      'contract',
      'commission',
      'professional',
      'interest',
      'contract',
      'goods',
      null,
    ]);
    expect(of('Expenses', 'Rao Legal Associates')).toBe('professional');
  });
  it('estimates interest for late deduction and late payment', () => {
    const one = (more: Partial<TdsPayment>) =>
      check('professional', [pay('2026-05-20', 60_000, 6_000, more)])[0]!;
    expect(one({}).interest).toBe(0);
    expect(one({ deposited: '2026-06-07' }).interest).toBe(0);
    // One day late: May and June count, 1.5% each.
    expect(one({ deposited: '2026-06-08' }).interest).toBe(180_00);
    // Deducted in July: 1% for May, June and July.
    expect(one({ deducted: '2026-07-01', deposited: '2026-08-07' }).interest).toBe(180_00);
    expect(one({ deducted: '2026-07-01', deposited: '2026-08-07' }).late).toBe(true);
    // The limit is passed in June: nothing was late before.
    const two = check('professional', [pay('2026-05-01', 40_000), pay('2026-06-01', 20_000, 6_000)])[0]!;
    expect([two.expected, two.interest]).toEqual([6_000_00, 0]);
  });
  it('knows until when tax has to be paid', () => {
    expect(['2026-04-30', '2026-12-31', '2027-03-01', '2027-01-15'].map(tdsDue)).toEqual([
      '2026-05-07',
      '2027-01-07',
      '2027-04-30',
      '2027-02-07',
    ]);
    expect([taxYearOf('2026-04-01'), taxYearOf('2027-03-31'), taxYearName(2026), taxYearName(2099)]).toEqual([
      2026,
      2026,
      '2026-27',
      '2099-00',
    ]);
  });
  it('adds up months, totals and files', () => {
    const p = [
      pay('2026-05-20', 60_000, 6_000, { deposited: '2026-06-09' }),
      pay('2026-06-20', 10_000, 500, { name: '=Other', pan: PERSON, nature: 'Legal' }),
    ];
    expect(tdsMonths(p)).toEqual([
      { month: '2026-05', deducted: 600000, due: '2026-06-07', deposited: 600000, late: 600000 },
      { month: '2026-06', deducted: 50000, due: '2026-07-07', deposited: 0, late: 0 },
    ]);
    const rows = check('professional', p);
    expect(tdsTotals(rows)).toEqual({
      expected: 600000,
      deducted: 650000,
      missing: 0,
      interest: 18000,
      open: 1,
    });
    expect(parseCsv(tdsPayeesCsv(rows, {})).map((r) => r[0])).toEqual([
      'Result',
      'Too much deducted',
      'As expected',
    ]);
    expect(tdsPayeesCsv(rows, {})).toContain("'=Other");
    expect(parseCsv(tdsPaymentsCsv(rows))[1]!.slice(-4)).toEqual([
      '6000.00',
      '2026-05-20',
      '2026-06-07',
      '2026-06-09',
    ]);
    expect(parseCsv(tdsMonthsCsv(p))[2]).toEqual([
      '2026-06',
      '500.00',
      '2026-07-07',
      '0.00',
      '0.00',
      '500.00',
    ]);
  });
});

describe('reading a register', () => {
  it('takes PAN from a PAN or a GSTIN, and knows a person from a company', () => {
    const gstin = '27AABCS1429B1Z' + gstinCheckDigit('27AABCS1429B1Z');
    expect([
      readPan('aabcs 1429 b'),
      readPan(gstin),
      readPan('27AABCS1429B1Z?'),
      readPan('PANNOTAVBL'),
      readPan(''),
    ]).toEqual([COMPANY, COMPANY, '', '', '']);
    expect([isPerson(PERSON), isPerson('ABCHG4567H'), isPerson(COMPANY), isPerson('')]).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
  it('reads rows, fills in a PAN that stands elsewhere, and names what is unclear', () => {
    const rows = parseCsv(
      [
        'Demo Traders,,,,,,,',
        'Date,Party Name,PAN,Ledger,Bill No,Taxable Amount,TDS Amount,Challan Date',
        '05/05/2026,Rao & Co,AABCS1429B,Audit Fees,7,"60,000",6000,07/06/2026',
        '06/05/2026,Rao & Co,,Audit Fees,8,100,-10,',
        '07/05/2026,Mehta,XX1,Rent,9,100,,',
        '31/02/2026,Kaveri,,Rent,10,100,,',
        '08/05/2026,Konkan,,Rent,11,abc,,',
        ',Total,,,,60200,6010,',
      ].join('\n'),
    );
    const r = readTds(rows, guessLayout(rows, TDS_COLUMNS));
    expect(r.payments.map((p) => [p.name, p.pan, p.nature, p.amount, p.tds, p.deposited])).toEqual([
      ['Rao & Co', COMPANY, 'Audit Fees', 6000000, 600000, '2026-06-07'],
      ['Rao & Co', COMPANY, 'Audit Fees', 10000, 1000, null],
      ['Mehta', '', 'Rent', 10000, 0, null],
    ]);
    expect(r.problems.map((p) => p.row)).toEqual([5, 6, 7]);
    const bare = parseCsv('Name,Ledger\nX,Y\n');
    expect(() => readTds(bare, guessLayout(bare, TDS_COLUMNS))).toThrow(
      'Choose the column for: Date of bill or payment, Amount without GST.',
    );
  });
});
