'use client';
import { ArrowRight, Building2, FileInput, FileOutput } from 'lucide-react';
import { useState } from 'react';
import type { Tool } from '@accountskit/contracts';
import { api } from '@accountskit/auth/client';
import { ButtonLink, Card, cx, Status, Switch, ToolIcon, useToast } from '@accountskit/ui';
import { useSWRConfig } from 'swr';
import { useWorkspace } from './workspace';

const WHY: Record<Exclude<Tool['state'], 'available'>, string> = {
  not_installed: 'This tool is switched off for the workspace.',
  not_entitled: 'Your plan does not include this tool.',
  maintenance: 'This tool is under maintenance.',
  no_permission: 'Your role cannot open this tool.',
};

/** What each tool reads and what it gives back. A tool that is not listed simply shows no such lines. */
const FILES: Record<string, [string, string]> = {
  'statement-to-tally': ['PDF, Excel or CSV statement', 'Tally XML, Excel or CSV'],
  'invoice-to-accounting': ['PDF or photo of the invoice', 'Tally XML or CSV'],
  'bank-reconciliation': ['Bank statement and bank ledger', 'CSV'],
  'gst-reconciliation': ['GSTR-2B and purchase register', 'CSV'],
  'tds-assistant': ['List of bills or payments', 'CSV'],
  'ledger-cleanup': ['List of ledgers', 'CSV'],
};

export function ToolCard({ tool }: { tool: Tool }) {
  const { ws, company, can } = useWorkspace();
  const { mutate } = useSWRConfig();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const needsCompany = tool.state === 'available' && tool.companyScoped && !company;
  const toggle = async (enabled: boolean) => {
    setBusy(true);
    setError('');
    try {
      await api('PUT', `/workspaces/${ws.id}/tools/${tool.slug}/installation`, { enabled });
      await mutate(`/workspaces/${ws.id}/tools`);
      toast(`${tool.name} is ${enabled ? 'on' : 'off'}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const open = tool.state === 'available' && !needsCompany;
  const files = FILES[tool.slug];
  return (
    <Card className="group flex h-full flex-col">
      <div className="flex items-start gap-3.5">
        <span
          className={cx(
            'grid size-11 shrink-0 place-items-center rounded-sm',
            open ? 'bg-primary-light text-primary' : 'bg-surface-sunken text-muted',
          )}
        >
          <ToolIcon name={tool.iconKey} size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] leading-6 font-semibold text-pretty">{tool.name}</h2>
          <p className="flex min-h-5 items-center gap-2 text-caption text-muted">
            {tool.category}
            {tool.lifecycle !== 'active' && <Status value={tool.lifecycle} />}
          </p>
        </div>
        {can('tools.manage') && tool.state !== 'not_entitled' && (
          <Switch
            label={`${tool.name} for this workspace`}
            checked={tool.installed}
            disabled={busy}
            onChange={toggle}
          />
        )}
      </div>
      <p className="mt-3.5 text-sm text-pretty text-body">{tool.description}</p>
      {files && (
        <dl className="mt-4 space-y-1.5 text-[13px] text-muted">
          <div className="flex items-center gap-2">
            <FileInput size={15} className="shrink-0" aria-hidden />
            <dt className="sr-only">Reads</dt>
            <dd>{files[0]}</dd>
          </div>
          <div className="flex items-center gap-2">
            <FileOutput size={15} className="shrink-0" aria-hidden />
            <dt className="sr-only">Gives</dt>
            <dd>{files[1]}</dd>
          </div>
        </dl>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-[#b91c1c]">
          {error}
        </p>
      )}
      <div className="mt-auto pt-5">
        {open ? (
          <ButtonLink href={`/tools/${tool.slug}`} size="sm" variant="secondary" className="w-full">
            Open{' '}
            <ArrowRight
              size={16}
              className="transition-[translate] duration-200 ease-ak group-hover:translate-x-0.5"
              aria-hidden
            />
          </ButtonLink>
        ) : needsCompany ? (
          <ButtonLink href="/companies" size="sm" variant="secondary" className="w-full">
            <Building2 size={16} aria-hidden />
            Add a company to use this tool
          </ButtonLink>
        ) : (
          <p className="flex min-h-9 items-center text-sm text-muted">
            {WHY[tool.state as keyof typeof WHY]}
          </p>
        )}
      </div>
    </Card>
  );
}
