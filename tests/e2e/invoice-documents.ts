import type { Browser } from '@playwright/test';
import { formatMinor, gstinCheckDigit, percentOf, sumMinor, timesPrice } from '@accountskit/accounting';

/**
 * Synthetic purchase invoices. Every company, number and amount is invented; the browser draws them, so no document has
 * to be stored in the repository. The amounts are calculated here from quantity and price, apart from the reader's code
 * paths, and each document says what a correct reading must find.
 */
const gstin = (v: string) => v + gstinCheckDigit(v);
export const BUYER = gstin('27AAGCD5678K1Z');
const buyer = { name: 'Demo Traders Pvt Ltd', gstin: BUYER, address: '4 Station Road, Pune 411001' };

export interface Expected {
  supplierName: string;
  supplierGstin: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  lines: { description: string; amount: number }[];
}
interface Line {
  d: string;
  hsn: string;
  q: string;
  u: string;
  p: string;
  rate: string;
  off?: number;
}
interface Bill {
  supplier: string;
  gstin: string | null;
  address: string;
  number: string;
  date: [iso: string, shown: string];
  far?: boolean;
  lines: Line[];
}
function totals(b: Bill) {
  const amounts = b.lines.map((l) => timesPrice(l.q, l.p)! - (l.off ?? 0));
  const taxable = sumMinor(amounts);
  const rates = [...new Set(b.lines.map((l) => l.rate))].map((rate) => {
    const base = sumMinor(amounts.filter((_, i) => b.lines[i]!.rate === rate));
    const half = b.gstin && !b.far ? percentOf(base, String(Number(rate) / 2))! : 0;
    return { rate, base, half, whole: b.gstin && b.far ? percentOf(base, rate)! : 0 };
  });
  const [half, igst] = [sumMinor(rates.map((r) => r.half)), sumMinor(rates.map((r) => r.whole))];
  const exact = taxable + 2 * half + igst;
  const total = Math.round(exact / 100) * 100;
  const expected: Expected = {
    supplierName: b.supplier,
    supplierGstin: b.gstin,
    invoiceNumber: b.number,
    invoiceDate: b.date[0],
    taxable,
    cgst: half,
    sgst: half,
    igst,
    roundOff: total - exact,
    total,
    lines: b.lines.map((l, i) => ({ description: l.d, amount: amounts[i]! })),
  };
  return { amounts, rates, expected };
}
const m = formatMinor;
const page = (css: string, body: string) =>
  `<!doctype html><meta charset="utf-8"><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{margin:0;font:12px/1.45 Arial,Helvetica,sans-serif;color:#111}table{width:100%;border-collapse:collapse}td,th{padding:5px 6px;text-align:left;vertical-align:top}.r{text-align:right}h1,h2,p{margin:0}${css}</style>${body}`;
const cells = (list: (string | number)[], tag = 'td', right: number[] = []) =>
  `<tr>${list.map((v, i) => `<${tag}${right.includes(i) ? ' class="r"' : ''}>${v}</${tag}>`).join('')}</tr>`;

/** Ruled table, CGST and SGST below it, round-off, signature line. */
function classic(b: Bill, currency = 'Rs. ') {
  const { amounts, rates, expected: e } = totals(b);
  return page(
    'h1{font-size:15px;text-align:center}h2{font-size:20px}table.l td,table.l th{border:1px solid #444}.t{width:46%;margin-left:auto}.top td{width:50%}',
    `<h1>TAX INVOICE</h1><p class="r" style="font-size:10px">(Original for Recipient)</p>
     <table class="top"><tr><td><h2>${b.supplier}</h2><p>${b.address}</p>${b.gstin ? `<p>GSTIN: ${b.gstin}</p>` : ''}<p>Phone: 020 5550 0148</p></td>
     <td><p>Invoice No: <b>${b.number}</b></p><p>Invoice Date: ${b.date[1]}</p><p>Place of Supply: Maharashtra (27)</p><p>PO No: 4471 dated 28/11/2026</p></td></tr>
     <tr><td><b>Bill To</b><p>${buyer.name}</p><p>${buyer.address}</p><p>GSTIN: ${buyer.gstin}</p></td><td><b>Ship To</b><p>${buyer.name}</p><p>Godown 2, Pune 411004</p></td></tr></table>
     <table class="l">${cells(['Sl No', 'Description of Goods', 'HSN/SAC', 'Qty', 'Unit', 'Rate', 'Amount'], 'th', [3, 5, 6])}
     ${b.lines.map((l, i) => cells([i + 1, l.d, l.hsn, l.q, l.u, m(timesPrice(l.p, '1')!), m(amounts[i]!)], 'td', [3, 5, 6])).join('')}</table>
     <table class="t">${cells(['Taxable Amount', m(e.taxable)], 'td', [1])}
     ${rates.map((r) => (b.far ? cells([`IGST @ ${r.rate}%`, m(r.whole)], 'td', [1]) : cells([`CGST @ ${Number(r.rate) / 2}%`, m(r.half)], 'td', [1]) + cells([`SGST @ ${Number(r.rate) / 2}%`, m(r.half)], 'td', [1]))).join('')}
     ${e.roundOff ? cells(['Round Off', m(e.roundOff)], 'td', [1]) : ''}${cells(['<b>Grand Total</b>', `<b>${currency}${m(e.total)}</b>`], 'td', [1])}</table>
     <p style="margin-top:14px">Amount in words: as stated above. Subject to Pune jurisdiction.</p>
     <p>Bank: Example Bank, A/c 000111222333, IFSC EXMP0000148</p>
     <p class="r" style="margin-top:36px">For ${b.supplier}</p><p class="r">Authorised Signatory</p>`,
  );
}
/** No rules, tax columns inside the table, details on the right, another order of blocks. */
function modern(b: Bill, currency = '₹') {
  const { amounts, expected: e } = totals(b);
  return page(
    'body{color:#223}h2{font-size:24px;color:#134}.g{display:flex;justify-content:space-between;margin-bottom:22px}th{border-bottom:2px solid #134;font-size:11px}td{border-bottom:1px solid #dde}.d{display:grid;grid-template-columns:auto auto;gap:2px 18px}',
    `<div class="g"><div><h2>${b.supplier}</h2><p>${b.address}</p><p>GSTIN ${b.gstin}</p></div><div style="font-size:26px;color:#889">Invoice</div></div>
     <div class="g"><div><p style="color:#889">Billed to</p><p><b>${buyer.name}</b></p><p>${buyer.address}</p><p>GSTIN ${buyer.gstin}</p></div>
     <div class="d"><span>Invoice number</span><b>${b.number}</b><span>Date of issue</span><b>${b.date[1]}</b><span>Place of supply</span><b>27-Maharashtra</b></div></div>
     <table>${cells(['Particulars', 'SAC', 'Qty', 'Unit price', 'Taxable value', b.far ? 'IGST' : 'GST', 'Total'], 'th', [2, 3, 4, 5, 6])}
     ${b.lines
       .map((l, i) => {
         const tax = percentOf(amounts[i]!, l.rate)!;
         return cells(
           [l.d, l.hsn, l.q, m(timesPrice(l.p, '1')!), m(amounts[i]!), m(tax), m(amounts[i]! + tax)],
           'td',
           [2, 3, 4, 5, 6],
         );
       })
       .join('')}</table>
     <table style="width:44%;margin:16px 0 0 auto">${cells(['Subtotal', m(e.taxable)], 'td', [1])}${b.far ? cells([`IGST (${b.lines[0]!.rate}%)`, m(e.igst)], 'td', [1]) : cells(['CGST', m(e.cgst)], 'td', [1]) + cells(['SGST', m(e.sgst)], 'td', [1])}
     ${e.roundOff ? cells(['Rounding off', m(e.roundOff)], 'td', [1]) : ''}${cells(['<b>Total due</b>', `<b>${currency}${m(e.total)}</b>`], 'td', [1])}</table>
     <p style="margin-top:30px">Thank you for your business.</p>`,
  );
}
/** Discount, rate and amount of both taxes for each line, headings of two lines, and a tax summary under the table. */
function detailed(b: Bill) {
  const { amounts, rates, expected: e } = totals(b);
  const half = (l: Line) => String(Number(l.rate) / 2);
  const R = [2, 3, 4, 5, 6, 7, 8, 9];
  return page(
    'body{font-size:10.5px}table.l td,table.l th{border:1px solid #999}h2{font-size:17px}.b{border:1px solid #999;padding:6px}.t{width:42%;margin:6px 0 0 auto}',
    `<div class="b"><p style="text-align:center"><b>GST INVOICE</b></p><h2>${b.supplier}</h2><p>${b.address}. State: Maharashtra, Code: 27</p><p>GSTIN/UIN: ${b.gstin} &nbsp; PAN: ${b.gstin!.slice(2, 12)}</p></div>
     <div class="b" style="display:flex;justify-content:space-between"><span>Invoice No. : ${b.number}</span><span>Dated : ${b.date[1]}</span><span>Due Date : 04-Jan-2027</span></div>
     <div class="b"><b>Buyer (Bill to)</b><p>${buyer.name}, ${buyer.address}</p><p>GSTIN/UIN: ${buyer.gstin}</p></div>
     <table class="l">${cells(['#', 'Item', 'HSN', 'Qty', 'Rate', 'Disc.', 'Taxable<br>Value', 'CGST<br>%', 'CGST<br>Amt', 'SGST<br>Amt'], 'th', R)}
     ${b.lines.map((l, i) => cells([i + 1, l.d, l.hsn, `${l.q} ${l.u}`, m(timesPrice(l.p, '1')!), m(l.off ?? 0), m(amounts[i]!), `${half(l)}%`, m(percentOf(amounts[i]!, half(l))!), m(percentOf(amounts[i]!, half(l))!)], 'td', R)).join('')}
     </table>
     <table class="t">${cells(['Total Taxable Value', m(e.taxable)], 'td', [1])}${rates.map((r) => cells([`CGST ${Number(r.rate) / 2}%`, m(r.half)], 'td', [1]) + cells([`SGST ${Number(r.rate) / 2}%`, m(r.half)], 'td', [1])).join('')}
     ${e.roundOff ? cells(['Rounded Off', (e.roundOff < 0 ? '(-) ' : '') + m(Math.abs(e.roundOff))], 'td', [1]) : ''}${cells(['<b>Invoice Total</b>', `<b>INR ${m(e.total)}</b>`], 'td', [1])}</table>
     <p style="margin-top:10px">Declaration: the particulars are true and correct.</p><p class="r" style="margin-top:20px">for ${b.supplier}</p>`,
  );
}
/** A shop that is not registered: no GST at all, few words. */
function plain(b: Bill) {
  const { amounts, expected: e } = totals(b);
  return page(
    'h2{font-size:22px;text-align:center}',
    `<h2>${b.supplier}</h2><p style="text-align:center">${b.address}</p><p style="display:flex;justify-content:space-between;margin:20px 0"><span>Bill No. ${b.number}</span><span>Date: ${b.date[1]}</span></p>
     <table>${cells(['Particulars', 'Qty', 'Rate', 'Amount'], 'th', [1, 2, 3])}${b.lines.map((l, i) => cells([l.d, l.q, m(timesPrice(l.p, '1')!), m(amounts[i]!)], 'td', [1, 2, 3])).join('')}
     ${cells(['<b>Total</b>', '', '', `<b>${m(e.total)}</b>`], 'td', [3])}</table>`,
  );
}

const stationer: Bill = {
  supplier: 'Sahyadri Stationers Pvt Ltd',
  gstin: gstin('27AABCS1429B1Z'),
  address: '12 Market Road, Pune 411002',
  number: 'SS/2026-27/0148',
  date: ['2026-12-05', '05/12/2026'],
  lines: [
    { d: 'A4 copier paper 75 gsm', hsn: '4802', q: '20', u: 'Ream', p: '245.50', rate: '18' },
    { d: 'Box file, blue', hsn: '4820', q: '15', u: 'Nos', p: '62', rate: '18' },
    { d: 'Gel pen, black, pack of 10', hsn: '9608', q: '8', u: 'Pack', p: '94.75', rate: '18' },
  ],
};
const software: Bill = {
  supplier: 'Nandi Software Services LLP',
  gstin: gstin('29AAFCN9012M1Z'),
  address: '88 Lake View, Bengaluru 560001',
  number: 'NSS-771',
  date: ['2026-11-12', '12 Nov 2026'],
  far: true,
  lines: [
    { d: 'Cloud hosting, November', hsn: '998315', q: '1', u: '', p: '10000', rate: '18' },
    { d: 'Support hours', hsn: '998313', q: '6.5', u: '', p: '1200', rate: '18' },
  ],
};
const hardware: Bill = {
  supplier: 'Godavari Hardware Mart',
  gstin: gstin('27AAKFG3344P1Z'),
  address: 'Plot 9, MIDC, Nashik 422007',
  number: 'GHM/1902',
  date: ['2026-12-05', '5-Dec-26'],
  lines: [
    { d: 'Steel bolts M8', hsn: '7318', q: '250', u: 'Pcs', p: '4.35', rate: '18', off: 8750 },
    { d: 'LED panel 18W', hsn: '9405', q: '12', u: 'Pcs', p: '389', rate: '12' },
    { d: 'Safety gloves', hsn: '4015', q: '40', u: 'Pair', p: '27.50', rate: '5', off: 10000 },
  ],
};
const grocer: Bill = {
  supplier: 'Asha General Stores',
  gstin: null,
  address: 'Main Bazaar, Satara',
  number: '318',
  date: ['2026-12-09', '09-12-2026'],
  lines: [
    { d: 'Tea powder 1 kg', hsn: '', q: '2', u: '', p: '420', rate: '0' },
    { d: 'Sugar 5 kg', hsn: '', q: '1', u: '', p: '235', rate: '0' },
  ],
};
const long: Bill = {
  ...stationer,
  number: 'SS/2026-27/0163',
  date: ['2026-12-18', '18/12/2026'],
  lines: Array.from({ length: 46 }, (_, i) => ({
    d: `Office item ${String.fromCharCode(65 + (i % 26))}${i + 1}`,
    hsn: '4820',
    q: String(1 + (i % 7)),
    u: 'Nos',
    p: `${35 + i * 3}.${i % 2 ? '50' : '00'}`,
    rate: '18',
  })),
};

export type Kind = 'pdf' | 'scan' | 'png' | 'photo';
export interface SyntheticInvoice {
  name: string;
  html: string;
  kind: Kind;
  expected: Expected;
}
export const INVOICES = {
  stationer: {
    name: 'sahyadri-0148.pdf',
    kind: 'pdf',
    html: classic(stationer),
    expected: totals(stationer).expected,
  },
  software: {
    name: 'nandi-771.pdf',
    kind: 'pdf',
    html: modern(software),
    expected: totals(software).expected,
  },
  hardware: {
    name: 'godavari-1902.pdf',
    kind: 'pdf',
    html: detailed(hardware),
    expected: totals(hardware).expected,
  },
  long: {
    name: 'sahyadri-0163-two-pages.pdf',
    kind: 'pdf',
    html: classic(long),
    expected: totals(long).expected,
  },
  scan: {
    name: 'sahyadri-0148-scan.pdf',
    kind: 'scan',
    html: classic(stationer),
    expected: totals(stationer).expected,
  },
  photo: {
    name: 'nandi-771-photo.jpg',
    kind: 'photo',
    html: modern(software),
    expected: totals(software).expected,
  },
  hardwareScan: {
    name: 'godavari-1902-scan.pdf',
    kind: 'scan',
    html: detailed(hardware),
    expected: totals(hardware).expected,
  },
  grocer: { name: 'asha-318.png', kind: 'png', html: plain(grocer), expected: totals(grocer).expected },
} satisfies Record<string, SyntheticInvoice>;

/** The stationer's invoice with a total that is 100.00 too high. */
export const WRONG_TOTAL: SyntheticInvoice = {
  ...INVOICES.stationer,
  name: 'wrong-total.pdf',
  html: INVOICES.stationer.html.replace(
    m(INVOICES.stationer.expected.total),
    m(INVOICES.stationer.expected.total + 10_000),
  ),
};

/** Draws the document. A scan is a picture inside a PDF, slightly turned, grey and soft, as from an office scanner. */
export async function draw(
  browser: Browser,
  doc: SyntheticInvoice,
): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const context = await browser.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
  try {
    const p = await context.newPage();
    const paper = (html: string) => html.replace('body{margin:0;', 'body{margin:0;padding:50px;');
    if (doc.kind === 'pdf') {
      await p.setContent(doc.html);
      return {
        name: doc.name,
        mimeType: 'application/pdf',
        buffer: await p.pdf({ preferCSSPageSize: true }),
      };
    }
    await p.setContent(paper(doc.html));
    if (doc.kind === 'png')
      return { name: doc.name, mimeType: 'image/png', buffer: await p.screenshot({ fullPage: true }) };
    const sheet = (await p.screenshot({ fullPage: true })).toString('base64');
    const [turn, look] =
      doc.kind === 'scan'
        ? [0.4, 'grayscale(1) contrast(.92) blur(.35px)']
        : [-0.7, 'brightness(.93) contrast(.9) blur(.4px)'];
    await p.setContent(
      `<style>@page{size:A4;margin:0}body{margin:0;background:${doc.kind === 'scan' ? '#fff' : '#cbbfae'}}img{display:block;width:794px;transform:rotate(${turn}deg);filter:${look}}</style><img src="data:image/png;base64,${sheet}">`,
    );
    await p.waitForFunction(() => document.images[0]!.complete);
    const picture = await p.screenshot({ type: 'jpeg', quality: 82 });
    if (doc.kind === 'photo') return { name: doc.name, mimeType: 'image/jpeg', buffer: picture };
    await p.setContent(
      `<style>@page{size:A4;margin:0}body{margin:0}img{display:block;width:210mm}</style><img src="data:image/jpeg;base64,${picture.toString('base64')}">`,
    );
    return { name: doc.name, mimeType: 'application/pdf', buffer: await p.pdf({ preferCSSPageSize: true }) };
  } finally {
    await context.close();
  }
}
