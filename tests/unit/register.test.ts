import { describe, expect, it } from 'vitest';
import {
  checkRegister,
  cleanRegisterCsv,
  gstinCheckDigit,
  guessLayout,
  parseCsv,
  readRegisterLines,
  registerChangesCsv,
  registerColumns,
  registerFindingsCsv,
  registerTotals,
  type RegisterData,
  type RegisterDoc,
} from '@accountskit/accounting';

const gstin = (first14: string) => first14 + gstinCheckDigit(first14);
const [OWN, SAME, OTHER] = [gstin('27AAACD1234E1Z'), gstin('27ABCPK2345D1Z'), gstin('29AAFFR1234C1Z')];
let row = 1;
const doc = (more: Partial<RegisterDoc> = {}): RegisterDoc => ({
  row: ++row,
  date: '2026-11-05',
  name: 'Rao',
  gstin: SAME,
  number: `S-${row}`,
  note: false,
  taxable: 1000_00,
  igst: 0,
  cgst: 90_00,
  sgst: 90_00,
  cess: 0,
  total: 1180_00,
  ...more,
});
const data = (docs: RegisterDoc[], more: Partial<RegisterData> = {}): RegisterData => ({
  side: 'sales',
  gstin: OWN,
  from: '2026-11-01',
  to: '2026-11-30',
  tolerance: 100,
  docs,
  fixes: {},
  accepted: {},
  ...more,
});
const kinds = (more: Partial<RegisterDoc>, d: Partial<RegisterData> = {}) =>
  checkRegister(data([doc(more)], d))[0]!.findings.map((f) => f.kind);

it('reads a register with and without GSTINs, and keeps what cannot be used apart', () => {
  const rows = parseCsv(
    'Date,Customer,GSTIN,Invoice No,Taxable Value,CGST,SGST,Invoice Value\n05-11-2026,Rao,,S-1,1000,90,90,1180\n06-11-2026,Mehta,,S-2,abc,,,\n,Grand Total,,,1000,90,90,1180\n',
  );
  const read = readRegisterLines(rows, guessLayout(rows, registerColumns('sales')), 'sales');
  expect(read.docs).toMatchObject([{ row: 2, name: 'Rao', number: 'S-1', taxable: 1000_00, total: 1180_00 }]);
  expect(read.problems).toEqual([{ row: 3, message: 'S-2: an amount is not a number.' }]);
});
describe('checks', () => {
  it('finds nothing in a clean line, and one thing in each broken one', () => {
    expect(kinds({})).toEqual([]);
    expect(kinds({ gstin: OTHER, igst: 180_00, cgst: 0, sgst: 0 })).toEqual([]);
    expect(kinds({ number: '' })).toEqual(['missing']);
    expect(kinds({ date: null })).toEqual(['missing']);
    expect(kinds({ gstin: '27ABCPK2345D1Z0' === SAME ? 'X' : '27ABCPK2345D1Z0' })).toEqual(['gstin']);
    expect(kinds({ total: 1190_00 })).toEqual(['sum']);
    expect(kinds({ cgst: 100_00, sgst: 80_00 })).toEqual(['halves']);
    expect(kinds({ gstin: OTHER })).toEqual(['state']);
    expect(kinds({ igst: 180_00, cgst: 0, sgst: 0 })).toEqual(['state']);
    expect(kinds({ igst: 10_00, cgst: 85_00, sgst: 85_00 })).toEqual(['both']);
    expect(kinds({ cgst: 71_00, sgst: 71_00, total: 1142_00 })).toEqual(['rate']);
    expect(kinds({ date: '2026-12-02' })).toEqual(['period']);
    expect(kinds({ number: 'SALES/2026-2027/00012' })).toEqual(['length']);
  });
  it('does not guess about the state without our own GSTIN, and allows rounding', () => {
    expect(kinds({ gstin: OTHER }, { gstin: '' })).toEqual([]);
    expect(kinds({ total: 1180_60 })).toEqual([]);
    expect(kinds({ total: 1180_60 }, { tolerance: 0 })).toEqual(['sum']);
  });
  it('lets two suppliers use the same number, but not one', () => {
    const list = (side: 'sales' | 'purchase', other: string) =>
      checkRegister(
        data(
          [
            doc({ number: 'A-1' }),
            doc({
              number: 'a1',
              gstin: other,
              igst: other === OTHER ? 180_00 : 0,
              cgst: other === OTHER ? 0 : 90_00,
              sgst: other === OTHER ? 0 : 90_00,
            }),
          ],
          { side },
        ),
      ).map((r) => r.findings.map((f) => f.kind));
    expect(list('sales', OTHER)).toEqual([['twice'], ['twice']]);
    expect(list('purchase', OTHER)).toEqual([[], []]);
    expect(list('purchase', SAME)).toEqual([['twice'], ['twice']]);
  });
});
it('keeps the old value beside a correction, and writes both down', () => {
  const d = data([
    doc({ row: 9, number: 'S-9', total: 1190_00 }),
    doc({ row: 10, number: 'S-10', note: true, taxable: 100_00, cgst: 9_00, sgst: 9_00, total: 118_00 }),
  ]);
  const key = checkRegister(d)[0]!.key;
  expect(registerTotals(checkRegister(d))).toMatchObject({
    open: 1,
    corrected: 0,
    all: { count: 2, taxable: 900_00, cgst: 81_00 },
  });
  const rows = checkRegister({ ...d, fixes: { [key]: { total: 1180_00 } } });
  expect(rows[0]).toMatchObject({
    status: 'corrected',
    changed: ['total'],
    before: { total: 1190_00 },
    doc: { total: 1180_00 },
  });
  expect(registerChangesCsv(rows)).toContain('9,Rao,S-9,Invoice total,1190.00,1180.00');
  expect(cleanRegisterCsv(rows)).toContain('1180.00');
  expect(cleanRegisterCsv(rows)).not.toContain('1190.00');
  const left = checkRegister({ ...d, accepted: { [key]: 'freight outside GST' } });
  expect(left[0]!.status).toBe('accepted');
  expect(registerFindingsCsv(left, { [key]: 'freight outside GST' })).toContain(
    'Accepted as it is,freight outside GST',
  );
  expect(registerTotals(rows).rates.map((r) => [r.rate, r.count])).toEqual([[18, 2]]);
});
