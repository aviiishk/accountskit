import type { WorkpaperItem, WorkpaperTool } from '@accountskit/contracts';

/** The four moments in the work of an accounts office. Tools are found by what is on the desk, not by a category. */
export const MOMENTS = [
  ['papers', 'When the papers arrive', 'Statements and bills become entries, once each.'],
  ['balances', 'When two balances disagree', 'Yours and the bank’s, yours and a customer’s.'],
  ['returns', 'Before a return is filed', 'GST and TDS, checked while there is still time.'],
  ['close', 'Before the year is closed', 'Ledgers and balances that a reviewer would ask about.'],
] as const;
export type Moment = (typeof MOMENTS)[number][0];

export interface ToolFacts {
  moment: Moment;
  /** What it settles, in one line. */
  line: string;
  reads: string;
  gives: string;
}
/** Tools that are not listed show the description of the registry, and no files. */
export const TOOL_FACTS: Record<string, ToolFacts> = {
  'statement-to-tally': {
    moment: 'papers',
    line: 'Bank statement in, Tally vouchers out.',
    reads: 'PDF, Excel or CSV statement',
    gives: 'Tally XML, Excel or CSV',
  },
  'invoice-to-accounting': {
    moment: 'papers',
    line: 'Purchase invoice in, Tally voucher out.',
    reads: 'PDF or photo of the invoice',
    gives: 'Tally XML or CSV',
  },
  'duplicate-invoices': {
    moment: 'papers',
    line: 'The same bill, found before it is paid twice.',
    reads: 'Purchase or sales register',
    gives: 'Pairs and a register without them, CSV',
  },
  'bank-reconciliation': {
    moment: 'balances',
    line: 'Bank statement and books, down to a difference of zero.',
    reads: 'Bank statement and bank ledger',
    gives: 'Reconciliation statement, CSV',
  },
  'party-reconciliation': {
    moment: 'balances',
    line: 'Your ledger and theirs, and what lies between.',
    reads: 'Both ledgers, Excel or CSV',
    gives: 'Reconciliation and open entries, CSV',
  },
  'gst-reconciliation': {
    moment: 'returns',
    line: 'Your purchases beside GSTR-2B, with every difference named.',
    reads: 'GSTR-2B and purchase register',
    gives: 'Comparison and notes, CSV',
  },
  'tds-assistant': {
    moment: 'returns',
    line: 'Which payments need TDS, and was enough deducted?',
    reads: 'List of bills or payments',
    gives: 'Calculation by payee, CSV',
  },
  'register-analyzer': {
    moment: 'returns',
    line: 'Find the wrong line before the return does.',
    reads: 'Sales or purchase register',
    gives: 'Corrected register and changes, CSV',
  },
  'ledger-cleanup': {
    moment: 'close',
    line: 'Ledgers that exist twice, and what to do about them.',
    reads: 'List of ledgers, or masters from Tally',
    gives: 'Plan for your books, CSV',
  },
  'trial-balance': {
    moment: 'close',
    line: 'What a reviewer would ask about, answered first.',
    reads: 'Trial balance, Excel, CSV or XML',
    gives: 'Questions with answers, CSV',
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
