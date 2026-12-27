'use client';
import { CheckCircle2 } from 'lucide-react';
import { useApi, usePages } from '@accountskit/auth/client';
import {
  Button,
  ButtonLink,
  Loaded,
  PageHeader,
  Panel,
  sayJob,
  Status,
  Table,
  Td,
  when,
} from '@accountskit/ui';
import { SignalMark, useSignals, Verdict, type Ops } from '@/components/signals';
import type { Job } from '@/components/jobs';

function Signals({ ops }: { ops: Ops }) {
  const signals = useSignals(ops);
  return (
    <div className="space-y-5">
      <div className="rounded-md border border-hairline bg-canvas p-5 shadow-card md:p-6">
        <Verdict signals={signals} />
      </div>
      <Table label="Signals" head={['Signal', 'Now', 'What counts as a problem', 'State']}>
        {signals.map((s) => (
          <tr key={s.key}>
            <Td className="font-semibold text-ink">{s.name}</Td>
            <Td className="tnum md:min-w-52">{s.found}</Td>
            <Td className="max-w-md">
              {s.rule}
              {!s.ok && <span className="mt-1 block text-ink">{s.help}</span>}
            </Td>
            <Td>
              <SignalMark ok={s.ok} />
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
function Runs() {
  const list = usePages<Job>('/admin/jobs');
  return (
    <Panel
      title="Last runs"
      note="The newest background jobs, whatever their result"
      actions={
        <ButtonLink href="/jobs" size="sm" variant="secondary">
          All jobs
        </ButtonLink>
      }
    >
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length ? (
            <ul>
              {items.slice(0, 6).map((j) => (
                <li
                  key={j.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-hairline-soft py-2.5 text-sm last:border-0"
                >
                  <span className="text-ink">{sayJob(j.type)}</span>
                  <span className="flex items-center gap-4 text-muted">
                    {when(j.createdAt)} <Status value={j.status} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              No job has run yet. The worker creates its first one within a minute of starting.
            </p>
          )
        }
      </Loaded>
    </Panel>
  );
}
/** What can be read from the database. Nothing here is estimated, and what is not measured is named. */
export default function HealthPage() {
  const { data, error, mutate, isValidating } = useApi<{ ops: Ops | null }>('/admin/overview');
  return (
    <>
      <PageHeader
        title="System health"
        description="Whether the work behind the pages is getting done."
        actions={
          <Button size="sm" variant="secondary" busy={isValidating} onClick={() => void mutate()}>
            Check again
          </Button>
        }
      />
      <div className="space-y-5">
        <Loaded {...{ data, error }} retry={mutate}>
          {({ ops }) =>
            ops ? (
              <Signals ops={ops} />
            ) : (
              <p className="text-sm text-muted">Your role does not include system health.</p>
            )
          }
        </Loaded>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Runs />
          <Panel title="What this page does not know">
            <ul className="space-y-3 text-sm text-body">
              <li>
                <b className="block font-semibold text-ink">Errors and response times of the API</b>
                They are in the hosting provider&apos;s monitoring, which is not set up yet.
              </li>
              <li>
                <b className="block font-semibold text-ink">Whether email arrives</b>
                Ask the email provider. AccountsKit hands a message over and is not told what happens next.
              </li>
              <li>
                <b className="block font-semibold text-ink">Backups</b>
                They are made and tested outside of this app.
              </li>
            </ul>
            <p className="mt-4 flex items-start gap-2 border-t border-hairline-soft pt-3 text-caption text-muted">
              <CheckCircle2 size={15} className="mt-px shrink-0" aria-hidden />
              If this page opened, the website, the API and the database answered.
            </p>
          </Panel>
        </div>
      </div>
    </>
  );
}
