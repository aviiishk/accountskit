'use client';
/* Adapted from the BoardUI date range picker (https://boardui.com, MIT, see THIRD-PARTY-NOTICES.md): React Aria's
   range calendar in a popover, with ready-made periods beside it and one button to accept. */
import { getLocalTimeZone, parseDate, today, type CalendarDate } from '@internationalized/date';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type RefObject } from 'react';
import {
  Button as AriaButton,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  Dialog,
  Heading,
  I18nProvider,
  Popover,
  RangeCalendar,
} from 'react-aria-components';
import { Button } from './button.tsx';
import type { DateRange } from './date-range.tsx';

const READY = [
  ['Today', 0],
  ['Last 7 days', 6],
  ['Last 30 days', 29],
  ['Last 90 days', 89],
] as const;

interface Choice {
  label: string;
  value: DateRange | null;
  onChange: (v: DateRange | null) => void;
  onOpenChange: (open: boolean) => void;
}
export default function Calendar({
  open,
  field,
  ...rest
}: Choice & { open: boolean; field: RefObject<HTMLButtonElement | null> }) {
  return (
    <Popover
      triggerRef={field}
      isOpen={open}
      onOpenChange={rest.onOpenChange}
      placement="bottom start"
      offset={6}
      className="max-w-[calc(100vw-32px)] rounded-md border border-hairline bg-canvas shadow-pop transition-[opacity,translate] duration-200 ease-ak data-[entering]:-translate-y-2.5 data-[entering]:opacity-0 data-[exiting]:opacity-0 data-[exiting]:duration-150"
    >
      <Days {...rest} />
    </Popover>
  );
}

function Days({ label, value, onChange, onOpenChange }: Choice) {
  const [draft, setDraft] = useState<{ start: CalendarDate; end: CalendarDate } | null>(
    value && { start: parseDate(value.start), end: parseDate(value.end) },
  );
  const now = today(getLocalTimeZone());
  const done = (v: { start: CalendarDate; end: CalendarDate } | null) => {
    onChange(v && { start: v.start.toString(), end: v.end.toString() });
    onOpenChange(false);
  };
  return (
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
  );
}
