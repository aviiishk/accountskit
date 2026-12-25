import type { Metadata } from 'next';
import { Intro, More, Section } from '@/components/site';
import { CONTACT_EMAIL } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'How to reach AccountsKit.',
  alternates: { canonical: '/contact' },
};
export default function Contact() {
  return (
    <>
      <Intro title="Contact">
        {CONTACT_EMAIL ? (
          <>
            Write to{' '}
            <a className="font-semibold text-primary underline" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
            . Please do not attach bank statements.
          </>
        ) : (
          'A public contact address has not been announced yet. It will appear on this page.'
        )}
      </Intro>
      <Section>
        <div className="grid gap-10 md:grid-cols-2">
          <div>
            <h2 className="text-lg font-semibold">Need an answer now?</h2>
            <p className="mt-2 text-muted">
              Common questions about statements, Tally and privacy are answered in Help.
            </p>
            <More href="/help">Go to help</More>
          </div>
          <div>
            <h2 className="text-lg font-semibold">Part of a workspace?</h2>
            <p className="mt-2 text-muted">
              Your workspace owner can change roles, companies and tools for you.
            </p>
          </div>
        </div>
      </Section>
    </>
  );
}
