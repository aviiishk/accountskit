'use client';
import { Scale } from 'lucide-react';
import { formatMinor } from '@accountskit/accounting';
import { PaperList } from '@/components/assistant/papers';
import { useAssistant } from '@/components/assistant/tool';
import { month } from '@/components/save-files';

export default function GstReconciliations() {
  const { company } = useAssistant();
  return (
    <PaperList
      title="GST Reconciliation Assistant"
      description={
        <>
          Purchases of <b className="text-ink">{company.name}</b> compared with GSTR-2B, month by month.
        </>
      }
      icon={Scale}
      start="New comparison"
      empty="Download GSTR-2B from the GST portal as JSON or Excel. It is compared with the invoices you approved here, or with a purchase register from Tally or another program."
      columns={[
        'Month',
        { label: 'Matched', numeric: true },
        { label: 'To check', numeric: true },
        { label: 'Tax: books less GSTR-2B', numeric: true },
      ]}
      cells={(s) => [
        month(String(s.period)),
        Number(s.matched).toLocaleString('en-IN'),
        Number(s.open).toLocaleString('en-IN'),
        formatMinor(Number(s.difference)),
      ]}
    />
  );
}
