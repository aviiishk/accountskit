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

export type Moment = 'papers' | 'balances' | 'returns' | 'close';
/** The tools stand in the order in which the work of a month brings them up. */
export const MOMENTS: [Moment, string, string][] = [
  ['papers', 'When the papers arrive', 'Statements and bills become entries.'],
  ['balances', 'When two balances disagree', 'Yours and the bank’s, yours and a customer’s.'],
  ['returns', 'Before a return is filed', 'GST and TDS, checked while there is still time.'],
  ['close', 'Before the year is closed', 'Ledgers and balances that a reviewer would ask about.'],
];
export interface ToolPage {
  slug: string;
  name: string;
  /** Its number in the catalogue. */
  no: string;
  moment: Moment;
  icon: string;
  category: string;
  line: string;
  /** The first line of its page. */
  headline: string;
  /** A working day before the tool, and who has it. */
  problem: { title: string; body: string; who: string };
  reads: string[];
  gives: string[];
  /** Where the content of the files is kept. */
  keeps: string;
  summary: string;
  facts: [string, string][];
  steps: [string, string][];
  limits: string[];
}
export const TOOLS: ToolPage[] = [
  {
    slug: 'statement-to-tally',
    no: '01',
    moment: 'papers',
    headline: 'Stop typing bank statements.',
    problem: {
      title: 'Four hundred lines, typed one by one',
      body: 'The client sends the statement as a PDF. Someone types it into Tally, guesses the party from UPI/DR/4098, and at eleven at night looks for the one figure that is wrong.',
      who: 'Accountants and bookkeepers who enter bank transactions in Tally for several clients.',
    },
    reads: ['PDF, also with a password', 'Scanned pages', 'XLSX, XLS and CSV'],
    gives: ['Tally XML for ledgers', 'Tally XML for vouchers', 'Excel and CSV'],
    keeps:
      'The statement never leaves your computer. It is read inside your browser, in a page that is not allowed to send data anywhere. AccountsKit records that the tool was opened, by whom and for which company.',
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
    no: '02',
    moment: 'papers',
    headline: 'Every bill, beside its entry.',
    problem: {
      title: 'Five amounts, two taxes and a number',
      body: 'Someone reads the supplier, the invoice number and the GST from a photo on WhatsApp, types them into a voucher, and hopes that nothing was swapped on the way.',
      who: 'Firms and businesses that book purchase invoices every week.',
    },
    reads: ['PDF', 'Scans', 'PNG and JPG photos'],
    gives: ['Tally XML for ledgers', 'Tally XML for vouchers', 'CSV'],
    keeps:
      'The document and its figures are stored in your workspace, so that a colleague can check them later. Only members with access to that company can open them.',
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
    no: '03',
    moment: 'returns',
    headline: 'Your purchases, line against line with GSTR-2B.',
    problem: {
      title: 'Two spreadsheets, side by side, on the fourteenth',
      body: 'One says INV/26-27/007 and the other inv 26 27 007. By evening there is a list of suppliers to call, and nobody remembers which ones were called last month.',
      who: 'People who prepare GSTR-3B and answer for the input tax credit in it.',
    },
    reads: [
      'GSTR-2B from the portal, JSON or Excel',
      'Purchase register, Excel or CSV',
      'Invoices approved in AccountsKit',
    ],
    gives: ['Every document with its result, CSV', 'A list for each supplier, CSV'],
    keeps:
      'The files are read in your browser. The documents in them are saved in your workspace, for members with access to that company, so that a colleague can continue. The files themselves are not kept.',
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
    no: '04',
    moment: 'balances',
    headline: 'Down to a difference of zero.',
    problem: {
      title: 'The bank says one thing, the books another',
      body: 'The difference is 4,312. Somewhere in ninety lines is a cheque that has not been presented, a charge nobody booked, or both. You tick with a pencil until the pencil runs out.',
      who: 'Anyone who signs off a bank balance at the end of the month.',
    },
    reads: ['Bank statement, Excel or CSV', 'Bank ledger from Tally or other books'],
    gives: [
      'Reconciliation statement, CSV',
      'All entries with their match, CSV',
      'Missing entries, ready for Statement to Tally',
    ],
    keeps:
      'The files are read in your browser. The entries in them are saved in your workspace, for members with access to that company, so that a colleague can continue. The files themselves are not kept.',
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
    no: '05',
    moment: 'returns',
    headline: 'TDS, worked out where you can see it.',
    problem: {
      title: 'The limit was passed in August. It is noticed in March.',
      body: 'A contractor sends small bills. None of them needs TDS, until together they do. By then the money is paid and the interest has started.',
      who: 'Businesses that deduct TDS, and the accountants who check it before the return.',
    },
    reads: ['Payments or bills, Excel or CSV', 'Invoices approved in AccountsKit'],
    gives: [
      'Payees with the tax due, CSV',
      'Payments with the rule that applies, CSV',
      'Months and due dates, CSV',
    ],
    keeps:
      'The files are read in your browser. The payments and PANs in them are saved in your workspace, for members with access to that company, so that a colleague can continue. The files themselves are not kept.',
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
    no: '06',
    moment: 'close',
    headline: 'One party. One ledger.',
    problem: {
      title: 'M/s Rao Traders, RAO TRADERS and Rao Trader',
      body: 'Three people entered bills over three years. The supplier has three ledgers, each with a part of the balance, and none of them agrees with the supplier’s own.',
      who: 'Firms that take over books from somebody else, or clean up before an audit.',
    },
    reads: ['List of ledgers, Excel or CSV', 'List of accounts from Tally, XML'],
    gives: ['The plan, step by step, CSV', 'What was found, CSV', 'The list as it will be afterwards, CSV'],
    keeps:
      'The files are read in your browser. The ledgers and balances in them are saved in your workspace, for members with access to that company, so that a colleague can continue. The files themselves are not kept.',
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
  {
    slug: 'party-reconciliation',
    no: '07',
    moment: 'balances',
    headline: 'Two ledgers, two balances. See why.',
    problem: {
      title: 'Two balances and a long phone call',
      body: 'The customer’s statement says 1,28,700. Your ledger says 2,11,900. You read invoice numbers to each other for forty minutes and are both a little annoyed at the end.',
      who: 'Anyone who confirms balances with customers and suppliers, for a payment run or for an audit.',
    },
    reads: ['Your ledger of the party, Excel or CSV', 'Their ledger of you, Excel or CSV'],
    gives: ['Reconciliation between both balances, CSV', 'All entries with their match and notes, CSV'],
    keeps:
      'The files are read in your browser. The entries in them are saved in your workspace, for members with access to that company, so that a colleague can continue. The files themselves are not kept.',
    name: 'Party Ledger Reconciliation',
    icon: 'handshake',
    category: 'Accounting',
    line: 'Your ledger and theirs, and what lies between.',
    summary:
      'Compares your ledger of a customer or supplier with the one they sent. It finds what agrees, what differs and what is missing, and explains the whole difference between the two balances.',
    facts: [
      [
        'Their debit is your credit',
        'A print of their books has the sides the other way round. The tool sees that by itself, and also notices when they sent a copy of yours.',
      ],
      [
        'Numbers in every spelling',
        'DM/26-27/0326 in your sales and “Purchase 326” in their books are one invoice. When the amounts under it differ, you see by how much.',
      ],
      [
        'TDS is recognised',
        'A receipt that is short by 2% is often no mistake. The tool says when a difference is a usual rate of TDS.',
      ],
      [
        'Part payments',
        'One receipt of 1,50,000 here and two payments of 90,000 and 60,000 there are put together, and you confirm it.',
      ],
      [
        'A difference that is fully explained',
        'Every entry stands in one row, so the steps from your balance to theirs always add up. Nothing is left as “other”.',
      ],
      [
        'A next step for each',
        'Enter it, correct it, ask for a copy or send one, with a note for the colleague who makes the call.',
      ],
    ],
    steps: [
      ['Add both ledgers', 'Your ledger of the party, and the statement they sent, as Excel or CSV.'],
      [
        'Go through what is open',
        'Differences first, then what only one side has. Confirm part payments, or match entries yourself.',
      ],
      ['Export', 'A short reconciliation to send to the party, and a list of all entries.'],
    ],
    limits: [
      'It changes nothing in your books. What is missing has to be entered or corrected there.',
      'A statement on paper or as a PDF has to be turned into Excel or CSV first.',
      'It reads two ledgers at a time, with up to 5,000 entries on each side.',
      'It has been tested with made-up ledgers, not yet with exports of many real companies. If a column is not recognised, you choose it.',
    ],
  },
  {
    slug: 'duplicate-invoices',
    no: '08',
    moment: 'papers',
    headline: 'Before it is paid twice.',
    problem: {
      title: 'Once by email, once by post',
      body: 'The bill came as a PDF on the third and on paper on the ninth. Two people booked it, each correctly. The supplier was paid twice and did not say anything.',
      who: 'Businesses with many supplier bills, and firms that check a client’s purchases.',
    },
    reads: ['Purchase register, Excel or CSV', 'Sales register, Excel or CSV'],
    gives: ['Pairs with your decision, CSV', 'The register without duplicates, CSV'],
    keeps:
      'The files are read in your browser. The invoices in them are saved in your workspace, for members with access to that company, so that a colleague can continue. The files themselves are not kept.',
    name: 'Duplicate Invoice Detector',
    icon: 'copy',
    category: 'Accounting',
    line: 'The same bill, before it is paid twice.',
    summary:
      'Goes through a register of purchase or sales invoices and finds the ones that were entered twice, also when the number or the name was typed a little differently.',
    facts: [
      [
        'Typed differently, still found',
        'SS/26-27/0148 and ss 26-27 0148. GT-1902 and GT-19O2, with the letter O. Nandi Packaging and Nandi Packaging Bengaluru.',
      ],
      [
        'Rent is not a duplicate',
        'The same amount every month is ordinary. An equal amount alone is never enough: number, party or date has to agree as well.',
      ],
      [
        'It says why',
        'Each pair lists what agrees and what does not, so that you can decide in a few seconds.',
      ],
      [
        'Three degrees of certainty',
        'The same invoice twice, very likely the same, and worth a look. The sure ones come first.',
      ],
      [
        'Returns stay apart',
        'A credit note is not its invoice again. Another GSTIN of the same company is another registration.',
      ],
      ['You decide', 'Nothing is removed until you say so. The new list leaves out only what you confirmed.'],
    ],
    steps: [
      [
        'Add the register',
        'A purchase or sales register as Excel or CSV, with party, number, date and total.',
      ],
      [
        'Compare each pair',
        'Both invoices stand next to each other. Say that it is a duplicate, or that there are two.',
      ],
      ['Export', 'Your decisions, and the register without the confirmed duplicates.'],
    ],
    limits: [
      'It compares what the register says. It does not see the invoices themselves.',
      'It does not know whether an invoice was paid.',
      'One register at a time, with up to 10,000 invoices.',
      'It changes nothing in your books. A duplicate has to be deleted there.',
    ],
  },
  {
    slug: 'trial-balance',
    no: '09',
    moment: 'close',
    headline: 'It has to agree. Then it has to be right.',
    problem: {
      title: 'Two equal totals prove very little',
      body: 'The columns match, so the file goes to the partner. It comes back with eleven questions, and most of them were visible on the first page.',
      who: 'Senior accountants and CAs who review books before the accounts are drawn up.',
    },
    reads: ['Trial balance with ledgers, Excel or CSV'],
    gives: ['Questions with your answers, CSV', 'Trial balance by group, CSV'],
    keeps:
      'The files are read in your browser. The ledgers and balances in them are saved in your workspace, for members with access to that company, so that a colleague can continue. The files themselves are not kept.',
    name: 'Trial Balance Analyzer',
    icon: 'columns',
    category: 'Accounting',
    line: 'What a reviewer would ask about, before they do.',
    summary:
      'Checks whether a trial balance agrees, shows what it consists of, and lists the balances that need a word of explanation.',
    facts: [
      [
        'If it does not agree, where to look',
        'Half of the difference is the balance of one ledger? Then it probably stands in the wrong column. A multiple of nine points at swapped figures.',
      ],
      [
        'Unusual, not wrong',
        'A customer with a credit balance may have paid in advance. Every finding says what might explain it, and leaves the judgement to you.',
      ],
      [
        'Suspense and cash first',
        'What still waits in suspense, and cash that has gone below zero, stand on top.',
      ],
      [
        'Balances that never move',
        'A debtor with the same balance as a year ago is a question worth asking.',
      ],
      [
        'Grouped the way you read it',
        'Assets, liabilities, income and expenses with their groups, and the surplus as the books stand.',
      ],
      [
        'Answers stay with the question',
        'Write down the explanation once. It is there for the partner who reviews it, and for next year.',
      ],
    ],
    steps: [
      [
        'Add the trial balance',
        'With ledgers, as Excel or CSV from your books. The group of each ledger helps.',
      ],
      ['Go through the questions', 'Explained, needs a correction, or ask the client, each with a note.'],
      ['Export', 'The review with your notes, and the trial balance by group.'],
    ],
    limits: [
      'It looks at balances, not at the entries behind them.',
      'It does not say that a balance is wrong, and it is no audit.',
      'Groups are recognised by the names that Tally uses. Groups of your own are shown, but not judged.',
      'The surplus is income less expenses as the books stand, without closing stock or year-end entries that are not booked yet.',
    ],
  },
  {
    slug: 'register-analyzer',
    no: '10',
    moment: 'returns',
    headline: 'Clean the register before the portal sees it.',
    problem: {
      title: 'One wrong character in a GSTIN',
      body: 'The return was filed on time. Three weeks later the customer calls: the credit is not there. The error was in line 212, and it had been there all along.',
      who: 'People who file GSTR-1 and GSTR-3B from a register that others typed.',
    },
    reads: ['Sales register, Excel or CSV', 'Purchase register, Excel or CSV'],
    gives: ['The corrected register, CSV', 'Findings, CSV', 'Changes with old and new values, CSV'],
    keeps:
      'The files are read in your browser. The lines in them are saved in your workspace, for members with access to that company, so that a colleague can continue. The files themselves are not kept.',
    name: 'Sales & Purchase Register Analyzer',
    icon: 'table',
    category: 'Tax',
    line: 'Find the wrong line before the return does.',
    summary:
      'Checks every line of a sales or purchase register: missing fields, GSTINs, numbers used twice, sums, tax rates and the kind of GST. Then it writes a corrected register.',
    facts: [
      [
        'Every line is added up again',
        'Taxable amount and taxes have to give the total. A figure with two digits swapped is found at once.',
      ],
      [
        'GSTIN by its check digit',
        'One wrong character makes the last one wrong. The tool finds it without asking the portal.',
      ],
      [
        'IGST, or CGST and SGST',
        'The first two digits of both GSTINs say which one is usual. The place of supply can make it different, and the tool says so.',
      ],
      ['Rates that are none', 'A tax of 14.2% is no GST rate. Often it is an amount in the wrong column.'],
      [
        'Corrections beside the original',
        'The value of the file is never overwritten. Old and new stand together, and a list of changes tells you what to correct in your books.',
      ],
      ['Totals by rate and by month', 'To compare with the return before you file it.'],
    ],
    steps: [
      [
        'Add the register',
        'Sales or purchases, as Excel or CSV. Your own GSTIN helps to check the kind of tax.',
      ],
      ['Correct or accept', 'Go through the lines with a finding. Change a value, or keep it and say why.'],
      ['Export', 'The corrected register, the findings, and every change with its old value.'],
    ],
    limits: [
      'It checks a GSTIN for its form only. Whether it is active, only the GST portal knows.',
      'It does not decide the place of supply, the right rate or the classification of goods.',
      'It files nothing and does not sign in to the portal.',
      'One register at a time, with up to 10,000 lines.',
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
    'Yes, those are. Invoice to Accounting stores the document and its figures in your workspace, so that a colleague can check them later. Only members with access to that company can open them. Every other tool except Statement to Tally works in the same way: it reads your files in the browser, and saves the entries that you compare or check in your workspace.',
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
    'Do the tools decide for me?',
    'No. They find, compare and suggest. What is unclear is shown to you with the reason, and nothing in your books changes until you import a file or correct an entry yourself.',
  ],
  [
    'Does it work on a phone?',
    'The workspace does. For checking a long statement, a larger screen is easier.',
  ],
];
