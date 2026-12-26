import type { Metadata } from 'next';
import { ClosingCta, Heading, Intro, Section } from '@/components/site';

export const metadata: Metadata = {
  title: 'About',
  description: 'What AccountsKit is and how it is built.',
  alternates: { canonical: '/about' },
};
const BELIEFS: [string, string][] = [
  [
    'Numbers must be provable',
    'A tool should show why a figure is right, and say so when it cannot tell. Our statement reader accepts a file without questions only when every balance matches.',
  ],
  [
    'Data should travel as little as possible',
    'If work can be done in your browser, it is. That is why Statement to Tally does not upload your statements. What a team reviews together, such as invoices and reconciliations, is stored in your workspace.',
  ],
  [
    'Say what is true today',
    'This site lists what works now. It does not list customers we do not have or connections that do not exist.',
  ],
];
export default function About() {
  return (
    <>
      <Intro title="Accounting tools that show their working">
        AccountsKit began as one tool: a bank statement reader for Tally users who were tired of typing. It is
        now a workspace that such tools can share.
      </Intro>
      <Section>
        <Heading title="How we decide" />
        <dl className="mt-12 grid gap-10 md:grid-cols-3">
          {BELIEFS.map(([t, b]) => (
            <div key={t}>
              <dt className="text-md font-semibold text-ink">{t}</dt>
              <dd className="mt-2 leading-relaxed text-muted">{b}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <ClosingCta />
    </>
  );
}
