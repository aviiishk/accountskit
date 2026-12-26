import type { Metadata } from 'next';
import { Legal } from '@/components/site';

export const metadata: Metadata = {
  title: 'Privacy (draft)',
  robots: { index: false },
  alternates: { canonical: '/privacy' },
};
export default function Privacy() {
  return (
    <Legal
      title="Privacy"
      sections={[
        [
          'Who is responsible',
          'To be completed by the owner: legal name, address and contact for privacy questions.',
        ],
        [
          'What the service stores',
          'Your name, email address and a protected form of your password. Your workspaces, companies, roles and invitations. Documents that you choose to upload. Invoices that you add in Invoice to Accounting: the file, its figures, the supplier’s name and GSTIN, and the history of changes. What you compare in the GST Reconciliation Assistant: suppliers, GSTINs, numbers, dates and amounts from both files, and your notes. What you compare in Bank Reconciliation: the dates, texts, reference numbers and amounts of the statement and of your ledger, both balances, and your notes. What you check in TDS Assistant: payees, PANs, bills, amounts and tax from your list, the rates you use, and your notes. What you check in Ledger Cleanup Assistant: names, groups, GSTINs, PANs and balances of your ledgers, and your plan. A log of actions, with the time and the person.',
        ],
        [
          'What it does not store',
          'Bank statements opened in Statement to Tally. They are read in your browser and are not sent to AccountsKit. Bank Reconciliation is different: it stores the entries that you compare. Your mapping rules and ledger names also stay in your browser.',
        ],
        [
          'Cookies',
          'The app uses cookies only to keep you signed in and to open tools. This website sets none and has no advertising or analytics.',
        ],
        [
          'Who can see it',
          'Members of your workspace, according to their role. AccountsKit staff can see account details, but not your documents. If access for support is ever offered, the rules will be described here first.',
        ],
        [
          'How long it is kept',
          'To be decided by the owner. At present, a deleted document is removed from storage after 30 days. A deleted invoice disappears from the app, but its figures and history stay in the database.',
        ],
        [
          'Your rights and legal basis',
          'To be completed after legal review for each country in which the service is offered.',
        ],
        ['Suppliers', 'To be completed when hosting, email and storage providers have been chosen.'],
      ]}
    />
  );
}
