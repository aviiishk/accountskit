'use client';
import { Files } from 'lucide-react';
import { formatMinor } from '@accountskit/accounting';
import { PaperList } from '@/components/assistant/papers';
import { useAssistant } from '@/components/assistant/tool';

export default function DuplicateChecks() {
  const { company } = useAssistant();
  return (
    <PaperList
      title="Duplicate Invoice Detector"
      description={
        <>
          Invoices of <b className="text-ink">{company.name}</b> that may have been entered twice.
        </>
      }
      icon={Files}
      start="New check"
      empty="Choose your purchase or sales register. Invoices that look alike are put side by side, and you decide whether they are one invoice or two."
      columns={[
        'Register',
        { label: 'Invoices', numeric: true },
        { label: 'Pairs', numeric: true },
        { label: 'To decide', numeric: true },
        { label: 'Confirmed duplicates', numeric: true },
      ]}
      cells={(s) => [
        s.side === 'sales' ? 'Sales' : 'Purchases',
        Number(s.invoices).toLocaleString('en-IN'),
        Number(s.pairs).toLocaleString('en-IN'),
        Number(s.open).toLocaleString('en-IN'),
        formatMinor(Number(s.confirmedAmount)),
      ]}
    />
  );
}
