import type { Metadata } from 'next';
import { ClosingCta, Intro, Section, ToolRow } from '@/components/site';
import { TOOLS } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Tools',
  description: 'The accounting tools in AccountsKit.',
  alternates: { canonical: '/tools' },
};
export default function Tools() {
  return (
    <>
      <Intro title="Tools">
        Each tool opens from your workspace, for the company you have chosen. Only tools that work today are
        listed.
      </Intro>
      <Section>
        <h2 className="sr-only">Available tools</h2>
        <div className="space-y-4">
          {TOOLS.map((t) => (
            <ToolRow key={t.slug} tool={t} />
          ))}
        </div>
      </Section>
      <ClosingCta />
    </>
  );
}
