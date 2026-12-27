import type { Metadata } from 'next';
import { Intro, More, Points, Section } from '@/components/site';
import { CONTACT_EMAIL } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'How to reach AccountsKit, and where to find an answer sooner.',
  alternates: { canonical: '/contact' },
};
const WAYS: [string, string, string, string][] = [
  [
    'A statement is not read correctly',
    'Most of these are solved with “Adjust reading”, where you say which column is which.',
    '/help#using',
    'How to correct a reading',
  ],
  [
    'You cannot see a company or a tool',
    'Your workspace owner decides that. They can change your role or give you a company in Members.',
    '/features',
    'What each role may do',
  ],
  [
    'You want to know where data is kept',
    'Tool by tool, with what is stored and who can open it.',
    '/security',
    'Read about security',
  ],
];
export default function Contact() {
  return (
    <>
      <Intro title="Contact">
        {CONTACT_EMAIL ? (
          <>
            Write to{' '}
            <a className="font-semibold text-primary-pressed underline" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
            . A person reads it.
          </>
        ) : (
          'We have no public address yet. When there is one, you will find it here. Until then, these are the quickest ways to an answer.'
        )}
      </Intro>
      <Section>
        <div className="grid gap-12 lg:grid-cols-[1.6fr_1fr] lg:gap-24">
          <div>
            <h2 className="mb-5 text-xl font-bold tracking-tight">What is it about?</h2>
            <div className="border-t border-ink">
              {WAYS.map(([t, b, href, link]) => (
                <section key={t} className="border-b border-hairline py-6">
                  <h3 className="text-lg font-bold">{t}</h3>
                  <p className="mt-2 max-w-xl leading-relaxed">{b}</p>
                  <More href={href}>{link}</More>
                </section>
              ))}
            </div>
          </div>
          <aside>
            <h2 className="mb-5 text-xl font-bold tracking-tight">Please do not send</h2>
            <Points
              items={[
                'Bank statements, also not with names removed',
                'Passwords, or codes from your authenticator',
                'GSTINs and PANs of your clients',
              ]}
            />
            <p className="mt-5 leading-relaxed">
              We can help without them. A description of the layout is enough: which columns there are, and in
              which order.
            </p>
          </aside>
        </div>
      </Section>
    </>
  );
}
