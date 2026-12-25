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
          'Your name, email address and a protected form of your password. Your workspaces, companies, roles and invitations. Documents that you choose to upload. A log of actions, with the time and the person.',
        ],
        [
          'What it does not store',
          'Bank statements opened in Statement to Tally. They are read in your browser and are not sent to AccountsKit. Your mapping rules and ledger names also stay in your browser.',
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
          'To be decided by the owner. At present, a deleted document is removed from storage after 30 days.',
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
