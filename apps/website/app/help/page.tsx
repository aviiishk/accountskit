import type { Metadata } from 'next';
import { Faq, Intro, Section } from '@/components/site';
import { FAQ } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Help',
  description: 'Answers about statements, Tally import, the tools, roles and privacy.',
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
  [
    'Which columns does a file need?',
    'Each tool lists them when you start. Titles may have other names, and lines above the table do no harm. If a column is not found, you choose it from your own file.',
  ],
  [
    'Two entries were matched, but do not belong together',
    'Open the pair and take it apart. The tool remembers it, also when you compare again.',
  ],
  [
    'Can a colleague go on with my reconciliation?',
    'Yes, if they have access to the company. They open the tool and find it in the list, with your notes. This does not apply to Statement to Tally, which saves nothing with us.',
  ],
  ['I forgot my password', 'Choose “Forgot password?” on the sign-in page and we will email you a link.'],
];
const PARTS: [string, string, [string, string][]][] = [
  ['start', 'Before you start', FAQ],
  ['using', 'Using AccountsKit', USING],
];
export default function Help() {
  return (
    <>
      <Intro title="Help">
        Short answers. If yours is missing, the page of each tool says what it cannot do.
      </Intro>
      {PARTS.map(([id, title, items], i) => (
        <Section key={id} id={id} tone={i ? 'surface' : undefined} className="scroll-mt-16">
          <div className="grid gap-8 lg:grid-cols-[1fr_2fr] lg:gap-20">
            <h2 className="self-start text-section font-bold tracking-[-0.025em] lg:sticky lg:top-28">
              {title}
            </h2>
            <Faq items={items} />
          </div>
        </Section>
      ))}
    </>
  );
}
