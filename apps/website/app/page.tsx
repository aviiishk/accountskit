import {
  Building2,
  Cloud,
  Laptop,
  Lock,
  MonitorCheck,
  ScrollText,
  ShieldCheck,
  UserRound,
  Users,
  Wrench,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, buttonClass, cx } from '@accountskit/ui';
import { HeroDemo } from '@/components/hero-demo';
import { NarrationLab } from '@/components/narration-lab';
import { ClosingCta, Faq, Heading, More, Section, Shot, SignUp, ToolRow, Wrap } from '@/components/site';
import { SiteMotion } from '@/components/site-motion';
import { Story } from '@/components/story';
import { Clients, Files, Log, Roles } from '@/components/vignettes';
import { FAQ, FEATURES, TOOLS } from '@/lib/content';
import overview from '@/public/shots/overview.png';
import review from '@/public/shots/statement-review.png';

export const metadata: Metadata = { alternates: { canonical: '/' } };
const tool = TOOLS[0]!;
const LAYERS = [
  [UserRound, 'You', 'One account, with optional two-step verification'],
  [Users, 'Workspace', 'Your firm: people, roles, plan and activity log'],
  [Building2, 'Company', 'Each client, with its own currency and financial year'],
  [Wrench, 'Tool', 'Opens for the company you have chosen'],
] as const;
const TRUST = [
  [
    MonitorCheck,
    'Statements stay with you',
    'The statement tool runs in your browser. The page it runs in is not allowed to send data to any other site.',
  ],
  [
    Lock,
    'Workspaces are kept apart',
    'The database itself checks, on every query, that you belong to the workspace you are asking about.',
  ],
  [
    ShieldCheck,
    'Staff cannot browse your files',
    'Our staff see account details, not your documents. Staff actions on your workspace appear in your log.',
  ],
  [
    ScrollText,
    'The log cannot be rewritten',
    'Entries can be added but not edited or deleted in AccountsKit, by you or by our staff.',
  ],
] as const;

const VIGNETTES = [Clients, Roles, Files, Log];
const STAYS = ['The statement file', 'Dates, narrations and amounts', 'Balances', 'Your ledger rules'];
const RECORDED = ['That the tool was opened', 'By whom', 'For which company', 'When'];

export default function Home() {
  return (
    <>
      <SiteMotion />
      <section className="overflow-hidden pt-12 pb-20 md:pt-20 md:pb-28">
        <Wrap>
          <h1 className="text-hero font-bold tracking-[-0.03em]">
            <span className="block">Bank statements in.</span>{' '}
            <span className="block">Tally vouchers out.</span>
          </h1>
          <div className="mt-6 flex flex-col gap-7 lg:mt-8 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
            <p className="max-w-xl text-md leading-relaxed text-muted">
              Drop in a PDF, a scan or a spreadsheet. AccountsKit reads it in your browser, checks every
              balance and writes the files that Tally imports.
            </p>
            <div className="shrink-0">
              <div className="flex flex-wrap items-center gap-3">
                <SignUp />
                <Link href={`/tools/${tool.slug}`} className={buttonClass('secondary')}>
                  See how it works
                </Link>
              </div>
              <p className="mt-3 text-sm text-muted">In early access. No payment details needed.</p>
            </div>
          </div>
          <div className="mt-12 md:mt-14">
            <HeroDemo />
          </div>
        </Wrap>
      </section>

      <Section tone="surface">
        <Heading title="It shows its working">
          A converter that is wrong once costs more time than it saves. This one proves each row against the
          bank’s own balance.
        </Heading>
        <div className="mt-14 lg:mt-4">
          <Story />
        </div>
      </Section>

      <Section>
        <div className="grid items-end gap-6 md:grid-cols-[2fr_1fr]">
          <Heading title="Try it on one line">
            This box runs the naming code from {tool.name}, here on this page. Nothing you type is sent
            anywhere.
          </Heading>
        </div>
        <div className="mt-10" data-reveal>
          <NarrationLab />
        </div>
      </Section>

      <Section tone="surface" className="overflow-hidden">
        <div className="grid items-end gap-6 md:grid-cols-[2fr_1fr]">
          <Heading title="The whole statement, before you export">
            Totals, the balance check and every row are on one screen. Change a ledger once and use it for
            every row like it.
          </Heading>
          <div className="md:text-right">
            <More href={`/tools/${tool.slug}`}>About {tool.name}</More>
          </div>
        </div>
        <div className="mt-12" data-settle>
          <Shot
            src={review}
            alt="Statement to Tally showing a 34-row statement. Opening balance, withdrawals, deposits and closing balance are listed above the transactions, with the message: Balanced, 34 of 34 rows match."
          />
        </div>
      </Section>

      <Section>
        <div className="grid items-end gap-6 md:grid-cols-[2fr_1fr]">
          <Heading title="Built for a firm, not one login">
            Clients, people, documents and tools sit in one workspace. Choose a company and everything follows
            it.
          </Heading>
          <div className="md:text-right">
            <More href="/features">All features</More>
          </div>
        </div>
        <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-12">
          {FEATURES.map((f, i) => {
            const Picture = VIGNETTES[i]!;
            return (
              <article
                key={f.title}
                data-reveal
                className={cx(
                  'flex flex-col justify-between gap-8 rounded-lg bg-surface p-6 md:p-8',
                  i % 4 === 0 || i % 4 === 3 ? 'lg:col-span-7' : 'lg:col-span-5',
                )}
              >
                <div>
                  <h3 className="text-lg font-semibold">{f.title}</h3>
                  <p className="mt-2 max-w-md leading-relaxed text-muted">{f.body}</p>
                </div>
                <Picture />
              </article>
            );
          })}
        </div>
        <div className="mt-16" data-settle>
          <Shot
            src={overview}
            alt="The AccountsKit overview for a workspace called Rao and Associates: how often tools were opened over 30 days, by company, with counts of members, documents and integrations. Example data."
          />
        </div>
      </Section>

      <Section tone="surface">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
          <div>
            <Heading title="One set-up for all of your tools">
              Accounts, roles and companies belong to the platform, not to a single tool. When a new tool
              arrives, your team and clients are already there.
            </Heading>
          </div>
          <ol className="space-y-3">
            {LAYERS.map(([Icon, name, text], i) => (
              <li
                key={name}
                data-reveal
                className="flex items-center gap-4 rounded-md border border-hairline bg-canvas p-4 shadow-card"
                style={{ marginLeft: `${i * 6}%` }}
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-sm bg-primary-light text-primary">
                  <Icon size={21} strokeWidth={1.75} aria-hidden />
                </span>
                <span>
                  <b className="block font-semibold text-ink">{name}</b>
                  <span className="text-sm text-muted">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div className="mt-14 space-y-4">
          {TOOLS.map((t) => (
            <ToolRow key={t.slug} tool={t} />
          ))}
        </div>
      </Section>

      <Section tone="dark">
        <Heading dark title="Careful with other people’s money">
          Accounts are private. These are things the product does now, not promises. This is what happens to a
          bank statement in Statement to Tally:
        </Heading>
        <div className="mt-14 grid items-stretch gap-4 lg:grid-cols-[1fr_auto_1fr]" data-reveal>
          {(
            [
              [Laptop, 'Stays on your computer', STAYS],
              [Cloud, 'Recorded by AccountsKit', RECORDED],
            ] as const
          ).map(([Icon, title, list], i) => (
            <div
              key={title}
              className={cx(
                'rounded-lg border p-6 md:p-8',
                i ? 'border-body lg:order-3' : 'border-primary bg-body',
              )}
            >
              <h3 className="flex items-center gap-3 text-md font-semibold text-white!">
                <Icon size={22} strokeWidth={1.75} className="text-focus-ring" aria-hidden /> {title}
              </h3>
              <ul className="mt-5 space-y-3">
                {list.map((x) => (
                  <li key={x} className="border-t border-white/10 pt-3">
                    {x}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="flex items-center justify-center gap-3 lg:order-2 lg:w-28 lg:flex-col" aria-hidden>
            <span className="h-px flex-1 border-t border-dashed border-muted lg:h-auto lg:w-px lg:border-t-0 lg:border-l" />
            <Lock size={20} className="text-focus-ring" />
            <span className="h-px flex-1 border-t border-dashed border-muted lg:h-auto lg:w-px lg:border-t-0 lg:border-l" />
          </div>
        </div>
        <div className="mt-14 grid gap-x-12 gap-y-10 sm:grid-cols-2">
          {TRUST.map(([Icon, t, b]) => (
            <div key={t} className="flex gap-4">
              <Icon size={26} strokeWidth={1.75} className="mt-0.5 shrink-0 text-focus-ring" aria-hidden />
              <div>
                <h3 className="text-md font-semibold text-white!">{t}</h3>
                <p className="mt-1.5 leading-relaxed">{b}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
          <Heading title="Works with Tally, by file">
            You stay in control of what is imported and when.
          </Heading>
          <ul className="divide-y divide-hairline border-y border-hairline">
            {(
              [
                ['Tally Prime and ERP 9', 'Ledgers and vouchers as XML', true],
                ['Excel and CSV', 'The same rows, for any other use', true],
                ['Live connections', 'None yet. They will be listed here once they work.', false],
              ] as const
            ).map(([t, b, on]) => (
              <li key={t} className="flex items-center justify-between gap-4 py-5">
                <div>
                  <h3 className="text-md font-semibold">{t}</h3>
                  <p className="mt-0.5 text-sm text-muted">{b}</p>
                </div>
                <Badge tone={on ? 'success' : 'neutral'}>{on ? 'Available' : 'Not available'}</Badge>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section tone="surface">
        <div className="flex flex-col gap-8 rounded-lg border border-hairline bg-canvas p-8 md:flex-row md:items-center md:justify-between md:p-12">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Prices are not set yet</h2>
            <p className="mt-3 max-w-xl leading-relaxed text-muted">
              During early access a workspace includes both tools, and we take no payment details. Prices will
              be published before anyone is asked to pay.
            </p>
          </div>
          <Link href="/pricing" className={buttonClass('secondary')}>
            What early access includes
          </Link>
        </div>
        <div className="mt-20 grid gap-10 md:mt-28 lg:grid-cols-[1fr_2fr]">
          <div>
            <Heading title="Questions" />
            <div className="mt-4">
              <More href="/help">All help topics</More>
            </div>
          </div>
          <Faq items={FAQ.slice(0, 6)} />
        </div>
      </Section>
      <ClosingCta />
    </>
  );
}
