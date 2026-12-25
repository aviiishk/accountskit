import type { Metadata } from 'next';
import { Faq, Heading, Intro, Section } from '@/components/site';
import { FAQ } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Help',
  description: 'Answers about statements, Tally import, roles and privacy.',
  alternates: { canonical: '/help' },
};
const USING: [string, string][] = [
  [
    'How do I import the files into Tally Prime?',
    'Press Alt+O, choose Import, then Masters, and pick the ledgers file. Then do the same with Transactions and the vouchers file. The order matters, because vouchers need their ledgers.',
  ],
  [
    'A row is marked as not matching. What now?',
    'Compare it with the statement. If the columns were read wrongly, use Adjust reading to set them. If the bank’s own figures do not add up, the mark is correct.',
  ],
  [
    'Where are my rules and ledger names kept?',
    'In your browser, separately for each person and company. Export them inside the tool to use them on another computer. Clearing browser data removes them.',
  ],
  [
    'How do I add a colleague?',
    'Open Members, choose a role and create an invitation. Send them the link. It works once, for the email address you entered.',
  ],
  ['I forgot my password', 'Choose “Forgot password?” on the sign-in page and we will email you a link.'],
];
export default function Help() {
  return (
    <>
      <Intro title="Help">Short answers to common questions.</Intro>
      <Section className="pb-8! md:pb-12!">
        <Heading title="Before you start" />
        <div className="mt-8">
          <Faq items={FAQ} />
        </div>
      </Section>
      <Section className="pt-8! md:pt-12!">
        <Heading title="Using AccountsKit" />
        <div className="mt-8">
          <Faq items={USING} />
        </div>
      </Section>
    </>
  );
}
