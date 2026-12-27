'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { cx } from '@accountskit/ui';

export type Stage = {
  title: string;
  tools: { slug: string; no: string; name: string; line: string; demo: ReactNode }[];
};
/**
 * The tools by the moment they are needed. On a wide screen, the one that is pointed at or focused shows its
 * demonstration at the right. Each name is a plain link, so it works the same without a mouse and on a phone.
 */
export function ToolStage({ groups }: { groups: Stage[] }) {
  const all = groups.flatMap((g) => g.tools);
  const [on, setOn] = useState(all.find((t) => t.slug === 'party-reconciliation')?.slug ?? all[0]!.slug);
  return (
    <div className="grid gap-10 lg:grid-cols-[23rem_minmax(0,1fr)] lg:gap-14 xl:grid-cols-[26rem_minmax(0,1fr)]">
      <div className="grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-1">
        {groups.map((g) => (
          <section key={g.title}>
            <h3 className="border-b border-ink pb-2 text-md font-bold">{g.title}</h3>
            <ul>
              {g.tools.map((t) => (
                <li key={t.slug}>
                  <Link
                    href={`/tools/${t.slug}`}
                    onPointerEnter={() => setOn(t.slug)}
                    onFocus={() => setOn(t.slug)}
                    className={cx(
                      'grid min-h-12 grid-cols-[2rem_minmax(0,1fr)] items-baseline border-b border-hairline py-3 transition-colors duration-150 lg:py-2.5',
                      on === t.slug && 'lg:bg-primary lg:text-white',
                    )}
                  >
                    <span
                      className={cx(
                        'tnum text-sm font-semibold lg:pl-2',
                        on === t.slug ? 'text-primary lg:text-white' : 'text-primary',
                      )}
                    >
                      {t.no}
                    </span>
                    <span className="lg:pl-2">
                      <b
                        className={cx('font-semibold', on === t.slug ? 'text-ink lg:text-white' : 'text-ink')}
                      >
                        {t.name}
                      </b>
                      <span className="block text-sm lg:hidden">{t.line}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="hidden self-start lg:sticky lg:top-24 lg:block">
        {all.map((t) => (
          <div key={t.slug} hidden={t.slug !== on} className="ak-fade">
            <p className="mb-4 max-w-2xl text-lg font-semibold text-ink">{t.line}</p>
            {t.demo}
          </div>
        ))}
      </div>
    </div>
  );
}
