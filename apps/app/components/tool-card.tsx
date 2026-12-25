'use client';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import type { Tool } from '@accountskit/contracts';
import { api } from '@accountskit/auth/client';
import { Badge, ButtonLink, Card, Status, Switch, ToolIcon, useToast } from '@accountskit/ui';
import { useSWRConfig } from 'swr';
import { useWorkspace } from './workspace';

const WHY: Record<Exclude<Tool['state'], 'available'>, string> = {
  not_installed: 'This tool is switched off for the workspace.',
  not_entitled: 'Your plan does not include this tool.',
  maintenance: 'This tool is under maintenance.',
  no_permission: 'Your role cannot open this tool.',
};

export function ToolCard({ tool, manage = false }: { tool: Tool; manage?: boolean }) {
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
  return (
    <Card className="group flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-12 place-items-center rounded-sm bg-primary-light text-primary transition-transform duration-200 ease-ak group-hover:-translate-y-0.5">
          <ToolIcon name={tool.iconKey} />
        </span>
        <div className="flex items-center gap-1.5">
          <Badge>{tool.category}</Badge>
          {tool.lifecycle !== 'active' && <Status value={tool.lifecycle} />}
        </div>
      </div>
      <h3 className="mt-4 text-md font-semibold">{tool.name}</h3>
      <p className="mt-1.5 flex-1 text-sm text-muted">{tool.description}</p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-[#b91c1c]">
          {error}
        </p>
      )}
      <div className="mt-5 flex min-h-11 items-center justify-between gap-3">
        {tool.state === 'available' && !needsCompany ? (
          <ButtonLink href={`/tools/${tool.slug}`} size="sm">
            Open{' '}
            <ArrowRight
              size={16}
              className="transition-transform duration-200 group-hover:translate-x-0.5"
              aria-hidden
            />
          </ButtonLink>
        ) : (
          <p className="text-sm text-body">
            {needsCompany ? 'Add a company to use this tool.' : WHY[tool.state as keyof typeof WHY]}
          </p>
        )}
        {manage && can('tools.manage') && tool.state !== 'not_entitled' && (
          <Switch
            label={`${tool.name} for this workspace`}
            checked={tool.installed}
            disabled={busy}
            onChange={toggle}
          />
        )}
      </div>
    </Card>
  );
}
