'use client';
import { BrokenPage, Logo } from '@accountskit/ui';

/** Around the menu itself and the sign-in pages. */
export default function AppError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="min-h-dvh bg-surface">
      <header className="px-5 py-3 sm:px-8 sm:py-5">
        <Logo href="/" suffix="Admin" />
      </header>
      <BrokenPage {...props} bare home={{ href: '/', label: 'Go to the overview' }} />
    </main>
  );
}
