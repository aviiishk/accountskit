/**
 * A made-up statement for the demonstrations on the website. tests/unit/website-sample.test.ts checks that every balance
 * adds up and that Statement to Tally's own code gives these ledgers and voucher types.
 */
export interface SampleRow {
  date: string;
  narration: string;
  /** The words of the narration that name the ledger. */
  key: string;
  amount: number;
  balance: number;
  ledger: string;
  type: 'Payment' | 'Receipt' | 'Contra';
}
export const OPENING = 200_000;
export const ROWS: SampleRow[] = [
  {
    date: '01 Nov',
    narration: 'UPI/DR/409812345678/SHARMA TRADERS/HDFC/sharma@okhdfc/Payment',
    key: 'SHARMA TRADERS',
    amount: -12_400,
    balance: 187_600,
    ledger: 'Sharma Traders',
    type: 'Payment',
  },
  {
    date: '02 Nov',
    narration: 'NEFT CR-ICIC0000123-MEHTA EXPORTS PVT LTD-INV 204',
    key: 'MEHTA EXPORTS PVT LTD',
    amount: 64_000,
    balance: 251_600,
    ledger: 'Mehta Exports Pvt Ltd',
    type: 'Receipt',
  },
  {
    date: '03 Nov',
    narration: 'ATM WDL-S1ANPU12-ANDHERI EAST',
    key: 'ATM',
    amount: -10_000,
    balance: 241_600,
    ledger: 'Cash',
    type: 'Contra',
  },
  {
    date: '04 Nov',
    narration: 'SMS CHGS JUL-SEP 26 INCL GST',
    key: 'CHGS',
    amount: -17.7,
    balance: 241_582.3,
    ledger: 'Bank Charges',
    type: 'Payment',
  },
  {
    date: '05 Nov',
    narration: 'IMPS/P2A/509812345678/LOTUS PHARMACY/UTIB',
    key: 'LOTUS PHARMACY',
    amount: -8_250,
    balance: 233_332.3,
    ledger: 'Lotus Pharmacy',
    type: 'Payment',
  },
  {
    date: '05 Nov',
    narration: 'TRF 88120',
    key: '',
    amount: 1_500,
    balance: 234_832.3,
    ledger: 'Suspense',
    type: 'Receipt',
  },
];
const format = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (n: number) => format.format(Math.abs(n));
/** The balance before a row: the row above it, or the opening balance. */
export const before = (i: number) => (i ? ROWS[i - 1]!.balance : OPENING);

/** Ready-made narrations for the box where visitors type their own. */
export const TRY = [
  'UPI-ANNAPURNA STORES-annapurna@ybl-YESB0000001-409812345679-RENT',
  'ACH D- KAVERI TEXTILES-00012345',
  'INT PD 01-07-26 TO 30-09-26',
  'POS 416021XXXXXX1234 KAVERI TEXTILES MUMBAI',
  'TRF 88120',
];
