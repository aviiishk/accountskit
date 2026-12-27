import { Check, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';

/** A page that starts something: the steps at a width that is comfortable to fill in, and beside them what it takes. */
export function StartPage({ need, get, children }: { need: string[]; get: string[]; children: ReactNode }) {
  return (
    <div className="grid items-start gap-x-8 gap-y-5 xl:grid-cols-[minmax(0,880px)_minmax(260px,340px)]">
      <div className="min-w-0 space-y-4">{children}</div>
      <aside
        aria-label="About this step"
        className="space-y-5 text-sm xl:sticky xl:top-[calc(var(--bar)+24px)] xl:border-l xl:border-hairline xl:pl-8"
      >
        <Facts title="What you need" list={need} />
        <Facts title="What you get" list={get} />
        <p className="flex gap-2.5 text-[13px] text-muted">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden />
          The files are read in your browser. What is saved belongs to this company, for members with access
          to it.
        </p>
      </aside>
    </div>
  );
}
const Facts = ({ title, list }: { title: string; list: string[] }) => (
  <section>
    <h2 className="text-[13px] font-semibold text-muted">{title}</h2>
    <ul className="mt-2 space-y-2">
      {list.map((t) => (
        <li key={t} className="flex gap-2.5">
          <Check size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden />
          {t}
        </li>
      ))}
    </ul>
  </section>
);
