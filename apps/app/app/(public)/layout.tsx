import type { ReactNode } from 'react';
import { Logo } from '@accountskit/ui';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="px-5 py-4 md:px-8">
        <Logo href="/sign-in" />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-[6vh] pb-16">
        <div className="ak-rise w-full max-w-md rounded-lg border border-hairline bg-canvas p-6 shadow-card md:p-8">
          {children}
        </div>
      </main>
    </div>
  );
}
