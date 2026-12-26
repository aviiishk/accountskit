'use client';
import { Landmark } from 'lucide-react';
import { formatMinor } from '@accountskit/accounting';
import { PaperList } from '@/components/assistant/papers';
import { useAssistant } from '@/components/assistant/tool';
import { day } from '@/components/save-files';

export default function BankReconciliations() {
  const { company } = useAssistant();
  return (
    <PaperList
      title="Bank Reconciliation"
      description={
        <>
          Bank accounts of <b className="text-ink">{company.name}</b> compared with the books.
        </>
      }
      icon={Landmark}
      start="New reconciliation"
      empty="You need two files for the same days: the bank statement, and the ledger of that bank account from Tally or another program. Excel or CSV."
      columns={[
        'Until',
        { label: 'Matched', numeric: true },
        { label: 'To check', numeric: true },
        { label: 'Unexplained', numeric: true },
      ]}
      cells={(s) => [
        day(String(s.to)),
        Number(s.matched).toLocaleString('en-IN'),
        Number(s.open).toLocaleString('en-IN'),
        formatMinor(Number(s.difference)),
      ]}
    />
  );
}
