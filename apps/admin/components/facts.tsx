'use client';
import { ArrowLeft, Copy } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useToast } from '@accountskit/ui';

/** Names on the left, values on the right, one pair to a line. */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="text-sm">
      {items.map(([k, v]) => (
        <div
          key={k}
          className="grid grid-cols-[104px_minmax(0,1fr)] items-baseline gap-3 border-b border-hairline-soft py-2.5 first:pt-0 last:border-0 last:pb-0"
        >
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0 break-words text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
/** An ID that support asks for. Pressing it copies it. */
export function Id({ value, name }: { value: string; name: string }) {
  const toast = useToast();
  return (
    <button
      type="button"
      title={`Copy the ${name}`}
      onClick={() =>
        void navigator.clipboard.writeText(value).then(
          () => toast(`${name[0]!.toUpperCase()}${name.slice(1)} copied`),
          () => toast('The browser did not allow copying. Select the text instead.'),
        )
      }
      className="group inline-flex min-h-6 items-start gap-2 pt-0.5 rounded-[4px] text-left font-mono text-[13px] break-all text-ink hover:text-primary"
    >
      {value}
      <Copy
        size={14}
        className="mt-0.5 shrink-0 text-muted group-hover:text-primary"
        aria-label={`Copy the ${name}`}
      />
    </button>
  );
}
export const BackTo = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link
    href={href}
    className="mb-2 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"
  >
    <ArrowLeft size={16} aria-hidden /> {children}
  </Link>
);
