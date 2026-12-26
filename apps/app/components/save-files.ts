import type { ExportFile } from '@accountskit/contracts';

export function saveFiles(files: ExportFile[]) {
  files.forEach((f, i) => {
    // Browsers drop a second download that starts in the same moment.
    setTimeout(() => {
      const url = URL.createObjectURL(new Blob([f.content], { type: f.type }));
      const a = document.createElement('a');
      a.href = url;
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }, i * 400);
  });
}

const DAY = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
/** A calendar day, the same everywhere: "05 Dec 2026". */
export const day = (iso: string) => DAY.format(new Date(iso));
const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "2026-11" becomes "November 2026". */
export const month = (iso: string) => MONTH.format(new Date(`${iso}-01`));
