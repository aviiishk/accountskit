'use client';
import { useState } from 'react';
import {
  formatMinor,
  minorToText,
  parseMinor,
  TDS_KIND_NAMES,
  TDS_KINDS,
  TDS_RULES,
  type TdsKind,
  type TdsRule,
} from '@accountskit/accounting';
import { Alert, Button, Dialog, Input, Panel, Table, Td } from '@accountskit/ui';
import type { PaperActions } from '@/components/assistant/papers';

const limits = (r: TdsRule) =>
  [
    r.single !== null && `${formatMinor(r.single)} for one bill`,
    r.month !== null && `${formatMinor(r.month)} in a month`,
    r.year !== null && `${formatMinor(r.year)} in the year${r.excess ? ', tax on the rest' : ''}`,
  ]
    .filter(Boolean)
    .join(' or ') || 'None';

/** The rates and limits that this check uses. A person confirms them, because laws change and this program may be wrong. */
export function Rates({ paper, locked, saving, save }: PaperActions<'tds-assistant'>) {
  const { rules, checked, year } = paper.data;
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<TdsKind | null>(null);
  return (
    <div className="mt-6">
      <Panel
        title="Rates and limits"
        note={checked ? 'Checked by a person.' : undefined}
        actions={
          <Button size="sm" variant="tertiary" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Show'}
          </Button>
        }
      >
        {!checked && (
          <Alert tone="warning" title="Compare these with the law before you rely on the result">
            They follow section 393 of the Income-tax Act 2025 as it came into force on 1 April 2026
            {year > 2026 && '. Later changes for this tax year are not included'}. The payment codes and the
            rate without a PAN come from professional articles. Your auditor may know exceptions for you.
          </Alert>
        )}
        {open && (
          <div className="mt-4">
            <Table label="Rates" head={['Kind', 'Section', 'Rate', 'Without PAN', 'Limit', 'Code', '']}>
              {TDS_KINDS.map((k) => {
                const r = rules[k];
                return (
                  <tr key={k}>
                    <Td className="font-semibold text-ink">{TDS_KIND_NAMES[k].name}</Td>
                    <Td className="whitespace-nowrap">{TDS_KIND_NAMES[k].section}</Td>
                    <Td>
                      {r.person === r.other ? `${r.other}%` : `${r.person}% persons, ${r.other}% others`}
                    </Td>
                    <Td>{r.noPan}%</Td>
                    <Td>{limits(r)}</Td>
                    <Td>{r.codePerson === r.codeOther ? r.codeOther : `${r.codePerson}, ${r.codeOther}`}</Td>
                    <Td>
                      {!locked && (
                        <Button size="sm" variant="tertiary" onClick={() => setEdit(k)}>
                          Change<span className="sr-only"> {TDS_KIND_NAMES[k].name}</span>
                        </Button>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </Table>
          </div>
        )}
        {!checked && !locked && (
          <div className="mt-4">
            <Button
              size="sm"
              variant="secondary"
              disabled={saving}
              onClick={() => (open ? void save({ checked: true }) : setOpen(true))}
            >
              {open ? 'I have checked them' : 'Check them now'}
            </Button>
          </div>
        )}
      </Panel>
      <Dialog
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={edit ? TDS_KIND_NAMES[edit].name : ''}
        description="For this check only."
      >
        {edit && (
          <Edit
            key={edit}
            rule={rules[edit]}
            usual={TDS_RULES[edit]}
            saving={saving}
            save={async (r) => {
              if (await save({ rules: { ...rules, [edit]: r } })) setEdit(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

const RATE = /^\d{1,2}(\.\d{1,3})?$/;
function Edit({
  rule,
  usual,
  saving,
  save,
}: {
  rule: TdsRule;
  usual: TdsRule;
  saving: boolean;
  save: (r: TdsRule) => Promise<unknown>;
}) {
  const money = (n: number | null) => (n === null ? '' : minorToText(n));
  const fill = (r: TdsRule) => ({
    person: r.person,
    other: r.other,
    noPan: r.noPan,
    single: money(r.single),
    month: money(r.month),
    year: money(r.year),
    codePerson: r.codePerson,
    codeOther: r.codeOther,
  });
  const [v, setV] = useState(() => fill(rule));
  type Field = keyof typeof v;
  const wrong = (k: Field): string | undefined => {
    if (k === 'person' || k === 'other' || k === 'noPan')
      return RATE.test(v[k]) ? undefined : 'Enter a rate such as 10 or 0.1.';
    if (k === 'codePerson' || k === 'codeOther') return undefined;
    const n = parseMinor(v[k]);
    return v[k] && (n === null || n < 0) ? 'Enter an amount such as 50000.' : undefined;
  };
  const field = (k: Field, label: string) => (
    <Input
      label={label}
      inputMode={k.startsWith('code') ? 'numeric' : 'decimal'}
      maxLength={k.startsWith('code') ? 10 : 20}
      value={v[k]}
      onChange={(e) => setV({ ...v, [k]: e.target.value.trim() })}
      error={wrong(k)}
      className="h-11!"
    />
  );
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if ((Object.keys(v) as Field[]).some(wrong)) return;
        void save({
          ...rule,
          ...v,
          single: v.single ? parseMinor(v.single) : null,
          month: v.month ? parseMinor(v.month) : null,
          year: v.year ? parseMinor(v.year) : null,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {field('person', 'Persons and HUF, %')}
        {field('other', 'Others, %')}
        {field('codePerson', 'Code for persons')}
        {field('codeOther', 'Code for others')}
        {field('noPan', 'Without PAN, at least %')}
        {field('single', 'Limit for one bill')}
        {field('month', 'Limit for a month')}
        {field('year', 'Limit for the year')}
      </div>
      <p className="text-caption text-muted">
        An empty limit does not count. Without any limit, tax is due from the first rupee.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="tertiary" onClick={() => setV(fill(usual))}>
          Put back the usual ones
        </Button>
        <Button size="sm" type="submit" busy={saving} disabled={saving}>
          Save
        </Button>
      </div>
    </form>
  );
}
