'use client';
import { usePathname } from 'next/navigation';
import { ClientOnly, Logo, NotFoundPage, ShellWaiting } from '@accountskit/ui';
import { AppShell } from '@/components/app-shell';

/** The same first words as `PUBLIC` in `proxy.ts`: below these nobody has to be signed in, so there is no menu. */
const OUTSIDE = /^\/(sign-in|sign-up|forgot-password|auth|invite)\//;

export function MissingOutside() {
  return (
    <main className="min-h-dvh bg-surface">
      <header className="px-5 py-3 sm:px-8 sm:py-5">
        <Logo href="/sign-in" />
      </header>
      <NotFoundPage bare home={{ href: '/sign-in', label: 'Go to sign-in' }} />
    </main>
  );
}

export function Missing() {
  if (OUTSIDE.test(usePathname())) return <MissingOutside />;
  return (
    <ClientOnly fallback={<ShellWaiting />}>
      <AppShell>
        <NotFoundPage
          home={{ href: '/', label: 'Go to the overview' }}
          links={[
            ['/tools', 'All tools'],
            ['/documents', 'Documents'],
            ['/companies', 'Companies'],
            ['/help', 'Help'],
          ]}
        />
      </AppShell>
    </ClientOnly>
  );
}
