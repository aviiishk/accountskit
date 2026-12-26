'use client';
import { ListChecks } from 'lucide-react';
import { PaperList } from '@/components/assistant/papers';
import { useAssistant } from '@/components/assistant/tool';

const number = (v: unknown) => Number(v).toLocaleString('en-IN');

export default function LedgerCleanups() {
  const { company } = useAssistant();
  return (
    <PaperList
      title="Ledger Cleanup Assistant"
      description={
        <>
          Ledgers of <b className="text-ink">{company.name}</b> that exist twice, are in an unusual group or
          are not used.
        </>
      }
      icon={ListChecks}
      start="New cleanup"
      empty="Choose the list of ledgers from your books, as Excel, CSV or Tally XML. You get a plan of what to merge, rename, move and delete. Nothing is changed in your books."
      columns={[
        'List',
        { label: 'Ledgers', numeric: true },
        { label: 'To check', numeric: true },
        { label: 'Planned', numeric: true },
      ]}
      cells={(s) => [String(s.source), number(s.ledgers), number(s.open), number(s.planned)]}
    />
  );
}
