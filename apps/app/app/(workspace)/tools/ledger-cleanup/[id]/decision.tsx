'use client';
import { useDeferredValue, useId, useMemo, useState } from 'react';
import {
  LEDGER_FINDINGS,
  LEDGER_STEPS,
  sumMinor,
  TALLY_GROUPS,
  type LedgerPlan,
  type LedgerRow,
} from '@accountskit/accounting';
import { Alert, Button, Input, Select, Textarea } from '@accountskit/ui';
import type { PaperActions } from '@/components/assistant/papers';
import { balance } from './page';

/** What was found about one ledger, and what to do with it. */
export function Decision({
  row,
  close,
  paper,
  locked,
  saving,
  save,
}: PaperActions<'ledger-cleanup'> & { row: LedgerRow; close: () => void }) {
  const { ledgers, plans, sided } = paper.data;
  const { ledger, plan, suggestion } = row;
  const start = plan ?? suggestion;
  const [step, setStep] = useState<LedgerPlan['do'] | ''>(start?.do ?? '');
  const [into, setInto] = useState(start?.do === 'merge' ? (start.to ?? '') : '');
  const [name, setName] = useState((start?.do === 'change' && start.to) || ledger.name);
  const [group, setGroup] = useState((start?.do === 'change' && start.group) || ledger.group);
  const [note, setNote] = useState(plan?.note ?? '');
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState(false);
  const ids = useId();

  const byName = useMemo(() => new Map(ledgers.map((l) => [l.name.toLowerCase(), l])), [ledgers]);
  const typed = useDeferredValue(into.trim().toLowerCase());
  const offers = useMemo(
    () =>
      (typed ? ledgers.filter((l) => l !== ledger && l.name.toLowerCase().includes(typed)) : ledgers).slice(
        0,
        30,
      ),
    [ledgers, ledger, typed],
  );
  const groups = useMemo(
    () => [...new Set([...Object.keys(TALLY_GROUPS), ...ledgers.map((l) => l.group).filter(Boolean)])].sort(),
    [ledgers],
  );
  const target = byName.get(into.trim().toLowerCase());
  const newName = name.trim() && name.trim() !== ledger.name ? name.trim() : null;
  const newGroup = group.trim() && group.trim() !== ledger.group ? group.trim() : null;
  const wrong =
    step === 'merge'
      ? !target
        ? 'Choose a ledger from this list.'
        : target.name === ledger.name
          ? 'Choose another ledger.'
          : ''
      : step === 'change' && !newName && !newGroup
        ? 'Change the name or the group.'
        : '';

  const done = (ok: boolean) => (ok ? close() : setFailed(true));
  const keepPlans = (change: Record<string, LedgerPlan | null>) => {
    const next = { ...plans, ...change };
    return Object.fromEntries(Object.entries(next).filter((e): e is [string, LedgerPlan] => e[1] !== null));
  };
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setTried(true);
        if (!step || wrong) return;
        const p: LedgerPlan = {
          do: step,
          to: step === 'merge' ? target!.name : step === 'change' ? newName : null,
          group: step === 'change' ? newGroup : null,
          note: note.trim(),
        };
        done(await save({ plans: keepPlans({ [ledger.name]: p }) }));
      }}
    >
      {row.findings.length > 0 && (
        <ul className="space-y-2 rounded-md border border-hairline p-4 text-sm">
          {row.findings.map((f, i) => (
            <li key={i} className="break-words">
              <b className="block text-ink">{LEDGER_FINDINGS[f.kind]}</b>
              {f.text}
            </li>
          ))}
        </ul>
      )}
      <Select
        label="What to do"
        value={step}
        disabled={locked}
        onChange={(e) => setStep(e.target.value as LedgerPlan['do'] | '')}
        className="h-11!"
      >
        <option value="">Not decided</option>
        {(Object.keys(LEDGER_STEPS) as LedgerPlan['do'][]).map((k) => (
          <option key={k} value={k}>
            {LEDGER_STEPS[k]}
          </option>
        ))}
      </Select>
      {step === 'merge' && (
        <>
          <Input
            label="Ledger that stays"
            list={`${ids}-ledgers`}
            autoComplete="off"
            value={into}
            maxLength={200}
            disabled={locked}
            onChange={(e) => setInto(e.target.value)}
            error={tried && wrong ? wrong : undefined}
            className="h-11!"
          />
          <datalist id={`${ids}-ledgers`}>
            {offers.map((l) => (
              <option key={l.name} value={l.name}>
                {l.group}
              </option>
            ))}
          </datalist>
          {target && target.name !== ledger.name && (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
              {[
                ['Group', target.group || 'No group'],
                ['GSTIN', target.gstin || 'None'],
                ['Balance', balance(target.closing, sided)],
                [
                  'Together',
                  sided && target.closing !== null && ledger.closing !== null
                    ? balance(sumMinor([target.closing, ledger.closing]), sided)
                    : '',
                ],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{k}</dt>
                    <dd className="break-words text-ink">{v}</dd>
                  </div>
                ))}
            </dl>
          )}
        </>
      )}
      {step === 'change' && (
        <>
          <Input
            label="Name"
            value={name}
            maxLength={200}
            disabled={locked}
            onChange={(e) => setName(e.target.value)}
            error={tried && wrong ? wrong : undefined}
            className="h-11!"
          />
          <Input
            label="Group"
            list={`${ids}-groups`}
            autoComplete="off"
            value={group}
            maxLength={120}
            disabled={locked}
            onChange={(e) => setGroup(e.target.value)}
            className="h-11!"
          />
          <datalist id={`${ids}-groups`}>
            {groups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </>
      )}
      <Textarea
        label="Note"
        rows={2}
        maxLength={500}
        value={note}
        disabled={locked}
        onChange={(e) => setNote(e.target.value)}
      />
      {row.warning && <Alert tone={row.status === 'blocked' ? 'danger' : 'warning'}>{row.warning}</Alert>}
      {failed && <Alert tone="danger">This was not saved. Close this window to see why.</Alert>}
      {!locked && (
        <div className="flex flex-wrap justify-end gap-2">
          {plan && (
            <Button
              size="sm"
              variant="tertiary"
              disabled={saving}
              onClick={async () => done(await save({ plans: keepPlans({ [ledger.name]: null }) }))}
            >
              Take back
            </Button>
          )}
          {step === 'merge' && target && target.name !== ledger.name && (
            <Button
              size="sm"
              variant="tertiary"
              disabled={saving}
              onClick={async () => {
                const other: LedgerPlan = { do: 'merge', to: ledger.name, group: null, note: '' };
                const keep: LedgerPlan = { do: 'keep', to: null, group: null, note: note.trim() };
                done(await save({ plans: keepPlans({ [target.name]: other, [ledger.name]: keep }) }));
              }}
            >
              Keep this one instead
            </Button>
          )}
          <Button size="sm" type="submit" busy={saving} disabled={saving || !step}>
            Save
          </Button>
        </div>
      )}
    </form>
  );
}
