import { describe, expect, it } from 'vitest';
import {
  bankCsv,
  bankStatement,
  bankStatementCsv,
  cutAccount,
  LEDGER_COLUMNS,
  missingInBooksCsv,
  openEntries,
  readLedger,
  readStatement,
  reconcileBank,
  STATEMENT_COLUMNS,
  type BankData,
  type BankEntry,
} from '../../packages/accounting/src/bank-reconcile.ts';
import { guessLayout, parseCsv } from '../../packages/accounting/src/sheet.ts';

const statement = (csv: string) => {
  const rows = parseCsv(csv);
  return readStatement(rows, guessLayout(rows, STATEMENT_COLUMNS));
};
const ledger = (csv: string) => {
  const rows = parseCsv(csv);
  return readLedger(rows, guessLayout(rows, LEDGER_COLUMNS));
};

describe('reading a bank statement', () => {
  it('finds two columns, titles above them, long narrations and totals below', () => {
    const t = statement(
      [
        'HDFC BANK Ltd,,,,,,',
        'Statement of account,,,,,,',
        'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
        '01/11/26,NEFT CR-RAO TRADERS,N305260012345,01/11/26,,"1,000.00","6,000.00"',
        ',MUMBAI BRANCH,,,,,',
        '03/11/26,CHQ PAID,000451,03/11/26,250.50,,"5,749.50"',
        ',STATEMENT TOTAL,,,250.50,1000.00,',
      ].join('\n'),
    );
    expect(t).toEqual({
      entries: [
        {
          date: '2026-11-01',
          text: 'NEFT CR-RAO TRADERS MUMBAI BRANCH',
          ref: 'N305260012345',
          amount: 100000,
        },
        { date: '2026-11-03', text: 'CHQ PAID', ref: '000451', amount: -25050 },
      ],
      opening: 500000,
      closing: 574950,
      problems: [],
    });
  });
  it('turns a statement that begins with the newest day, and names a row that does not follow', () => {
    const t = statement(
      'Txn Date,Description,Debit,Credit,Balance\n05-11-2026,C,,30,150\n04-11-2026,B,-10,,120\n04-11-2026,A,-20,,130\n',
    );
    expect(t.entries.map((e) => [e.text, e.amount])).toEqual([
      ['A', -2000],
      ['B', -1000],
      ['C', 3000],
    ]);
    expect([t.opening, t.closing, t.problems]).toEqual([15000, 15000, []]);
    const bad = statement('Date,Narration,Debit,Credit,Balance\n04-11-2026,A,20,,80\n05-11-2026,B,10,,60\n');
    expect(bad.problems).toEqual([{ row: 3, message: 'The balance does not follow from the row before.' }]);
  });
  it('reads one amount column with Dr and Cr, beside it or in it, and an overdraft', () => {
    const beside = statement(
      'Date,Particulars,Amount,Dr/Cr,Balance\n01/11/2026,X,500,DR,1500 Dr\n02/11/2026,Y,200,CR,1300 Dr\n',
    );
    expect(beside.entries.map((e) => e.amount)).toEqual([-50000, 20000]);
    expect([beside.opening, beside.closing, beside.problems]).toEqual([-100000, -130000, []]);
    const inside = statement('Date,Particulars,Amount\n01/11/2026,X,500.00 Dr\n02/11/2026,Y,200.00 Cr\n');
    expect(inside.entries.map((e) => e.amount)).toEqual([-50000, 20000]);
    expect(inside.opening).toBeNull();
  });
  it('takes the direction from the balance when the amounts have no sign, and refuses to guess without one', () => {
    const t = statement(
      'Date,Details,Amount,Balance\n01/11/2026,Opening balance,,1000\n01/11/2026,A,300,700\n02/11/2026,B,50,750\n',
    );
    expect(t.entries.map((e) => e.amount)).toEqual([-30000, 5000]);
    expect(t.problems).toEqual([]);
    expect(() => statement('Date,Details,Amount\n01/11/2026,A,300\n02/11/2026,B,50\n')).toThrow(
      /does not say/,
    );
    expect(() => statement('Date,Details\n01/11/2026,A\n')).toThrow(/money out and money in/);
  });
  it('names rows that it cannot use', () => {
    const t = statement(
      'Date,Narration,Debit,Credit\n31/02/2026,A,20,\n05/11/2026,B,abc,\n06/11/2026,C,1,\n',
    );
    expect(t.problems.map((p) => p.row)).toEqual([2, 3]);
    expect(t.entries).toHaveLength(1);
  });
});

describe('reading the bank ledger', () => {
  it('understands an export from Tally', () => {
    const t = ledger(
      [
        'Demo Traders Pvt Ltd,,,,,,',
        'HDFC Bank,,,,,,',
        'Ledger Account,,,,,,',
        '1-Nov-26 to 30-Nov-26,,,,,,',
        'Date,Particulars,,Vch Type,Vch No.,Debit,Credit',
        '1-Nov-26,To,Opening Balance,,,5000.00,',
        '2-Nov-26,To,Rao Traders,Receipt,12,1000.00,',
        ',,Ch. No. 000777 received,,,,',
        ',By,Rent,Payment,40,,300.00',
        ',,,,,6000.00,300.00',
        ',By,Closing Balance,,,,5700.00',
        ',,,,,6000.00,6000.00',
      ].join('\n'),
    );
    expect(t.entries).toEqual([
      { date: '2026-11-02', text: 'Rao Traders Ch. No. 000777 received', ref: '12', amount: 100000 },
      { date: '2026-11-02', text: 'Rent', ref: '40', amount: -30000 },
    ]);
    expect([t.opening, t.closing, t.problems]).toEqual([500000, 570000, []]);
  });
  it('keeps the narration, and moves the opening balance to the first day', () => {
    const t = ledger(
      'Date,Account,Voucher No,Debit,Credit,Narration,Cheque No\n28/10/2026,A,1,100,,,\n02/11/2026,B,2,,40,rent for Nov,000451\n',
    );
    expect(t.entries[1]).toEqual({
      date: '2026-11-02',
      text: 'B rent for Nov',
      ref: '000451',
      amount: -4000,
    });
    expect(cutAccount({ entries: t.entries, opening: 700 }, '2026-11-01', '2026-11-30')).toEqual({
      opening: 10700,
      entries: [t.entries[1]],
    });
  });
});

const e = (day: number | string, amount: number, text = '', ref = ''): BankEntry => ({
  date: typeof day === 'string' ? day : `2026-11-${String(day).padStart(2, '0')}`,
  amount,
  text,
  ref,
});
const data = (bank: BankEntry[], books: BankEntry[], more: Partial<BankData> = {}): BankData => ({
  bank: { opening: 0, entries: bank },
  books: { opening: 0, entries: books },
  days: 5,
  groups: [],
  rejected: [],
  ...more,
});
const seen = (d: BankData) =>
  reconcileBank(d).map((r) => [r.status, r.hint, r.bank.map((x) => x.amount), r.books.map((x) => x.amount)]);

describe('comparing', () => {
  it('pairs the same amount within some days, and never two directions', () => {
    expect(seen(data([e(3, 100)], [e(1, 100)]))).toEqual([['match', null, [100], [100]]]);
    expect(seen(data([e(3, 100)], [e(1, -100)]))).toEqual([
      ['bank', 'opposite', [100], []],
      ['books', 'opposite', [], [-100]],
    ]);
    expect(seen(data([e(20, 100)], [e(1, 100)]))).toEqual([['possible', 'far', [100], [100]]]);
    expect(seen(data([e(20, 100)], [e(1, 101)]))).toEqual([
      ['bank', null, [100], []],
      ['books', null, [], [101]],
    ]);
  });
  it('trusts a reference number, also weeks later, but not an account number that every payment has', () => {
    for (const [ref, text] of [
      ['000451', 'Rent, cheque 000451'],
      ['000451', 'CHQ000451'],
      ['N305260012345', 'by NEFT N305260012345'],
    ] as const) {
      const d = data([e(28, -500, 'CLG', ref)], [e('2026-10-01', -500, text), e(27, -500)]);
      expect(seen(d)).toEqual([
        ['books', null, [], [-500]],
        ['match', 'reference', [-500], [-500]],
      ]);
    }
    const account = data([e(28, -500, 'TO 50100012345678 RENT')], [e('2026-10-28', -500, '50100012345678')]);
    expect(seen(account)).toEqual([['possible', 'far', [-500], [-500]]]);
  });
  it('asks when one side has more entries of the same amount, but not when both have as many', () => {
    expect(seen(data([e(3, 100)], [e(2, 100), e(4, 100)]))).toEqual([
      ['possible', 'unclear', [100], [100]],
      ['books', null, [], [100]],
    ]);
    expect(seen(data([e(3, 100), e(4, 100)], [e(2, 100), e(4, 100)])).map((r) => r[0])).toEqual([
      'match',
      'match',
    ]);
    // A name decides it.
    expect(
      seen(data([e(3, 100, 'NEFT RAO TRADERS')], [e(3, 100, 'Mehta'), e(4, 100, 'Rao Traders')])).map(
        (r) => r[0],
      ),
    ).toEqual(['books', 'match']);
  });
  it('suggests entries that add up to one, unless there are several ways', () => {
    expect(seen(data([e(3, 600)], [e(2, 100), e(3, 200), e(3, 300), e(3, 50)]))).toEqual([
      ['possible', 'several', [600], [100, 200, 300]],
      ['books', null, [], [50]],
    ]);
    expect(seen(data([e(3, -100), e(3, -200)], [e(3, -300)]))).toEqual([
      ['possible', 'several', [-100, -200], [-300]],
    ]);
    expect(seen(data([e(3, 300)], [e(2, 100), e(3, 200), e(3, 100)])).map((r) => r[0])).toEqual([
      'bank',
      'books',
      'books',
      'books',
    ]);
  });
  it('follows what a person decided, also for reversals on one side', () => {
    const d = data([e(3, 100), e(4, 100), e(6, -100)], [e(3, 100), e(3, 100)]);
    const keys = reconcileBank(d);
    const bank = keys.flatMap((r) => r.bank).sort((a, b) => a.date.localeCompare(b.date));
    const undone = { ...d, groups: [{ bank: [bank[1]!.key, bank[2]!.key], books: [] }] };
    const r = reconcileBank(undone);
    expect(r.find((x) => x.chosen)).toMatchObject({
      status: 'match',
      books: [],
      bank: [{ amount: 100 }, { amount: -100 }],
    });
    expect(r.filter((x) => x.status === 'match')).toHaveLength(1);
    expect(r.filter((x) => x.hint === 'unclear')).toHaveLength(1);
    // A group that does not add up is not followed, and a pair that was taken apart stays apart.
    expect(
      reconcileBank({ ...d, groups: [{ bank: [bank[0]!.key, bank[1]!.key], books: [] }] }).some(
        (x) => x.chosen,
      ),
    ).toBe(false);
    const one = data([e(3, 100)], [e(3, 100)]);
    const [m] = reconcileBank(one);
    expect(seen({ ...one, rejected: [[m!.bank[0]!.key, m!.books[0]!.key]] }).map((x) => x[0])).toEqual([
      'bank',
      'books',
    ]);
  });
  it('points at an entry that was booked twice', () => {
    expect(seen(data([e(3, 100)], [e(3, 100, 'Rent'), e(3, 100, 'Rent')]))[1]).toEqual([
      'books',
      'twice',
      [],
      [100],
    ]);
  });
});

describe('the reconciliation statement', () => {
  // October left a cheque of 300 open. In November the bank paid it; charges of 20 are not booked, a cheque of 500 is open.
  const november = (more: Partial<BankData> = {}) =>
    data(
      [e(4, -30000, 'CHQ', '1000300'), e(10, 100000, 'RAO'), e(30, -2000, 'CHARGES')],
      [
        { ...e('2026-10-28', -30000, 'cheque 1000300'), earlier: true },
        e(10, 100000, 'Rao'),
        e(29, -50000, 'cheque 1000500'),
      ],
      { bank: { opening: 100000, entries: [] }, ...more },
    );
  const full = () => {
    const d = november();
    d.bank = {
      opening: 100000,
      entries: [e(4, -30000, 'CHQ', '1000300'), e(10, 100000, 'RAO'), e(30, -2000, 'CHARGES')],
    };
    d.books = { ...d.books, opening: 70000 };
    return d;
  };
  it('leads from the books to the bank and leaves nothing over', () => {
    const d = full();
    const s = bankStatement(d, reconcileBank(d));
    expect([s.books, s.unpaid.total, s.uncleared.total, s.bankIn.total, s.bankOut.total]).toEqual([
      120000, -50000, 0, 0, -2000,
    ]);
    expect([s.calculated, s.bank, s.difference]).toEqual([168000, 168000, 0]);
  });
  it('says what is missing when an earlier open entry was not brought along', () => {
    const d = full();
    d.books.entries = d.books.entries.filter((x) => !x.earlier);
    const s = bankStatement(d, reconcileBank(d));
    expect(s.difference).toBe(30000); // the cheque of October
  });
  it('gives the next month exactly what is open', () => {
    const d = full();
    const open = openEntries(reconcileBank(d));
    expect(open.bank.map((x) => [x.amount, x.earlier])).toEqual([[-2000, true]]);
    expect(open.books.map((x) => [x.amount, x.earlier])).toEqual([[-50000, true]]);
    const s = bankStatement(d, reconcileBank(d));
    const next = data([], [], {
      bank: { opening: s.bank, entries: open.bank },
      books: { opening: s.books, entries: open.books },
    });
    expect(bankStatement(next, reconcileBank(next)).difference).toBe(0);
  });
  it('never leaves a difference when the earlier entries explain the opening balances', () => {
    // Whatever is matched or not, the statement must close: matched entries have the same sum on both sides.
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let run = 0; run < 60; run++) {
      const make = (n: number) =>
        Array.from({ length: n }, () => e(1 + random(28), (random(12) - 6) * 100 || 700, 'abcd'));
      const [bank, books, oldBank, oldBooks] = [make(12), make(12), make(3), make(3)];
      const sum = (l: BankEntry[]) => l.reduce((a, b) => a + b.amount, 0);
      const d = data(
        [...bank, ...oldBank.map((x) => ({ ...x, earlier: true }))],
        [...books, ...oldBooks.map((x) => ({ ...x, earlier: true }))],
      );
      d.books.opening = 1000;
      d.bank.opening = 1000 + sum(oldBank) - sum(oldBooks);
      const rows = reconcileBank(d);
      expect(rows.flatMap((r) => [...r.bank, ...r.books])).toHaveLength(30);
      for (const r of rows) if (r.bank.length && r.books.length) expect(sum(r.bank)).toBe(sum(r.books));
      expect(bankStatement(d, rows).difference).toBe(0);
    }
  });
  it('writes files that add up', () => {
    const d = full();
    const rows = reconcileBank(d);
    const list = parseCsv(
      bankCsv(rows, { [rows.find((r) => r.status === 'bank')!.key]: { action: 'enter', text: '=x' } }),
    );
    expect(list).toHaveLength(5);
    expect(list.flat()).toContain("'=x");
    const s = parseCsv(bankStatementCsv(d, rows, 'HDFC', '2026-11-30'));
    expect(s.at(-1)).toEqual(['Difference without an explanation', '', '', '', '0.00']);
    const again = statement(missingInBooksCsv(rows)!);
    expect(again.entries).toEqual([e(30, -2000, 'CHARGES')]);
  });
  it('compares 10,000 entries with 10,000 in a few seconds', () => {
    const many = Array.from({ length: 10_000 }, (_, i) => e(1 + (i % 28), (i % 400) * 100 + 100, `name${i}`));
    const start = performance.now();
    reconcileBank(data(many, many));
    expect(performance.now() - start).toBeLessThan(5000);
  }, 20_000);
});
