import type { Metadata } from 'next';
import { cx } from '@accountskit/ui';
import { ClosingCta, Heading, Intro, Points, Section, Shot, Wrap } from '@/components/site';
import { Clients, Files, Log, Roles } from '@/components/vignettes';
import { FEATURES } from '@/lib/content';
import overview from '@/public/shots/overview.webp';

export const metadata: Metadata = {
  title: 'The workspace',
  description: 'Companies, roles, documents and an activity log around every AccountsKit tool.',
  alternates: { canonical: '/features' },
};
const PICTURES = [Clients, Roles, Files, Log];
const ROLES: [string, string, boolean, boolean, boolean, boolean][] = [
  ['Owner', 'The person who answers for the firm', true, true, true, true],
  ['Admin', 'Runs the workspace from day to day', true, true, true, true],
  ['Company admin', 'Looks after certain clients', true, true, false, false],
  ['Accountant', 'Does the work', true, true, false, false],
  ['Auditor', 'Reads everything, changes nothing', true, false, false, true],
  ['Viewer', 'Reads what they are shown', true, false, false, false],
];
const Mark = ({ yes }: { yes: boolean }) => (
  <span className={yes ? 'font-bold text-primary' : 'text-muted'}>{yes ? 'Yes' : 'No'}</span>
);
export default function Features() {
  return (
    <>
      <Intro title="Your clients, your people, one place">
        The tools do the accounting work. The workspace keeps clients apart, lets the right people in, and
        remembers what happened.
      </Intro>
      <div className="ak-paper pb-0">
        <Wrap>
          <Shot
            src={overview}
            priority
            className="rounded-b-none! border-b-0!"
            alt="The workspace home, with work to continue, the tools and recent activity. Example data."
          />
        </Wrap>
      </div>
      {FEATURES.map((f, i) => {
        const Picture = PICTURES[i]!;
        return (
          <Section key={f.title} tone={i % 2 ? 'surface' : undefined} className="py-14! md:py-20!">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-24">
              <div className={cx(i % 2 === 1 && 'lg:order-2')}>
                <Heading title={f.title}>{f.body}</Heading>
                <div className="mt-7 max-w-xl">
                  <Points items={f.points} />
                </div>
              </div>
              <div className="ak-paper rounded-md p-6 md:p-12 xl:[&>div]:text-md">
                <Picture />
              </div>
            </div>
          </Section>
        );
      })}
      <Section>
        <Heading title="Six roles, and what each may do">
          A company admin and an accountant can also be limited to certain clients.
        </Heading>
        <div className="mt-10 overflow-x-auto" tabIndex={0} role="region" aria-label="Roles">
          <table className="w-full min-w-[640px] text-left">
            <thead className="border-b border-ink text-sm">
              <tr>
                <th className="py-3 pr-4 font-bold text-ink">Role</th>
                {['See the work', 'Use the tools', 'Invite people', 'Read the log'].map((h) => (
                  <th key={h} className="py-3 pr-4 font-bold text-ink">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROLES.map(([name, note, ...can]) => (
                <tr key={name} className="border-b border-hairline">
                  <th className="py-4 pr-4 font-semibold text-ink">
                    {name}
                    <span className="block text-sm font-normal text-body">{note}</span>
                  </th>
                  {can.map((c, i) => (
                    <td key={i} className="py-4 pr-4">
                      <Mark yes={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <ClosingCta title="Add your first client.">
        A workspace, a company and your first statement take a few minutes. Colleagues can follow later.
      </ClosingCta>
    </>
  );
}
