'use client';
import { BrokenPage } from '@accountskit/ui/problem';

export default function SiteError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="bg-surface py-8 md:py-16">
      <BrokenPage {...props} bare home={{ href: '/', label: 'Go to the home page' }} />
    </div>
  );
}
