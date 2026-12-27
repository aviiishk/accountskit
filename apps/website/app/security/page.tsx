import type { Metadata } from 'next';
import Link from 'next/link';
import { cx } from '@accountskit/ui';
import { ClosingCta, Heading, Intro, Points, Section } from '@/components/site';
import { TOOLS } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Security',
  description: 'Where your files are read, what is stored, who can open it, and what we have not done yet.',
  alternates: { canonical: '/security' },
};
const GUARDS: [string, string][] = [
  [
    'The database checks who is asking',
    'Every table with customer data has a rule in the database itself: you get rows of your own workspace, or none. A mistake in a page cannot open someone else’s books.',
  ],
  [
    'The statement page cannot call out',
    'Statement to Tally runs in a page that the browser forbids to contact any other site. Even its own code could not send a statement away.',
  ],
  [
    'Files are private from the start',
    'Documents and invoices have no public address. A download link is made for you when you ask for it, and expires soon after.',
  ],
  [
    'A second step when you sign in',
    'You can add an authenticator app to your account. For our own staff it is not a choice: without it, they cannot open the control centre.',
  ],
  [
    'Staff see accounts, not accounting',
    'We can see that a workspace exists, who belongs to it and which tools it has. There is no screen on which we could open your documents.',
  ],
  [
    'A log that nobody rewrites',
    'Invitations, role changes, tool launches and downloads are written down. AccountsKit has no function to change or delete an entry, for you or for us.',
  ],
];
const OPEN = [
  'No independent audit and no certificate, such as ISO 27001 or SOC 2',
  'Uploaded files are checked for their type and size, and not yet for viruses',
  'No access for support staff, because the rules for it are not agreed yet',
  'The privacy policy is a draft and waits for a lawyer',
];
export default function Security() {
  return (
    <>
      <Intro title="You are trusted with their papers. So are we.">
        This page says where each file goes, who can open it, and what is still missing. If something here
        stops being true, this page has to change.
      </Intro>
      <Section>
        <Heading title="Tool by tool">
          One of them keeps everything on your computer. The others save their work, because a colleague has
          to be able to go on with it.
        </Heading>
        <table className="mt-10 w-full text-left md:mt-14">
          <thead className="border-b border-ink text-sm max-md:sr-only">
            <tr>
              <th className="py-3 pr-6 font-bold text-ink">Tool</th>
              <th className="py-3 pr-6 font-bold text-ink">Read in</th>
              <th className="py-3 pr-6 font-bold text-ink">The file itself</th>
              <th className="py-3 font-bold text-ink">Its content</th>
            </tr>
          </thead>
          <tbody>
            {TOOLS.map((t) => {
              const none = t.slug === 'statement-to-tally';
              const kept = t.slug === 'invoice-to-accounting';
              return (
                <tr
                  key={t.slug}
                  className={cx(
                    'border-b border-hairline max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:py-4',
                    none && 'bg-primary-light',
                  )}
                >
                  <th className="py-4 pr-6 font-semibold max-md:col-span-2 max-md:py-0 md:pl-3">
                    <Link
                      href={`/tools/${t.slug}`}
                      className="inline-flex min-h-6 items-center text-ink max-md:min-h-9 hover:text-primary hover:underline"
                    >
                      {t.name}
                    </Link>
                  </th>
                  <td className="py-4 pr-6 max-md:hidden">Your browser</td>
                  <td className="py-4 pr-6 max-md:py-1">{kept ? 'Stored privately' : 'Not kept'}</td>
                  <td className="py-4 max-md:py-1">
                    {none
                      ? 'Stays with you'
                      : kept
                        ? 'Saved in your workspace'
                        : 'Entries are saved in your workspace'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>
      <Section tone="dark">
        <Heading dark title="What stands between your data and everyone else" />
        <div className="mt-10 grid border-t border-white/40 md:mt-14 md:grid-cols-2 lg:grid-cols-3">
          {GUARDS.map(([t, b], i) => (
            <section
              key={t}
              className={cx('border-b border-white/15 py-7 md:pr-8', i % 3 !== 0 && 'lg:border-l lg:pl-8')}
            >
              <h3 className="text-md font-bold text-white!">{t}</h3>
              <p className="mt-2 leading-relaxed">{b}</p>
            </section>
          ))}
        </div>
      </Section>
      <Section>
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-24">
          <Heading title="What is still missing">
            AccountsKit is in early access. You should know this before you decide what to put into it.
          </Heading>
          <Points items={OPEN} />
        </div>
      </Section>
      <ClosingCta title="Try it with a file that shows nothing.">
        Statement to Tally sends nothing away. It is a good first test, also for the person in your office who
        worries about such things.
      </ClosingCta>
    </>
  );
}
