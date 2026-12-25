import { expect, it } from 'vitest';
import { everyDay } from '../../packages/platform-core/src/trends.ts';

const late = new Date('2026-12-24T20:00:00Z'); // already the 25th in India

it('gives one point per day, oldest first, with zeros between', () => {
  const found = [
    { ago: 0, total: 2 },
    { ago: 2, total: 5 },
    { ago: 2, total: 1 }, // a second company on the same day
    { ago: 7, total: 9 }, // outside the week
  ];
  const week = everyDay(found, { days: 7, tz: 'Asia/Kolkata' }, late);
  expect(week.map((p) => p.day)).toEqual(
    ['19', '20', '21', '22', '23', '24', '25'].map((d) => `2026-12-${d}`),
  );
  expect(week.map((p) => p.total)).toEqual([0, 0, 0, 0, 6, 0, 2]);
});
it('ends on the reader’s own today', () => {
  expect(everyDay([], { days: 7, tz: 'UTC' }, late).at(-1)!.day).toBe('2026-12-24');
  expect(everyDay([], { days: 91, tz: 'Asia/Kolkata' }, late)).toHaveLength(91);
});
