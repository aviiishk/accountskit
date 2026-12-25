/**
 * Everything the public site says about the product, in one place.
 * Rule: a sentence goes here only if the product does it today. No prices, customers, certifications or addresses
 * are stated, because none has been approved (docs/architecture/assumptions-and-open-questions.md).
 */
const address = (name: string, value: string | undefined) => {
  if (!value) throw new Error(`Set ${name} before building the website.`);
  return value.replace(/\/$/, '');
};
export const SITE = address('NEXT_PUBLIC_SITE_URL', process.env.NEXT_PUBLIC_SITE_URL);
export const APP = address('NEXT_PUBLIC_APP_URL', process.env.NEXT_PUBLIC_APP_URL);
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || null;

export interface ToolPage {
  slug: string;
  name: string;
  icon: string;
  category: string;
  line: string;
  summary: string;
  facts: [string, string][];
  steps: [string, string][];
  limits: string[];
}
export const TOOLS: ToolPage[] = [
  {
    slug: 'statement-to-tally',
    name: 'Statement to Tally',
    icon: 'file-spreadsheet',
    category: 'Accounting',
    line: 'Bank statement in, Tally vouchers out.',
    summary:
      'Reads a bank statement in PDF, scan, Excel or CSV form, checks the running balance on every row and writes ledgers and vouchers that Tally Prime imports.',
    facts: [
      [
        'Every row is checked',
        'The balance is recomputed after each transaction and compared with the one the bank printed. A row that does not match is marked before you export.',
      ],
      [
        'Ledgers from the narration',
        'Party names in UPI, IMPS, NEFT, NACH and card narrations become ledgers. Your own rules come first, and anything unclear goes to Suspense.',
      ],
      [
        'Scans and locked files',
        'Scanned pages are read with built-in OCR. A PDF with a password asks you for it.',
      ],
      [
        'No duplicates on re-import',
        'Each voucher carries a fixed ID, so importing the same statement twice does not double it.',
      ],
      [
        'Your layout, remembered',
        'When a statement has an unusual layout, set the columns once. The next one like it is read the same way.',
      ],
      ['Other ways out', 'The same rows can be downloaded as CSV or Excel, with import instructions.'],
    ],
    steps: [
      [
        'Drop the statement',
        'PDF, scan, XLSX, XLS or CSV. Several files of one account are joined in date order.',
      ],
      [
        'Check it',
        'See opening and closing balances and a match count. Correct ledgers, voucher types and narrations in the grid.',
      ],
      ['Import into Tally', 'Download two XML files. Import the ledgers first, then the vouchers.'],
    ],
    limits: [
      'A scanned statement is only as good as its scan. It always asks you to check every row.',
      'A statement with no balance column cannot be checked row by row, so it is marked unverified.',
      'Amounts are imported as printed. Foreign currency is not converted.',
      'Rules and saved layouts stay in your browser. Export them to use them on another computer.',
    ],
  },
];

export const FEATURES: { title: string; body: string; points: string[] }[] = [
  {
    title: 'One place for every client',
    body: 'A workspace is your firm. Inside it, each business you keep books for is a company with its own country, currency and financial year.',
    points: [
      'Switch company from any screen',
      'Belong to several workspaces with one account',
      'Archive a company without losing its records',
    ],
  },
  {
    title: 'People see what they should',
    body: 'Six roles, from owner to viewer. A company admin or accountant can be limited to the companies they work on.',
    points: [
      'Invite by link',
      'Change a role or remove someone at once',
      'Auditors read everything and change nothing',
    ],
  },
  {
    title: 'Documents beside the work',
    body: 'Keep PDFs, images, spreadsheets and CSV files with the workspace or with one company.',
    points: [
      'Private to people with access',
      'Download links that expire',
      'File content is checked, not just the name',
    ],
  },
  {
    title: 'A record of who did what',
    body: 'Invitations, role changes, tool launches and document downloads are written to a log that nobody can edit in AccountsKit.',
    points: [
      'Visible to owners, admins and auditors',
      'Shows actions by AccountsKit staff too',
      'Never contains statement contents',
    ],
  },
];

export const FAQ: [string, string][] = [
  [
    'Is my bank statement uploaded?',
    'No. Statement to Tally reads the file inside your browser. AccountsKit records that the tool was opened, by whom and for which company, but not what the statement says.',
  ],
  [
    'Which banks work?',
    'The reader has no bank-specific logic: it finds the date, narration, debit, credit and balance columns by itself. It has been built around Indian bank statements from Kotak, Canara, Federal, HDFC, ICICI, SBI, Axis and others. If it is unsure about a layout, it asks you instead of guessing.',
  ],
  [
    'Which versions of Tally?',
    'The files are Tally XML, for Tally Prime and Tally ERP 9. You import them from Tally’s own import menu.',
  ],
  [
    'Does it connect to Tally directly?',
    'Not today. You download files and import them. There is no live connection to Tally or to any other accounting product yet.',
  ],
  [
    'What does it cost?',
    'No price has been set. Workspaces created now are in early access, and we take no payment details.',
  ],
  [
    'Can I use it for several clients?',
    'Yes. Add each client as a company. Tool rules and ledger names are kept apart for each one.',
  ],
  [
    'Does it work on a phone?',
    'The workspace does. For checking a long statement, a larger screen is easier.',
  ],
];
