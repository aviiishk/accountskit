'use client';
import { ChevronDown, LifeBuoy } from 'lucide-react';
import { useState } from 'react';
import { Button, Empty, PageHeader, SearchBar, cx } from '@accountskit/ui';

const TOPICS: [group: string, question: string, answer: string][] = [
  [
    'Statement to Tally',
    'How do I turn a statement into Tally vouchers?',
    'Open My Tools, choose Statement to Tally and drop in the statement. Check the balance summary, set the ledgers, then download the ledgers file and the vouchers file. In Tally Prime, import the ledgers first and the vouchers second.',
  ],
  [
    'Invoices',
    'How do I book a purchase invoice?',
    'Open My Tools, choose Invoice to Accounting and add the PDFs or photos. Open each invoice, compare the marked fields with the document, correct what is wrong and approve it. Then export the approved invoices to Tally or CSV. In Tally Prime, import the ledgers first and the vouchers second.',
  ],
  [
    'Invoices',
    'I approved an invoice with a mistake',
    'Open it, choose Correct it, make the change, approve it and export it again. It keeps its voucher ID. Check in Tally that the earlier voucher was replaced and not added twice.',
  ],
  [
    'GST',
    'How do I compare my purchases with GSTR-2B?',
    'Download GSTR-2B from the GST portal as JSON or Excel. Open My Tools, choose GST Reconciliation Assistant and add that file. Then choose your purchase register, or use the invoices approved here. Go through the documents to check, write down the next step and export the result. AccountsKit files nothing and does not decide which credit you may claim.',
  ],
  [
    'Bank',
    'How do I reconcile a bank account?',
    'Export the statement from your bank and the ledger of that account from your books, both as Excel or CSV and for the same days. A PDF statement goes through Statement to Tally first: download its Excel file. Open Bank Reconciliation, add both files and compare. Go through the entries to check, until each one is matched or has a next step. In the next month, bring along what is still open.',
  ],
  [
    'Bank',
    'The bank reconciliation shows an unexplained amount',
    'Then the two balances were already different before the first day. Usually a cheque or deposit of an earlier month is missing: choose the last reconciliation under Still open from before. If there is none, check the two opening balances.',
  ],
  [
    'TDS',
    'How do I check TDS?',
    'Export the bills or payments of the year from your books as Excel or CSV, from 1 April on, with date, party, amount without GST and, if you have them, PAN, expense ledger and the tax deducted. Open TDS Assistant and add the list. Say for each payee what is paid for, compare the rates with the law, and go through the payees where too little or too much was deducted.',
  ],
  [
    'TDS',
    'TDS Assistant asks for tax on bills that were below the limit',
    'When the bills of a payee together pass the limit for the year, tax is due on all of them. It is shown with the bill that passes the limit. For purchase of goods only the part above the limit counts.',
  ],
  [
    'Ledgers',
    'How do I clean up my ledgers?',
    'Export the list of ledgers from your books as Excel or CSV, with group, GSTIN and balances, or the list of accounts from Tally as XML. Open Ledger Cleanup Assistant and add it. Decide for each ledger that was found, export the plan, and carry it out in your books after a backup. Then choose Change files and add the new list: you see what is done and what is left.',
  ],
  [
    'Parties',
    'How do I compare my ledger with the one a party sent?',
    'Export your ledger of the customer or supplier as Excel or CSV, and ask them for theirs in the same way, from about the same day on. Open Party Ledger Reconciliation and add both. It turns the sides of their ledger round by itself. Go through the differences, write down the next step for each, and export the short reconciliation to send to them.',
  ],
  [
    'Registers',
    'How do I find invoices that were booked twice?',
    'Export the purchase or sales register as Excel or CSV, with party, invoice number and total. Open Duplicate Invoice Detector and add it. Each suspicious pair is shown side by side: say whether it is a duplicate. The export is your register without the duplicates. Nothing is deleted in your books.',
  ],
  [
    'Registers',
    'How do I check a sales or purchase register before a return?',
    'Export the register as Excel or CSV, with date, party, number, taxable amount and taxes. Open Sales & Purchase Register Analyzer and add it. Correct the lines with a problem in the tool, or mark them as right, and export the corrected register with a list of every change. Then make the same changes in your books.',
  ],
  [
    'Year end',
    'How do I review a trial balance?',
    'Export the trial balance with its ledgers and groups as Excel or CSV, or from Tally as XML. Open Trial Balance Analyzer and add it. It shows whether both sides agree and asks about balances that look unusual, such as a creditor in debit. Answer each question, and export the list for the file.',
  ],
  [
    'When something fails',
    'My file is refused',
    'The message says why. An empty or damaged file has to be exported again. A spreadsheet with a password has to be saved without it. Files can be up to 10 MB: export a shorter period. If columns are not found, choose them in the list that opens under the file.',
  ],
  [
    'When something fails',
    'I was signed out or offline while I was working',
    'What you typed stays on the page as long as the tab is open. When the connection is back, press the button again: nothing is sent twice by itself. If you were signed out, sign in in a second tab, then return to the first one.',
  ],
  [
    'GST',
    'Does AccountsKit check a GSTIN with the government?',
    'No. It checks the form and the last character, and whether the state fits the tax charged. It does not know whether the number is active or whose it is.',
  ],
  [
    'Privacy',
    'Are my bank statements uploaded?',
    'Statement to Tally does not upload them: it reads them inside your browser. AccountsKit records that the tool was opened, by whom and for which company, but not what was in the statement. Bank Reconciliation stores the entries that you compare. Invoices are stored as well: Invoice to Accounting stores the file and its figures in your workspace, for members with access to that company.',
  ],
  [
    'Statement to Tally',
    'Where are my mapping rules kept?',
    'In this browser, separately for each person and company. To use them on another computer, export them inside the tool and import them there. Clearing your browser data removes them.',
  ],
  [
    'Account',
    'Someone cannot see a company or tool',
    'An owner or admin can check their role and companies under Members, and whether the tool is on under My Tools.',
  ],
  [
    'Privacy',
    'Can AccountsKit staff see my documents?',
    'Not by default. Any support access needs a second staff member to approve it, ends on its own, notifies the owners, and appears in your Activity log.',
  ],
];
const GROUPS = [...new Set(TOPICS.map(([g]) => g))];

export default function Help() {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matching = TOPICS.filter(([g, ask, a]) =>
    words.every((w) => `${g} ${ask} ${a}`.toLowerCase().includes(w)),
  );
  const shown = matching.filter(([g]) => !group || g === group);
  return (
    <>
      <PageHeader title="Help" description="Answers to common questions. Search, or choose a subject." />
      <div className="grid gap-x-8 gap-y-4 lg:grid-cols-[200px_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-[calc(var(--bar)+24px)] lg:self-start">
          <div
            role="group"
            aria-label="Subject"
            className="flex flex-wrap gap-1 max-lg:gap-2 lg:flex-col lg:items-stretch"
          >
            {['', ...GROUPS].map((g) => {
              const count = matching.filter(([of]) => !g || of === g).length;
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={g === group}
                  onClick={() => setGroup(g)}
                  className={cx(
                    'flex min-h-9 items-center justify-between gap-3 rounded-sm px-3 text-left text-sm font-semibold transition-colors duration-150 max-lg:border max-lg:border-hairline max-md:min-h-11',
                    g === group
                      ? 'bg-primary-light text-primary-pressed'
                      : 'text-body hover:bg-surface-sunken max-lg:bg-canvas',
                  )}
                >
                  {g || 'All subjects'}
                  <span className="tnum text-caption font-normal">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="min-w-0 max-w-4xl">
          <div className="mb-4 flex">
            <SearchBar label="Search the answers" value={q} onChange={setQ} />
          </div>
          {shown.length ? (
            <div
              // A new search opens what it found, so the answer is there without another click.
              key={words.length ? `${q}${group}` : group}
              className="divide-y divide-hairline rounded-md border border-hairline bg-canvas shadow-card"
            >
              {shown.map(([g, ask, answer]) => (
                <details key={ask} open={words.length > 0 && shown.length <= 3} className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center gap-4 px-4 py-3 transition-colors duration-150 -outline-offset-2 hover:bg-surface md:px-5 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold text-pretty text-ink">{ask}</span>
                      <span className="text-caption text-muted">{g}</span>
                    </span>
                    <ChevronDown
                      size={18}
                      className="shrink-0 text-muted transition-[rotate] duration-200 ease-ak group-open:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  <p className="max-w-[72ch] px-4 pb-5 text-sm leading-6 text-pretty md:px-5">{answer}</p>
                </details>
              ))}
            </div>
          ) : (
            <Empty
              icon={LifeBuoy}
              title="No answer matches"
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setQ('');
                    setGroup('');
                  }}
                >
                  Show all answers
                </Button>
              }
            >
              Try a single word, such as Tally, GSTR-2B or password.
            </Empty>
          )}
        </div>
      </div>
    </>
  );
}
