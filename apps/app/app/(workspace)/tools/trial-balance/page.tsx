'use client';
import { Scale } from 'lucide-react';
import { formatMinor } from '@accountskit/accounting';
import { PaperList } from '@/components/assistant/papers';
import { useAssistant } from '@/components/assistant/tool';
import { day } from '@/components/save-files';

export default function TrialBalances() {
  const { company } = useAssistant();
  return (
    <PaperList
      title="Trial Balance Analyzer"
      description={
        <>
          The balances of <b className="text-ink">{company.name}</b>, and the questions they raise.
        </>
      }
      icon={Scale}
      start="New review"
      empty="Choose the trial balance from your accounting program. You see whether it agrees, and which balances deserve a question before the books are closed."
      columns={[
        'As of',
        { label: 'Ledgers', numeric: true },
        { label: 'Debit', numeric: true },
        { label: 'Difference', numeric: true },
        { label: 'Open questions', numeric: true },
      ]}
      cells={(s) => [
        day(String(s.asOf)),
        Number(s.ledgers).toLocaleString('en-IN'),
        formatMinor(Number(s.debit)),
        Number(s.difference) ? formatMinor(Number(s.difference)) : 'None',
        Number(s.open).toLocaleString('en-IN'),
      ]}
    />
  );
}
