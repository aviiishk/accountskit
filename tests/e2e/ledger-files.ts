import { createRequire } from 'node:module';
import { gstinCheckDigit } from '@accountskit/accounting';

/**
 * A synthetic list of ledgers with the mistakes that such lists have. Every name, number and amount is invented. What
 * the tool should find is written beside each ledger, and the balances add up to zero.
 */
const X = createRequire(import.meta.url)('../../statement-to-tally/lib/xlsx.full.min.js') as {
  utils: {
    book_new(): object;
    aoa_to_sheet(rows: unknown[][]): object;
    book_append_sheet(book: object, sheet: object, name: string): void;
  };
  write(book: object, o: object): Buffer;
};
export const RAO = '29AAFFR1234C1Z' + gstinCheckDigit('29AAFFR1234C1Z');
const kiran = '27ABCPK2345D1Z';
const WRONG = kiran + (gstinCheckDigit(kiran) === '4' ? '5' : '4');

interface LedgerCase {
  name: string;
  group: string;
  gstin?: string;
  /** Rupees. A credit is negative. */
  closing: number;
  finds?: string;
  suggests?: string;
}
export const LEDGER_CASES: LedgerCase[] = [
  { name: 'Rao Traders', group: 'Sundry Creditors', gstin: RAO, closing: -10_000 },
  {
    name: 'M/s Rao Traders.',
    group: 'Sundry Creditors',
    closing: -2_500,
    finds: 'Same name twice',
    suggests: 'Merge into Rao Traders',
  },
  { name: 'Maruti Stores', group: 'Sundry Creditors', closing: -5_000 },
  {
    name: 'Maruthi Stores',
    group: 'Sundry Creditors',
    closing: -900,
    finds: 'Looks like another ledger',
    suggests: 'Merge into Maruti Stores',
  },
  {
    name: 'Office Rent',
    group: 'Sundry Creditors',
    closing: 60_000,
    finds: 'Unusual group',
    suggests: 'Move to Indirect Expenses',
  },
  {
    name: "'SHARMA TRADERS",
    group: 'Sundry Debtors',
    closing: 7_000,
    finds: 'Stray signs in the name',
    suggests: 'Rename to SHARMA TRADERS',
  },
  { name: 'Old Supplier', group: 'Sundry Creditors', closing: 0, finds: 'Not used', suggests: 'Delete' },
  { name: 'Mehta Stores', group: 'Sundry Debtors', closing: -3_000, finds: 'Balance on the unusual side' },
  { name: 'Suspense', group: 'Suspense A/c', closing: 1_500, finds: 'Suspense account with a balance' },
  {
    name: 'Kiran Textiles',
    group: 'Sundry Debtors',
    gstin: WRONG,
    closing: 4_000,
    finds: 'GSTIN is not valid',
  },
  { name: 'HDFC Bank 1234', group: 'Bank Accounts', closing: 50_000 },
  { name: 'HDFC Bank 1235', group: 'Bank Accounts', closing: 20_000 },
  { name: 'Cash', group: 'Cash-in-Hand', closing: 8_900 },
  { name: 'Sales A/c', group: 'Sales Accounts', closing: -148_880 },
  { name: 'Purchase A/c', group: 'Purchase Accounts', closing: 16_000 },
  { name: 'Input CGST 9%', group: 'Duties & Taxes', closing: 1_440 },
  { name: 'Input SGST 9%', group: 'Duties & Taxes', closing: 1_440 },
];
/** The list in the books after the plan of the guided session was carried out. */
export const CLEANED: LedgerCase[] = LEDGER_CASES.flatMap((c) =>
  ['M/s Rao Traders.', 'Maruthi Stores', 'Old Supplier'].includes(c.name)
    ? []
    : c.name === 'Rao Traders'
      ? { ...c, closing: -12_500 }
      : c.name === 'Maruti Stores'
        ? { ...c, closing: -5_900 }
        : c.name === 'Office Rent'
          ? { ...c, group: 'Indirect Expenses' }
          : c.name === "'SHARMA TRADERS"
            ? { ...c, name: 'SHARMA TRADERS' }
            : c,
);
const side = (n: number) => (n ? `${Math.abs(n).toFixed(2)} ${n > 0 ? 'Dr' : 'Cr'}` : '');
export function ledgerList(cases = LEDGER_CASES, name = 'Ledgers March 2027.xlsx') {
  const book = X.utils.book_new();
  X.utils.book_append_sheet(
    book,
    X.utils.aoa_to_sheet([
      ['Demo Traders Pvt Ltd'],
      ['List of ledgers'],
      [],
      ['Name of Ledger', 'Under', 'GSTIN/UIN', 'Opening Balance', 'Debit', 'Credit', 'Closing Balance'],
      ...cases.map((c) => [
        c.name,
        c.group,
        c.gstin ?? '',
        '',
        c.closing > 0 ? c.closing : '',
        c.closing < 0 ? -c.closing : '',
        side(c.closing),
      ]),
      ['Grand Total', '', '', '', 170_280, 170_280, ''],
    ]),
    'Ledgers',
  );
  return {
    name,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(X.write(book, { type: 'buffer', bookType: 'xlsx' })),
  };
}
/** Masters in the form of a Tally export: XML with two bytes for each letter, and a group of the company's own. */
export function tallyMastersFile() {
  const xml = `<ENVELOPE><BODY><IMPORTDATA><REQUESTDATA><TALLYMESSAGE xmlns:UDF="TallyUDF">
<GROUP NAME="Mumbai Suppliers" RESERVEDNAME=""><PARENT>Sundry Creditors</PARENT></GROUP>
<LEDGER NAME="Rao &amp; Sons" RESERVEDNAME=""><PARENT>Mumbai Suppliers</PARENT><PARTYGSTIN>${RAO}</PARTYGSTIN><OPENINGBALANCE>500.00</OPENINGBALANCE></LEDGER>
<LEDGER NAME="Telephone Expenses" RESERVEDNAME=""><PARENT>Mumbai Suppliers</PARENT></LEDGER>
<LEDGER NAME="Cash" RESERVEDNAME=""><PARENT>Cash-in-Hand</PARENT><OPENINGBALANCE>-120.50</OPENINGBALANCE></LEDGER>
</TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;
  return { name: 'Master.xml', mimeType: 'text/xml', buffer: Buffer.from(`\ufeff${xml}`, 'utf16le') };
}
