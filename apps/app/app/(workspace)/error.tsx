'use client';
import { BrokenPage } from '@accountskit/ui';

/** Around each page, inside the menu: when one page fails, the rest of the app still works. */
export default function PageError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <BrokenPage {...props} home={{ href: '/', label: 'Go to the overview' }} />;
}
