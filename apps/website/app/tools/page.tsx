import type { Metadata } from 'next';
import Link from 'next/link';
import { ClosingCta, Intro, Section, ToolIndex, Wrap } from '@/components/site';
import { TOOLS } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Tools',
  description: 'Ten accounting tools: what each one reads, what it finds and what you get.',
  alternates: { canonical: '/tools' },
};
export default function Tools() {
  return (
    <>
      <Intro title="Ten tools, one for each thing that goes wrong">
        Start with the job in front of you. Every tool opens from the same workspace, for the client you have
        chosen, and all of them work today.
      </Intro>
      <Section>
        <h2 className="sr-only">By moment</h2>
        <ToolIndex />
      </Section>
      <Section tone="surface" className="pb-0!">
        <h2 className="text-section font-bold tracking-[-0.025em]">What goes in, what comes out</h2>
        <p className="mt-5 max-w-xl text-md leading-relaxed">
          Files in the left column, files in the right. In between, you decide.
        </p>
      </Section>
      <div className="bg-surface pt-8 pb-16 md:pt-10 md:pb-24">
        <Wrap>
          <table className="w-full text-left">
            <thead className="border-b border-ink max-md:sr-only">
              <tr className="text-sm">
                <th className="py-3 pr-6 font-bold text-ink">Tool</th>
                <th className="py-3 pr-6 font-bold text-ink">You bring</th>
                <th className="py-3 font-bold text-ink">You get</th>
              </tr>
            </thead>
            <tbody>
              {TOOLS.map((t) => (
                <tr key={t.slug} className="border-b border-hairline align-top max-md:block max-md:py-5">
                  <th className="py-5 pr-6 font-semibold max-md:block max-md:py-0 md:w-[26%]">
                    <Link
                      href={`/tools/${t.slug}`}
                      className="inline-flex min-h-6 items-baseline gap-3 max-md:py-1.5 text-md text-ink hover:text-primary hover:underline"
                    >
                      <span className="tnum text-sm text-primary">{t.no}</span> {t.name}
                    </Link>
                  </th>
                  <td className="py-5 pr-6 max-md:block max-md:py-0 max-md:pt-2">
                    <span className="text-sm text-body md:hidden">You bring: </span>
                    {t.reads.join('; ')}
                  </td>
                  <td className="py-5 max-md:block max-md:py-0 max-md:pt-2">
                    <span className="text-sm text-body md:hidden">You get: </span>
                    {t.gives.join('; ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Wrap>
      </div>
      <ClosingCta />
    </>
  );
}
