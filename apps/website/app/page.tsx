import {
  Building2,
  FileCheck2,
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
import { Badge, buttonClass } from '@accountskit/ui';
import {
  ClosingCta,
  Faq,
  Heading,
  More,
  Section,
  Shot,
  SignUp,
  Steps,
  ToolRow,
  Wrap,
} from '@/components/site';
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

export default function Home() {
  return (
    <>
      <section className="overflow-hidden pt-16 md:pt-24">
        <Wrap className="text-center">
          <h1 className="mx-auto max-w-4xl text-hero font-bold tracking-[-0.03em]">
            Bank statements in. Tally vouchers out.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-md leading-relaxed text-muted md:text-lg md:leading-relaxed">
            Drop in a PDF, a scan or a spreadsheet. AccountsKit reads it in your browser, checks every balance
            and writes the files that Tally imports.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <SignUp />
            <Link href={`/tools/${tool.slug}`} className={buttonClass('secondary')}>
              See how it works
            </Link>
          </div>
          <p className="mt-4 text-sm text-muted">In early access. No payment details needed.</p>
        </Wrap>
        <Wrap className="mt-14 md:mt-20">
          <Shot
            src={review}
            priority
            alt="Statement to Tally showing a 34-row statement. Opening balance, withdrawals, deposits and closing balance are listed above the transactions, with the message: Balanced, 34 of 34 rows match."
            className="rounded-b-none border-b-0"
          />
        </Wrap>
      </section>

      <Section tone="surface">
        <div className="grid items-end gap-6 md:grid-cols-[2fr_1fr]">
          <Heading title="Your firm, on one screen">
            Clients, people, documents and tools sit in one workspace. Choose a company and everything follows
            it.
          </Heading>
          <div className="md:text-right">
            <More href="/features">All features</More>
          </div>
        </div>
        <Shot
          src={overview}
          alt="The AccountsKit overview for a workspace called Rao and Associates, with counts of tools, members and documents, the Statement to Tally tool and recent activity."
          className="mt-12"
        />
      </Section>

      <Section>
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
          <Heading title="Set it up once, for every tool">
            Accounts, roles and companies belong to the platform, not to a single tool. When a new tool
            arrives, your team and clients are already there.
          </Heading>
          <ol className="relative space-y-3">
            {LAYERS.map(([Icon, name, text], i) => (
              <li
                key={name}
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
      </Section>

      <Section tone="surface">
        <Heading title="Tools">
          There is one today, and it does its job properly. Others will be listed here when they are ready to
          use.
        </Heading>
        <div className="mt-10 space-y-4">
          {TOOLS.map((t) => (
            <ToolRow key={t.slug} tool={t} />
          ))}
        </div>
      </Section>

      <Section>
        <Heading title="It shows its working">
          A converter that is wrong once costs more time than it saves. This one proves each row against the
          bank’s own balance.
        </Heading>
        <dl className="mt-14 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {tool.facts.map(([t, b]) => (
            <div key={t}>
              <dt className="flex items-center gap-2 text-md font-semibold text-ink">
                <FileCheck2 size={20} className="text-primary" aria-hidden />
                {t}
              </dt>
              <dd className="mt-2 leading-relaxed text-muted">{b}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section tone="surface">
        <Heading title="Built for a team" />
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-lg border border-hairline bg-canvas p-7 md:p-8">
              <h3 className="text-lg font-semibold">{f.title}</h3>
              <p className="mt-2 leading-relaxed text-muted">{f.body}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section>
        <Heading title="From statement to books" />
        <div className="mt-12">
          <Steps steps={tool.steps} />
        </div>
      </Section>

      <Section tone="dark">
        <Heading dark title="Careful with other people’s money">
          Accounts are private. These are things the product does now, not promises.
        </Heading>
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
        <Heading title="Works with Tally, by file">
          AccountsKit writes Tally XML, CSV and Excel files. You stay in control of what is imported and when.
        </Heading>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {(
            [
              ['Tally Prime and ERP 9', 'Ledgers and vouchers as XML', true],
              ['Excel and CSV', 'The same rows, for any other use', true],
              ['Live connections', 'None yet. They will be listed here once they work.', false],
            ] as const
          ).map(([t, b, on]) => (
            <div key={t} className="rounded-md border border-hairline p-6">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-md font-semibold">{t}</h3>
                <Badge tone={on ? 'success' : 'neutral'}>{on ? 'Available' : 'Not available'}</Badge>
              </div>
              <p className="mt-2 text-sm text-muted">{b}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section tone="surface">
        <div className="flex flex-col gap-8 rounded-lg border border-hairline bg-canvas p-8 md:flex-row md:items-center md:justify-between md:p-12">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Prices are not set yet</h2>
            <p className="mt-3 max-w-xl leading-relaxed text-muted">
              During early access a workspace includes Statement to Tally, and we take no payment details.
              Prices will be published before anyone is asked to pay.
            </p>
          </div>
          <Link href="/pricing" className={buttonClass('secondary')}>
            What early access includes
          </Link>
        </div>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_2fr]">
          <div>
            <Heading title="Questions" />
            <div className="mt-4">
              <More href="/help">All help topics</More>
            </div>
          </div>
          <Faq items={FAQ.slice(0, 5)} />
        </div>
      </Section>
      <ClosingCta />
    </>
  );
}
