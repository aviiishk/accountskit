import { Check, FileSpreadsheet, FileText, Minus } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx, Initials } from '@accountskit/ui';

/** Small pictures of the product, drawn with its own parts. The names in them are made up. */
const Frame = ({ children }: { children: ReactNode }) => (
  <div
    aria-hidden
    className="overflow-hidden rounded-md border border-hairline bg-canvas text-sm shadow-card"
  >
    {children}
  </div>
);
const Row = ({ children, on }: { children: ReactNode; on?: boolean }) => (
  <div
    className={cx(
      'flex items-center gap-3 border-b border-hairline-soft px-4 py-3 last:border-0',
      on && 'bg-primary-light',
    )}
  >
    {children}
  </div>
);

export function Clients() {
  return (
    <Frame>
      {[
        ['Sharma Traders', 'INR, year from April'],
        ['Mehta Exports', 'INR, year from April'],
        ['Lotus Pharmacy', 'INR, year from January'],
      ].map(([name, text], i) => (
        <Row key={name} on={i === 1}>
          <Initials name={name!} />
          <span className="min-w-0 flex-1">
            <b className="block truncate font-semibold text-ink">{name}</b>
            <span className="text-caption text-body">{text}</span>
          </span>
          {i === 1 && <Check size={18} strokeWidth={2.5} className="text-primary" />}
        </Row>
      ))}
    </Frame>
  );
}
export function Roles() {
  const rows: [string, boolean, boolean, boolean][] = [
    ['Admin', true, true, true],
    ['Accountant', true, true, false],
    ['Auditor', true, false, false],
  ];
  return (
    <Frame>
      <div className="grid grid-cols-[minmax(0,1fr)_repeat(3,2.4rem)] lg:grid-cols-[minmax(0,1fr)_repeat(3,3.6rem)] gap-1 border-b border-hairline bg-surface px-4 py-2.5 text-caption font-bold text-muted">
        <span>Role</span>
        <span className="text-center">See</span>
        <span className="text-center">Use</span>
        <span className="text-center">Invite</span>
      </div>
      {rows.map(([role, ...can]) => (
        <div
          key={role}
          className="grid grid-cols-[minmax(0,1fr)_repeat(3,2.4rem)] lg:grid-cols-[minmax(0,1fr)_repeat(3,3.6rem)] items-center gap-1 border-b border-hairline-soft px-4 py-3 last:border-0"
        >
          <span className="font-semibold text-ink">{role}</span>
          {can.map((c, i) => (
            <span key={i} className="grid place-items-center">
              {c ? (
                <Check size={17} strokeWidth={2.5} className="text-primary" />
              ) : (
                <Minus size={17} className="text-muted-soft" />
              )}
            </span>
          ))}
        </div>
      ))}
    </Frame>
  );
}
export function Files() {
  return (
    <Frame>
      {(
        [
          [FileText, 'GST return July.pdf', 'Sharma Traders'],
          [FileSpreadsheet, 'Purchase register.xlsx', 'Lotus Pharmacy'],
        ] as const
      ).map(([Icon, name, company]) => (
        <Row key={name}>
          <span className="grid size-9 place-items-center rounded-sm bg-primary-light text-primary">
            <Icon size={18} strokeWidth={1.75} />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block truncate font-semibold text-ink">{name}</b>
            <span className="text-caption text-body">{company}</span>
          </span>
        </Row>
      ))}
    </Frame>
  );
}
export function Log() {
  return (
    <Frame>
      {[
        ['Asha Rao', 'opened Statement to Tally', '11:42'],
        ['Asha Rao', 'invited an accountant', '11:20'],
        ['AccountsKit staff', 'changed an included tool', '10:05'],
      ].map(([who, what, at], i) => (
        <Row key={i}>
          <span className={cx('size-2 shrink-0 rounded-full', i === 2 ? 'bg-warning' : 'bg-primary')} />
          <span className="min-w-0 flex-1">
            <b className="font-semibold text-ink">{who}</b> {what}
          </span>
          <span className="tnum text-caption text-body">{at}</span>
        </Row>
      ))}
    </Frame>
  );
}
