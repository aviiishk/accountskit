import type { WorkpaperItem, WorkpaperTool } from '@accountskit/contracts';

/** The parts of My Tools, in this order. A tool of the registry that is not listed below stands under "Other tools". */
export const GROUPS = [
  ['daily', 'Daily Accounting', 'Turn statements and bills into entries.'],
  ['reconciliation', 'Reconciliation', 'Find out why two sides differ.'],
  ['compliance', 'Compliance & Analysis', 'Check the figures before they are filed or closed.'],
  ['cleanup', 'Data Cleanup', 'Keep the list of ledgers in order.'],
] as const;
/** What the page can be narrowed to. A tool can answer to more than one. */
export const FILTERS = [
  ['all', 'All tools'],
  ['daily', 'Daily work'],
  ['reconciliation', 'Reconciliation'],
  ['compliance', 'Compliance'],
  ['analysis', 'Analysis'],
  ['cleanup', 'Data cleanup'],
] as const;
export type Filter = (typeof FILTERS)[number][0];

export interface ToolFacts {
  group: (typeof GROUPS)[number][0];
  filters: Filter[];
  /** What it does, for somebody who is looking for a tool. */
  about: string;
  /** What it settles, in a few words. */
  line: string;
  reads: string;
  gives: string;
  /** Other words people look for it by. */
  words: string;
}
/** What the registry does not hold. Tools that are not listed show its description, and no files. In the order of the page. */
export const TOOL_FACTS: Record<string, ToolFacts> = {
  'statement-to-tally': {
    group: 'daily',
    filters: ['daily'],
    about: 'Turn a bank statement into vouchers for Tally Prime, with every balance checked.',
    line: 'Bank statement in, Tally vouchers out.',
    reads: 'PDF, Excel or CSV statement',
    gives: 'Tally XML, Excel or CSV',
    words: 'import bank entries voucher ledger narration',
  },
  'invoice-to-accounting': {
    group: 'daily',
    filters: ['daily'],
    about: 'Read purchase invoices, check them against the document and export them to Tally.',
    line: 'Purchase invoice in, Tally voucher out.',
    reads: 'PDF or photo of the invoice',
    gives: 'Tally XML or CSV',
    words: 'bill entry scan ocr supplier voucher',
  },
  'duplicate-invoices': {
    group: 'daily',
    filters: ['daily'],
    about: 'Find invoices that were entered twice, even if the number or name was typed differently.',
    line: 'The same bill, found before it is paid twice.',
    reads: 'Purchase or sales register',
    gives: 'Pairs and a register without them, CSV',
    words: 'double payment repeated bill',
  },
  'bank-reconciliation': {
    group: 'reconciliation',
    filters: ['reconciliation'],
    about: 'Compare a bank statement with your bank ledger and find what is missing on either side.',
    line: 'Bank statement and books, down to a difference of zero.',
    reads: 'Bank statement and bank ledger',
    gives: 'Reconciliation statement, CSV',
    words: 'brs cheque unpresented uncleared match',
  },
  'party-reconciliation': {
    group: 'reconciliation',
    filters: ['reconciliation'],
    about: 'Compare your ledger with the one a customer or supplier sent, and see why they differ.',
    line: 'Your ledger and theirs, and what lies between.',
    reads: 'Both ledgers, Excel or CSV',
    gives: 'Reconciliation and open entries, CSV',
    words: 'debtor creditor vendor balance confirmation',
  },
  'gst-reconciliation': {
    group: 'reconciliation',
    filters: ['reconciliation', 'compliance'],
    about: 'Compare purchases with GSTR-2B and follow up on what is missing or different.',
    line: 'Your purchases beside GSTR-2B, with every difference named.',
    reads: 'GSTR-2B and purchase register',
    gives: 'Comparison and notes, CSV',
    words: 'gstr2b itc input tax credit supplier',
  },
  'tds-assistant': {
    group: 'compliance',
    filters: ['compliance'],
    about: 'Check which payments need TDS, how much was deducted and when it has to be paid.',
    line: 'Which payments need TDS, and was enough deducted?',
    reads: 'List of bills or payments',
    gives: 'Calculation by payee, CSV',
    words: 'tax deducted at source section challan due date',
  },
  'register-analyzer': {
    group: 'compliance',
    filters: ['compliance', 'analysis'],
    about: 'Check a sales or purchase register line by line before a GST return is made from it.',
    line: 'Find the wrong line before the return does.',
    reads: 'Sales or purchase register',
    gives: 'Corrected register and changes, CSV',
    words: 'gstr-1 gstr-3b gstin rate errors',
  },
  'trial-balance': {
    group: 'compliance',
    filters: ['analysis'],
    about: 'See whether a trial balance agrees, and which balances to ask about before closing.',
    line: 'What a reviewer would ask about, answered first.',
    reads: 'Trial balance, Excel, CSV or XML',
    gives: 'Questions with answers, CSV',
    words: 'year end closing audit review finalisation',
  },
  'ledger-cleanup': {
    group: 'cleanup',
    filters: ['cleanup'],
    about: 'Find ledgers that exist twice, stand in the wrong group or are not used.',
    line: 'Ledgers that exist twice, and what to do about them.',
    reads: 'List of ledgers, or masters from Tally',
    gives: 'Plan for your books, CSV',
    words: 'duplicate ledger chart of accounts merge masters',
  },
};

const OPEN: Record<WorkpaperTool, [one: string, many: string, todo: string]> = {
  'gst-reconciliation': ['document', 'documents', 'to check'],
  'bank-reconciliation': ['entry', 'entries', 'to match'],
  'tds-assistant': ['payment', 'payments', 'to check'],
  'ledger-cleanup': ['ledger', 'ledgers', 'to decide'],
  'party-reconciliation': ['entry', 'entries', 'to check'],
  'duplicate-invoices': ['pair', 'pairs', 'to decide'],
  'trial-balance': ['question', 'questions', 'to answer'],
  'register-analyzer': ['line', 'lines', 'to check'],
};
/** What is still open in a saved result, in words. Null when nothing is. */
export function whatIsOpen(p: Pick<WorkpaperItem, 'tool' | 'summary'>): string | null {
  const n = Number(p.summary['open'] ?? 0);
  if (!n) return null;
  const [one, many, todo] = OPEN[p.tool];
  return `${n.toLocaleString('en-IN')} ${n === 1 ? one : many} ${todo}`;
}
