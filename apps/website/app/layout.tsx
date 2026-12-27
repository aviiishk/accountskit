import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { Header } from '@/components/header';
import { Wrap } from '@/components/site';
import { APP, MOMENTS, SITE, TOOLS } from '@/lib/content';
import './globals.css';

const anek = localFont({
  src: '../../../packages/design-tokens/fonts/anek-latin.woff2',
  variable: '--font-anek',
  weight: '100 800',
  display: 'swap',
});

const description =
  'Ten accounting tools for books in India. They turn statements and bills into Tally entries, and show what does not agree: with the bank, a party, GSTR-2B or a trial balance.';
export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'AccountsKit: we do the typing, you do the accounting', template: '%s | AccountsKit' },
  description,
  openGraph: { type: 'website', siteName: 'AccountsKit', locale: 'en_IN', description },
  twitter: { card: 'summary_large_image' },
};
export const viewport: Viewport = { themeColor: '#ffffff' };

const FOOTER: [string, [string, string][]][] = [
  [
    'AccountsKit',
    [
      ['/features', 'The workspace'],
      ['/security', 'Security'],
      ['/pricing', 'Pricing'],
      ['/about', 'About'],
    ],
  ],
  [
    'Help and legal',
    [
      ['/help', 'Help'],
      ['/contact', 'Contact'],
      ['/privacy', 'Privacy (draft)'],
      ['/terms', 'Terms (draft)'],
    ],
  ],
];
const link = 'inline-flex min-h-11 items-center text-sm hover:text-white hover:underline md:min-h-9';
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={anek.variable}>
      <body>
        <a
          href="#main"
          className="sr-only z-50 rounded-sm bg-canvas px-4 py-3 text-sm font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:text-ink"
        >
          Skip to content
        </a>
        <Header
          app={APP}
          groups={MOMENTS.map(([key, title]) => ({
            title,
            tools: TOOLS.filter((t) => t.moment === key).map(({ slug, no, name, line }) => ({
              slug,
              no,
              name,
              line,
            })),
          }))}
        />
        <main id="main">{children}</main>
        <footer className="bg-surface-dark pt-14 pb-8 text-muted-soft">
          <Wrap>
            <p className="max-w-3xl text-xl font-bold text-white">
              Accounting tools that show their working.
            </p>
            <nav
              aria-label="Footer"
              className="mt-10 grid grid-cols-2 gap-x-8 gap-y-8 border-t border-white/20 pt-8 lg:grid-cols-6"
            >
              {MOMENTS.map(([key, title]) => (
                <Column
                  key={key}
                  title={title}
                  links={TOOLS.filter((t) => t.moment === key).map((t) => [`/tools/${t.slug}`, t.name])}
                />
              ))}
              {FOOTER.map(([title, links]) => (
                <Column key={title} title={title} links={links} />
              ))}
            </nav>
            <div className="mt-10 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-white/20 pt-6">
              <p className="max-w-3xl text-caption">
                © {new Date().getFullYear()} AccountsKit. Tally, TallyPrime and bank names belong to their
                owners. AccountsKit is not affiliated with them.
              </p>
              <p className="flex gap-6">
                <a href={`${APP}/sign-in`} className={link}>
                  Sign in
                </a>
                <a href={`${APP}/sign-up`} className={link}>
                  Create a workspace
                </a>
              </p>
            </div>
          </Wrap>
        </footer>
      </body>
    </html>
  );
}
function Column({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <h2 className="text-sm font-semibold text-white!">{title}</h2>
      <ul className="mt-2">
        {links.map(([href, label]) => (
          <li key={href}>
            <Link href={href} className={link}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
