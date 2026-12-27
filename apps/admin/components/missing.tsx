'use client';
import { usePathname } from 'next/navigation';
import { ClientOnly, Logo, NotFoundPage, ShellWaiting } from '@accountskit/ui';
import { AdminShell } from '@/components/admin-shell';

/** The same first words as `PUBLIC` in `proxy.ts`: below these nobody has to be signed in, so there is no menu. */
const OUTSIDE = /^\/(sign-in)\//;

export function MissingOutside() {
  return (
    <main className="min-h-dvh bg-surface">
      <header className="px-5 py-3 sm:px-8 sm:py-5">
        <Logo href="/sign-in" suffix="Admin" />
      </header>
      <NotFoundPage bare home={{ href: '/sign-in', label: 'Go to sign-in' }} />
    </main>
  );
}

/** The menu around it lists what this role can open, so there are no other links here. */
export function Missing() {
  if (OUTSIDE.test(usePathname())) return <MissingOutside />;
  return (
    <ClientOnly fallback={<ShellWaiting tone="staff" />}>
      <AdminShell>
        <NotFoundPage home={{ href: '/', label: 'Go to the overview' }} />
      </AdminShell>
    </ClientOnly>
  );
}
