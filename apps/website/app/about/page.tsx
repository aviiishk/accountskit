import type { Metadata } from 'next';
import { ClosingCta, Heading, Intro, Points, Section } from '@/components/site';

export const metadata: Metadata = {
  title: 'About',
  description: 'Why AccountsKit exists, and the rules it is built by.',
  alternates: { canonical: '/about' },
};
const RULES: [string, string][] = [
  [
    'A number must be able to prove itself',
    'A statement is accepted without questions only when every balance in it works out. A reconciliation ends when the difference is zero, not when it is small. If we cannot show why a figure is right, we say that instead.',
  ],
  [
    'Unusual is not wrong',
    'Software likes red marks. Accounting has advances, reversals and rent that is the same each month. So a finding says what is odd and what may explain it, and leaves the verdict to the person who knows the client.',
  ],
  [
    'Papers should not travel without need',
    'If your browser can read a file, there is no reason to send it to us. We keep only what a colleague needs to go on with the work, and never more than that.',
  ],
  [
    'The site says what works today',
    'You will find no customers here that we do not have, no logos and no live connections that do not exist. Each tool’s page has a part called “What it cannot do”.',
  ],
];
export default function About() {
  return (
    <>
      <Intro title="It began with one bank statement">
        And with the evenings that go into typing one into Tally.
      </Intro>
      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-24">
          <Heading title="First a reader, then a desk around it" />
          <div className="max-w-2xl space-y-5 text-md leading-relaxed">
            <p>
              The first tool read a statement, did the sum again after every row, and wrote the file that
              Tally imports. It worked because it was suspicious: of the scan, of the columns, of itself.
            </p>
            <p>
              The next questions were the ones that follow in any office. Is this bill booked already? Why
              does the bank have more? Did the supplier file it? Which of these three ledgers is the right
              one? Each became a tool, built in the same way.
            </p>
            <p>
              AccountsKit is now ten of them, in one workspace where clients are kept apart and colleagues can
              take over from each other.
            </p>
          </div>
        </div>
      </Section>
      <Section tone="surface">
        <Heading title="The rules we build by" />
        <div className="mt-10 border-t border-ink md:mt-14">
          {RULES.map(([t, b]) => (
            <section
              key={t}
              className="grid gap-x-20 gap-y-3 border-b border-hairline py-8 lg:grid-cols-[1fr_1.2fr] lg:py-10"
            >
              <h3 className="text-xl font-bold tracking-tight">{t}</h3>
              <p className="max-w-2xl text-md leading-relaxed">{b}</p>
            </section>
          ))}
        </div>
      </Section>
      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-24">
          <Heading title="Where we are">Early access, and we say so.</Heading>
          <Points
            items={[
              'Ten tools work. Four of them are new and have been tested with made-up files only.',
              'No price is set, and no payment is taken.',
              'Tally is connected by files. There is no live connection.',
              'Built for books in India: GSTIN, GSTR-2B, TDS, and the year from April.',
            ]}
          />
        </div>
      </Section>
      <ClosingCta />
    </>
  );
}
