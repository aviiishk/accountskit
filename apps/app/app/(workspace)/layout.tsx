import { ClientOnly, ShellWaiting } from '@accountskit/ui';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <ClientOnly fallback={<ShellWaiting />}>
      <AppShell>{children}</AppShell>
    </ClientOnly>
  );
}
