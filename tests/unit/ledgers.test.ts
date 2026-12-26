import { describe, expect, it } from 'vitest';
import {
  betterGroup,
  cleanName,
  findLedgerProblems,
  gstinCheckDigit,
  guessLayout,
  LEDGER_LIST_COLUMNS,
  ledgerPlanCsv,
  ledgersAfter,
  ledgersAfterCsv,
  ledgerTotals,
  parseCsv,
  planLedgers,
  readLedgers,
  sumMinor,
  tallyGroup,
  tallyMasters,
  type Ledger,
  type LedgerPlan,
} from '@accountskit/accounting';

const gstin = (first14: string) => first14 + gstinCheckDigit(first14);
const RAO = gstin('29AAFFR1234C1Z');
const KIRAN = gstin('27ABCPK2345D1Z');
const ledger = (name: string, group = 'Sundry Creditors', more: Partial<Ledger> = {}): Ledger => ({
  name,
  group,
  main: tallyGroup(group),
  gstin: '',
  pan: '',
  opening: 0,
  closing: 0,
  moved: true,
  ...more,
});
const plan = (p: Partial<LedgerPlan> & Pick<LedgerPlan, 'do'>): LedgerPlan => ({
  to: null,
  group: null,
  note: '',
  ...p,
});
const read = (csv: string) => {
  const rows = parseCsv(csv);
  return readLedgers(rows, guessLayout(rows, LEDGER_LIST_COLUMNS));
};
/** What was found, by ledger: kinds, and whether the suggestion is sure. */
const found = (...ledgers: Ledger[]) =>
  Object.fromEntries(
    findLedgerProblems(ledgers, true).map((f) => [
      f.ledger.name,
      [...f.findings.map((x) => x.kind), ...(f.sure ? ['sure'] : [])],
    ]),
  );

describe('reading a list of ledgers', () => {
  it('finds the columns, and calculates the closing balance when only the movement is given', () => {
    const list = read(
      `Demo Traders\nList of ledgers\nName of Ledger,Under,GSTIN/UIN,PAN,Opening Balance,Debit,Credit\nRao Traders,Sundry Creditors,${RAO},,500.00 Cr,200.00,1000.00\nCash,Cash-in-Hand,,,100.00 Dr,0,0\nGrand Total,,,,,200,1000\n`,
    );
    expect(list).toMatchObject({ sided: true, problems: [] });
    expect(list.ledgers).toEqual([
      ledger('Rao Traders', 'Sundry Creditors', {
        gstin: RAO,
        pan: 'AAFFR1234C',
        opening: -50000,
        closing: -130000,
      }),
      ledger('Cash', 'Cash-in-Hand', { opening: 10000, closing: 10000, moved: false }),
    ]);
  });
  it('takes debit and credit as the balance when there is no other, and leaves out rows of groups', () => {
    const list = read(
      'Particulars,Debit,Credit\nSundry Debtors,900.00,\nMehta Stores,900.00,\nSales A/c,,900.00\n',
    );
    expect(list.groups).toBe(1);
    expect(list.ledgers.map((l) => [l.name, l.closing, l.moved])).toEqual([
      ['Mehta Stores', 90000, null],
      ['Sales A/c', -90000, null],
    ]);
  });
  it('knows when amounts do not say which side they are on', () => {
    expect(read('Ledger,Group,Closing\nRao,Sundry Creditors,500\n').sided).toBe(false);
    expect(read('Ledger,Group,Closing\nRao,Sundry Creditors,(500)\n').sided).toBe(true);
    expect(read('Ledger,Group,Closing\nRao,Sundry Creditors,500.00 Cr\n').sided).toBe(true);
  });
  it('names rows that it cannot use', () => {
    const list = read(
      'Ledger,Opening,Debit,Credit,Closing\nRao,100 Dr,50,0,150 Dr\nRAO,0,0,0,0\nMehta,100 Dr,50,0,50 Cr\nKiran,x,0,0,0\n',
    );
    expect(list.problems.map((p) => [p.row, p.message.split(/[:.] ?/)[0]])).toEqual([
      [3, 'RAO is in the list twice'],
      [5, 'Kiran'],
      [4, 'Mehta'],
    ]);
    expect(() => read('Date,Amount\n1,2\n')).toThrow('Choose the column for: Ledger');
    expect(() => read('Ledger,Group\nTotal,\n')).toThrow('No ledger');
  });
  it('reads the masters that Tally exports as XML, and follows own groups', () => {
    const rows = tallyMasters(`<ENVELOPE><TALLYMESSAGE xmlns:UDF="TallyUDF">
<GROUP NAME="Mumbai Suppliers" RESERVEDNAME=""><PARENT>All Suppliers</PARENT></GROUP>
<GROUP NAME="All Suppliers"><PARENT TYPE="String">Sundry Creditors</PARENT></GROUP>
<LEDGER NAME="Rao &amp; Sons" RESERVEDNAME=""><PARENT>Mumbai Suppliers</PARENT><INCOMETAXNUMBER>AAFFR1234C</INCOMETAXNUMBER><OPENINGBALANCE>500.00</OPENINGBALANCE>
<LEDGSTREGDETAILS.LIST><GSTIN>${RAO}</GSTIN></LEDGSTREGDETAILS.LIST></LEDGER>
<LEDGER NAME="Profit &amp; Loss A/c" RESERVEDNAME="Profit &amp; Loss A/c"><PARENT>&#4; Primary</PARENT></LEDGER>
<LEDGER NAME="Cash"><PARENT>Cash-in-hand</PARENT><OPENINGBALANCE>-120.50</OPENINGBALANCE></LEDGER>
</TALLYMESSAGE></ENVELOPE>`);
    const { ledgers, sided } = readLedgers(rows, guessLayout(rows, LEDGER_LIST_COLUMNS));
    expect(sided).toBe(true);
    expect(ledgers).toEqual([
      ledger('Rao & Sons', 'Mumbai Suppliers', {
        main: 'Sundry Creditors',
        gstin: RAO,
        pan: 'AAFFR1234C',
        opening: -50000,
        closing: null,
        moved: null,
      }),
      ledger('Profit & Loss A/c', 'Primary', { main: '', closing: null, moved: null }),
      ledger('Cash', 'Cash-in-hand', { main: 'Cash-in-Hand', opening: 12050, closing: null, moved: null }),
    ]);
    expect(() => tallyMasters('<ENVELOPE/>')).toThrow('no ledgers');
  });
});

describe('the same ledger twice', () => {
  it.each([
    ['M/s. Rao Traders', 'Rao Traders'],
    ['Rao Traders Private Limited', 'RAO TRADERS PVT. LTD.'],
    ['Shri Ram & Co.', 'Shriram and Company'],
    ['A.B. Rao', 'A B Rao'],
    ['Telephone Expenses A/c', 'Telephone  Expenses'],
  ])('is sure that %s is %s', (a, b) => {
    const f = Object.values(found(ledger(a), ledger(b)));
    expect(f.filter((k) => k.includes('same') && k.includes('sure'))).toHaveLength(1);
    expect(f.filter((k) => k.includes('same'))).toHaveLength(1); // the one that stays has nothing to do
  });
  it.each([
    ['Rao Traders', 'Rao Traders Pvt Ltd'],
    ['Maruti Traders', 'Maruthi Traders'],
    ['Sharma Hardware', 'Shrama Hardware'],
    ['Ramesh Kumar', 'Kumar Ramesh'],
    ['Repair and Maintenance', 'Repairs & Maintenance'],
  ])('only suggests that %s may be %s', (a, b) => {
    const f = Object.values(found(ledger(a), ledger(b))).flat();
    expect(f).toContain('similar');
    expect(f).not.toContain('sure');
  });
  it.each([
    ['Input CGST', 'Input SGST'],
    ['HDFC Bank 1234', 'HDFC Bank 1235'],
    ['Rent 1', 'Rent 2'],
    ['Input IGST', 'Output IGST'],
    ['Import Duty', 'Export Duty'],
    ['Unit A', 'Unit B'],
    ['Rent', 'Rent Payable'],
    ['Rao Traders', 'Mehta Traders'],
  ])('keeps %s and %s apart', (a, b) => {
    expect(
      Object.values(found(ledger(a, 'Duties & Taxes'), ledger(b, 'Duties & Taxes')))
        .flat()
        .filter((k) => k === 'same' || k === 'similar'),
    ).toEqual([]);
  });
  it('uses the GSTIN: the same one brings names together, different ones keep them apart', () => {
    expect(
      found(
        ledger('Rao Traders', undefined, { gstin: RAO }),
        ledger('R T Stores', undefined, { gstin: RAO }),
      ),
    ).toEqual({
      'Rao Traders': [],
      'R T Stores': ['similar'],
    });
    expect(
      Object.values(
        found(
          ledger('Rao Traders', undefined, { gstin: RAO }),
          ledger('Rao Traders.', undefined, { gstin: KIRAN }),
        ),
      ),
    ).toEqual([[], []]);
  });
  it('is never sure across groups, and says that one is a customer', () => {
    const f = findLedgerProblems([ledger('Rao Traders'), ledger('Rao Traders.', 'Sundry Debtors')], true);
    const twin = f.find((x) => x.findings.length)!;
    expect(twin.sure).toBe(false);
    expect(twin.findings[0]!.text).toContain('customer');
  });
  it('keeps the ledger with a GSTIN, then the one with entries and the larger balance', () => {
    const f = findLedgerProblems(
      [
        ledger('Rao Traders', undefined, { closing: -900000 }),
        ledger('Rao-Traders', undefined, { gstin: RAO }),
        ledger('RAO TRADERS.', undefined, { closing: -100 }),
      ],
      true,
    );
    expect(f.map((x) => x.suggestion?.to ?? null)).toEqual(['Rao-Traders', null, 'Rao-Traders']);
  });
  it('compares 10,000 ledgers in a few seconds', () => {
    const list = Array.from({ length: 10_000 }, (_, i) =>
      ledger(
        `Party ${String.fromCharCode(97 + (i % 26), 97 + ((i / 26) % 26), 97 + ((i / 676) % 26))} Traders Mumbai ${i % 7 ? '' : 'Pvt Ltd'}`.trim(),
      ),
    );
    const start = performance.now();
    planLedgers({ ledgers: list, sided: true, plans: {} });
    expect(performance.now() - start).toBeLessThan(8000);
  });
});

describe('groups', () => {
  it.each([
    ['Office Rent', 'Sundry Creditors', 'Indirect Expenses'],
    ['Bank Charges', 'Bank Accounts', 'Indirect Expenses'],
    ['HDFC Bank', 'Indirect Expenses', 'Bank Accounts'],
    ['Input CGST 9%', 'Indirect Expenses', 'Duties & Taxes'],
    ['TDS Payable', 'Indirect Expenses', 'Duties & Taxes'],
    ['Salary Payable', 'Indirect Expenses', 'Current Liabilities'],
    ['Prepaid Insurance', 'Indirect Expenses', 'Current Assets'],
    ['Interest Received', 'Indirect Expenses', 'Indirect Incomes'],
    ['Furniture and Fixtures', 'Indirect Expenses', 'Fixed Assets'],
    ['Petty Cash', 'Current Assets', 'Cash-in-Hand'],
    ['Sales GST 18%', 'Indirect Incomes', 'Sales Accounts'],
    ['Purchase - Interstate', 'Sundry Creditors', 'Purchase Accounts'],
    ['Drawings', 'Indirect Expenses', 'Capital Account'],
  ])('%s in %s belongs in %s', (name, group, better) => expect(betterGroup(name, group)).toBe(better));
  it.each([
    ['ABC Courier Services', 'Sundry Creditors'],
    ['Shree Printing Works', 'Sundry Creditors'],
    ['Furniture Mart', 'Sundry Creditors'],
    ['State Bank of India', 'Sundry Debtors'],
    ['HDFC Bank', 'Bank OD A/c'],
    ['Bank Interest', 'Indirect Incomes'],
    ['Bank Charges', 'Direct Expenses'],
    ['Rent', 'Indirect Incomes'],
    ['Sales Promotion', 'Indirect Expenses'],
    ['GST Late Filing Fees', 'Indirect Expenses'],
    ['TDS Receivable', 'Loans & Advances (Asset)'],
    ['Purchase Return', 'Purchase Accounts'],
    ['Office Expenses', 'Indirect Expenses'],
    ['Office Rent', ''],
    ['Rent', 'Suspense A/c'],
  ])('leaves %s in %s', (name, group) => expect(betterGroup(name, group)).toBeNull());
});

describe('other findings', () => {
  it('cleans names without touching signs that belong there', () => {
    expect(cleanName("'SHARMA  TRADERS ")).toBe('SHARMA TRADERS');
    expect(cleanName('Rao\u200b Traders,')).toBe('Rao Traders');
    for (const ok of ['Rao (Pune)', 'Pvt. Ltd.', 'A/c No. 5', 'Rao & Sons', '3M India', '---'])
      expect(cleanName(ok)).toBe(ok);
  });
  it('points at odd balances, suspense, wrong GSTINs and unused ledgers', () => {
    const f = found(
      ledger('Mehta', 'Sundry Debtors', { closing: -500 }),
      ledger('Kiran', 'Sundry Creditors', { closing: 500 }),
      ledger('Cash', 'Cash-in-Hand', { closing: -1 }),
      ledger('Freight', 'Direct Expenses', { closing: -1 }),
      ledger('Purchase Return', 'Purchase Accounts', { closing: -1 }),
      ledger('Suspense', 'Suspense A/c', { closing: 10 }),
      ledger('Gopal', 'Sundry Debtors', { gstin: `${RAO.slice(0, 14)}${RAO[14] === '0' ? '1' : '0'}` }),
      ledger('Old Party', 'Sundry Debtors', { moved: false }),
      ledger('Profit & Loss A/c', '', { moved: false }),
    );
    expect(f).toEqual({
      Mehta: ['balance'],
      Kiran: ['balance'],
      Cash: ['balance'],
      Freight: ['balance'],
      'Purchase Return': [],
      Suspense: ['suspense'],
      Gopal: ['gstin'],
      'Old Party': ['unused'],
      'Profit & Loss A/c': [],
    });
    expect(
      findLedgerProblems([ledger('Mehta', 'Sundry Debtors', { closing: 500 })], false)[0]!.findings,
    ).toEqual([]);
  });
});

describe('a plan', () => {
  const list = [
    ledger('Rao Traders', undefined, { closing: -10000, gstin: RAO }),
    ledger('Rao Traders.', undefined, { closing: -2500 }),
    ledger('R T', undefined, { closing: 500 }),
    ledger('Old', undefined, { moved: false }),
    ledger("'Mehta", 'Sundry Debtors', { closing: 700 }),
    ledger('Kiran', 'Sundry Debtors', { closing: 1 }),
  ];
  const check = (plans: Record<string, LedgerPlan>) => {
    const d = { ledgers: list, sided: true, plans };
    const rows = planLedgers(d);
    return {
      d,
      rows,
      status: (n: string) => rows.find((r) => r.ledger.name === n)!.status,
      warning: (n: string) => rows.find((r) => r.ledger.name === n)!.warning,
    };
  };
  it('shows the list as it will be: merged through several steps, renamed, moved, deleted', () => {
    const { d, rows } = check({
      'R T': plan({ do: 'merge', to: 'Rao Traders.' }),
      'Rao Traders.': plan({ do: 'merge', to: 'rao traders' }),
      Old: plan({ do: 'delete' }),
      "'Mehta": plan({ do: 'change', to: 'Mehta', group: 'Sundry Creditors' }),
      Kiran: plan({ do: 'keep' }),
      Gone: plan({ do: 'merge', to: 'Kiran' }),
    });
    expect(ledgersAfter(d)).toEqual([
      {
        name: 'Rao Traders',
        group: 'Sundry Creditors',
        gstin: RAO,
        closing: -12000,
        from: ['Rao Traders.', 'R T'],
      },
      { name: 'Mehta', group: 'Sundry Creditors', gstin: '', closing: 700, from: [] },
      { name: 'Kiran', group: 'Sundry Debtors', gstin: '', closing: 1, from: [] },
    ]);
    expect(ledgerTotals(d, rows)).toEqual({ ledgers: 6, open: 0, planned: 4, after: 3, done: 1 });
    const steps = parseCsv(ledgerPlanCsv(rows)).slice(1);
    expect(steps.map((r) => r[0])).toEqual(['Rename and move', 'Merge', 'Merge', 'Delete']);
    expect(steps[0]![1]).toBe("'Mehta");
    expect(parseCsv(ledgersAfterCsv(d))[1]).toEqual([
      'Rao Traders',
      'Sundry Creditors',
      RAO,
      '-120.00',
      'Rao Traders.; R T',
    ]);
  });
  it('refuses what cannot work', () => {
    const a = check({
      Kiran: plan({ do: 'delete' }),
      'R T': plan({ do: 'merge', to: 'Nobody' }),
      'Rao Traders.': plan({ do: 'merge', to: 'Old' }),
      Old: plan({ do: 'delete' }),
      "'Mehta": plan({ do: 'change', to: 'KIRAN' }),
    });
    expect(a.warning('Kiran')).toContain('balance or entries');
    expect(a.warning('R T')).toContain('Nobody is not in this list');
    expect(a.warning('Rao Traders.')).toContain('Old is going to be deleted');
    expect(a.warning("'Mehta")).toContain('already a ledger called KIRAN');
    expect(a.status('Old')).toBe('planned');
    expect(ledgersAfter(a.d)).toHaveLength(5);
    const ring = check({
      'R T': plan({ do: 'merge', to: 'Kiran' }),
      Kiran: plan({ do: 'merge', to: 'R T' }),
    });
    expect([ring.status('R T'), ring.status('Kiran')]).toContain('blocked');
    expect(check({ 'R T': plan({ do: 'merge', to: 'R T' }) }).status('R T')).toBe('blocked');
  });
  it('lets a name be used when its ledger goes away, and warns about different groups', () => {
    const a = check({
      Kiran: plan({ do: 'merge', to: 'Rao Traders' }),
      "'Mehta": plan({ do: 'change', to: 'Kiran' }),
    });
    expect(a.status("'Mehta")).toBe('planned');
    expect(a.status('Kiran')).toBe('planned');
    expect(a.warning('Kiran')).toContain('different groups');
  });
  it('never changes the sum of all balances, whatever is planned', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 60; round++) {
      const ledgers = Array.from({ length: 30 }, (_, i) =>
        ledger(`L${i}`, i % 3 ? 'Sundry Creditors' : 'Sundry Debtors', {
          closing: random(4) ? random(100000) - 50000 : 0,
          moved: random(2) === 0,
        }),
      );
      const plans = Object.fromEntries(
        ledgers
          .filter(() => random(2))
          .map((l) => {
            const kind = (['merge', 'merge', 'change', 'delete', 'keep'] as const)[random(5)]!;
            return [
              l.name,
              plan({ do: kind, to: kind === 'delete' || kind === 'keep' ? null : `L${random(34)}` }),
            ];
          }),
      );
      const d = { ledgers, sided: true, plans };
      const after = ledgersAfter(d);
      expect(sumMinor(after.map((l) => l.closing!))).toBe(sumMinor(ledgers.map((l) => l.closing!)));
      expect(new Set(after.map((l) => l.name.toLowerCase())).size).toBe(after.length);
      expect(ledgerTotals(d, planLedgers(d)).after).toBe(after.length);
    }
  });
  it('counts a change as done when the new list has it', () => {
    const d = {
      ledgers: [ledger('Rent', 'Indirect Expenses'), ledger('Mehta', 'Sundry Debtors')],
      sided: true,
      plans: {
        Rent: plan({ do: 'change', group: 'indirect expenses' }),
        "'Mehta": plan({ do: 'change', to: 'Mehta' }),
        Mehta: plan({ do: 'keep' }),
        Left: plan({ do: 'keep' }),
      },
    };
    const rows = planLedgers(d);
    expect(rows.map((x) => x.status)).toEqual(['keep', 'fine']);
    expect(ledgerTotals(d, rows)).toMatchObject({ planned: 0, done: 2 });
  });
  it('does not add up balances without a side', () => {
    const d = { ledgers: list, sided: false, plans: { 'R T': plan({ do: 'merge', to: 'Kiran' }) } };
    expect(ledgersAfter(d).find((l) => l.name === 'Kiran')!.closing).toBeNull();
  });
});
