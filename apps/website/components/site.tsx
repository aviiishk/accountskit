import { ArrowRight, Check } from 'lucide-react';
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonClass, cx, ToolIcon } from '@accountskit/ui';
import { APP, FAQ, type ToolPage } from '@/lib/content';

export function Wrap({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('mx-auto w-full max-w-6xl px-5 md:px-8', className)}>{children}</div>;
}
export function Section({
  id,
  tone,
  className,
  children,
}: {
  id?: string;
  tone?: 'surface' | 'dark';
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={cx(
        'py-20 md:py-28',
        tone === 'surface' && 'bg-surface',
        tone === 'dark' && 'bg-surface-dark text-muted-soft',
        className,
      )}
    >
      <Wrap>{children}</Wrap>
    </section>
  );
}
export function Heading({ title, children, dark }: { title: string; children?: ReactNode; dark?: boolean }) {
  return (
    <div className="max-w-2xl">
      <h2 className={cx('text-section font-bold tracking-tight', dark && 'text-white!')}>{title}</h2>
      {children && (
        <p className={cx('mt-5 text-md leading-relaxed', dark ? 'text-muted-soft' : 'text-muted')}>
          {children}
        </p>
      )}
    </div>
  );
}
export const SignUp = ({ children = 'Create a workspace' }: { children?: ReactNode }) => (
  <a href={`${APP}/sign-up`} className={buttonClass('primary')}>
    {children}
  </a>
);
export const More = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link
    href={href}
    className="group inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary hover:underline"
  >
    {children}
    <ArrowRight
      size={17}
      className="transition-transform duration-200 group-hover:translate-x-0.5"
      aria-hidden
    />
  </Link>
);

export function Shot({
  src,
  alt,
  priority,
  sizes = '(min-width: 1152px) 1088px, (min-width: 640px) 95vw, 200vw',
  className,
}: {
  src: StaticImageData;
  alt: string;
  priority?: boolean;
  sizes?: string;
  className?: string;
}) {
  return (
    <div
      className={cx('overflow-hidden rounded-md border border-hairline bg-canvas shadow-modal', className)}
    >
      {/* On a phone the menu at the left is cut off and the rest is twice as large, or it could not be read. */}
      <Image
        src={src}
        alt={alt}
        priority={priority}
        sizes={sizes}
        className="block h-auto w-full max-sm:w-[220%] max-sm:max-w-none max-sm:-translate-x-[18%]"
      />
    </div>
  );
}
export function Points({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((p) => (
        <li key={p} className="flex gap-2.5">
          <Check size={19} className="mt-0.5 shrink-0 text-primary" aria-hidden />
          {p}
        </li>
      ))}
    </ul>
  );
}
export function ToolRow({ tool }: { tool: ToolPage }) {
  return (
    <Link
      href={`/tools/${tool.slug}`}
      className="group flex flex-col gap-5 rounded-lg border border-hairline bg-canvas p-6 transition-colors duration-150 hover:border-primary md:flex-row md:items-center md:p-8"
    >
      <span className="grid size-14 shrink-0 place-items-center rounded-md bg-primary-light text-primary">
        <ToolIcon name={tool.icon} size={28} />
      </span>
      <span className="flex-1">
        <span className="block text-lg font-semibold text-ink">{tool.name}</span>
        <span className="mt-1.5 block max-w-2xl text-muted">{tool.summary}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
        See how it works
        <ArrowRight
          size={17}
          className="transition-transform duration-200 group-hover:translate-x-1"
          aria-hidden
        />
      </span>
    </Link>
  );
}
export function Steps({ steps }: { steps: [string, string][] }) {
  return (
    <ol className="grid gap-10 md:grid-cols-3 md:gap-8">
      {steps.map(([t, b], i) => (
        <li key={t} className="border-t-2 border-primary pt-5">
          <h3 className="text-lg font-semibold">
            <span className="tnum mr-2 text-primary">{i + 1}</span>
            {t}
          </h3>
          <p className="mt-2 text-muted">{b}</p>
        </li>
      ))}
    </ol>
  );
}
export function Faq({ items = FAQ }: { items?: [string, string][] }) {
  return (
    <div className="divide-y divide-hairline border-y border-hairline">
      {items.map(([q, a]) => (
        <details key={q} className="group">
          <summary className="flex min-h-14 list-none items-center justify-between gap-4 py-4 text-md font-semibold text-ink [&::-webkit-details-marker]:hidden">
            {q}
            <span
              aria-hidden
              className="text-2xl leading-none font-normal text-muted transition-transform duration-200 group-open:rotate-45"
            >
              +
            </span>
          </summary>
          <p className="ak-rise max-w-3xl pb-6 leading-relaxed">{a}</p>
        </details>
      ))}
    </div>
  );
}
export function ClosingCta() {
  return (
    <section className="bg-primary py-20 text-center text-white md:py-24">
      <Wrap>
        <h2 className="mx-auto max-w-3xl text-section font-bold tracking-tight text-white!">
          Try it with last month’s statement
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-md text-balance">
          You need an email address and a statement. The file stays on your computer.
        </p>
        <a href={`${APP}/sign-up`} className={buttonClass('secondary', 'md', 'mt-8 border-white')}>
          Create a workspace
        </a>
      </Wrap>
    </section>
  );
}
/** The top of every page except the home page. */
export function Intro({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border-b border-hairline bg-surface pt-16 pb-14 md:pt-24 md:pb-20">
      <Wrap>
        <h1 className="max-w-3xl text-section font-bold tracking-tight">{title}</h1>
        {children && <div className="mt-5 max-w-2xl text-md leading-relaxed text-muted">{children}</div>}
      </Wrap>
    </div>
  );
}
export function Legal({ title, sections }: { title: string; sections: [string, string][] }) {
  return (
    <>
      <Intro title={title}>
        <p className="rounded-sm bg-warning-pale px-4 py-3 text-sm font-semibold text-warning-deep">
          Draft, waiting for review by the owner and a lawyer. It is not in force and is not legal advice.
        </p>
      </Intro>
      <Wrap className="py-14">
        <div className="max-w-3xl space-y-9">
          {sections.map(([h, b]) => (
            <section key={h}>
              <h2 className="text-lg font-semibold">{h}</h2>
              <p className="mt-2 leading-relaxed">{b}</p>
            </section>
          ))}
        </div>
      </Wrap>
    </>
  );
}
