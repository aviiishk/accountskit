import type { Metadata } from 'next';
import { Legal } from '@/components/site';

export const metadata: Metadata = {
  title: 'Terms (draft)',
  robots: { index: false },
  alternates: { canonical: '/terms' },
};
export default function Terms() {
  return (
    <Legal
      title="Terms"
      lead="What you can expect from us, and what we expect from you."
      sections={[
        ['Who the agreement is with', 'To be completed by the owner: legal name, registration and address.'],
        [
          'The service',
          'AccountsKit provides a workspace and accounting tools. It is in early access, and features may change.',
        ],
        [
          'Your account',
          'Keep your password private. Workspace owners decide who may join and what each person may do.',
        ],
        ['Your data', 'It stays yours. You need the right to upload any document that you store.'],
        [
          'Checking results',
          'Tools help you to prepare entries. You are responsible for checking them before you import them or rely on them. AccountsKit does not give accounting, tax or legal advice.',
        ],
        [
          'Payment',
          'No prices are set and no payment is taken. Paid plans will need their own approved terms.',
        ],
        ['Ending the agreement, liability and governing law', 'To be completed after legal review.'],
      ]}
    />
  );
}
