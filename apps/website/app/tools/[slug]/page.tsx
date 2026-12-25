import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ClosingCta, Heading, Intro, Points, Section, Shot, SignUp, Steps } from '@/components/site';
import { TOOLS } from '@/lib/content';
import review from '@/public/shots/statement-review.png';

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => TOOLS.map(({ slug }) => ({ slug }));
const find = async ({ params }: Props) => {
  const { slug } = await params;
  return TOOLS.find((t) => t.slug === slug) ?? notFound();
};
export async function generateMetadata(p: Props): Promise<Metadata> {
  const t = await find(p);
  return { title: t.name, description: t.summary, alternates: { canonical: `/tools/${t.slug}` } };
}

const SHOTS: Record<string, { src: typeof review; alt: string }> = {
  'statement-to-tally': {
    src: review,
    alt: 'The review screen with balances, a passed balance check, the transactions and the export panel.',
  },
};
export default async function Tool(p: Props) {
  const t = await find(p);
  const shot = SHOTS[t.slug];
  return (
    <>
      <Intro title={t.line}>
        {t.summary}
        <div className="mt-7">
          <SignUp>Try {t.name}</SignUp>
        </div>
      </Intro>
      {shot && (
        <Section>
          <Shot {...shot} priority />
        </Section>
      )}
      <Section tone="surface">
        <Heading title="How it works" />
        <div className="mt-12">
          <Steps steps={t.steps} />
        </div>
      </Section>
      <Section>
        <Heading title="What it does" />
        <dl className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2">
          {t.facts.map(([h, b]) => (
            <div key={h}>
              <dt className="text-md font-semibold text-ink">{h}</dt>
              <dd className="mt-2 leading-relaxed text-muted">{b}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section tone="surface">
        <div className="grid gap-10 lg:grid-cols-2">
          <Heading title="What to know first">
            No reader is perfect. When this one is unsure, it asks.
          </Heading>
          <Points items={t.limits} />
        </div>
      </Section>
      <ClosingCta />
    </>
  );
}
