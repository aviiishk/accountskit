import { describe, expect, it } from 'vitest';
import {
  guessLayout,
  LEDGER_COLUMNS,
  looksLikeTds,
  parseCsv,
  partyBridge,
  partyCsv,
  partyStatementCsv,
  readPartyLedger,
  reconcileParty,
  sidesAreTurned,
  sumMinor,
  type PartyData,
  type PartyEntry,
} from '@accountskit/accounting';

const e = (date: string, amount: number, ref = '', text = ''): PartyEntry => ({
  date,
  amount: amount * 100,
  ref,
  text,
});
const data = (ours: PartyEntry[], theirs: PartyEntry[], more: Partial<PartyData> = {}): PartyData => ({
  ours: { opening: 0, entries: ours },
  theirs: { opening: 0, entries: theirs },
  days: 7,
  tolerance: 0,
  groups: [],
  rejected: [],
  ...more,
});
const seen = (d: PartyData) =>
  reconcileParty(d).map((r) => [r.status, r.ours.length, r.theirs.length, r.difference / 100, r.hint]);
const read = (csv: string, theirs: boolean) => {
  const rows = parseCsv(csv);
  return readPartyLedger(rows, guessLayout(rows, LEDGER_COLUMNS), theirs);
};

describe('reading both ledgers', () => {
  const OURS =
    'Date,Particulars,Vch Type,Vch No,Debit,Credit\n01-04-2026,Opening Balance,,,500.00,\n05-04-2026,Sales,Sales,INV-41,1000.00,\n20-04-2026,Example Bank,Receipt,12,,800.00\n';
  const THEIRS =
    'Date,Particulars,Vch Type,Vch No,Debit,Credit\n01-04-2026,Opening Balance,,,,500.00\n06-04-2026,Purchase,Purchase,INV-41,,1000.00\n19-04-2026,Demo Bank,Payment,77,800.00,\n';
  it('turns the sides of the file that comes from the party', () => {
    expect(read(OURS, false)).toMatchObject({
      opening: 500_00,
      entries: [{ amount: 1000_00 }, { amount: -800_00 }],
    });
    expect(read(THEIRS, true)).toMatchObject({
      opening: 500_00,
      entries: [{ amount: 1000_00 }, { amount: -800_00 }],
    });
  });
  it('sees whether the file is a print of their books or a copy of ours', () => {
    const [ours, theirs, copy] = [read(OURS, false), read(THEIRS, false), read(OURS, false)];
    expect(sidesAreTurned(ours.entries, theirs.entries)).toBe(true);
    expect(sidesAreTurned(ours.entries, copy.entries)).toBe(false);
  });
});

describe('comparing', () => {
  it('matches by number, even when the letters and zeros around it differ and the dates are far apart', () => {
    expect(
      seen(
        data(
          [e('2026-04-05', 1000, 'INV/26-27/0041')],
          [e('2026-05-28', 1000, '', 'Purchase bill 41 INV-041')],
        ),
      ),
    ).toEqual([['match', 1, 1, 0, 'number']]);
  });
  it('matches by amount and date without a number', () => {
    expect(seen(data([e('2026-04-20', -800)], [e('2026-04-19', -800)]))).toEqual([['match', 1, 1, 0, null]]);
  });
  it('asks when two entries could be meant, or the dates are far apart', () => {
    expect(
      seen(data([e('2026-04-20', -800)], [e('2026-04-19', -800), e('2026-04-21', -800, '', 'other')])).map(
        (r) => r[0],
      ),
    ).toEqual(['possible', 'theirs']);
    expect(seen(data([e('2026-04-01', -800)], [e('2026-06-01', -800)]))).toEqual([
      ['possible', 1, 1, 0, 'far'],
    ]);
  });
  it('shows two amounts under one number, and recognises TDS', () => {
    expect(seen(data([e('2026-04-05', 1000, 'INV-41')], [e('2026-04-05', 1090, 'INV-41')]))).toEqual([
      ['differs', 1, 1, -90, 'number'],
    ]);
    expect(
      seen(data([e('2026-04-05', -98_000, 'UTR 55120')], [e('2026-04-05', -100_000, 'UTR 55120')])),
    ).toEqual([['differs', 1, 1, 2000, 'tds']]);
    expect(looksLikeTds(1180_00, 1160_00)).toBe(true); // 2% of 1,000 before GST
    expect(looksLikeTds(1000_00, 1090_00)).toBe(false);
  });
  it('puts part payments together only when there is one way to reach the sum', () => {
    expect(seen(data([e('2026-04-20', -900)], [e('2026-04-18', -500), e('2026-04-25', -400)]))).toEqual([
      ['possible', 1, 2, 0, 'several'],
    ]);
    const two = seen(
      data(
        [e('2026-04-20', -900)],
        [e('2026-04-18', -500), e('2026-04-25', -400), e('2026-04-26', -400, '', 'b')],
      ),
    );
    expect(two.map((r) => r[0])).toEqual(['ours', 'theirs', 'theirs', 'theirs']);
  });
  it('keeps what a person decided, and leaves apart what a person took apart', () => {
    const [a, b] = [e('2026-04-05', 1000, 'A1'), e('2026-04-05', 1000, 'B2')];
    const free = reconcileParty(data([a], [b]))[0]!;
    expect(free.status).toBe('match');
    const pair: [string, string] = [free.ours[0]!.key, free.theirs[0]!.key];
    expect(seen(data([a], [b], { rejected: [pair] })).map((r) => r[0])).toEqual(['ours', 'theirs']);
    const other = data([a, e('2026-05-02', 50)], [b, e('2026-07-02', 60)]);
    const keys = reconcileParty(other).filter((r) => r.status !== 'match');
    const chosen = reconcileParty({ ...other, groups: [{ ours: [keys[0]!.key], theirs: [keys[1]!.key] }] });
    expect(chosen[0]).toMatchObject({ status: 'differs', chosen: true, difference: -10_00 });
  });
  it('explains the whole difference between the two balances, whatever the entries are', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let run = 0; run < 60; run++) {
      const list = (n: number) =>
        Array.from({ length: n }, () =>
          e(
            `2026-0${4 + random(3)}-${String(1 + random(28)).padStart(2, '0')}`,
            (random(2) ? 1 : -1) * (1 + random(9)) * 100,
            `N${100 + random(12)}`,
          ),
        );
      const d = data(list(14), list(14), {
        tolerance: 100,
        ours: { opening: random(900), entries: list(12) },
        theirs: { opening: random(900), entries: list(15) },
      });
      const rows = reconcileParty(d);
      expect(rows.reduce((n, r) => n + r.ours.length, 0)).toBe(12);
      expect(rows.reduce((n, r) => n + r.theirs.length, 0)).toBe(15);
      const b = partyBridge(d, rows);
      expect(sumMinor(b.steps.map((s) => s.amount))).toBe(b.difference);
    }
  });
  it('writes both files', () => {
    const d = data([e('2026-04-05', 1000, 'INV-41')], [e('2026-04-05', 1090, 'INV-41')]);
    const rows = reconcileParty(d);
    expect(partyCsv(rows, { [rows[0]!.key]: { action: 'ask', text: 'why 90' } })).toContain(
      '1000.00,2026-04-05,INV-41,,1090.00,-90.00,Same document number,Ask them for a copy,why 90',
    );
    expect(partyStatementCsv(partyBridge(d, rows), 'Rao', '2026-04-01', '2026-06-30')).toContain(
      'Less: Amounts that differ (1),90.00',
    );
  });
});
