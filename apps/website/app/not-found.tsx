import type { Metadata } from 'next';
import { ButtonLink } from '@accountskit/ui';
import { Wrap } from '@/components/site';

export const metadata: Metadata = { title: 'Page not found' };
export default function NotFound() {
  return (
    <Wrap className="py-32 text-center">
      <h1 className="text-section font-bold tracking-tight">This page does not exist</h1>
      <p className="mt-4 text-muted">The address may be mistyped, or the page may have moved.</p>
      <div className="mt-8">
        <ButtonLink href="/">Go to the home page</ButtonLink>
      </div>
    </Wrap>
  );
}
