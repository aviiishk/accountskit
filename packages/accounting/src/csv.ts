type Cell = string | number | null | undefined;
/**
 * One CSV file with Windows line ends and a byte order mark, so that Excel shows every script correctly. A text that
 * starts like a formula gets an apostrophe: the names come from documents that strangers wrote.
 */
export function toCsv(head: string[], rows: Cell[][]): string {
  const cell = (v: Cell) => {
    let t = v === null || v === undefined ? '' : String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t)) t = `'${t}`;
    return /[",\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
  };
  return '\ufeff' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
