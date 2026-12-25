'use client';
import type { ReactNode } from 'react';
import { Loading } from './basics.tsx';
import { useReady } from './button.tsx';

/** Everything inside depends on the signed-in person, so the server sends only a placeholder. */
export function ClientOnly({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  return useReady() ? (
    children
  ) : fallback ? (
    fallback
  ) : (
    <div className="mx-auto max-w-3xl px-4 pt-24">
      <Loading rows={4} />
    </div>
  );
}
