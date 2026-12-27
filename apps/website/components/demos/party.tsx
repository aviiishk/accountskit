import { PARTY_STEP_NAMES, type PartyRow } from '@accountskit/accounting';
import { cx } from '@accountskit/ui';
import { day, PARTY, PARTY_ROWS, rs } from '@/lib/demos';
import { Bar, Sheet, Tick } from './sheet.tsx';

const when = (r: PartyRow) => (r.ours[0] ?? r.theirs[0])!.date;
const rows = [...PARTY_ROWS].sort((a, b) => when(a).localeCompare(when(b)));
const steps = PARTY.steps.filter((s) => s.amount);
const Side = ({ list, right }: { list: PartyRow['ours']; right?: boolean }) => (
  <div className={cx('min-w-0 space-y-1 px-3 py-2.5 md:px-6', right && 'text-right')}>
    {list.length ? (
      list.map((e) => (
        <p
          key={e.key}
          className={cx(
            'flex min-w-0 flex-wrap items-baseline justify-between gap-x-3',
            right && 'flex-row-reverse',
          )}
        >
          <span className="truncate text-caption text-body md:text-sm">
            {day(e.date)} <span className="max-md:hidden">{e.ref || e.text}</span>
          </span>
          <span className="tnum font-semibold text-ink">
            {rs(e.amount)} <span className="font-normal text-body">{e.amount > 0 ? 'Dr' : 'Cr'}</span>
          </span>
        </p>
      ))
    ) : (
      <p className="text-caption font-bold text-destructive-pressed md:text-sm">nothing</p>
    )}
  </div>
);
export function PartyDemo() {
  return (
    <Sheet label="Your ledger of Kaveri Textiles and their ledger of you, entry against entry. You have 2,11,900.00 and they have 1,28,700.00. The difference of 83,200.00 is explained by three reasons.">
      <div className="grid grid-cols-[minmax(0,1fr)_2.25rem_minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)]">
        <Bar className="md:text-sm">Your ledger</Bar>
        <Bar className="px-0!"> </Bar>
        <Bar className="justify-end! md:text-sm">Their ledger, sides turned</Bar>
        {rows.map((r) => {
          const fine = r.status === 'match';
          return (
            <div
              key={r.key}
              className={cx(
                'col-span-full grid grid-cols-subgrid items-center border-b border-hairline-soft',
                !fine && 'bg-warning-pale/40',
              )}
            >
              <Side list={r.ours} />
              <span
                className={cx(
                  'grid h-full place-items-center border-x border-hairline-soft font-bold',
                  fine ? 'text-success-deep' : 'text-warning-deep',
                )}
              >
                {fine ? <Tick /> : r.status === 'differs' ? '≠' : r.status === 'possible' ? '≈' : '?'}
              </span>
              <Side list={r.theirs} right />
            </div>
          );
        })}
      </div>
      <div className="grid items-end gap-x-6 gap-y-3 bg-surface px-4 py-5 md:grid-cols-[auto_1fr_auto] md:px-6">
        <p>
          <span className="block text-caption text-body">You say</span>
          <b className="tnum text-lg text-ink">{rs(PARTY.ours)}</b>
        </p>
        <div className="flex min-w-0 gap-1">
          {steps.map((s) => (
            <p key={s.key} className="min-w-0" style={{ flex: `${Math.max(s.amount, 1700000)} 0 0` }}>
              <span className="block truncate text-caption text-body">{PARTY_STEP_NAMES[s.key]}</span>
              <span className="tnum block text-caption font-semibold text-ink sm:text-sm">
                −{rs(s.amount)}
              </span>
              <span
                className={cx(
                  'mt-1 block h-2',
                  s.key === 'ours' ? 'bg-primary' : s.key === 'theirs' ? 'bg-ink' : 'bg-warning',
                )}
              />
            </p>
          ))}
        </div>
        <p className="md:text-right">
          <span className="block text-caption text-body">They say</span>
          <b className="ak-total tnum inline-block text-lg text-ink">{rs(PARTY.theirs)}</b>
        </p>
      </div>
    </Sheet>
  );
}
