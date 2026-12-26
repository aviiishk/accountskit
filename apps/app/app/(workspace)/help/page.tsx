import { Card, PageHeader } from '@accountskit/ui';

const TOPICS: [string, string][] = [
  [
    'How do I turn a statement into Tally vouchers?',
    'Open My Tools, choose Statement to Tally and drop in the statement. Check the balance summary, set the ledgers, then download the ledgers file and the vouchers file. In Tally Prime, import the ledgers first and the vouchers second.',
  ],
  [
    'How do I book a purchase invoice?',
    'Open My Tools, choose Invoice to Accounting and add the PDFs or photos. Open each invoice, compare the marked fields with the document, correct what is wrong and approve it. Then export the approved invoices to Tally or CSV. In Tally Prime, import the ledgers first and the vouchers second.',
  ],
  [
    'I approved an invoice with a mistake',
    'Open it, choose Correct it, make the change, approve it and export it again. It keeps its voucher ID. Check in Tally that the earlier voucher was replaced and not added twice.',
  ],
  [
    'How do I compare my purchases with GSTR-2B?',
    'Download GSTR-2B from the GST portal as JSON or Excel. Open My Tools, choose GST Reconciliation Assistant and add that file. Then choose your purchase register, or use the invoices approved here. Go through the documents to check, write down the next step and export the result. AccountsKit files nothing and does not decide which credit you may claim.',
  ],
  [
    'How do I reconcile a bank account?',
    'Export the statement from your bank and the ledger of that account from your books, both as Excel or CSV and for the same days. A PDF statement goes through Statement to Tally first: download its Excel file. Open Bank Reconciliation, add both files and compare. Go through the entries to check, until each one is matched or has a next step. In the next month, bring along what is still open.',
  ],
  [
    'The bank reconciliation shows an unexplained amount',
    'Then the two balances were already different before the first day. Usually a cheque or deposit of an earlier month is missing: choose the last reconciliation under Still open from before. If there is none, check the two opening balances.',
  ],
  [
    'How do I check TDS?',
    'Export the bills or payments of the year from your books as Excel or CSV, from 1 April on, with date, party, amount without GST and, if you have them, PAN, expense ledger and the tax deducted. Open TDS Assistant and add the list. Say for each payee what is paid for, compare the rates with the law, and go through the payees where too little or too much was deducted.',
  ],
  [
    'TDS Assistant asks for tax on bills that were below the limit',
    'When the bills of a payee together pass the limit for the year, tax is due on all of them. It is shown with the bill that passes the limit. For purchase of goods only the part above the limit counts.',
  ],
  [
    'How do I clean up my ledgers?',
    'Export the list of ledgers from your books as Excel or CSV, with group, GSTIN and balances, or the list of accounts from Tally as XML. Open Ledger Cleanup Assistant and add it. Decide for each ledger that was found, export the plan, and carry it out in your books after a backup. Then choose Change files and add the new list: you see what is done and what is left.',
  ],
  [
    'Does AccountsKit check a GSTIN with the government?',
    'No. It checks the form and the last character, and whether the state fits the tax charged. It does not know whether the number is active or whose it is.',
  ],
  [
    'Are my bank statements uploaded?',
    'Statement to Tally does not upload them: it reads them inside your browser. AccountsKit records that the tool was opened, by whom and for which company, but not what was in the statement. Bank Reconciliation stores the entries that you compare. Invoices are stored as well: Invoice to Accounting stores the file and its figures in your workspace, for members with access to that company.',
  ],
  [
    'Where are my mapping rules kept?',
    'In this browser, separately for each person and company. To use them on another computer, export them inside the tool and import them there. Clearing your browser data removes them.',
  ],
  [
    'Someone cannot see a company or tool',
    'An owner or admin can check their role and companies under Members, and whether the tool is on under My Tools.',
  ],
  [
    'Can AccountsKit staff see my documents?',
    'Not by default. Any support access needs a second staff member to approve it, ends on its own, notifies the owners, and appears in your Activity log.',
  ],
];
export default function Help() {
  return (
    <>
      <PageHeader title="Help" description="Answers to common questions." />
      <div className="max-w-3xl space-y-3">
        {TOPICS.map(([q, a]) => (
          <Card key={q}>
            <h2 className="text-base font-semibold">{q}</h2>
            <p className="mt-1.5 text-sm">{a}</p>
          </Card>
        ))}
      </div>
    </>
  );
}
