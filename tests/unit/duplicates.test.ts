import { describe, expect, it } from 'vitest';
import {
  duplicatesCsv,
  duplicateTotals,
  findDuplicates,
  guessLayout,
  INVOICE_LIST_COLUMNS,
  numbersAlike,
  parseCsv,
  plainNumber,
  readInvoiceList,
  withoutDuplicatesCsv,
  type ListedInvoice,
} from '@accountskit/accounting';

let row = 1;
const inv = (
  name: string,
  number: string,
  total: number,
  date: string | null = '2026-11-05',
  gstin = '',
): ListedInvoice => ({ row: ++row, name, number, total: total * 100, date, gstin });
const levels = (...docs: ListedInvoice[]) => findDuplicates(docs, 3).map((p) => p.level);

it('reads a register, and leaves totals out', () => {
  const rows = parseCsv(
    'Demo\nDate,Supplier,Supplier Invoice No,GSTIN,Total\n05-11-2026,Rao,INV-7,,"1,180.00"\nxx,Rao,INV-8,,50\n,Rao,INV-9,,abc\n,Grand Total,,,1230\n',
  );
  const list = readInvoiceList(rows, guessLayout(rows, INVOICE_LIST_COLUMNS));
  expect(list.docs).toMatchObject([
    { row: 3, name: 'Rao', number: 'INV-7', total: 1180_00, date: '2026-11-05' },
    { row: 4, number: 'INV-8', date: null },
  ]);
  expect(list.problems.map((p) => p.row)).toEqual([4, 5]);
});

describe('numbers', () => {
  it('sees one number behind several spellings', () => {
    expect(plainNumber('INV/26-27/0007')).toBe('7');
    for (const [a, b] of [
      ['INV/26-27/0041', '41'],
      ['INV-1O4', 'INV-104'],
      ['SS/1482', 'SS/1428'],
      ['GT-1902', 'GT-19O2'],
      ['A-55120', 'A-5512'],
    ] as const)
      expect(numbersAlike(a, b), `${a} ${b}`).toBe(true);
  });
  it('does not take the next invoice for the same one', () => {
    for (const [a, b] of [
      ['INV-1041', 'INV-1042'],
      ['7', '8'],
      ['', '12'],
      ['SS/11', 'SS/12'],
    ] as const)
      expect(numbersAlike(a, b), `${a} ${b}`).toBe(false);
  });
});

describe('finding duplicates', () => {
  it('knows exact, likely and doubtful pairs', () => {
    expect(
      levels(inv('Rao Traders', 'INV-7', 1180), inv('RAO TRADERS PVT LTD', 'inv 7', 1180, '2026-11-09')),
    ).toEqual(['exact']);
    expect(levels(inv('Rao', 'INV/26-27/0041', 1180), inv('Rao', '41', 1180))).toEqual(['likely']);
    expect(
      levels(inv('Sahyadri Stationers', 'SS-148', 500), inv('Sahyadri Stationers Nashik', 'SS-148', 500)),
    ).toEqual(['likely']);
    expect(levels(inv('Rao', 'INV-7', 1180), inv('Rao', 'INV-7', 2360))).toEqual(['look']);
    expect(levels(inv('Rao', 'INV-7', 1180), inv('Rao', 'INV-9', 1180, '2026-11-06'))).toEqual(['look']);
  });
  it('leaves rent, returns, other registrations and last year’s numbers alone', () => {
    expect(
      levels(inv('Landlord', 'R-10', 25_000, '2026-10-01'), inv('Landlord', 'R-11', 25_000, '2026-11-01')),
    ).toEqual([]);
    expect(levels(inv('Rao', 'INV-7', 1180), inv('Rao', 'INV-7', -1180))).toEqual([]);
    expect(
      levels(inv('Rao', 'INV-7', 1180, '2026-11-05', '27A'), inv('Rao', 'INV-7', 1180, '2026-11-05', '29A')),
    ).toEqual([]);
    expect(levels(inv('Rao', '7', 1180, '2025-04-05'), inv('Rao', '7', 1180, '2026-04-05'))).toEqual([]);
  });
  it('names each later invoice once, and counts only what was decided', () => {
    const docs = [
      inv('Rao', 'INV-7', 1180),
      inv('Rao', 'INV-7', 1180),
      inv('Rao', 'INV-7', 1180),
      inv('Mehta', 'M-1', 90),
    ];
    const pairs = findDuplicates(docs, 3);
    expect(pairs).toHaveLength(2);
    expect(new Set(pairs.map((p) => p.key)).size).toBe(2);
    const choices = {
      [pairs[0]!.key]: { do: 'duplicate' as const, text: 'typed twice' },
      [pairs[1]!.key]: { do: 'separate' as const, text: '' },
    };
    expect(duplicateTotals(docs, pairs, choices)).toMatchObject({
      invoices: 4,
      open: 0,
      confirmed: 1,
      confirmedAmount: 1180_00,
      separate: 1,
    });
    expect(duplicateTotals(docs, pairs, {})).toMatchObject({ open: 2, openAmount: 2360_00, confirmed: 0 });
    expect(withoutDuplicatesCsv(docs, pairs, choices).trim().split('\r\n')).toHaveLength(4);
    expect(duplicatesCsv(pairs, choices)).toContain('typed twice');
  });
  it('is quick for ten thousand invoices', () => {
    const docs = Array.from({ length: 10_000 }, (_, i) =>
      inv(`Party ${i % 400}`, `N-${i}`, 100 + (i % 977), `2026-${String(1 + (i % 12)).padStart(2, '0')}-10`),
    );
    const start = performance.now();
    findDuplicates(docs, 3);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
