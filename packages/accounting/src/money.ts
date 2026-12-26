/**
 * Amounts are whole paise in an ordinary number, and never a fraction of a rupee. Products are worked out with BigInt.
 * The limit keeps every sum of 500 amounts exact: it is far below 2^53.
 */
export const MAX_MINOR = 1_000_000_000_000_00;

/** "1,23,456.5" with 4 places becomes 1234565000n. Null when it is not a plain decimal or has more places. */
export function toScaled(text: string, places: number): bigint | null {
  const m = /^([-+]?)(\d+)(?:\.(\d*))?$/.exec(text.replace(/[,\s]/g, ''));
  if (!m) return null;
  const fraction = (m[3] ?? '').replace(/0+$/, '');
  if (fraction.length > places) return null;
  const n = BigInt(m[2]! + fraction.padEnd(places, '0'));
  return m[1] === '-' ? -n : n;
}
/** Half a paisa goes away from zero, as people round on paper. */
function divide(n: bigint, by: bigint): bigint {
  const [abs, sign] = n < 0n ? [-n, -1n] : [n, 1n];
  return sign * ((abs * 2n + by) / (by * 2n));
}

export function parseMinor(text: string): number | null {
  const n = toScaled(text, 2);
  return n === null || n > BigInt(MAX_MINOR) || n < BigInt(-MAX_MINOR) ? null : Number(n);
}
/** The same for a number with more decimals than money has, such as 0.333333 from a spreadsheet: rounded to a paisa. */
export function roundMinor(text: string): number | null {
  const n = toScaled(text, 20);
  const r = n === null ? null : divide(n, 10n ** 18n);
  return r === null || r > BigInt(MAX_MINOR) || r < BigInt(-MAX_MINOR) ? null : Number(r);
}
/** 12345650 becomes "123456.50", for files and for form fields. */
export function minorToText(n: number): string {
  const abs = Math.abs(n);
  return `${n < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}
/** 12345650 becomes "1,23,456.50", for people. */
export function formatMinor(n: number): string {
  const [whole, paise] = minorToText(n).split('.') as [string, string];
  return `${whole.replace(/(\d)(?=(\d\d)+\d$)/g, '$1,')}.${paise}`;
}
export const sumMinor = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** Quantity x price in paise. Null when one of them is not a decimal with at most 4 places. */
export function timesPrice(quantity: string, price: string): number | null {
  const [q, p] = [toScaled(quantity, 4), toScaled(price, 4)];
  if (q === null || p === null) return null;
  const n = divide(q * p, 1_000_000n);
  return n > BigInt(MAX_MINOR) || n < BigInt(-MAX_MINOR) ? null : Number(n);
}
export function percentOf(minor: number, rate: string): number | null {
  const r = toScaled(rate, 3);
  return r === null ? null : Number(divide(BigInt(minor) * r, 100_000n));
}
