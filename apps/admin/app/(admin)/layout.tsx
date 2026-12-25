import type { ReactNode } from 'react';
import { ClientOnly } from '@accountskit/ui';
import { AdminShell } from '@/components/admin-shell';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <ClientOnly>
      <AdminShell>{children}</AdminShell>
    </ClientOnly>
  );
}
