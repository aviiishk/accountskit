import { Suspense, type ReactNode } from 'react';

/** Each page draws its own `AuthLayout`: which one it needs depends on where the person is in it. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return <Suspense>{children}</Suspense>;
}
