import { ArrowRight } from 'lucide-react';
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonClass, cx } from '@accountskit/ui';
import { APP, FAQ, MOMENTS, TOOLS, type ToolPage } from '@/lib/content';

export function Wrap({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('mx-auto w-full max-w-[1360px] px-5 md:px-10', className)}>{children}</div>;
}
export function Section({
  id,
  tone,
  className,
  children,
}: {
  id?: string;
  tone?: 'surface' | 'dark' | 'paper';
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={cx(
        'py-16 md:py-24 xl:py-28',
        tone === 'surface' && 'bg-surface',
        tone === 'dark' && 'bg-surface-dark text-muted-soft',
        tone === 'paper' && 'ak-paper',
        className,
      )}
    >
      <Wrap>{children}</Wrap>
    </section>
  );
}
export function Heading({
  title,
  children,
  dark,
  className,
}: {
  title: string;
  children?: ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <div className={cx('max-w-3xl', className)}>
      <h2 className={cx('text-section font-bold tracking-[-0.025em]', dark && 'text-white!')}>{title}</h2>
      {children && (
        <p className={cx('mt-5 max-w-xl text-md leading-relaxed', dark ? 'text-muted-soft' : 'text-body')}>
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
  sizes = '(min-width: 1360px) 1280px, (min-width: 640px) 95vw, 200vw',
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
/** A list as it stands in an account book: one line for each entry. */
export function Points({ items, dark }: { items: readonly string[]; dark?: boolean }) {
  return (
    <ul className={cx('border-t', dark ? 'border-white/15' : 'border-hairline')}>
      {items.map((p) => (
        <li key={p} className={cx('border-b py-3', dark ? 'border-white/15' : 'border-hairline')}>
          {p}
        </li>
      ))}
    </ul>
  );
}
/** The tools in the order of the work, each with its number and what it does. */
export function ToolIndex({ now }: { now?: string }) {
  return (
    <div className="grid gap-x-12 gap-y-12 md:grid-cols-2">
      {MOMENTS.map(([key, title, text]) => (
        <section key={key}>
          <h3 className="text-lg font-bold">{title}</h3>
          <p className="mt-1">{text}</p>
          <ul className="mt-4 border-t border-ink">
            {TOOLS.filter((t) => t.moment === key && t.slug !== now).map((t) => (
              <li key={t.slug}>
                <ToolLine tool={t} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
export function ToolLine({ tool: t }: { tool: ToolPage }) {
  return (
    <Link
      href={`/tools/${t.slug}`}
      className="group grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-baseline gap-x-2 border-b border-hairline py-4 transition-colors duration-150 hover:bg-primary-light"
    >
      <span className="tnum text-sm font-semibold text-primary">{t.no}</span>
      <span>
        <b className="block text-md font-semibold text-ink group-hover:text-primary-pressed">{t.name}</b>
        <span className="mt-0.5 block text-sm">{t.line}</span>
      </span>
      <ArrowRight
        size={18}
        className="mr-2 self-center text-primary transition-transform duration-200 group-hover:translate-x-1"
        aria-hidden
      />
    </Link>
  );
}
export function Faq({ items = FAQ }: { items?: [string, string][] }) {
  return (
    <div className="divide-y divide-hairline border-y border-hairline">
      {items.map(([q, a]) => (
        <details key={q} className="group">
          <summary className="flex min-h-14 list-none items-center justify-between gap-4 py-4 text-md font-semibold text-ink hover:text-primary [&::-webkit-details-marker]:hidden">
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
export function ClosingCta({
  title = 'Bring last month’s statement.',
  children = 'It is the quickest way to see whether this suits you. You need an email address and the file, and the file stays on your computer.',
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <section className="bg-primary text-white">
      <Wrap className="grid items-end gap-8 py-16 md:py-24 lg:grid-cols-[1.5fr_1fr] lg:gap-16">
        <h2 className="text-section font-bold tracking-[-0.025em] text-white!">{title}</h2>
        <div>
          <p className="max-w-md text-md leading-relaxed">{children}</p>
          <a
            href={`${APP}/sign-up`}
            className={buttonClass('secondary', 'md', 'mt-6 border-white! max-sm:w-full')}
          >
            Create a workspace
          </a>
        </div>
      </Wrap>
    </section>
  );
}
/** The top of the pages about the product. What stands at the right is different on each. */
export function Intro({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="ak-paper border-b border-hairline py-14 md:py-20">
      <Wrap className={cx(!!aside && 'grid items-end gap-10 lg:grid-cols-[1.35fr_1fr] lg:gap-20')}>
        <div>
          <h1 className="max-w-4xl text-section font-bold tracking-[-0.025em]">{title}</h1>
          {children && <div className="mt-5 max-w-2xl text-md leading-relaxed text-body">{children}</div>}
        </div>
        {aside && <div className="min-w-0">{aside}</div>}
      </Wrap>
    </div>
  );
}
const anchor = (h: string) => h.toLowerCase().replace(/[^a-z]+/g, '-');
export function Legal({
  title,
  lead,
  sections,
}: {
  title: string;
  lead: string;
  sections: [string, string][];
}) {
  return (
    <>
      <Intro title={title}>
        <p>{lead}</p>
        <p className="mt-6 max-w-xl rounded-sm bg-warning-pale px-4 py-3 text-sm font-semibold text-warning-deep">
          Draft, waiting for review by the owner and a lawyer. It is not in force and is not legal advice.
        </p>
      </Intro>
      <Wrap className="grid gap-10 py-14 md:py-20 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-20">
        <nav aria-label="On this page" className="self-start lg:sticky lg:top-24">
          <h2 className="text-sm font-bold">On this page</h2>
          <ol className="mt-2 border-t border-hairline">
            {sections.map(([h]) => (
              <li key={h} className="border-b border-hairline">
                <a
                  href={`#${anchor(h)}`}
                  className="flex min-h-11 items-center text-sm hover:text-primary hover:underline"
                >
                  {h}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="max-w-3xl space-y-10">
          {sections.map(([h, b]) => (
            <section key={h} id={anchor(h)} className="scroll-mt-24">
              <h2 className="text-lg font-bold">{h}</h2>
              {b.split('\n').map((p) => (
                <p key={p} className="mt-3 text-md leading-relaxed">
                  {p}
                </p>
              ))}
            </section>
          ))}
        </div>
      </Wrap>
    </>
  );
}
