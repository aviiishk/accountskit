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
  {
    slug: 'invoice-to-accounting',
    name: 'Invoice to Accounting',
    icon: 'receipt',
    category: 'Accounting',
    line: 'Purchase invoice in, Tally voucher out.',
    summary:
      'Reads purchase invoices from PDFs, scans and photos, shows each figure beside the document, and exports what you approve to Tally Prime or CSV.',
    facts: [
      [
        'The sums are checked',
        'Quantity times price, lines, taxable amount, CGST, SGST or IGST, round-off and total are added up again. An invoice that does not add up cannot be approved.',
      ],
      [
        'Doubts are shown, not hidden',
        'A field that was hard to read is marked, and you compare it with the document before you approve. Choose any field to see where it stands on the page.',
      ],
      [
        'The same bill, noticed',
        'If a file, or a supplier’s invoice number, is already there, you are told before it is booked twice.',
      ],
      [
        'GSTIN check digit',
        'The form of each GSTIN is checked, and whether its state fits the kind of tax charged.',
      ],
      [
        'Booked your way',
        'Choose the ledgers for purchases, taxes and round-off for each company, and change them for one invoice or one line.',
      ],
      [
        'A history for each invoice',
        'Who added, corrected, approved and exported it, with the old and new values.',
      ],
    ],
    steps: [
      ['Add the invoices', 'PDF, PNG or JPG, several at a time. Or type one in by hand.'],
      ['Review and approve', 'The document stands beside the figures. Correct what is wrong and approve.'],
      [
        'Export',
        'Download two XML files for Tally Prime, ledgers first and then vouchers, or CSV files for a spreadsheet.',
      ],
    ],
    limits: [
      'The invoices you add are stored in your workspace, so that colleagues can review them. Statement to Tally works differently: it keeps the file on your computer.',
      'A GSTIN is checked for its form only. Nobody asks the GST portal whether it is active or belongs to the supplier.',
      'It prepares entries. It does not decide whether input tax credit is allowed, and it files nothing.',
      'It reads printed invoices in English. Handwriting is not read.',
      'A file can have up to 20 pages and 10 MB. A PDF with a password has to be unlocked first.',
    ],
  },
  {
    slug: 'gst-reconciliation',
    name: 'GST Reconciliation Assistant',
    icon: 'scale',
    category: 'Tax',
    line: 'Your purchases beside GSTR-2B, with every difference named.',
    summary:
      'Compares a purchase register, or the invoices you approved, with the GSTR-2B file from the GST portal. It shows what matches, what differs and what is missing, and keeps your notes.',
    facts: [
      [
        'Finds the same bill, written differently',
        'INV/26-27/007 and inv 26 27 007 are one number. When a zero is missing, or only the amounts agree, it suggests the pair and you decide.',
      ],
      [
        'Says what is different',
        'Number, date, taxable amount, IGST, CGST, SGST or cess. Both sides stand next to each other.',
      ],
      [
        'Small differences, your choice',
        'Ignore rounding up to 1, 5 or 10 rupees for each amount, or nothing at all.',
      ],
      [
        'A next step for each document',
        'Ask the supplier, correct the books or wait for next month, with a note. A message to the supplier is written for you to copy.',
      ],
      [
        'Notes stay when files change',
        'Download GSTR-2B again, or correct your register, and compare once more. Your notes and decisions are kept.',
      ],
      [
        'For a colleague, and for later',
        'Results are saved for the company. Mark one as finished and it cannot be changed by accident.',
      ],
    ],
    steps: [
      ['Add GSTR-2B', 'The JSON or Excel file that you download from the GST portal.'],
      [
        'Add your purchases',
        'An Excel or CSV register, also from Tally, or the invoices approved in Invoice to Accounting.',
      ],
      ['Decide and export', 'Go through what is open, write down the next step and download CSV files.'],
    ],
    limits: [
      'It compares what is written in two files. It does not decide whether you may claim a credit, and it files nothing.',
      'It does not sign in to the GST portal. You download the file there and choose it here.',
      'It has been tested with made-up files in the portal’s format, not yet with files of many real companies. Compare the totals with the portal.',
      'Imports, credit from an input service distributor and supplies through e-commerce operators are counted, but not compared.',
      'The documents in both files are stored in your workspace, for members with access to that company. The files are not.',
    ],
  },
  {
    slug: 'bank-reconciliation',
    name: 'Bank Reconciliation',
    icon: 'landmark',
    category: 'Accounting',
    line: 'Bank statement and books, down to a difference of zero.',
    summary:
      'Compares a bank statement with the bank ledger in your books, finds what is missing on either side, and writes the reconciliation statement.',
    facts: [
      [
        'Amounts match to the paisa',
        'Two entries are matched only when their amounts are the same. The cheque or transfer number, the name and the days between them decide which ones belong together.',
      ],
      [
        'It asks when it is not sure',
        'If two entries have the same amount, or the dates are far apart, it suggests the match and you decide.',
      ],
      [
        'Several entries for one',
        'Three cheques paid in together are found by their sum. You can also select entries and match them yourself, when both sides are equal.',
      ],
      [
        'Last month comes along',
        'Cheques and deposits that were still open are brought along, and are matched when the bank catches up.',
      ],
      [
        'Common mistakes are pointed out',
        'An amount booked on the wrong side, or the same entry booked twice.',
      ],
      [
        'A statement that has to close',
        'From the balance in the books to the balance at the bank, line by line. What cannot be explained is shown as an amount.',
      ],
    ],
    steps: [
      [
        'Add both files',
        'The bank statement and the ledger of that account, as Excel or CSV. A PDF statement goes through Statement to Tally first.',
      ],
      ['Go through what is open', 'Accept or refuse suggestions, match by hand, and note the next step.'],
      [
        'Export',
        'The reconciliation statement, all entries, and a file with the entries your books lack, ready for Statement to Tally.',
      ],
    ],
    limits: [
      'It does not connect to your bank or to Tally. You download the files and choose them here.',
      'It changes nothing in your books. Missing entries have to be entered or imported there.',
      'It has been tested with made-up files, not yet with exports of every bank. If a column is not recognised, you choose it.',
      'The entries of both files are stored in your workspace, for members with access to that company. Statement to Tally works differently: it keeps the statement on your computer.',
    ],
  },
  {
    slug: 'tds-assistant',
    name: 'TDS Assistant',
    icon: 'calculator',
    category: 'Tax',
    line: 'Which payments need TDS, and was enough deducted?',
    summary:
      'Goes through the payments of a tax year, calculates the tax to deduct at source for each payee, and compares it with what was deducted.',
    facts: [
      [
        'The limits are watched for you',
        'For each payee it adds up the bills since April. When a bill passes the limit, it shows the tax on that bill and on the earlier ones.',
      ],
      [
        'You say what each payment is for',
        'It suggests a kind, such as contract work or professional fees, from the expense ledger. Nothing counts until you accept it.',
      ],
      [
        'Rates you can see and change',
        'They follow section 393 of the Income-tax Act 2025. The tool asks you to compare them with the law, and you can change each one.',
      ],
      [
        'A missing PAN stands out',
        'The higher rate applies, and the payee is marked so that you can ask for it.',
      ],
      [
        'Certificates for a lower rate',
        'Enter the rate from the certificate for one payee, and the tax follows.',
      ],
      [
        'Month by month',
        'What was deducted, until when it has to be paid, what was paid late, and an estimate of the interest.',
      ],
    ],
    steps: [
      [
        'Add the payments',
        'A list from your books as Excel or CSV, from April on, or the invoices approved in Invoice to Accounting.',
      ],
      ['Confirm kinds and rates', 'Accept or change the suggestions, and compare the rates with the law.'],
      ['Export', 'Payees, payments with their tax, and months, as CSV files.'],
    ],
    limits: [
      'It does not file returns or pay tax, and it is not tax advice. Ask your tax adviser about unusual cases.',
      'It covers common payments to residents from April 2026. Salaries, payments abroad and TCS are not included.',
      'It has been tested with made-up lists. A person has to confirm the rates in every check.',
      'The payments and PANs in your list are stored in your workspace, for members with access to that company.',
    ],
  },
  {
    slug: 'ledger-cleanup',
    name: 'Ledger Cleanup Assistant',
    icon: 'list-checks',
    category: 'Accounting',
    line: 'Ledgers that exist twice, and what to do about them.',
    summary:
      'Goes through your list of ledgers, finds doubles, unusual groups and ledgers nobody uses, and writes a plan for cleaning up.',
    facts: [
      [
        'The same party twice',
        'M/s Rao Traders and RAO TRADERS, Maruti and Maruthi, or two names with one GSTIN.',
      ],
      [
        'Different parties stay apart',
        'Input CGST and Input SGST, two bank accounts, or two GSTINs are never suggested as one.',
      ],
      ['Groups that look wrong', 'Office rent among the suppliers, or bank charges among the bank accounts.'],
      [
        'Balances to look at',
        'Cash below zero, customers with a credit balance, and what is still in suspense.',
      ],
      [
        'You decide',
        'Merge, rename, move, delete or leave each ledger as it is, with a note about the reason.',
      ],
      [
        'A plan that fits together',
        'It warns when a name is taken, or a ledger with a balance would be deleted. The sum of all balances stays the same.',
      ],
    ],
    steps: [
      ['Add your list of ledgers', 'As Excel or CSV, or the list of accounts that Tally exports as XML.'],
      ['Decide', 'Accept clear cases together, and look at the others one by one.'],
      [
        'Export the plan',
        'Carry it out in your books. Then add the new list, and see what is done and what is left.',
      ],
    ],
    limits: [
      'It changes nothing in your books. Somebody has to carry out the plan there. Take a backup first.',
      'It judges by names, groups and balances. It does not see the entries, so a suggestion can be wrong.',
      'Groups are checked by the names that Tally uses. Groups of your own are only understood in the XML from Tally.',
      'It has been tested with made-up lists, not yet with an export from a real Tally Prime.',
      'The ledgers in your list, with their balances, are stored in your workspace, for members with access to that company.',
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
      'Never contains figures from statements or invoices',
    ],
  },
];

export const FAQ: [string, string][] = [
  [
    'Is my bank statement uploaded?',
    'Not by Statement to Tally: it reads the file inside your browser. AccountsKit records that the tool was opened, by whom and for which company, but not what the statement says. Bank Reconciliation saves the entries of the statement you compare, so that a colleague can continue and next month can build on it.',
  ],
  [
    'And my invoices?',
    'Yes, those are. Invoice to Accounting stores the document and its figures in your workspace, so that a colleague can check them later. Only members with access to that company can open them. The entries that you compare in GST Reconciliation Assistant and Bank Reconciliation, the payments you check in TDS Assistant and the ledgers in Ledger Cleanup Assistant, are stored in the same way.',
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
