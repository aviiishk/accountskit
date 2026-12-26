import { roundMinor } from './money.ts';

/** A table as people export it: rows of text, with titles above it and totals below. */
export type Rows = string[][];
/** What is wrong with a file, in words for the person who chose it. */
export class FileProblem extends Error {}

/** Reads CSV with commas, semicolons or tabs, whichever separates the most cells in the first lines. */
export function parseCsv(input: string): Rows {
  const text = input.replace(/^\ufeff/, '');
  const start = text.split(/\r?\n/, 15).map((l) => l.replace(/"[^"]*"/g, ''));
  const count = (d: string) => start.reduce((n, l) => n + l.split(d).length - 1, 0);
  const comma = [',', ';', '\t', '|'].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows: Rows = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else if (c === comma || c === '\n') {
      row.push(cell.trim());
      cell = '';
      if (c === '\n') {
        rows.push(row);
        row = [];
      }
    } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) rows.push([...row, cell.trim()]);
  return rows;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** The day in ISO form. Day comes before month, as in India. Null for anything that is not a real day. */
export function parseDay(text: string): string | null {
  const t = text.trim().toLowerCase();
  let y: number, m: number, d: number;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[t ].*)?$/.exec(t);
  const numbers = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})(?: .*)?$/.exec(t);
  const named = /^(\d{1,2})[-/. ]*([a-z]{3})[a-z]*[-/., ]*(\d{2}|\d{4})$/.exec(t);
  const packed = /^(20\d\d)(\d\d)(\d\d)$/.exec(t);
  if (iso || packed) [y, m, d] = (iso ?? packed)!.slice(1, 4).map(Number) as [number, number, number];
  else if (numbers) [d, m, y] = numbers.slice(1, 4).map(Number) as [number, number, number];
  else if (named) [d, m, y] = [Number(named[1]), MONTHS.indexOf(named[2]!) + 1, Number(named[3])];
  else return null;
  if (y < 100) y += 2000;
  const day = new Date(Date.UTC(y, m - 1, d));
  if (y < 2000 || y > 2099 || day.getUTCMonth() !== m - 1 || day.getUTCDate() !== d) return null;
  return day.toISOString().slice(0, 10);
}
/** Whole days from a to b. */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * An amount in paise, as accounting programs write it: "1,234.50", "(500.00)", "1,200.00 Cr", "₹ 99". "Cr" and brackets
 * make it negative. An empty cell or a dash is 0. Null when it is no amount.
 */
export function parseAmount(text: string): number | null {
  let t = text.trim();
  if (/^(-|–|—|nil)?$/i.test(t)) return 0;
  let sign = 1;
  const side = /\s*\(?\b(dr|cr)\b\.?\)?$/i.exec(t);
  if (side) {
    if (side[1]!.toLowerCase() === 'cr') sign = -1;
    t = t.slice(0, side.index);
  }
  const brackets = /^\((.+)\)$/.exec(t);
  if (brackets) {
    sign = -sign;
    t = brackets[1]!;
  }
  t = t.replace(/^(₹|rs\.?|inr)\s*/i, '').trim();
  const n = roundMinor(t); // a spreadsheet can hold more decimals than it shows
  return n === null ? null : sign * n;
}

/** What a column is called in different programs. The first names are the surest. */
export interface Wanted<K extends string> {
  key: K;
  label: string;
  required?: boolean;
  names: RegExp[];
}
export interface Layout<K extends string> {
  /** The row with the column names. The data begins below it. */
  header: number;
  columns: Partial<Record<K, number>>;
}
const heading = (s: string) =>
  s
    .toLowerCase()
    .replace(/\((₹|rs\.?|inr)\)/g, ' ')
    .replace(/[^\p{L}\p{N}%/]+/gu, ' ')
    .trim();

/** Finds the row of column names and what each column is. Some files use two rows for one heading: both are read. */
export function guessLayout<K extends string>(rows: Rows, wanted: Wanted<K>[]): Layout<K> {
  let best: Layout<K> = { header: 0, columns: {} };
  let top = 0;
  for (let r = 0; r < Math.min(rows.length, 40); r++)
    for (const two of [false, true]) {
      if (two && !rows[r + 1]) continue;
      const width = Math.max(rows[r]!.length, two ? rows[r + 1]!.length : 0);
      const cells = Array.from({ length: width }, (_, c) => {
        const below = two ? (rows[r + 1]![c] ?? '') : '';
        return heading(below || (rows[r]![c] ?? ''));
      });
      const columns: Partial<Record<K, number>> = {};
      const taken = new Set<number>();
      const depth = Math.max(...wanted.map((w) => w.names.length));
      // All first choices before any second choice, so that a vague name does not take a column that fits another better.
      for (let n = 0; n < depth; n++)
        for (const w of wanted) {
          if (columns[w.key] !== undefined || !w.names[n]) continue;
          const c = cells.findIndex((t, i) => t && !taken.has(i) && w.names[n]!.test(t));
          if (c >= 0) {
            columns[w.key] = c;
            taken.add(c);
          }
        }
      const score =
        taken.size +
        wanted.filter((w) => w.required && columns[w.key] !== undefined).length -
        (two ? 0.5 : 0);
      if (score > top) {
        top = score;
        best = { header: two ? r + 1 : r, columns };
      }
    }
  return best;
}
export const missingColumns = <K extends string>(l: Layout<K>, wanted: Wanted<K>[]) =>
  wanted.filter((w) => w.required && l.columns[w.key] === undefined);
