import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { ToastProvider } from '@accountskit/ui';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'AccountsKit Admin', template: '%s · AccountsKit Admin' },
  robots: { index: false },
};
export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection(); // the page policy needs a fresh nonce for every request
  return (
    <html lang="en">
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
