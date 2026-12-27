import { describe, expect, it } from 'vitest';
import * as d from '../../apps/website/lib/demos.ts';

/** The website says these things in words beside the pictures. If an engine changes its mind, the words are wrong. */
describe('the demonstrations on the website', () => {
  it('an invoice whose entry balances', () => {
    expect(d.INVOICE_ENTRIES.reduce((a, e) => a + e.amount, 0)).toBe(0);
    expect(d.INVOICE_ENTRIES).toHaveLength(4);
    expect(d.VOUCHER_XML).toContain('<AMOUNT>18526.00</AMOUNT>');
  });
  it('GSTR-2B: two agree, one differs by 162.00, one is missing on each side', () => {
    expect(d.GST.map((p) => p.status).sort()).toEqual(['books', 'different', 'match', 'match', 'portal']);
    const x = d.GST.find((p) => p.status === 'different')!;
    expect(x.books!.cgst + x.books!.sgst - x.portal!.cgst - x.portal!.sgst).toBe(162_00);
  });
  it('a bank reconciliation that ends at zero', () => {
    expect(d.BANK.difference).toBe(0);
    expect(d.BANK_ROWS.filter((r) => r.status === 'match' && r.hint === 'reference')).toHaveLength(2);
  });
  it('TDS that becomes due with the bill in August', () => {
    expect(d.TDS.lines.map((l) => l.expected > 0)).toEqual([false, false, false, false, true]);
    expect([d.TDS.rate, d.TDS.expected]).toEqual(['2', 2_384_00]);
  });
  it('three ledgers that become one, with the same sum', () => {
    expect(d.LEDGER_AFTER).toHaveLength(1);
    expect(d.LEDGER_AFTER[0]!.closing).toBe(-90_750_00);
  });
  it('two party ledgers whose difference is explained', () => {
    expect([d.PARTY.ours, d.PARTY.theirs]).toEqual([2_11_900_00, 1_28_700_00]);
    expect(d.PARTY.steps.reduce((a, s) => a + s.amount, 0)).toBe(d.PARTY.difference);
  });
  it('an invoice that stands twice, with a letter for a digit', () => {
    const p = d.PAIRS.find((x) => x.second.number === 'GT-19O2')!;
    expect(p.level).toBe('likely');
    expect(p.first.total).toBe(p.second.total);
  });
  it('a trial balance that does not agree, and the ledger that explains it', () => {
    expect(d.TRIAL_TOTALS.difference).toBe(-1_16_620_00);
    expect(d.TRIAL_HINTS[0]).toContain('Electricity');
  });
  it('a register of twelve lines with seven to check', () => {
    expect(d.REGISTER_ROWS).toHaveLength(12);
    expect(d.REGISTER_ROWS.filter((r) => r.findings.length)).toHaveLength(7);
    expect(d.REGISTER_ROWS.find((r) => r.findings[0]?.kind === 'sum')!.findings[0]!.text).toContain(
      '14,632.00',
    );
  });
});
