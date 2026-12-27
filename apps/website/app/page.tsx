import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass, cx } from '@accountskit/ui';
import { DEMOS } from '@/components/demos';
import { HeroDemo } from '@/components/hero-demo';
import { NarrationLab } from '@/components/narration-lab';
import { ClosingCta, Faq, Heading, More, Section, Shot, SignUp, Wrap } from '@/components/site';
import { SiteMotion } from '@/components/site-motion';
import { Story } from '@/components/story';
import { ToolStage } from '@/components/tool-stage';
import { Clients, Files, Log, Roles } from '@/components/vignettes';
import { VoucherXml } from '@/components/voucher-xml';
import { FAQ, FEATURES, MOMENTS, TOOLS } from '@/lib/content';
import review from '@/public/shots/statement-to-tally.webp';

export const metadata: Metadata = { alternates: { canonical: '/' } };
const VIGNETTES = [Clients, Roles, Files, Log];
const PLACES: [string, string, string][] = [
  ['The statement file', 'Your browser', 'Never sent'],
  ['Dates, narrations, amounts, balances', 'Your browser', 'Never sent'],
  ['Your rules and ledger names', 'Your browser', 'Never sent'],
  ['That the tool was opened, by whom, for which company', 'Your workspace', 'In your log'],
];
const NOT: [string, string][] = [
  [
    'It does not guess and stay quiet',
    'What it cannot name goes to Suspense. What does not add up is marked. Both wait for you.',
  ],
  [
    'It does not touch your books',
    'You get files and a list of what to correct. Whether they go into Tally, and when, is up to you.',
  ],
  [
    'It does not file anything',
    'No tool signs in to the GST portal, your bank or Tally. There are no live connections today.',
  ],
  [
    'It does not replace your judgement',
    'A customer with a credit balance is a question. Only you know that they paid in advance.',
  ],
];

export default function Home() {
  const groups = MOMENTS.map(([key, title]) => ({
    title,
    tools: TOOLS.filter((t) => t.moment === key).map((t) => ({
      slug: t.slug,
      no: t.no,
      name: t.name,
      line: t.line,
      demo: DEMOS[t.slug]!.demo,
    })),
  }));
  return (
    <>
      <SiteMotion />
      <section className="ak-paper relative overflow-hidden pt-10 pb-14 md:pt-16 md:pb-20">
        <Wrap>
          <h1 className="text-hero font-bold tracking-[-0.035em]">
            <span className="block">We do the typing.</span>{' '}
            <span className="block">You do the accounting.</span>
          </h1>
          <div className="mt-6 grid gap-7 md:mt-9 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-16">
            <p className="max-w-2xl text-md leading-relaxed text-body md:text-lg md:leading-relaxed">
              Ten tools for people who keep books in India. They turn statements and bills into Tally entries,
              and show you what does not agree, before a client, a bank or an auditor does.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <SignUp />
              <Link href="/tools" className={buttonClass('secondary')}>
                See the ten tools
              </Link>
            </div>
          </div>
          <div className="mt-10 md:mt-14">
            <HeroDemo />
          </div>
        </Wrap>
      </section>

      <Section>
        <div className="grid gap-x-20 gap-y-8 lg:grid-cols-[1.25fr_1fr]">
          <Heading title="The bank writes TRF 88120. Your client asks who that was." />
          <p className="max-w-xl self-end text-md leading-relaxed">
            Between a statement and a finished set of books lie hundreds of small decisions, most of them the
            same as last month. That is where the evenings go. The tools make the ones that are clear, and
            hand you the rest with the reason.
          </p>
        </div>
        <div className="mt-10 md:mt-14">
          <NarrationLab />
        </div>
      </Section>

      <Section tone="surface">
        <Heading title="It shows its working">
          A converter that is wrong once costs more time than it saves. So every row is proved against the
          bank’s own balance, and you can see how.
        </Heading>
        <div className="mt-10 md:mt-14">
          <Story />
        </div>
      </Section>

      <Section className="[overflow-x:clip]">
        <div className="mb-10 grid items-end gap-6 md:mb-14 lg:grid-cols-[2fr_1fr]">
          <Heading title="Ten jobs that come back every month" />
          <div className="lg:text-right">
            <More href="/tools">Compare all ten</More>
          </div>
        </div>
        <ToolStage groups={groups} />
      </Section>

      <Section tone="paper" className="overflow-hidden">
        <div className="grid items-end gap-6 lg:grid-cols-[1.25fr_1fr] lg:gap-20">
          <Heading title="The whole statement, before you export" />
          <p className="max-w-xl text-md leading-relaxed">
            This is Statement to Tally with a statement of 34 rows. Totals, the balance check and every row
            are on one screen. Change a ledger once, and every row like it follows.
          </p>
        </div>
        <div className="mt-10 md:mt-14" data-settle>
          <Shot
            src={review}
            alt="Statement to Tally showing a 34-row statement. Opening balance, withdrawals, deposits and closing balance are listed above the transactions, with the message: Balanced, 34 of 34 rows match."
          />
        </div>
      </Section>

      <Section>
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-20">
          <div className="self-start lg:sticky lg:top-28">
            <Heading title="Made for a practice, not for one login">
              You have clients, juniors, a partner who signs, and an auditor who only looks. They all work in
              one place, and each of them sees what they should.
            </Heading>
            <div className="mt-6">
              <More href="/features">More about the workspace</More>
            </div>
          </div>
          <div className="border-t border-ink">
            {FEATURES.map((f, i) => {
              const Picture = VIGNETTES[i]!;
              return (
                <article
                  key={f.title}
                  data-reveal
                  className="grid gap-6 border-b border-hairline py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-10"
                >
                  <div>
                    <h3 className="text-lg font-bold">{f.title}</h3>
                    <p className="mt-2 leading-relaxed">{f.body}</p>
                  </div>
                  <Picture />
                </article>
              );
            })}
          </div>
        </div>
      </Section>

      <Section tone="surface">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:gap-20">
          <div>
            <Heading title="Into Tally by its own front door">
              A bill becomes the XML that TallyPrime and Tally ERP 9 import from their own menu. You can open
              the file and read it. You decide when it goes in.
            </Heading>
            <ol className="mt-8 border-t border-ink">
              {[
                ['Masters first', 'Ledgers that Tally already has are skipped.'],
                ['Then the vouchers', 'Each has a fixed ID. Import the file again, and nothing is doubled.'],
                ['Excel and CSV too', 'For a client who does not use Tally, or for your working papers.'],
              ].map(([t, b]) => (
                <li key={t} className="border-b border-hairline py-4">
                  <b className="font-semibold text-ink">{t}.</b> {b}
                </li>
              ))}
            </ol>
          </div>
          <VoucherXml />
        </div>
      </Section>

      <Section tone="dark">
        <div className="grid gap-x-20 gap-y-8 lg:grid-cols-[1.25fr_1fr]">
          <Heading dark title="Other people’s money, other people’s papers" />
          <p className="max-w-xl self-end text-md leading-relaxed">
            Your clients did not agree to their statements travelling. In Statement to Tally they do not:
          </p>
        </div>
        <table className="mt-10 w-full border-t border-white/40 text-left md:mt-14 md:text-md">
          <thead className="max-md:sr-only">
            <tr className="text-sm text-muted-soft">
              <th className="py-3 font-semibold">What</th>
              <th className="py-3 font-semibold">Where it is kept</th>
              <th className="py-3 font-semibold">Does it reach us?</th>
            </tr>
          </thead>
          <tbody>
            {PLACES.map(([what, where, how]) => (
              <tr key={what} className="border-t border-white/15 max-md:grid max-md:py-3">
                <td className="py-4 pr-6 font-semibold text-white max-md:py-1">{what}</td>
                <td className="py-4 pr-6 max-md:py-0">{where}</td>
                <td className={cx('py-4 max-md:py-0', how === 'Never sent' && 'text-focus-ring')}>{how}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-8 grid gap-x-20 gap-y-6 lg:grid-cols-[1.25fr_1fr]">
          <p className="max-w-2xl leading-relaxed">
            The other nine tools save what you compare in your workspace, so that a colleague can go on. Our
            staff cannot open it, and what they do to your account appears in your own log.
          </p>
          <Link
            href="/security"
            className="inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4 hover:text-focus-ring"
          >
            How your files are protected
          </Link>
        </div>
      </Section>

      <Section>
        <Heading title="What it will not do" />
        <dl className="mt-10 grid gap-x-14 border-t border-ink md:mt-14 md:grid-cols-2">
          {NOT.map(([t, b]) => (
            <div key={t} className="border-b border-hairline py-6">
              <dt className="text-lg font-bold text-ink">{t}</dt>
              <dd className="mt-2 max-w-xl leading-relaxed">{b}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section tone="surface">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-20">
          <div className="self-start lg:sticky lg:top-28">
            <Heading title="Before you ask" />
            <p className="mt-5 max-w-md leading-relaxed">
              And the price? There is none yet. A workspace has all ten tools during early access, and we take
              no payment details. We will publish prices before anyone is asked to pay.
            </p>
            <div className="mt-4 flex flex-wrap gap-x-6">
              <More href="/pricing">What is included</More>
              <More href="/help">All answers</More>
            </div>
          </div>
          <Faq items={FAQ.slice(0, 6)} />
        </div>
      </Section>
      <ClosingCta />
    </>
  );
}
