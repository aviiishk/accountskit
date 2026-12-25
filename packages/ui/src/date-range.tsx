'use client';
/* Adapted from the BoardUI date range picker (https://boardui.com, MIT, see THIRD-PARTY-NOTICES.md): React Aria's
   range calendar in a popover, with ready-made periods beside it and one button to accept. */
import { getLocalTimeZone, today, type CalendarDate } from '@internationalized/date';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import {
  Button as AriaButton,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  Dialog,
  DialogTrigger,
  Heading,
  I18nProvider,
  Popover,
  RangeCalendar,
} from 'react-aria-components';
import { Button } from './basics.tsx';

export interface DateRange {
  start: CalendarDate;
  end: CalendarDate;
}
const READY = [
  ['Today', 0],
  ['Last 7 days', 6],
  ['Last 30 days', 29],
  ['Last 90 days', 89],
] as const;
const format = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });
const text = (d: CalendarDate) => format.format(d.toDate(getLocalTimeZone()));

export function DateRangePicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: DateRange | null;
  onChange: (v: DateRange | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | null>(value);
  const now = today(getLocalTimeZone());
  const done = (v: DateRange | null) => {
    onChange(v);
    setOpen(false);
  };
  const said = !value
    ? 'Any time'
    : value.start.compare(value.end) === 0
      ? text(value.start)
      : `${text(value.start)} to ${text(value.end)}`;
  return (
    <div>
      <span className="mb-1.5 block text-sm font-semibold text-ink">{label}</span>
      <DialogTrigger
        isOpen={open}
        onOpenChange={(v) => {
          setDraft(value);
          setOpen(v);
        }}
      >
        <AriaButton
          aria-label={`${label}: ${said}`}
          className="flex h-[52px] w-full cursor-pointer items-center gap-2.5 rounded-sm border border-hairline bg-canvas px-4 text-left text-base text-ink hover:border-muted-soft"
        >
          <CalendarDays size={18} className="shrink-0 text-muted" aria-hidden />
          <span className="min-w-0 truncate">{said}</span>
        </AriaButton>
        <Popover
          placement="bottom start"
          offset={6}
          className="max-w-[calc(100vw-32px)] rounded-md border border-hairline bg-canvas shadow-pop transition-[opacity,translate] duration-200 ease-ak data-[entering]:-translate-y-2.5 data-[entering]:opacity-0 data-[exiting]:opacity-0 data-[exiting]:duration-150"
        >
          <Dialog aria-label={label} className="flex flex-col outline-none sm:flex-row">
            <ul className="flex gap-1 overflow-x-auto border-hairline p-3 max-sm:border-b sm:w-40 sm:flex-col sm:border-r">
              {READY.map(([name, days]) => (
                <li key={name}>
                  <button
                    type="button"
                    onClick={() => done({ start: now.subtract({ days }), end: now })}
                    className="min-h-11 w-full rounded-sm px-3 text-left text-sm whitespace-nowrap text-body hover:bg-surface-sunken md:min-h-9"
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
            <div className="p-4">
              <I18nProvider locale="en-IN">
                <RangeCalendar aria-label={label} value={draft} onChange={setDraft} maxValue={now}>
                  <header className="mb-2 flex items-center justify-between">
                    <AriaButton
                      slot="previous"
                      className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-surface-sunken disabled:opacity-40"
                    >
                      <ChevronLeft size={18} aria-hidden />
                    </AriaButton>
                    <Heading className="text-sm font-semibold" />
                    <AriaButton
                      slot="next"
                      className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-surface-sunken disabled:opacity-40"
                    >
                      <ChevronRight size={18} aria-hidden />
                    </AriaButton>
                  </header>
                  <CalendarGrid className="border-separate border-spacing-y-0.5">
                    <CalendarGridHeader>
                      {(d) => (
                        <CalendarHeaderCell className="size-10 text-caption font-bold text-muted">
                          {d}
                        </CalendarHeaderCell>
                      )}
                    </CalendarGridHeader>
                    <CalendarGridBody>
                      {(d) => (
                        <CalendarCell
                          date={d}
                          className="tnum grid size-10 cursor-pointer place-items-center text-sm text-body hover:bg-surface-sunken data-[disabled]:cursor-default data-[disabled]:text-muted-soft data-[outside-month]:hidden data-[selected]:bg-primary-light data-[selected]:text-primary-pressed data-[selection-end]:rounded-r-full data-[selection-end]:bg-primary! data-[selection-end]:text-white! data-[selection-start]:rounded-l-full data-[selection-start]:bg-primary! data-[selection-start]:text-white!"
                        />
                      )}
                    </CalendarGridBody>
                  </CalendarGrid>
                </RangeCalendar>
              </I18nProvider>
              <div className="mt-3 flex justify-end gap-2 border-t border-hairline pt-3">
                {value && (
                  <Button size="sm" variant="tertiary" onClick={() => done(null)}>
                    Any time
                  </Button>
                )}
                <Button size="sm" disabled={!draft} onClick={() => done(draft)}>
                  Use these dates
                </Button>
              </div>
            </div>
          </Dialog>
        </Popover>
      </DialogTrigger>
    </div>
  );
}
