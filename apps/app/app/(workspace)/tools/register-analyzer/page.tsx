'use client';
import { ListChecks } from 'lucide-react';
import { formatMinor } from '@accountskit/accounting';
import { PaperList } from '@/components/assistant/papers';
import { useAssistant } from '@/components/assistant/tool';
import { day } from '@/components/save-files';

export default function RegisterChecks() {
  const { company } = useAssistant();
  return (
    <PaperList
      title="Sales & Purchase Register Analyzer"
      description={
        <>
          The registers of <b className="text-ink">{company.name}</b>, checked line by line before a return.
        </>
      }
      icon={ListChecks}
      start="New check"
      empty="Choose a sales or purchase register. Lines with a missing number, a wrong sum or an unusual tax are listed, and you correct or accept them here."
      columns={[
        'Register',
        'Period',
        { label: 'Lines', numeric: true },
        { label: 'Taxable amount', numeric: true },
        { label: 'To check', numeric: true },
        { label: 'Corrected', numeric: true },
      ]}
      cells={(s) => [
        s.side === 'sales' ? 'Sales' : 'Purchases',
        `${day(String(s.from))} to ${day(String(s.to))}`,
        Number(s.invoices).toLocaleString('en-IN'),
        formatMinor(Number(s.taxable)),
        Number(s.open).toLocaleString('en-IN'),
        Number(s.corrected).toLocaleString('en-IN'),
      ]}
    />
  );
}
