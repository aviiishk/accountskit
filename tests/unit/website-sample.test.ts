import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { before, ROWS, TRY } from '../../apps/website/lib/sample.ts';

const load = createRequire(import.meta.url);
const party = load('../../statement-to-tally/js/core/party.js');
const xml = load('../../statement-to-tally/js/core/tally-xml.js');

it('the sample statement on the website adds up', () => {
  ROWS.forEach((r, i) => expect(before(i) + r.amount).toBeCloseTo(r.balance, 6));
});
it('the sample ledgers are what Statement to Tally itself answers', () => {
  for (const r of ROWS) {
    const { ledger, party: name } = party.extractParty(r.narration, {});
    expect(ledger || name || 'Suspense', r.narration).toBe(r.ledger);
    expect(r.narration).toContain(r.key);
  }
});
it('the sample voucher types are what Statement to Tally itself writes', () => {
  const rows = ROWS.map((r, i) => ({
    id: i,
    date: `2026-11-0${i + 1}`,
    narration: r.narration,
    ref: '',
    debit: r.amount < 0 ? -r.amount : 0,
    credit: r.amount > 0 ? r.amount : 0,
    balance: r.balance,
    ledger: r.ledger,
    vtype: '',
  }));
  const out: string = xml.buildTallyXml(rows, {
    bankLedger: 'Bank',
    ledgers: { Cash: 'Cash-in-hand' },
  });
  expect([...out.matchAll(/<VOUCHER [^>]*VCHTYPE="(\w+)"/g)].map((m) => m[1])).toEqual(
    ROWS.map((r) => r.type),
  );
});
it('the ready-made narrations show a name, a special ledger and an unclear one', () => {
  const said = TRY.map((n) => party.extractParty(n, {}));
  expect(said.some((s) => s.party)).toBe(true);
  expect(said.some((s) => s.ledger)).toBe(true);
  expect(said.some((s) => !s.ledger && !s.party)).toBe(true);
});
