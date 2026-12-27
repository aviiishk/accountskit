'use client';
import { CalendarDays } from 'lucide-react';
import { lazy, Suspense, useRef, useState } from 'react';
import { Late } from './late.tsx';

/** Two days of the person's own calendar, as `2026-12-25`. Both are included. */
export interface DateRange {
  start: string;
  end: string;
}
const load = () => import('./calendar.tsx');
const early = () => void load().catch(() => {}); // a failure is shown when the calendar is opened
const Calendar = lazy(load);

/** Midnight at the start of this day, where the person is. */
export const startOf = (day: string, later = 0) => {
  const at = new Date(`${day}T00:00:00`);
  at.setDate(at.getDate() + later);
  return at;
};
const format = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });
const text = (day: string) => format.format(startOf(day));

/** A field that opens a calendar. The calendar's code arrives when the field is first pointed at or reached. */
export function DateRangePicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: DateRange | null;
  onChange: (v: DateRange | null) => void;
}) {
  const field = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false); // it stays for the closing motion
  const said = !value
    ? 'Any time'
    : value.start === value.end
      ? text(value.start)
      : `${text(value.start)} to ${text(value.end)}`;
  return (
    <div>
      <span className="mb-1.5 block text-sm font-semibold text-ink">{label}</span>
      <button
        ref={field}
        type="button"
        aria-label={`${label}: ${said}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onPointerEnter={early}
        onFocus={early}
        onClick={() => {
          setUsed(true);
          setOpen(true);
        }}
        className="flex h-(--field) w-full items-center gap-2.5 rounded-sm border border-hairline bg-canvas px-(--field-pad) text-left text-(length:--field-text) text-ink hover:border-muted-soft"
      >
        <CalendarDays size={18} className="shrink-0 text-muted" aria-hidden />
        <span className="min-w-0 truncate">{said}</span>
      </button>
      {used && (
        <Late
          failed={
            <p role="alert" className="mt-1.5 text-sm text-[#b91c1c]">
              The calendar did not load. Reload the page to choose dates.
            </p>
          }
        >
          <Suspense>
            <Calendar {...{ label, value, onChange, open, field }} onOpenChange={setOpen} />
          </Suspense>
        </Late>
      )}
    </div>
  );
}
