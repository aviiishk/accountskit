'use client';
import { useForm } from '@accountskit/auth/client';
import { useMemo } from 'react';
import type { Company } from '@accountskit/contracts';
import { Alert, Button, Input, Select } from '@accountskit/ui';

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2024, i, 1)).toLocaleString('en', { month: 'long', timeZone: 'UTC' }),
);
function regions() {
  const names = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const skip = new Set(['EU', 'EZ', 'UN', 'ZZ', 'XA', 'XB', 'QO', 'AC', 'CP', 'CQ', 'DG', 'EA', 'IC', 'TA']);
  const found: [string, string][] = [];
  for (const a of letters)
    for (const b of letters) {
      const n = skip.has(a + b) ? undefined : names.of(a + b);
      if (n) found.push([a + b, n]);
    }
  return found.sort((x, y) => x[1].localeCompare(y[1]));
}

export type CompanyInput = Pick<
  Company,
  'name' | 'legalName' | 'gstin' | 'countryCode' | 'currency' | 'timezone' | 'fyStartMonth'
>;
export function CompanyForm({
  company,
  action,
  submit,
  onCancel,
}: {
  company?: Company;
  action: string;
  submit: (c: CompanyInput) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const lists = useMemo(() => {
    const zones = Intl.supportedValuesOf('timeZone').map((z) => (z === 'Asia/Calcutta' ? 'Asia/Kolkata' : z));
    return {
      regions: regions(),
      currencies: Intl.supportedValuesOf('currency'),
      zones: [...new Set([...zones, 'UTC', ...(company ? [company.timezone] : [])])].sort(),
    };
  }, [company]);
  const f = useForm((d) => {
    const text = (k: string) => String(d.get(k) ?? '').trim();
    return submit({
      name: text('name'),
      legalName: text('legalName') || null,
      gstin: text('gstin') || null,
      countryCode: text('countryCode'),
      currency: text('currency'),
      timezone: text('timezone'),
      fyStartMonth: Number(text('fyStartMonth')),
    });
  });
  return (
    <form method="post" onSubmit={f.onSubmit} className="space-y-5">
      {f.message && (
        <Alert tone="danger">
          {f.code === 'CONFLICT' ? 'A company with this name already exists.' : f.message}
        </Alert>
      )}
      <Input
        label="Company name"
        name="name"
        required
        minLength={2}
        maxLength={120}
        defaultValue={company?.name}
        error={f.fields.name}
        autoComplete="organization"
      />
      <Input
        label="Legal name (optional)"
        name="legalName"
        minLength={2}
        maxLength={200}
        defaultValue={company?.legalName ?? ''}
        error={f.fields.legalName}
      />
      <Input
        label="GSTIN (optional)"
        name="gstin"
        maxLength={20}
        defaultValue={company?.gstin ?? ''}
        error={f.fields.gstin}
        hint="The tools use it to tell your own registration from that of a supplier."
        autoComplete="off"
        spellCheck={false}
        className="uppercase"
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <Select
          label="Country"
          name="countryCode"
          defaultValue={company?.countryCode ?? 'IN'}
          error={f.fields.countryCode}
        >
          {lists.regions.map(([c, n]) => (
            <option key={c} value={c}>
              {n}
            </option>
          ))}
        </Select>
        <Select
          label="Currency"
          name="currency"
          defaultValue={company?.currency ?? 'INR'}
          error={f.fields.currency}
        >
          {lists.currencies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <Select
          label="Time zone"
          name="timezone"
          defaultValue={company?.timezone ?? 'Asia/Kolkata'}
          error={f.fields.timezone}
        >
          {lists.zones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </Select>
        <Select
          label="Financial year starts in"
          name="fyStartMonth"
          defaultValue={company?.fyStartMonth ?? 4}
          error={f.fields.fyStartMonth}
        >
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="tertiary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" busy={f.busy}>
          {action}
        </Button>
      </div>
    </form>
  );
}
