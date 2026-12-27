import type { StaticImageData } from 'next/image';
import review from '@/public/shots/statement-review.png';

/** Pictures of the tools themselves, taken from the running app with made-up data. */
export const SHOTS: Record<string, { src: StaticImageData; title: string; text: string; alt: string }> = {
  'statement-to-tally': {
    src: review,
    title: 'Every row, before you export',
    text: 'Totals, the balance check, the ledgers and the export are on one screen. Nothing leaves it until you say so.',
    alt: 'The review screen with balances, a passed balance check, the transactions and the export panel.',
  },
};
