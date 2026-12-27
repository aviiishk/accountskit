'use client';
import { useState } from 'react';
import { findDuplicates, INVOICE_LIST_COLUMNS, readInvoiceList } from '@accountskit/accounting';
import type { WorkpaperDetail } from '@accountskit/contracts';
import { Alert, Input, PageHeader, Panel, Segmented, Select } from '@accountskit/ui';
import { count, FileStep, SaveRow, useSave, useTable } from '@/components/assistant/one-file';
import { PaperForm } from '@/components/assistant/papers';
import { StartPage } from '@/components/assistant/start';
import { useAssistant } from '@/components/assistant/tool';

type Paper = WorkpaperDetail<'duplicate-invoices'>;

export default function NewDuplicateCheck({ searchParams }: { searchParams: Promise<{ paper?: string }> }) {
  return (
    <PaperForm<'duplicate-invoices'> searchParams={searchParams} back="All checks">
      {(old, reload) => <Form old={old} reload={reload} />}
    </PaperForm>
  );
}

function Form({ old, reload }: { old: Paper | null; reload: () => Promise<unknown> }) {
  const { company } = useAssistant();
  const file = useTable(INVOICE_LIST_COLUMNS, readInvoiceList);
  const [side, setSide] = useState<'purchase' | 'sales'>(old?.data.side ?? 'purchase');
  const [days, setDays] = useState(String(old?.data.days ?? 7));
  const [title, setTitle] = useState(old?.title ?? '');
  const saving = useSave('duplicate-invoices', old, reload);
  const docs = file.table?.docs ?? (file.chosen ? null : old?.data.docs) ?? null;
  const found = docs && docs.length <= 10_000 ? findDuplicates(docs, Number(days)).length : null;
  const suggested = `${side === 'purchase' ? 'Purchases' : 'Sales'} of ${company.name}`.slice(0, 120);
  return (
    <>
      <PageHeader
        title={old ? 'Change the register' : 'New check'}
        description={
          old
            ? 'Your decisions stay for invoices that are still in the same row.'
            : `The register of ${company.name}. The file is read in your browser; the invoices in it are saved with the check.`
        }
      />
      <StartPage
        need={[
          'Your purchase or sales register, as Excel or CSV',
          'Party, invoice number and total in columns',
        ]}
        get={[
          'Pairs of invoices, with what agrees between them',
          'A decision for each pair, made by you',
          'The register without the confirmed duplicates',
        ]}
      >
        <Panel
          title="Register"
          actions={
            <Segmented
              label="Kind of register"
              value={side}
              options={[
                ['purchase', 'Purchases'],
                ['sales', 'Sales'],
              ]}
              onChange={setSide}
            />
          }
        >
          <FileStep
            file={file}
            label="Register"
            empty="XLSX, XLS or CSV, one line for each invoice"
            was={old?.data.source}
            found={(t) => count(t.docs.length, 'invoice')}
          />
        </Panel>
        <Panel title="How to look">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Same amount, another number"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              hint="A monthly rent is no duplicate. Only equal amounts that are this close together are shown."
            >
              {[0, 3, 7, 14, 31].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? 'On the same day only' : `Within ${n} days`}
                </option>
              ))}
            </Select>
            <Input
              label="Name of this check"
              value={title}
              maxLength={120}
              placeholder={suggested}
              onChange={(e) => setTitle(e.target.value)}
              hint="For your list of checks."
            />
          </div>
        </Panel>
        {docs && docs.length > 10_000 && (
          <Alert tone="danger">These are more than 10,000 invoices. Choose a shorter time.</Alert>
        )}
        {found !== null && (
          <Alert tone={found ? 'info' : 'success'}>
            {found
              ? `${count(found, 'pair')} of invoices to look at.`
              : 'No two invoices look alike. You can still save the check as a record.'}
          </Alert>
        )}
        <SaveRow
          saving={saving}
          ready={found !== null}
          onSave={() =>
            void saving.save(
              title.trim() || suggested,
              {
                source: (file.chosen?.name ?? old!.data.source).slice(0, 200),
                side,
                days: Number(days),
                docs: docs!,
              },
              { choices: {} },
            )
          }
        >
          Look at the pairs
        </SaveRow>
      </StartPage>
    </>
  );
}
