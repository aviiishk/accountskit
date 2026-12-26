import type { Metadata } from 'next';
import { Heading, Intro, Points, Section, SignUp } from '@/components/site';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'AccountsKit is in early access. No price has been set.',
  alternates: { canonical: '/pricing' },
};
export default function Pricing() {
  return (
    <>
      <Intro title="Prices are not set yet">
        We would rather say so than show you a number that changes. Prices will be published here before
        anyone is asked to pay.
      </Intro>
      <Section>
        <div className="grid gap-12 lg:grid-cols-[1.2fr_1fr] lg:gap-20">
          <div className="rounded-lg border border-hairline p-8 shadow-card md:p-10">
            <h2 className="text-xl font-bold tracking-tight">Early access</h2>
            <p className="mt-2 text-muted">What a workspace has today</p>
            <div className="my-8">
              <Points
                items={[
                  'Statement to Tally',
                  'Invoice to Accounting',
                  'GST Reconciliation Assistant',
                  'Bank Reconciliation',
                  'TDS Assistant',
                  'Ledger Cleanup Assistant',
                  'Several companies in one workspace',
                  'Team members with six roles',
                  'Document storage',
                  'Activity log',
                ]}
              />
            </div>
            <SignUp />
          </div>
          <div className="space-y-8 self-center">
            <Heading title="What happens later" />
            <p className="leading-relaxed">
              We take no card or bank details now, so nothing can be charged automatically.
            </p>
            <p className="leading-relaxed">
              You can export your statement rules and invoices, and download your documents, at any time.
            </p>
          </div>
        </div>
      </Section>
    </>
  );
}
