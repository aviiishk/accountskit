import { describe, expect, it } from 'vitest';
import {
  checkInvoice,
  DEFAULT_LEDGERS,
  doubtful,
  formatMinor,
  gstinCheckDigit,
  invoiceEntries,
  invoiceLedgers,
  invoiceVoucher,
  isGstin,
  minorToText,
  numberKey,
  parseMinor,
  percentOf,
  readDate,
  readInvoice,
  repairGstin,
  stateCode,
  sumMinor,
  supplierKey,
  tallyLedgers,
  tallyVouchers,
  timesPrice,
  toCsv,
  type InvoiceData,
  type PageText,
} from '@accountskit/accounting';

const gstin = (first14: string) => first14 + gstinCheckDigit(first14);
const SELLER = gstin('27AABCS1429B1Z');
const BUYER = gstin('27AAGCD5678K1Z');
const FAR = gstin('29AAFCN9012M1Z');

/** A page of text pieces: [x, y, text, size]. Every word gets the place it would have in print. */
const page = (pieces: [number, number, string, number?][], c = 1): PageText => ({
  width: 595,
  height: 842,
  scanned: c < 1,
  words: pieces.flatMap(([x, y, text, size = 10]) => {
    let at = x;
    return text.split(' ').map((t) => {
      const word = { t, x: at, y, w: t.length * size * 0.5, h: size, c };
      at += word.w + size * 0.3;
      return word;
    });
  }),
});
const local: [number, number, string, number?][] = [
  [230, 30, 'TAX INVOICE', 14],
  [40, 60, 'Sahyadri Stationers Pvt Ltd', 16],
  [40, 82, '12 Market Road, Pune 411001'],
  [40, 96, `GSTIN: ${SELLER}`],
  [350, 60, 'Invoice No: SS/2026-27/0148'],
  [350, 76, 'Invoice Date: 05/12/2026'],
  [350, 92, 'Due Date: 04/01/2027'],
  [350, 108, 'Place of Supply: Maharashtra (27)'],
  [40, 140, 'Bill To'],
  [40, 156, 'Demo Traders Pvt Ltd', 11],
  [40, 172, `GSTIN: ${BUYER}`],
  [40, 220, 'No.'],
  [70, 220, 'Description'],
  [270, 220, 'HSN'],
  [330, 220, 'Qty'],
  [380, 220, 'Rate'],
  [440, 220, 'GST %'],
  [500, 220, 'Amount'],
  [40, 240, '1'],
  [70, 240, 'A4 copier paper 75 gsm'],
  [270, 240, '4802'],
  [330, 240, '20'],
  [375, 240, '245.50'],
  [445, 240, '18%'],
  [495, 240, '4,910.00'],
  [70, 253, 'ream of 500 sheets'],
  [40, 270, '2'],
  [70, 270, 'Box file, blue'],
  [270, 270, '4820'],
  [330, 270, '15'],
  [380, 270, '62.00'],
  [445, 270, '18%'],
  [500, 270, '930.00'],
  [380, 310, 'Taxable Amount'],
  [495, 310, '5,840.00'],
  [380, 326, 'CGST @ 9%'],
  [500, 326, '525.60'],
  [380, 342, 'SGST @ 9%'],
  [500, 342, '525.60'],
  [380, 358, 'Round Off'],
  [510, 358, '-0.20'],
  [380, 378, 'Grand Total', 12],
  [480, 378, 'Rs. 6,891.00', 12],
  [40, 400, 'Amount in words: Rupees Six Thousand Eight Hundred Ninety One Only'],
  [380, 450, 'For Sahyadri Stationers Pvt Ltd'],
];
const today = { today: '2026-12-26', currency: 'INR' };
const read = () => readInvoice([page(local)]).data;

describe('amounts', () => {
  it('stays exact where floating point does not', () => {
    expect(parseMinor('0.1')! + parseMinor('0.2')!).toBe(30);
    expect(timesPrice('1.005', '100')).toBe(10050);
    expect(timesPrice('3', '33.3333')).toBe(10000);
    expect(timesPrice('-1', '0.005')).toBe(-1);
    expect(percentOf(100_50, '18')).toBe(18_09);
    expect(percentOf(33, '2.5')).toBe(1);
    expect(parseMinor('1,23,45,678.90')).toBe(1234567890);
  });
  it('refuses what is not an amount', () => {
    for (const bad of ['', 'abc', '1.234', '1e5', '--1', '.5', '99999999999999999'])
      expect(parseMinor(bad)).toBeNull();
    expect(parseMinor('1.500')).toBe(150);
  });
  it('writes Indian groups and plain text', () => {
    expect(formatMinor(1234567890)).toBe('1,23,45,678.90');
    expect(formatMinor(-5)).toBe('-0.05');
    expect(minorToText(100000)).toBe('1000.00');
  });
});

describe('GSTIN', () => {
  it('checks shape, state and check digit', () => {
    // The example number that the GST portal's own documents use.
    expect(isGstin('27AAPFU0939F1ZV')).toBe(true);
    expect(isGstin('27AAPFU0939F1ZW')).toBe(false);
    expect(isGstin(gstin('99AABCS1429B1Z'))).toBe(false);
  });
  it('repairs a scan only when the check digit agrees', () => {
    expect(repairGstin('27AAPFUO939FIZV')).toBe('27AAPFU0939F1ZV');
    expect(repairGstin('Z7AAPFU0939F1ZV')).toBe('27AAPFU0939F1ZV');
    expect(repairGstin('27AAPFU0938F1ZV')).toBeNull();
    expect(repairGstin('27TAAPFU0939F1ZV')).toBe('27AAPFU0939F1ZV');
    expect(repairGstin('27AAPFU0939F1ZVX9')).toBeNull();
  });
  it('knows states by name and by code', () => {
    expect(stateCode('Maharashtra (27)')).toBe('27');
    expect(stateCode('29-Karnataka')).toBe('29');
    expect(stateCode('33')).toBe('33');
    expect(stateCode('Atlantis')).toBeNull();
  });
});

describe('dates', () => {
  it.each([
    ['05/12/2026', '2026-12-05'],
    ['5-Dec-26', '2026-12-05'],
    ['5th December, 2026', '2026-12-05'],
    ['December 5, 2026', '2026-12-05'],
    ['2026-12-05', '2026-12-05'],
    ['05.12.26', '2026-12-05'],
    ['31/02/2026', null],
    ['no date', null],
  ])('%s', (text, iso) => expect(readDate(text)).toBe(iso));
});

describe('reading an invoice', () => {
  it('finds every field of a local invoice', () => {
    const r = readInvoice([page(local)]);
    expect(r.data).toMatchObject({
      supplierName: 'Sahyadri Stationers Pvt Ltd',
      supplierGstin: SELLER,
      buyerGstin: BUYER,
      invoiceNumber: 'SS/2026-27/0148',
      invoiceDate: '2026-12-05',
      dueDate: '2027-01-04',
      placeOfSupply: '27',
      currency: 'INR',
      taxable: 584000,
      cgst: 52560,
      sgst: 52560,
      igst: 0,
      roundOff: -20,
      total: 689100,
    });
    expect(r.data.lines).toEqual([
      {
        description: 'A4 copier paper 75 gsm ream of 500 sheets',
        hsn: '4802',
        quantity: '20',
        unit: null,
        unitPrice: '245.50',
        amount: 491000,
        gstRate: '18',
        ledger: null,
      },
      expect.objectContaining({ description: 'Box file, blue', quantity: '15', amount: 93000 }),
    ]);
    expect(doubtful(r)).toEqual([]);
    expect(checkInvoice(r.data, today)).toEqual([]);
    const [x, y] = r.fields.invoiceNumber!.box;
    expect(x).toBeGreaterThan(0.5);
    expect(y).toBeCloseTo(60 / 842, 2);
  });

  it('asks for a comparison when the amounts do not add up', () => {
    const wrong = local.map((p) => (p[2] === '5,840.00' ? [p[0], p[1], '5,340.00'] : p)) as typeof local;
    const r = readInvoice([page(wrong)]);
    expect(doubtful(r)).toEqual(expect.arrayContaining(['taxable', 'total', 'lines']));
    expect(checkInvoice(r.data, today).map((i) => i.code)).toEqual(
      expect.arrayContaining(['LINES_SUM', 'TOTAL_SUM']),
    );
  });

  it('asks for a comparison when OCR was unsure', () => {
    const r = readInvoice([page(local, 0.6)]);
    expect(doubtful(r)).toEqual(expect.arrayContaining(['supplierName', 'invoiceNumber', 'invoiceDate']));
    // The check digit and the sums prove these, whatever OCR thought.
    expect(doubtful(r)).not.toContain('supplierGstin');
    expect(doubtful(r)).not.toContain('total');
  });

  it('takes amounts before tax when the table also has a total with tax', () => {
    const r = readInvoice([
      page([
        [40, 40, 'Nandi Software Services LLP', 18],
        [40, 64, `GSTIN ${FAR}`],
        [40, 90, 'Invoice #'],
        [140, 90, 'NSS-771'],
        [40, 106, 'Dated'],
        [140, 106, '12 Nov 2026'],
        [40, 140, 'Billed To: Demo Traders Pvt Ltd'],
        [40, 156, BUYER],
        [40, 200, 'Particulars'],
        [220, 200, 'SAC'],
        [280, 200, 'Taxable Value'],
        [380, 200, 'IGST'],
        [480, 200, 'Total'],
        [40, 220, 'Hosting, November'],
        [220, 220, '998315'],
        [285, 220, '10,000.00'],
        [380, 220, '1,800.00'],
        [475, 220, '11,800.00'],
        [40, 236, 'Support'],
        [220, 236, '998313'],
        [290, 236, '2,500.00'],
        [380, 236, '450.00'],
        [475, 236, '2,950.00'],
        [40, 260, 'Total'],
        [285, 260, '12,500.00'],
        [380, 260, '2,250.00'],
        [475, 260, '14,750.00'],
        [350, 290, 'Sub Total'],
        [475, 290, '12,500.00'],
        [350, 306, 'IGST 18%'],
        [475, 306, '2,250.00'],
        [350, 322, 'Total Amount'],
        [475, 322, '14,750.00'],
      ]),
    ]);
    expect(r.data).toMatchObject({
      supplierName: 'Nandi Software Services LLP',
      supplierGstin: FAR,
      buyerGstin: BUYER,
      invoiceNumber: 'NSS-771',
      invoiceDate: '2026-11-12',
      taxable: 1250000,
      igst: 225000,
      cgst: 0,
      total: 1475000,
    });
    expect(r.data.lines.map((l) => [l.description, l.hsn, l.amount, l.gstRate])).toEqual([
      ['Hosting, November', '998315', 1000000, '18'],
      ['Support', '998313', 250000, '18'],
    ]);
    expect(checkInvoice(r.data, today)).toEqual([]);
  });

  it('joins a table that goes on over the page', () => {
    const head: typeof local = [
      [40, 200, 'Description'],
      [300, 200, 'Qty'],
      [380, 200, 'Price'],
      [480, 200, 'Amount'],
    ];
    const r = readInvoice([
      page([
        [40, 40, 'Bill No. 88'],
        [40, 60, 'Date: 01-12-2026'],
        ...head,
        [40, 220, 'Pens'],
        [300, 220, '2'],
        [380, 220, '10.00'],
        [480, 220, '20.00'],
      ]),
      page([
        ...head,
        [40, 220, 'Ink'],
        [300, 220, '1'],
        [380, 220, '30.00'],
        [480, 220, '30.00'],
        [380, 260, 'Total'],
        [480, 260, '50.00'],
      ]),
    ]);
    expect(r.data.lines.map((l) => l.description)).toEqual(['Pens', 'Ink']);
    expect(r.data).toMatchObject({ invoiceNumber: '88', taxable: 5000, total: 5000 });
  });

  it('reads nothing from an empty or unrelated page, without failing', () => {
    expect(readInvoice([]).data.total).toBe(0);
    const r = readInvoice([
      page([
        [40, 40, 'Minutes of the meeting'],
        [40, 60, 'Nothing to pay here'],
      ]),
    ]);
    expect(r.data.lines).toEqual([]);
    expect(checkInvoice(r.data, today).filter((i) => i.level === 'error').length).toBeGreaterThan(3);
  });
});

describe('checking an invoice', () => {
  const codes = (change: Partial<InvoiceData>, company?: string) =>
    checkInvoice({ ...read(), ...change }, { ...today, companyGstin: company ?? null }).map((i) => i.code);
  it('names what is missing', () => {
    expect(codes({ supplierName: ' ', invoiceNumber: '', invoiceDate: null })).toEqual([
      'SUPPLIER_MISSING',
      'NUMBER_MISSING',
      'DATE_MISSING',
    ]);
  });
  it('checks the kind of tax', () => {
    expect(codes({ igst: 105120 })).toContain('BOTH_KINDS');
    expect(codes({ cgst: 52500, sgst: 52620 })).toContain('HALVES');
    expect(codes({ igst: 105120, cgst: 0, sgst: 0 })).toEqual(['STATES']);
    expect(codes({ placeOfSupply: '29' })).toEqual(['STATES']);
    expect(codes({ supplierGstin: null })).toEqual(['TAX_WITHOUT_GSTIN']);
  });
  it('notices a wrong rate, date, currency and buyer', () => {
    expect(codes({ lines: read().lines.map((l) => ({ ...l, gstRate: '12' })) })).toEqual(['TAX_RATE']);
    expect(codes({ invoiceDate: '2027-01-02' })).toEqual(['DATE_FUTURE']);
    expect(codes({ currency: 'USD' })).toEqual(['CURRENCY']);
    expect(codes({}, FAR)).toEqual(['OTHER_BUYER']);
    expect(codes({}, SELLER)).toContain('OWN_GSTIN');
  });
  it('sees one number and one supplier in different spellings', () => {
    expect(numberKey('INV/001-26')).toBe(numberKey('inv 00126'));
    expect(supplierKey('M/s Asha Traders Pvt. Ltd.')).toBe(supplierKey('asha traders'));
  });
});

describe('accounting entries and files', () => {
  it('always adds up to zero and joins amounts of one ledger', () => {
    const d = read();
    const e = invoiceEntries(d, DEFAULT_LEDGERS);
    expect(sumMinor(e.map((v) => v.amount))).toBe(0);
    expect(e).toEqual([
      { ledger: 'Purchases', amount: 584000 },
      { ledger: 'Input CGST', amount: 52560 },
      { ledger: 'Input SGST', amount: 52560 },
      { ledger: 'Round Off', amount: -20 },
      { ledger: 'Sahyadri Stationers Pvt Ltd', amount: -689100, party: true, bill: 'SS/2026-27/0148' },
    ]);
    d.lines[1]!.ledger = 'Office expenses';
    expect(invoiceEntries(d, DEFAULT_LEDGERS).slice(0, 2)).toEqual([
      { ledger: 'Purchases', amount: 491000 },
      { ledger: 'Office expenses', amount: 93000 },
    ]);
  });
  it('writes vouchers that Tally can read, with everything escaped', () => {
    const d = { ...read(), supplierName: 'Asha & Sons <Pune>\u0001' };
    const xml = tallyVouchers([invoiceVoucher('ak-1', d, DEFAULT_LEDGERS)], 'Demo "Books"');
    expect(xml).toContain('Asha &amp; Sons &lt;Pune&gt;');
    expect(xml).not.toContain('\u0001');
    expect(xml).toContain('<SVCURRENTCOMPANY>Demo &quot;Books&quot;</SVCURRENTCOMPANY>');
    expect(xml).toContain('<GUID>ak-1</GUID>');
    expect(xml).toContain('<DATE>20261205</DATE>');
    // Debits are negative in Tally's files; together all entries are zero.
    const amounts = [...xml.matchAll(/<\/ISLASTDEEMEDPOSITIVE>\s*<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g)].map(
      (m) => m[1],
    );
    expect(amounts).toEqual(['-5840.00', '-525.60', '-525.60', '0.20', '6891.00']);
    expect(xml).toMatch(/<BILLTYPE>New Ref<\/BILLTYPE>\s*<AMOUNT>6891.00<\/AMOUNT>/);
    const ledgers = tallyLedgers(invoiceLedgers([d], DEFAULT_LEDGERS));
    expect(ledgers).toMatch(/Asha &amp; Sons[\s\S]*Sundry Creditors[\s\S]*Maharashtra/);
    expect(ledgers.match(/<LEDGER /g)).toHaveLength(5);
  });
  it('refuses a voucher that does not add up', () => {
    const v = invoiceVoucher('x', { ...read(), total: 1 }, DEFAULT_LEDGERS);
    expect(() => tallyVouchers([v])).toThrow();
  });
  it('writes a CSV that cannot start a formula', () => {
    expect(
      toCsv(
        ['a', 'b'],
        [
          ['=HYPERLINK("x")', -5],
          ['-0.20', 'x,y'],
        ],
      ),
    ).toBe('\ufeffa,b\r\n"\'=HYPERLINK(""x"")",-5\r\n-0.20,"x,y"\r\n');
  });
});
