'use client';
import { ChartColumn } from 'lucide-react';
import { lazy, Suspense, useId } from 'react';
import { Alert, cx, Skeleton } from './basics.tsx';
import { Late, WhenNear } from './late.tsx';

export interface Bar {
  /** Under the axis, short. */
  label: string;
  /** In the tooltip and in the table. */
  title: string;
  value: number;
}
const Bars = lazy(() => import('./bars.tsx'));

/**
 * One series over time. The axis starts at zero and the numbers are always available as a table.
 * `data` undefined means loading; the box keeps its height so that nothing on the page moves. The drawing code is
 * large, so it is fetched only when there is something to draw and the chart is near the screen.
 */
export function BarTrend({
  name,
  unit,
  data,
  empty,
  height = 220,
}: {
  /** What is counted, for example "Tool launches". */
  name: string;
  unit: [one: string, many: string];
  data: Bar[] | undefined;
  empty: string;
  height?: number;
}) {
  const id = useId();
  const wait = <Skeleton className="h-full w-full" />;
  const none = data && !data.some((d) => d.value);
  return (
    <figure aria-labelledby={id} className="min-w-0">
      <figcaption id={id} className="sr-only">
        {name}
      </figcaption>
      {/* The chart measures itself after the page has changed width, so its old width must not widen the page. */}
      <div style={{ height }} className="relative overflow-x-clip">
        {!data ? (
          <div role="status" className="h-full">
            <span className="sr-only">Loading</span>
            {wait}
          </div>
        ) : none ? (
          <div className="ak-fade flex h-full flex-col items-center justify-center gap-2 rounded-sm bg-surface px-6 text-center text-sm text-muted">
            <ChartColumn size={22} strokeWidth={1.75} aria-hidden />
            {empty}
          </div>
        ) : (
          <WhenNear waiting={wait}>
            <Late
              failed={
                <Alert tone="warning">The chart did not load. The same numbers are in the table below.</Alert>
              }
            >
              <Suspense fallback={wait}>
                <Bars {...{ name, unit, data }} />
              </Suspense>
            </Late>
          </WhenNear>
        )}
      </div>
      {data && !none && (
        <details className="group mt-2 text-sm">
          <summary className="inline-flex min-h-11 items-center text-caption font-semibold text-primary hover:underline md:min-h-9">
            <span className="group-open:hidden">Show the numbers</span>
            <span className="hidden group-open:inline">Hide the numbers</span>
          </summary>
          {/* As long as it is: a list that scrolls inside the page would catch the wheel. */}
          <div
            role="region"
            aria-label={`${name}, as a table`}
            className="mt-1 overflow-hidden rounded-sm border border-hairline"
          >
            <table className="w-full text-left text-sm">
              <thead className="bg-surface text-caption text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 font-bold">
                    Period
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-bold">
                    {name}
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.toReversed().map((d) => (
                  <tr key={d.title} className="border-t border-hairline-soft">
                    <td className="px-4 py-1.5">{d.title}</td>
                    <td className={cx('tnum px-4 py-1.5 text-right', !d.value && 'text-muted')}>{d.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </figure>
  );
}

const DAY = { timeZone: 'UTC', day: 'numeric', month: 'short' } as const;
const day = new Intl.DateTimeFormat('en-IN', DAY);
const weekday = new Intl.DateTimeFormat('en-IN', { ...DAY, weekday: 'short' });
/** Daily points as bars: one for each day, or one for each seven days when there are more than 31. */
export function dayBars(points: { day: string; total: number }[]): Bar[] {
  const at = (iso: string) => new Date(iso + 'T00:00:00Z');
  if (points.length <= 31)
    return points.map((p) => ({
      label: day.format(at(p.day)),
      title: weekday.format(at(p.day)),
      value: p.total,
    }));
  const weeks: Bar[] = [];
  for (let end = points.length; end > 0; end -= 7) {
    const week = points.slice(Math.max(0, end - 7), end);
    weeks.unshift({
      label: day.format(at(week[0]!.day)),
      title: `${day.format(at(week[0]!.day))} to ${day.format(at(week.at(-1)!.day))}`,
      value: week.reduce((n, p) => n + p.total, 0),
    });
  }
  return weeks;
}
