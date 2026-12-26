import { createRequire } from 'node:module';

/**
 * Two synthetic months of one bank account: the statement as a bank exports it, and the ledger as Tally exports it.
 * Every name, number and amount is invented. The expected results are written down here, not taken from the tool.
 */
const X = createRequire(import.meta.url)('../../statement-to-tally/lib/xlsx.full.min.js') as {
  utils: {
    book_new(): object;
    aoa_to_sheet(rows: unknown[][], o?: object): object;
    book_append_sheet(book: object, sheet: object, name: string): void;
  };
  write(book: object, o: object): Buffer;
};
/** Rupees above zero came in. `ref` is a cheque or transfer number, `no` a voucher number. */
interface Line {
  day: number;
  text: string;
  amount: number;
  ref?: string;
}
interface Month {
  month: string;
  bank: Line[];
  books: Line[];
}
const OPENING = 250_000;
const both: { bank: Line; books: Line }[] = [];
const pay = (n: number, text: string, amount: number, late: number, ref = '') =>
  both.push({
    bank: {
      day: Math.min(n + late, 30),
      text: `${amount > 0 ? 'NEFT CR' : 'NEFT DR'}-${text.toUpperCase()}`,
      amount,
      ref,
    },
    books: { day: n, text, amount },
  });
const PEOPLE = [
  'Sahyadri Stationers',
  'Nandi Software',
  'Godavari Hardware',
  'Konkan Logistics',
  'Kaveri Foods',
];
for (let i = 0; i < 25; i++)
  pay(1 + i, PEOPLE[i % 5]!, (i % 3 === 0 ? 1 : -1) * (4_150.25 + i * 311.5), i % 4, `N3052600${10_000 + i}`);

const october: Month = {
  month: '2026-10',
  bank: [
    { day: 6, text: 'NEFT CR-KAVERI FOODS', amount: 18_000, ref: 'N275260000001' },
    { day: 30, text: 'SMS CHARGES', amount: -17.7 }, // booked in November
  ],
  books: [
    { day: 5, text: 'Kaveri Foods', amount: 18_000 },
    { day: 28, text: 'Sharma Rent', amount: -22_000, ref: '000451' }, // the bank pays this cheque in November
  ],
};
const november: Month = {
  month: '2026-11',
  bank: [
    ...both.map((b) => b.bank),
    { day: 4, text: 'CHQ PAID-CTS SHARMA', amount: -22_000, ref: '000451' },
    { day: 12, text: 'CASH DEP', amount: 7_000 },
    { day: 13, text: 'CASH DEP', amount: 7_000 },
    { day: 18, text: 'CLG CHQ DEP 3 INSTRUMENTS', amount: 61_250 },
    { day: 20, text: 'UPI-CITY COURIER', amount: -940 },
    { day: 22, text: 'NEFT DR-REFUND', amount: -5_555 },
    { day: 28, text: 'QUARTERLY INTEREST', amount: 1_311.4 },
    { day: 30, text: 'SERVICE CHARGES', amount: -590 },
  ],
  books: [
    ...both.map((b) => b.books),
    { day: 2, text: 'Bank Charges', amount: -17.7 },
    { day: 12, text: 'Cash', amount: 7_000 },
    { day: 13, text: 'Cash', amount: 7_000 },
    { day: 17, text: 'Kaveri Foods', amount: 20_000 },
    { day: 17, text: 'Nandi Software', amount: 30_000 },
    { day: 17, text: 'Konkan Logistics', amount: 11_250 },
    { day: 20, text: 'Printing', amount: -940 },
    { day: 21, text: 'Postage', amount: -940 },
    { day: 22, text: 'Refund to a customer', amount: 5_555 }, // booked on the wrong side
    { day: 27, text: 'Mehta and Sons', amount: -31_000, ref: '000452' },
    { day: 30, text: 'Kaveri Foods', amount: 12_400, ref: '778812' },
  ],
};
/** What a correct comparison of November finds, with October's open entries brought along. */
export const NOVEMBER = {
  match: 25 + 2 + 2, // 25 payments, both of October's entries, and two equal cash deposits
  possible: 2, // the three cheques that were paid in together, and one of two equal small payments
  bank: 3, // refund, interest, charges
  books: 4, // the other small payment, refund on the wrong side, a cheque and a deposit under way
};
const total = (l: Line[]) => Math.round(l.reduce((n, x) => n + x.amount * 100, 0));
export const CLOSING = {
  october: { bank: OPENING * 100 + total(october.bank), books: OPENING * 100 + total(october.books) },
  november: {
    bank: OPENING * 100 + total(october.bank) + total(november.bank),
    books: OPENING * 100 + total(october.books) + total(november.books),
  },
};

const two = (n: number) => String(n).padStart(2, '0');
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function file(name: string, rows: unknown[][]) {
  const book = X.utils.book_new();
  X.utils.book_append_sheet(book, X.utils.aoa_to_sheet(rows), 'Sheet1');
  return { name, mimeType: XLSX, buffer: Buffer.from(X.write(book, { type: 'buffer', bookType: 'xlsx' })) };
}
const sorted = (l: Line[]) => [...l].sort((a, b) => a.day - b.day);
export const MONTHS = { october, november };

export function statementFile(which: keyof typeof MONTHS) {
  const m = MONTHS[which];
  const [y, mm] = m.month.split('-') as [string, string];
  let balance = which === 'october' ? OPENING * 100 : CLOSING.october.bank;
  const lines = sorted(m.bank).map((l) => {
    balance += Math.round(l.amount * 100);
    const date = `${two(l.day)}/${mm}/${y.slice(2)}`;
    return [
      date,
      l.text,
      l.ref ?? '',
      date,
      l.amount < 0 ? -l.amount : '',
      l.amount > 0 ? l.amount : '',
      balance / 100,
    ];
  });
  return file(`Statement ${m.month}.xlsx`, [
    ['EXAMPLE BANK Ltd.'],
    ['Account No : 0000 0000 1234', '', '', 'Currency : INR'],
    [],
    ['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance'],
    ...lines,
    [],
    ['STATEMENT SUMMARY :-'],
  ]);
}
export function ledgerFile(which: keyof typeof MONTHS) {
  const m = MONTHS[which];
  const [y, mm] = m.month.split('-') as [string, string];
  const name = { '10': 'Oct', '11': 'Nov' }[mm]!;
  const opening = (which === 'october' ? OPENING * 100 : CLOSING.october.books) / 100;
  const closing = CLOSING[which].books / 100;
  return file(`Example Bank ledger ${m.month}.xlsx`, [
    ['Demo Traders Pvt Ltd'],
    ['Example Bank'],
    ['Ledger Account'],
    [`1-${name}-${y.slice(2)} to 30-${name}-${y.slice(2)}`],
    [],
    ['Date', 'Particulars', '', 'Vch Type', 'Vch No.', 'Debit', 'Credit'],
    [`1-${name}-${y.slice(2)}`, 'To', 'Opening Balance', '', '', opening, ''],
    ...sorted(m.books).flatMap((l, i) => [
      [
        `${l.day}-${name}-${y.slice(2)}`,
        l.amount > 0 ? 'To' : 'By',
        l.text,
        l.amount > 0 ? 'Receipt' : 'Payment',
        i + 1,
        l.amount > 0 ? l.amount : '',
        l.amount < 0 ? -l.amount : '',
      ],
      ...(l.ref ? [['', '', `Ch. No. : ${l.ref}`]] : []),
    ]),
    ['', 'By', 'Closing Balance', '', '', '', closing],
  ]);
}
