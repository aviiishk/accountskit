import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cx } from '@accountskit/ui';
import { DEMOS } from '@/components/demos';
import { ClosingCta, Heading, Points, Section, Shot, SignUp, ToolLine, Wrap } from '@/components/site';
import { MOMENTS, TOOLS } from '@/lib/content';
import { SHOTS } from '@/lib/shots';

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
const CLOSING: Record<string, string> = {
  papers: 'Start with the pile on your desk.',
  balances: 'Start with the balance that will not agree.',
  returns: 'Start before the return is due.',
  close: 'Start before the auditor does.',
};
export default async function Tool(p: Props) {
  const t = await find(p);
  const { wide, demo } = DEMOS[t.slug]!;
  const shot = SHOTS[t.slug];
  const [, moment] = MOMENTS.find(([m]) => m === t.moment)!;
  const near = TOOLS.filter((o) => o.moment === t.moment && o !== t);
  const next = [...near, ...TOOLS.filter((o) => o !== t && !near.includes(o))].slice(0, 3);
  return (
    <>
      <div className="ak-paper border-b border-hairline pt-8 pb-14 md:pt-12 md:pb-20">
        <Wrap
          className={cx(
            !wide && 'grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16',
          )}
        >
          <div>
            <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
              <Link
                href="/tools"
                className="inline-flex min-h-11 items-center text-primary-pressed hover:underline"
              >
                Tool {t.no} of 10
              </Link>
              <span aria-hidden>/</span> {t.name}
            </p>
            <h1
              className={cx(
                'mt-2 font-bold tracking-[-0.03em]',
                wide
                  ? 'max-w-5xl text-[clamp(34px,5.6vw,88px)] leading-[1]'
                  : 'text-[clamp(34px,4.9vw,76px)] leading-[1]',
              )}
            >
              {t.headline}
            </h1>
            <div
              className={cx(
                'mt-6',
                wide && 'grid items-end gap-7 lg:grid-cols-[minmax(0,1.6fr)_auto] lg:gap-16',
              )}
            >
              <p className="max-w-2xl text-md leading-relaxed text-body">{t.summary}</p>
              <div className={cx(!wide && 'mt-7')}>
                <SignUp />
              </div>
            </div>
          </div>
          <div className={cx(wide && 'mt-10 md:mt-14')}>{demo}</div>
        </Wrap>
      </div>

      <Section>
        <div className="grid gap-x-20 gap-y-8 lg:grid-cols-[1.25fr_1fr]">
          <Heading title={t.problem.title} />
          <div className="self-end">
            <p className="max-w-xl text-md leading-relaxed">{t.problem.body}</p>
            <p className="mt-6 max-w-xl border-l-2 border-primary pl-4">
              <b className="block font-semibold text-ink">Who has this</b>
              {t.problem.who}
            </p>
          </div>
        </div>
      </Section>

      <Section tone="surface">
        <div className="grid gap-10 lg:grid-cols-[17rem_minmax(0,1fr)_17rem] lg:gap-14">
          <div>
            <h2 className="mb-3 text-lg font-bold">You bring</h2>
            <Points items={t.reads} />
          </div>
          <ol>
            {t.steps.map(([h, b], i) => (
              <li key={h} className="relative pb-9 pl-14 last:pb-0">
                {i < t.steps.length - 1 && (
                  <span
                    className="absolute top-10 bottom-0 left-[17px] w-0.5 bg-primary-disabled"
                    aria-hidden
                  />
                )}
                <span className="tnum absolute top-0 left-0 grid size-9 place-items-center rounded-sm bg-primary font-bold text-white">
                  {i + 1}
                </span>
                <h3 className="pt-1 text-xl font-bold tracking-tight">{h}</h3>
                <p className="mt-2 max-w-lg text-md leading-relaxed">{b}</p>
              </li>
            ))}
          </ol>
          <div>
            <h2 className="mb-3 text-lg font-bold">You get</h2>
            <Points items={t.gives} />
          </div>
        </div>
      </Section>

      {shot && (
        <Section className="overflow-hidden pb-0!">
          <div className="grid items-end gap-6 lg:grid-cols-[1.25fr_1fr] lg:gap-20">
            <Heading title={shot.title} />
            <p className="max-w-xl text-md leading-relaxed">{shot.text}</p>
          </div>
          <div className="mt-10 md:mt-14">
            <Shot src={shot.src} alt={shot.alt} />
          </div>
        </Section>
      )}

      <Section>
        <h2 className="text-section font-bold tracking-[-0.025em]">What it looks at</h2>
        <dl className="mt-10 grid border-t border-ink md:mt-14 md:grid-cols-2 lg:grid-cols-3">
          {t.facts.map(([h, b], i) => (
            <div
              key={h}
              className={cx(
                'border-b border-hairline py-6 md:pr-8 lg:py-8',
                i % 3 !== 0 && 'lg:border-l lg:pl-8',
              )}
            >
              <dt className="text-md font-bold text-ink">{h}</dt>
              <dd className="mt-2 leading-relaxed">{b}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section tone="dark">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-20">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white!">Where your files are</h2>
            <p className="mt-4 text-md leading-relaxed">{t.keeps}</p>
            <Link
              href="/security"
              className="mt-4 inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4 hover:text-focus-ring"
            >
              Security and privacy in detail
            </Link>
          </div>
          <div>
            <h2 className="mb-4 text-xl font-bold tracking-tight text-white!">What it cannot do</h2>
            <Points dark items={t.limits} />
          </div>
        </div>
      </Section>

      <Section>
        <div className="grid gap-8 lg:grid-cols-[1fr_1.6fr] lg:gap-20">
          <Heading title={moment} className="max-lg:mb-0">
            Often needed in the same week.
          </Heading>
          <div className="self-end border-t border-ink">
            {next.map((o) => (
              <ToolLine key={o.slug} tool={o} />
            ))}
          </div>
        </div>
      </Section>
      <ClosingCta title={CLOSING[t.moment]!}>
        Create a workspace, add a company and open {t.name}. It takes an email address, and no payment
        details.
      </ClosingCta>
    </>
  );
}
