import type { StaticImageData } from 'next/image';
import bank from '@/public/shots/bank-reconciliation.webp';
import duplicates from '@/public/shots/duplicate-invoices.webp';
import gst from '@/public/shots/gst-reconciliation.webp';
import invoice from '@/public/shots/invoice-to-accounting.webp';
import ledgers from '@/public/shots/ledger-cleanup.webp';
import party from '@/public/shots/party-reconciliation.webp';
import register from '@/public/shots/register-analyzer.webp';
import statement from '@/public/shots/statement-to-tally.webp';
import tds from '@/public/shots/tds-assistant.webp';
import trial from '@/public/shots/trial-balance.webp';

/** Pictures of the tools themselves, taken from the running app with made-up data. */
export const SHOTS: Record<string, { src: StaticImageData; title: string; text: string; alt: string }> = {
  'statement-to-tally': {
    src: statement,
    title: 'Every row, before you export',
    text: 'Totals, the balance check, the ledgers and the export are on one screen. Nothing leaves it until you say so.',
    alt: 'Statement to Tally with the balances of a statement, a passed balance check, its transactions with ledgers, and the export panel.',
  },
  'invoice-to-accounting': {
    src: invoice,
    title: 'The bill stays open while you check it',
    text: 'The paper is on the left and the entry on the right, so nobody has to look for the PDF again.',
    alt: 'A supplier invoice as PDF, next to the fields and lines read from it, with a button to approve.',
  },
  'gst-reconciliation': {
    src: gst,
    title: 'Seven documents to look at, not thirty-nine',
    text: 'What agrees is out of the way. You see the tax on both sides, the gap between them, and only the lines that cause it.',
    alt: 'A month compared with GSTR-2B: GST in the books, GST in GSTR-2B, their difference, and the documents to check.',
  },
  'bank-reconciliation': {
    src: bank,
    title: 'The reconciliation statement writes itself',
    text: 'Each entry you match moves it. When the balance at the bank comes out as calculated, you are done.',
    alt: 'A bank account for October with nothing unexplained, the reconciliation statement and two entries to decide.',
  },
  'tds-assistant': {
    src: tds,
    title: 'One line for each payee',
    text: 'Paid, should be deducted, deducted. Open a payee to see the rule, the limit and the date behind the figure.',
    alt: 'TDS of a tax year: what should be deducted, what was deducted, what is left, and the payees with their results.',
  },
  'ledger-cleanup': {
    src: ledgers,
    title: 'A list of decisions, each with its reason',
    text: 'You see what was found, what is suggested and why. The export is the list of steps to carry out in Tally.',
    alt: 'Seventeen ledgers, eight of them to check, each with what was found and a suggested decision.',
  },
  'party-reconciliation': {
    src: party,
    title: 'From your balance to theirs',
    text: 'The difference is broken into its causes, and each cause opens to the entries behind it. That is the page to send them.',
    alt: 'The balances of two ledgers with the difference between them explained, and the entries of both sides next to each other.',
  },
  'duplicate-invoices': {
    src: duplicates,
    title: 'Both entries, side by side',
    text: 'What is the same and what is not is marked field by field. You decide, and your reason is kept.',
    alt: 'A pair of invoices that may be the same, with party, GSTIN, number, date and total compared.',
  },
  'trial-balance': {
    src: trial,
    title: 'A question for each odd balance',
    text: 'The questions are next to the trial balance they come from. Your answers go into the export, for whoever asks next.',
    alt: 'A trial balance whose two sides differ, a hint where to look, the questions to answer and the balances by group.',
  },
  'register-analyzer': {
    src: register,
    title: 'Five lines out of twelve',
    text: 'Each line says what is wrong with it and can be corrected on the spot. The totals follow at once.',
    alt: 'A sales register with its totals by tax and the lines to check, each with the reason.',
  },
};
