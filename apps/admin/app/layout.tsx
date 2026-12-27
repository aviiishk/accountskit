import type { Metadata } from 'next';
import { connection } from 'next/server';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { ToastProvider } from '@accountskit/ui';
import './globals.css';

const anek = localFont({
  src: '../../../packages/design-tokens/fonts/anek-latin.woff2',
  variable: '--font-anek',
  weight: '100 800',
  display: 'swap',
});
export const metadata: Metadata = {
  title: { default: 'AccountsKit Admin', template: '%s · AccountsKit Admin' },
  robots: { index: false },
};
export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection(); // the page policy needs a fresh nonce for every request
  return (
    <html lang="en" className={anek.variable}>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
