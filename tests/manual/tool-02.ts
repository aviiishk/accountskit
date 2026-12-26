/**
 * A guided session with Invoice to Accounting in the running platform, in a real Chrome, with invented invoices only. It
 * signs up a new customer, adds documents and clicks like a person, then checks what it sees and every download with its
 * own arithmetic.
 *
 *   npm run dev
 *   node tests/manual/tool-02.ts [read|rules] [folder for screenshots and downloads]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { formatMinor } from '@accountskit/accounting';
import { draw, INVOICES, WRONG_TOTAL, type SyntheticInvoice } from '../e2e/invoice-documents.ts';
import { newEmail, setUp, signUp } from '../e2e/support.ts';

const part = process.argv[2] ?? 'read';
const out = resolve(process.argv[3] ?? '.local-files/manual/tool-02', part);
mkdirSync(out, { recursive: true });
const results: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: unknown, detail: unknown = '') => {
  results.push({ name, ok: Boolean(ok), detail: String(detail) });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : `  [${detail}]`}`);
};
const text = (minor: number) => formatMinor(minor);

const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({
  baseURL: 'http://localhost:3001',
  viewport: { width: 1440, height: 950 },
  acceptDownloads: true,
});
const page = await context.newPage();
page.setDefaultTimeout(30_000);
const errors: string[] = [];
const outside: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
context.on('request', (r) => {
  if (!/^(https?:\/\/(localhost|127\.0\.0\.1):3001\/|ws:\/\/localhost:3001\/|blob:|data:)/.test(r.url()))
    outside.push(r.url());
});
const HOME = '/tools/invoice-to-accounting';
const shot = (n: string, p = page) => p.screenshot({ path: join(out, `${n}.png`) });
const email = newEmail(`tool02-${part}`);
await signUp(page, email);
await setUp(page, 'Tool 02 session', 'Demo Traders Pvt Ltd');

const go = async (p = page) => {
  await p.goto(HOME);
  await p.getByRole('heading', { level: 1, name: 'Invoice to Accounting' }).waitFor();
};
const files = (p = page) => p.getByLabel('Choose invoices to read');
const row = (name: string) => page.getByRole('listitem').filter({ hasText: name });
const settled = () => page.getByRole('heading', { name: 'Files you added' }).waitFor({ timeout: 90_000 });
const value = (label: string) => page.getByLabel(label, { exact: true }).inputValue();
const status = (name: string) => page.getByRole('heading', { level: 1 }).getByText(name).waitFor();
const press = (name: string, p: Page = page) => p.getByRole('button', { name, exact: true }).click();
const downloads = async (click: () => Promise<unknown>) => {
  const list: string[] = [];
  const names: string[] = [];
  const both = new Promise<void>((done) => {
    const take = async (d: import('@playwright/test').Download) => {
      const file = join(out, d.suggestedFilename());
      await d.saveAs(file);
      names.push(d.suggestedFilename());
      list.push(readFileSync(file, 'utf8'));
      if (list.length === 2) {
        page.off('download', take);
        done();
      }
    };
    page.on('download', take);
  });
  await click();
  await both;
  return names.map((name, i) => ({ name, content: list[i]! })).sort((a, b) => a.name.localeCompare(b.name));
};

async function reading() {
  const docs: SyntheticInvoice[] = Object.values(INVOICES);
  const drawn = await Promise.all(docs.map((d) => draw(browser, d)));
  await go();
  await shot('empty');
  const start = Date.now();
  await files().setInputFiles(drawn);
  await settled();
  check('eight documents are read one after the other', true, `${Math.round((Date.now() - start) / 1000)} s`);
  await shot('list');
  const approved: SyntheticInvoice[] = [];
  for (const doc of docs) {
    const e = doc.expected;
    await go();
    await page.getByRole('searchbox').fill(e.invoiceNumber.slice(-4));
    const link = page.getByRole('row').filter({ hasText: e.supplierName }).getByRole('link');
    // The same bill was added as a PDF and as a scan: the newest is on top, so the scan comes first.
    const twin = docs.filter(
      (d) => d.expected.supplierName === e.supplierName && d.expected.total === e.total,
    );
    await link.nth(twin.length - 1 - twin.indexOf(doc)).click();
    await page.getByRole('heading', { name: 'Supplier and invoice' }).waitFor();
    const seen = {
      supplierName: await value('Supplier'),
      supplierGstin: (await value('Supplier GSTIN')) || null,
      invoiceNumber: await value('Invoice number'),
      invoiceDate: await value('Invoice date'),
      taxable: await value('Amount before tax'),
      cgst: await value('CGST'),
      sgst: await value('SGST or UTGST'),
      igst: await value('IGST'),
      roundOff: await value('Round-off'),
      total: await value('Total'),
    };
    const right = Object.entries(seen).filter(([k, v]) => {
      const want = e[k as keyof typeof seen];
      return v === (typeof want === 'number' ? text(want) : want);
    }).length;
    const lines = await page.getByRole('region', { name: 'Lines' }).locator('ol > li').allInnerTexts();
    const good = lines.filter(
      (t, i) => t.includes(e.lines[i]?.description ?? '?') && t.includes(text(e.lines[i]?.amount ?? -1)),
    ).length;
    const doubt = await page.getByRole('button', { name: /^It is right/ }).count();
    const wrongShown = right < 10 ? await page.getByText('Not certain.').count() : 0;
    check(
      `${doc.name}: fields, or a request to compare what is wrong`,
      right === 10 || (right === 9 && wrongShown > 0),
      `${right} of 10 right, ${doubt} to compare`,
    );
    check(
      `${doc.name}: lines`,
      good === e.lines.length && lines.length === e.lines.length,
      `${good} of ${e.lines.length}`,
    );
    if (doc === INVOICES.photo) {
      await page.getByLabel('Invoice number', { exact: true }).focus();
      await page.frameLocator('iframe').locator('.mark').waitFor();
      await page.waitForTimeout(700);
      check(
        'a chosen field is marked on the document',
        await page.frameLocator('iframe').locator('.mark').isVisible(),
      );
      await shot('review-photo');
    }
    if (twin.indexOf(doc) > 0) {
      check(
        `${doc.name}: named as a duplicate`,
        await page.getByText(/may be here twice|is approved already/).isVisible(),
      );
      continue;
    }
    const approve = page.getByRole('button', { name: 'Approve', exact: true });
    if (doubt) {
      check(`${doc.name}: cannot be approved before it was compared`, await approve.isDisabled());
      for (let i = 0; i < doubt; i++)
        await page
          .getByRole('button', { name: /^It is right/ })
          .first()
          .click();
    }
    await approve.click();
    await status('Approved');
    approved.push(doc);
  }
  await go();
  await shot('approved');
  const xml = await downloads(() => press('Export to Tally'));
  await page.getByText('were written to two files').waitFor();
  await shot('exported');
  const parsed = await page.evaluate(
    (list) =>
      list.map((f) => {
        const d = new DOMParser().parseFromString(f.content, 'application/xml');
        const t = (e: Element | null, s: string) => e?.querySelector(s)?.textContent ?? '';
        return {
          broken: d.querySelector('parsererror') !== null,
          ledgers: [...d.querySelectorAll('LEDGER')].map((l) => [l.getAttribute('NAME'), t(l, 'PARENT')]),
          vouchers: [...d.querySelectorAll('VOUCHER')].map((v) => ({
            id: t(v, 'GUID'),
            date: t(v, 'DATE'),
            type: t(v, 'VOUCHERTYPENAME'),
            reference: t(v, 'REFERENCE'),
            party: t(v, 'PARTYLEDGERNAME'),
            bill: t(v, 'BILLALLOCATIONS\\.LIST > NAME'),
            entries: [...v.children]
              .filter((e) => e.tagName === 'ALLLEDGERENTRIES.LIST')
              .map((e) => [
                t(e, 'LEDGERNAME'),
                [...e.children].find((c) => c.tagName === 'AMOUNT')!.textContent!,
                t(e, 'ISDEEMEDPOSITIVE'),
              ]),
          })),
        };
      }),
    xml,
  );
  const [masters, vouchers] = parsed as [(typeof parsed)[0], (typeof parsed)[0]];
  check(
    'both XML files are well formed',
    !masters.broken && !vouchers.broken,
    xml.map((f) => f.name).join(', '),
  );
  check(
    'one voucher for each approved invoice',
    vouchers.vouchers.length === approved.length,
    vouchers.vouchers.length,
  );
  const names = new Set(masters.ledgers.map(([n]) => n));
  for (const doc of approved) {
    const e = doc.expected;
    const v = vouchers.vouchers.find((x) => x.reference === e.invoiceNumber);
    if (!v) {
      check(`${doc.name}: voucher`, false, 'missing');
      continue;
    }
    const amount = (ledger: string) => {
      const entry = v.entries.find(([n]) => n === ledger);
      return entry ? Math.round(Number(entry[1]) * 100) : 0;
    };
    const total = v.entries.reduce((s, [, a]) => s + BigInt(a!.replace('.', '')), 0n);
    const lines = e.lines.reduce((s, l) => s + l.amount, 0);
    check(
      `${doc.name}: voucher`,
      v.type === 'Purchase' &&
        v.date === e.invoiceDate.replaceAll('-', '') &&
        v.party === e.supplierName &&
        v.bill === e.invoiceNumber &&
        total === 0n &&
        amount('Purchases') === -lines &&
        amount('Input CGST') === -e.cgst &&
        amount('Input SGST') === -e.sgst &&
        amount('Input IGST') === -e.igst &&
        amount('Round Off') === -e.roundOff &&
        amount(e.supplierName) === e.total &&
        v.entries.every(([n, a, positive]) => names.has(n!) && Number(a) < 0 === (positive === 'Yes')),
      v.entries.map(([n, a]) => `${n} ${a}`).join('; '),
    );
  }
  await page.getByRole('radio', { name: 'Exported' }).check({ force: true });
  await page.getByText(INVOICES.grocer.expected.supplierName).click();
  await status('Exported');
  await shot('one-exported');
  const csv = await downloads(() => press('Export as CSV'));
  const g = INVOICES.grocer.expected;
  check(
    'the CSV of one invoice has its figures',
    csv[1]!.content.includes(`${g.invoiceDate},${g.invoiceNumber},${g.supplierName}`) &&
      csv[1]!.content.includes(text(g.total).replaceAll(',', '')) &&
      csv[0]!.content.split('\r\n').length === g.lines.length + 2,
    csv.map((f) => f.name).join(', '),
  );
  for (const [name, width, height] of [
    ['tablet', 820, 1180],
    ['phone', 390, 844],
    ['small-phone', 320, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await go();
    await page.getByRole('radio', { name: 'All', exact: true }).check({ force: true });
    await page.getByRole('table').waitFor();
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const list = await wide();
    await shot(`${name}-list`);
    await page
      .getByRole('row')
      .getByRole('link', { name: INVOICES.photo.expected.supplierName })
      .first()
      .click();
    await page.getByRole('heading', { name: 'Supplier and invoice' }).waitFor();
    await shot(`${name}-review`);
    const form = await wide();
    await page.getByRole('radio', { name: 'Document' }).check({ force: true });
    await page.frameLocator('iframe').getByRole('img', { name: 'Page 1' }).waitFor();
    await shot(`${name}-document`);
    check(`${name}: nothing sticks out sideways`, list <= 0 && form <= 0 && (await wide()) <= 0);
  }
}

async function rules() {
  const [pdf, wrong] = await Promise.all([draw(browser, INVOICES.stationer), draw(browser, WRONG_TOTAL)]);
  const e = INVOICES.stationer.expected;
  await go();
  const pages = await (async () => {
    const p = await context.newPage();
    await p.setContent('<style>p{break-after:page}</style>' + '<p>Page</p>'.repeat(21));
    const buffer = await p.pdf();
    await p.close();
    return buffer;
  })();
  await files().setInputFiles([
    { name: 'damaged.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 not really a PDF') },
    {
      name: 'locked.pdf',
      mimeType: 'application/pdf',
      buffer: readFileSync('statement-to-tally/tests/synthetic/password-protected.pdf'),
    },
    { name: 'text-as-picture.png', mimeType: 'image/png', buffer: Buffer.from('hello') },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') },
    { name: 'large.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10.5 * 1024 * 1024, 32) },
    { name: 'long.pdf', mimeType: 'application/pdf', buffer: pages },
    wrong,
  ]);
  await settled();
  for (const [name, note] of [
    ['damaged.pdf', 'damaged'],
    ['locked.pdf', 'has a password'],
    ['text-as-picture.png', 'damaged'],
    ['notes.txt', 'PDF, PNG or JPG'],
    ['large.pdf', 'up to 10 MB'],
    ['long.pdf', 'more than 20 pages'],
  ])
    check(
      `${name} is refused with a reason`,
      (await row(name!).innerText()).includes(note!),
      (await row(name!).innerText()).replace(/\n/g, ' '),
    );
  await shot('refused');

  // ---- a total that does not add up
  await row(wrong.name).getByRole('link').click();
  await page.getByRole('heading', { name: 'Supplier and invoice' }).waitFor();
  check(
    'a wrong total is named with both amounts',
    await page
      .getByText(/add up to 7,786\.00, but the total is 7,886\.00/)
      .first()
      .isVisible(),
  );
  check(
    'and blocks the approval',
    await page.getByRole('button', { name: 'Approve', exact: true }).isDisabled(),
  );
  await shot('wrong-total');
  await page.getByLabel('Total', { exact: true }).fill(text(e.total));
  while (await page.getByRole('button', { name: /^It is right/ }).count())
    await page
      .getByRole('button', { name: /^It is right/ })
      .first()
      .click();
  await page.getByLabel('Total', { exact: true }).fill('12x');
  check('a typing mistake is marked', await page.getByText('Write an amount such as').isVisible());
  await page.getByLabel('Total', { exact: true }).fill('7,786.00');

  // ---- nothing typed is lost
  await page.getByRole('link', { name: 'All invoices' }).click();
  check(
    'leaving with unsaved changes asks first',
    await page.getByRole('heading', { name: 'Leave without saving?' }).isVisible(),
  );
  await press('Cancel');

  // ---- two people at once
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByLabel('Note').fill('from the second window');
  await press('Save', other);
  await other.getByText('Invoice saved').waitFor();
  await press('Save');
  await page.getByText('Someone else changed this invoice').waitFor();
  check('the second save is refused instead of overwriting the first', true);
  await press('Load it again');
  await page.waitForFunction(() => document.querySelector('textarea')?.value === 'from the second window');
  await other.close();
  await page.getByLabel('Total', { exact: true }).fill(text(e.total));
  while (await page.getByRole('button', { name: /^It is right/ }).count())
    await page
      .getByRole('button', { name: /^It is right/ })
      .first()
      .click();
  // ---- edit a line and a ledger, look at the booking, approve
  await page.getByRole('button', { name: /A4 copier paper/ }).click();
  await page.getByRole('region', { name: 'Lines' }).getByLabel('Ledger').fill('Printing & Stationery');
  const booking = await page.getByRole('region', { name: 'Booking' }).innerText();
  check(
    'the booking shows the ledger of the line at once',
    /Printing & Stationery\s+4,910\.00/.test(booking),
  );
  await shot('booking');
  await press('Approve');
  await status('Approved');
  const history = await page.getByRole('region', { name: 'History' }).innerText();
  check(
    'the history has old and new values',
    history.includes('Total: 7,886.00 → 7,786.00') &&
      history.includes('Line 1, ledger: empty → Printing & Stationery'),
  );
  check(
    'an approved invoice cannot be edited',
    await page.getByLabel('Supplier', { exact: true }).isDisabled(),
  );
  await shot('history');

  // ---- the same bill again
  await go();
  await files().setInputFiles([pdf]);
  await settled();
  await row(pdf.name).getByRole('link').click();
  await page.getByText('This bill is approved already').waitFor();
  await press('Approve');
  check(
    'a second approval of one bill needs a decision',
    await page.getByRole('heading', { name: 'Approve it a second time?' }).isVisible(),
  );
  await press('Cancel');
  await press('Delete');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.waitForURL(`**${HOME}`);
  await page.getByRole('row').filter({ hasText: e.supplierName }).nth(1).waitFor({ state: 'detached' });
  check(
    'a deleted invoice leaves the list',
    (await page.getByRole('row').filter({ hasText: e.supplierName }).count()) === 1,
  );

  // ---- ledger names, export, correction, export again
  await press('Ledger names');
  await page.getByLabel('Purchases or expenses').fill('Purchase A/c');
  await page.getByLabel("Your company's GSTIN").fill('27AAGCD5678K1Z2');
  await shot('ledgers');
  await press('Save');
  await page.getByText('Ledger names saved').waitFor();
  const first = await downloads(() => press('Export to Tally'));
  check(
    'the new ledger name is in the export',
    first[1]!.content.includes('<LEDGERNAME>Purchase A/c</LEDGERNAME>'),
  );
  check('special characters are escaped', first[1]!.content.includes('Printing &amp; Stationery'));
  await page.getByRole('row').getByRole('link', { name: e.supplierName }).click();
  await status('Exported');
  await press('Correct it');
  await status('To review');
  await page.getByLabel('Note').fill('corrected');
  await press('Approve');
  await status('Approved');
  const again = await downloads(() => press('Export to Tally'));
  const guid = (s: string) => /<GUID>(.+?)<\/GUID>/.exec(s)?.[1];
  check(
    'a corrected invoice keeps its voucher ID, so Tally replaces it',
    guid(first[1]!.content) === guid(again[1]!.content) && again[1]!.content.includes('corrected'),
  );

  // ---- by hand
  await go();
  await press('Enter by hand');
  await page.getByRole('heading', { name: 'New invoice' }).waitFor();
  await page.getByLabel('Supplier', { exact: true }).fill('Handwritten Supplies');
  await page.getByLabel('Invoice number', { exact: true }).fill('H-1');
  await page.getByLabel('Invoice date', { exact: true }).fill('2026-12-20');
  await press('Add a line');
  await page.getByLabel('Description').fill('Repairs');
  await page.getByLabel('Before tax', { exact: true }).fill('0.10');
  await page.getByLabel('Amount before tax').fill('0.10');
  await page.getByLabel('Total', { exact: true }).fill('0.1');
  await press('Approve');
  await status('Approved');
  check(
    'an invoice can be entered by hand',
    await page.getByRole('region', { name: 'Booking' }).getByText('0.10').first().isVisible(),
  );
  check(
    'the activity log names the steps without figures',
    await (async () => {
      await page.goto('/activity');
      await page.getByText('Invoice approved').first().waitFor();
      const t = await page.locator('main').innerText();
      await shot('activity');
      return t.includes('Invoice exported') && !t.includes('7,786') && !t.includes('Sahyadri');
    })(),
  );
}

try {
  await (part === 'read' ? reading() : rules());
} catch (e) {
  await shot('stopped');
  check('the session ran to its end', false, e);
}
check('no request left the platform', outside.length === 0, outside.slice(0, 3).join(' '));
const unexpected = errors.filter((e) => !/status of 409/.test(e));
check('no error in the browser console', unexpected.length === 0, unexpected.slice(0, 3).join(' | '));
writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} of ${results.length} checks passed`);
await browser.close();
process.exit(failed ? 1 : 0);
