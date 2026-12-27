'use client';
import { Handshake } from 'lucide-react';
import { formatMinor } from '@accountskit/accounting';
import { PaperList } from '@/components/assistant/papers';
import { useAssistant } from '@/components/assistant/tool';
import { day } from '@/components/save-files';

export default function PartyReconciliations() {
  const { company } = useAssistant();
  return (
    <PaperList
      title="Party Ledger Reconciliation"
      description={
        <>
          What <b className="text-ink">{company.name}</b> and a customer or supplier have booked about each
          other.
        </>
      }
      icon={Handshake}
      start="New comparison"
      empty="Ask the party for their ledger of you, and choose it here together with yours. You see why the two balances differ, entry by entry."
      columns={[
        'Until',
        { label: 'Our balance', numeric: true },
        { label: 'Theirs', numeric: true },
        { label: 'Difference', numeric: true },
        { label: 'To check', numeric: true },
      ]}
      cells={(s) => [
        day(String(s.to)),
        formatMinor(Number(s.ours)),
        formatMinor(Number(s.theirs)),
        formatMinor(Number(s.difference)),
        Number(s.open).toLocaleString('en-IN'),
      ]}
    />
  );
}
