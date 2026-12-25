import type { Metadata } from 'next';
import { ClosingCta, Intro, Points, Shot, Wrap } from '@/components/site';
import { FEATURES } from '@/lib/content';
import overview from '@/public/shots/overview.png';

export const metadata: Metadata = {
  title: 'Features',
  description: 'Companies, roles, documents and an activity log around every AccountsKit tool.',
  alternates: { canonical: '/features' },
};
export default function Features() {
  return (
    <>
      <Intro title="Everything around the tool">
        Tools do the accounting work. The workspace takes care of clients, people, documents and the record of
        what happened.
      </Intro>
      <Wrap className="py-20">
        <Shot
          src={overview}
          priority
          alt="The workspace overview, with counts, the tool list and recent tool use."
        />
        <div className="mt-16 divide-y divide-hairline">
          {FEATURES.map((f) => (
            <section key={f.title} className="grid gap-6 py-12 md:grid-cols-2 md:gap-16">
              <div>
                <h2 className="text-xl font-bold tracking-tight">{f.title}</h2>
                <p className="mt-3 leading-relaxed text-muted">{f.body}</p>
              </div>
              <Points items={f.points} />
            </section>
          ))}
        </div>
      </Wrap>
      <ClosingCta />
    </>
  );
}
