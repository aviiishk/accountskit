'use client';
import { Calculator } from 'lucide-react';
import { formatMinor, taxYearName } from '@accountskit/accounting';
import { PaperList } from '@/components/assistant/papers';
import { useAssistant } from '@/components/assistant/tool';

export default function TdsPapers() {
  const { company } = useAssistant();
  return (
    <PaperList
      title="TDS Assistant"
      description={
        <>
          Tax deducted at source on payments by <b className="text-ink">{company.name}</b>, checked for each
          payee.
        </>
      }
      icon={Calculator}
      start="New check"
      empty="Choose a list of the bills or payments of this tax year, as Excel or CSV, or use the invoices you approved here. Salaries and payments to people outside India are not covered."
      columns={[
        'Tax year',
        { label: 'Should be deducted', numeric: true },
        { label: 'Deducted', numeric: true },
        { label: 'To check', numeric: true },
      ]}
      cells={(s) => [
        taxYearName(Number(s.year)),
        formatMinor(Number(s.expected)),
        formatMinor(Number(s.deducted)),
        Number(s.open).toLocaleString('en-IN'),
      ]}
    />
  );
}
