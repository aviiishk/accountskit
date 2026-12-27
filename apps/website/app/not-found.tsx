import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass } from '@accountskit/ui';
import { More, Wrap } from '@/components/site';

export const metadata: Metadata = { title: 'Page not found' };
const PLACES = [
  ['/features', 'What the workspace does'],
  ['/security', 'How files are handled'],
  ['/help', 'Help and questions'],
  ['/contact', 'Contact us'],
] as const;
export default function NotFound() {
  return (
    <div className="ak-paper">
      <Wrap className="grid min-h-[60vh] content-center gap-12 py-20 lg:grid-cols-[1.3fr_1fr] lg:items-center lg:gap-20">
        <div>
          <h1 className="text-section font-bold tracking-[-0.025em]">This page does not balance</h1>
          <p className="mt-5 max-w-xl text-md leading-relaxed">
            You asked for an address that we have no entry for. It may be mistyped, or the page has moved.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link href="/" className={buttonClass('primary')}>
              Go to the home page
            </Link>
            <More href="/tools">See all tools</More>
          </div>
          <nav aria-label="Other places to go" className="mt-10 border-t border-[#d3e3fb] pt-3">
            <ul className="grid gap-x-10 sm:grid-cols-2">
              {PLACES.map(([href, label]) => (
                <li key={href} className="border-b border-[#d3e3fb]">
                  <Link
                    href={href}
                    className="flex min-h-11 items-center text-base font-medium text-ink hover:text-primary-pressed hover:underline"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div
          aria-hidden
          className="tnum rounded-md border border-hairline bg-canvas p-6 text-md shadow-modal md:p-8"
        >
          <p className="flex justify-between border-b border-hairline-soft py-2.5">
            Pages asked for <span>1</span>
          </p>
          <p className="flex justify-between border-b border-hairline-soft py-2.5">
            Pages found <span>0</span>
          </p>
          <p className="flex items-center justify-between pt-3 font-bold text-ink">
            Difference <span className="ak-total py-1">1</span>
          </p>
          <p className="mt-4 text-sm text-muted">Error 404: page not found</p>
        </div>
      </Wrap>
    </div>
  );
}
