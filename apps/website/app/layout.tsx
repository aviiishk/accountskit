import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@accountskit/ui';
import { Header } from '@/components/header';
import { Wrap } from '@/components/site';
import { SiteMotion } from '@/components/site-motion';
import { APP, SITE, TOOLS } from '@/lib/content';
import './globals.css';

const description =
  'A workspace of accounting tools. The first one turns bank statements into Tally vouchers, in your browser, with every balance checked.';
export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'AccountsKit: bank statements into Tally vouchers', template: '%s | AccountsKit' },
  description,
  openGraph: { type: 'website', siteName: 'AccountsKit', locale: 'en_IN', description },
  twitter: { card: 'summary_large_image' },
};
export const viewport: Viewport = { themeColor: '#ffffff' };

const FOOTER: [string, [string, string][]][] = [
  [
    'Product',
    [
      ...TOOLS.map((t): [string, string] => [`/tools/${t.slug}`, t.name]),
      ['/tools', 'All tools'],
      ['/features', 'Features'],
      ['/pricing', 'Pricing'],
    ],
  ],
  [
    'Company',
    [
      ['/about', 'About'],
      ['/contact', 'Contact'],
      ['/help', 'Help'],
    ],
  ],
  [
    'Legal',
    [
      ['/privacy', 'Privacy (draft)'],
      ['/terms', 'Terms (draft)'],
    ],
  ],
  [
    'Account',
    [
      [`${APP}/sign-in`, 'Sign in'],
      [`${APP}/sign-up`, 'Create a workspace'],
    ],
  ],
];
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a
          href="#main"
          className="sr-only z-50 rounded-sm bg-canvas px-4 py-3 text-sm font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <SiteMotion />
        <Header app={APP} />
        <main id="main">{children}</main>
        <footer className="border-t border-hairline bg-surface pt-14 pb-10">
          <Wrap>
            <div className="grid gap-10 md:grid-cols-[1.4fr_2fr]">
              <div>
                <Logo />
                <p className="mt-3 max-w-xs text-sm text-muted">Accounting tools that show their working.</p>
              </div>
              <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-4">
                {FOOTER.map(([title, links]) => (
                  <div key={title}>
                    <h2 className="text-sm font-semibold">{title}</h2>
                    <ul className="mt-2">
                      {links.map(([href, label]) => (
                        <li key={href}>
                          {href.startsWith('/') ? (
                            <Link
                              href={href}
                              className="inline-flex min-h-11 items-center text-sm hover:text-primary hover:underline"
                            >
                              {label}
                            </Link>
                          ) : (
                            <a
                              href={href}
                              className="inline-flex min-h-11 items-center text-sm hover:text-primary hover:underline"
                            >
                              {label}
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </nav>
            </div>
            <p className="mt-12 border-t border-hairline pt-6 text-caption text-muted">
              © {new Date().getFullYear()} AccountsKit. Tally, TallyPrime and bank names belong to their
              owners. AccountsKit is not affiliated with them.
            </p>
          </Wrap>
        </footer>
      </body>
    </html>
  );
}
