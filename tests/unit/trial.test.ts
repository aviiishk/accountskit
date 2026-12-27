import { describe, expect, it } from 'vitest';
import {
  differenceHints,
  guessLayout,
  LEDGER_LIST_COLUMNS,
  parseCsv,
  readLedgers,
  reviewTrial,
  sumMinor,
  tallyGroup,
  trialBalanceCsv,
  trialFindingsCsv,
  trialGroups,
  trialTotals,
  type TrialLine,
} from '@accountskit/accounting';

const l = (name: string, group: string, closing: number, opening: number | null = null): TrialLine => ({
  name,
  group,
  main: tallyGroup(group),
  closing: closing * 100,
  opening: opening === null ? null : opening * 100,
});
const BOOKS = [
  l('Capital', 'Capital Account', -500),
  l('Sales', 'Sales Accounts', -900),
  l('Purchases', 'Purchase Accounts', 600),
  l('Rent', 'Indirect Expenses', 100),
  l('Example Bank', 'Bank Accounts', 700),
];
const kinds = (...lines: TrialLine[]) => reviewTrial(lines).map((f) => [f.kind, f.line.name]);

it('reads the two columns of a trial balance as one signed balance', () => {
  const rows = parseCsv(
    'Trial Balance\nParticulars,Group,Debit,Credit\nRent,Indirect Expenses,100.00,\nSales,Sales Accounts,,900.00\nGrand Total,,100.00,900.00\n',
  );
  expect(readLedgers(rows, guessLayout(rows, LEDGER_LIST_COLUMNS)).ledgers.map((x) => x.closing)).toEqual([
    100_00, -900_00,
  ]);
});
it('adds up the sides and the parts', () => {
  const t = trialTotals(BOOKS);
  expect(t).toMatchObject({ ledgers: 5, debit: 1400_00, credit: 1400_00, difference: 0, surplus: 200_00 });
  expect(sumMinor(Object.values(t.parts))).toBe(t.difference);
  expect(trialGroups(BOOKS).map((g) => g.name)).toEqual([
    'Bank Accounts',
    'Capital Account',
    'Sales Accounts',
    'Purchase Accounts',
    'Indirect Expenses',
  ]);
  expect(trialBalanceCsv(BOOKS)).toContain(',,Total,1400.00,1400.00');
});
describe('a list that does not balance', () => {
  it('names the ledger on the wrong side, and the one that is there twice', () => {
    const wrong = BOOKS.map((x) => (x.name === 'Rent' ? { ...x, closing: -100_00 } : x));
    expect(differenceHints(wrong, trialTotals(wrong).difference)[0]).toContain(
      'Half of it is the balance of Rent',
    );
    const twice = [...BOOKS, l('Rent again', 'Indirect Expenses', 100)];
    expect(differenceHints(twice, trialTotals(twice).difference)[0]).toContain('exactly the balance of');
  });
  it('suggests swapped figures, and says so when it has no idea', () => {
    expect(differenceHints(BOOKS, 27_00)[0]).toContain('divided by 9');
    expect(differenceHints(BOOKS, 1_01)[0]).toContain('No single ledger');
    expect(differenceHints(BOOKS, 0)).toEqual([]);
  });
});
describe('questions about ledgers', () => {
  it('asks about unusual sides, suspense, cash, old balances and unknown groups', () => {
    expect(
      kinds(
        l('Rao', 'Sundry Debtors', -50),
        l('Mehta', 'Sundry Creditors', 40),
        l('Cash', 'Cash-in-Hand', -5),
        l('Suspense', 'Suspense A/c', 12),
        l('Old party', 'Sundry Debtors', 70, 70),
        l('Van', 'Vehicles', 10),
      ),
    ).toEqual([
      ['suspense', 'Suspense'],
      ['cash', 'Cash'],
      ['side', 'Rao'],
      ['side', 'Mehta'],
      ['still', 'Old party'],
      ['group', 'Van'],
    ]);
  });
  it('says nothing about usual balances, or about taxes, which can stand on either side', () => {
    expect(
      kinds(...BOOKS, l('Input CGST', 'Duties & Taxes', 30), l('Output CGST', 'Duties & Taxes', -30)),
    ).toEqual([]);
  });
  it('notices equal balances only when they are not round', () => {
    expect(kinds(l('A', 'Sundry Creditors', -100), l('B', 'Sundry Creditors', -100))).toEqual([]);
    expect(
      kinds(l('A', 'Sundry Creditors', -100.55), l('B', 'Sundry Creditors', -100.55)).map((x) => x[0]),
    ).toEqual(['same', 'same']);
  });
  it('writes every finding with its possible explanation', () => {
    const found = reviewTrial([l('Rao', 'Sundry Debtors', -50)]);
    expect(trialFindingsCsv(found, { [found[0]!.key]: { action: 'explained', text: 'advance' } })).toContain(
      '"Explained, no change needed",advance',
    );
    expect(found[0]!.maybe).toContain('advance');
  });
});
