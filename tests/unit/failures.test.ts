import { expect, it } from 'vitest';
import { explain, FAILURES } from '../../packages/ui/src/failures.ts';

const STATUSES = [0, 400, 401, 403, 404, 408, 409, 413, 415, 422, 429, 500, 502, 503, 504];

it('has words of its own for every kind of failure', () => {
  for (const status of STATUSES) {
    const { title, text } = FAILURES[status]!;
    expect(title.length, String(status)).toBeGreaterThan(5);
    expect(text, String(status)).toMatch(/\.$/);
    expect(title + text, 'no bare numbers and no inner workings').not.toMatch(
      /\b[45]\d\d\b|undefined|null|exception|stack|sql/i,
    );
  }
  expect(new Set(STATUSES.map((s) => FAILURES[s]!.title)).size).toBe(STATUSES.length);
});

it('offers another try only where one can help', () => {
  const again = STATUSES.filter((status) => explain({ status, message: '' }).again);
  expect(again).toEqual([0, 408, 409, 429, 500, 502, 503, 504]);
  expect(explain({ status: 409, code: 'TOOL_NOT_INSTALLED', message: 'Off.' }).again).toBeUndefined();
});

it('prefers the words of the server where they say more, and falls back for numbers it does not know', () => {
  expect(
    explain({ status: 403, code: 'TOOL_NOT_ENTITLED', message: 'Your plan does not include it.' }),
  ).toEqual({
    title: 'Not part of your plan',
    text: 'Your plan does not include it.',
  });
  // The database's own words never reach an answer with this code, and would not be shown if they did.
  expect(explain({ status: 500, code: 'INTERNAL', message: 'relation "x" does not exist' })).toBe(
    FAILURES[500],
  );
  expect(explain({ status: 599, message: '' })).toBe(FAILURES[500]);
  expect(explain({ status: 418, message: '' })).toBe(FAILURES[400]);
});
