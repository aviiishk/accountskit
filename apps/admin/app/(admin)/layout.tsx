import type { ReactNode } from 'react';
import { ClientOnly, ShellWaiting } from '@accountskit/ui';
import { AdminShell } from '@/components/admin-shell';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <ClientOnly fallback={<ShellWaiting tone="staff" />}>
      <AdminShell>{children}</AdminShell>
    </ClientOnly>
  );
}
