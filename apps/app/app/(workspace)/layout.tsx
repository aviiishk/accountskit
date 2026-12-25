import { ClientOnly } from '@accountskit/ui';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <ClientOnly>
      <AppShell>{children}</AppShell>
    </ClientOnly>
  );
}
