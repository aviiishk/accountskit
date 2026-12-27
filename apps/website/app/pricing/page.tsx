import type { Metadata } from 'next';
import { Faq, Heading, Intro, Points, Section, SignUp } from '@/components/site';
import { MOMENTS, TOOLS } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'AccountsKit is in early access. All ten tools are included, and no price has been set.',
  alternates: { canonical: '/pricing' },
};
const QUESTIONS: [string, string][] = [
  [
    'Will I be charged when early access ends?',
    'No. We have no card or bank details of yours, so nothing can be charged. When there are prices, you decide whether to stay.',
  ],
  [
    'What happens to my work if I leave?',
    'Export it first: vouchers, reconciliations and lists as files, your statement rules from inside the tool, and your documents one by one.',
  ],
  [
    'How many clients and colleagues can I add?',
    'Your workspace shows its limits under Plan and usage. They are there to keep early access stable, and are not for sale.',
  ],
];
export default function Pricing() {
  return (
    <>
      <Intro
        title="There is no price yet"
        aside={
          <div className="rounded-md border border-hairline bg-canvas p-6 shadow-modal md:p-8">
            <p className="font-semibold text-ink">Early access</p>
            <p className="tnum mt-3 flex items-baseline justify-between gap-4 border-b border-hairline pb-3">
              <span>A workspace with all ten tools</span> <span>0.00</span>
            </p>
            <p className="tnum flex items-baseline justify-between gap-4 py-3 text-xl font-bold text-ink">
              To pay today <span className="ak-total py-1">0.00</span>
            </p>
            <p className="mt-2 mb-5 text-sm">No card, no bank details, nothing that runs out into a bill.</p>
            <SignUp />
          </div>
        }
      >
        We would rather say so than show you a number that changes. It will stand here before anyone is asked
        to pay it.
      </Intro>
      <Section>
        <Heading title="What a workspace has today" />
        <div className="mt-10 grid gap-x-12 gap-y-10 md:mt-14 md:grid-cols-2 lg:grid-cols-[1fr_1fr_1.2fr]">
          <div className="space-y-10">
            {MOMENTS.slice(0, 2).map(([key, title]) => (
              <Group
                key={key}
                title={title}
                items={TOOLS.filter((t) => t.moment === key).map((t) => t.name)}
              />
            ))}
          </div>
          <div className="space-y-10">
            {MOMENTS.slice(2).map(([key, title]) => (
              <Group
                key={key}
                title={title}
                items={TOOLS.filter((t) => t.moment === key).map((t) => t.name)}
              />
            ))}
          </div>
          <Group
            title="Around the tools"
            items={[
              'Several companies in one workspace',
              'Colleagues, with six roles',
              'Private storage for documents',
              'An activity log',
              'Two-step verification',
              'Work saved, so that a colleague can go on',
            ]}
          />
        </div>
      </Section>
      <Section tone="surface">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-20">
          <Heading title="What happens later" />
          <Faq items={QUESTIONS} />
        </div>
      </Section>
    </>
  );
}
const Group = ({ title, items }: { title: string; items: string[] }) => (
  <section>
    <h3 className="mb-3 text-md font-bold">{title}</h3>
    <Points items={items} />
  </section>
);
