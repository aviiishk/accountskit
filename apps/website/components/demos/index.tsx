import type { ReactNode } from 'react';
import { HeroDemo } from '../hero-demo.tsx';
import { BankDemo } from './bank.tsx';
import { DuplicatesDemo } from './duplicates.tsx';
import { GstDemo } from './gst.tsx';
import { InvoiceDemo } from './invoice.tsx';
import { LedgersDemo } from './ledgers.tsx';
import { PartyDemo } from './party.tsx';
import { RegisterDemo } from './register.tsx';
import { TdsDemo } from './tds.tsx';
import { TrialDemo } from './trial.tsx';

/** One demonstration for each tool. `wide` ones need the whole width; the others stand beside the headline. */
export const DEMOS: Record<string, { wide: boolean; demo: ReactNode }> = {
  'statement-to-tally': { wide: true, demo: <HeroDemo /> },
  'invoice-to-accounting': { wide: true, demo: <InvoiceDemo /> },
  'gst-reconciliation': { wide: true, demo: <GstDemo /> },
  'bank-reconciliation': { wide: false, demo: <BankDemo /> },
  'tds-assistant': { wide: false, demo: <TdsDemo /> },
  'ledger-cleanup': { wide: false, demo: <LedgersDemo /> },
  'party-reconciliation': { wide: true, demo: <PartyDemo /> },
  'duplicate-invoices': { wide: false, demo: <DuplicatesDemo /> },
  'trial-balance': { wide: true, demo: <TrialDemo /> },
  'register-analyzer': { wide: true, demo: <RegisterDemo /> },
};
