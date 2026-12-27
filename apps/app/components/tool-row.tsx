'use client';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Tool } from '@accountskit/contracts';
import { api } from '@accountskit/auth/client';
import { buttonClass, cx, Status, Switch, ToolIcon, useToast } from '@accountskit/ui';
import { useSWRConfig } from 'swr';
import { TOOL_FACTS } from '@/lib/tools';
import { useWorkspace } from './workspace';

const WHY: Record<Exclude<Tool['state'], 'available'>, string> = {
  not_installed: 'Switched off',
  not_entitled: 'Not in your plan',
  maintenance: 'Under maintenance',
  no_permission: 'Not for your role',
};

/** One tool in the index: what it settles, what goes in and comes out, and whether it can be opened now. */
export function ToolRow({ tool, open: waiting }: { tool: Tool; open: number }) {
  const { ws, company, can } = useWorkspace();
  const { mutate } = useSWRConfig();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const needsCompany = tool.state === 'available' && tool.companyScoped && !company;
  const open = tool.state === 'available' && !needsCompany;
  const facts = TOOL_FACTS[tool.slug];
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
    <li className="group relative grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 border-t border-hairline py-4 transition-colors duration-150 first:border-t-0 md:px-4 xl:grid-cols-[2.75rem_minmax(0,1.15fr)_minmax(0,1fr)_auto]">
      <span
        className={cx(
          'grid size-11 place-items-center rounded-sm',
          open ? 'bg-primary-light text-primary' : 'bg-surface-sunken text-muted',
        )}
      >
        <ToolIcon name={tool.iconKey} size={21} />
      </span>
      <div className="min-w-0">
        <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] leading-6 font-semibold">
          <span className="text-pretty">{tool.name}</span>
          {tool.lifecycle !== 'active' && <Status value={tool.lifecycle} />}
        </h3>
        <p className="mt-0.5 text-sm text-pretty">{facts?.line ?? tool.description}</p>
        {waiting > 0 && open && (
          <p className="mt-1 text-[13px] font-semibold text-warning-deep">
            {waiting === 1 ? 'One result is open' : `${waiting} results are open`}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-1 text-sm text-[#b91c1c]">
            {error}
          </p>
        )}
      </div>
      {facts && (
        <dl className="text-[13px] leading-5 max-xl:col-start-2 max-xl:row-start-2 max-sm:hidden">
          {(
            [
              ['Reads', facts.reads],
              ['Gives', facts.gives],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="flex gap-2.5">
              <dt className="w-10 shrink-0 text-muted">{k}</dt>
              <dd className="min-w-0">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex items-center justify-end gap-4 max-sm:col-span-2 max-sm:col-start-2 max-sm:justify-between xl:col-start-4">
        {open ? (
          <Link href={`/tools/${tool.slug}`} className={buttonClass('secondary', 'sm', 'max-sm:order-first')}>
            Open<span className="sr-only"> {tool.name}</span>
            <ArrowRight
              size={16}
              className="transition-[translate] duration-200 ease-ak group-hover:translate-x-0.5"
              aria-hidden
            />
          </Link>
        ) : needsCompany ? (
          <Link href="/companies" className={buttonClass('secondary', 'sm', 'max-sm:order-first')}>
            Add a company
          </Link>
        ) : (
          <p className="flex min-h-9 items-center text-[13px] text-muted">
            {WHY[tool.state as keyof typeof WHY]}
          </p>
        )}
        {can('tools.manage') &&
          (tool.state !== 'not_entitled' ? (
            <Switch
              label={`${tool.name} for this workspace`}
              checked={tool.installed}
              disabled={busy}
              onChange={toggle}
            />
          ) : (
            <span className="w-11 max-sm:hidden" aria-hidden />
          ))}
      </div>
    </li>
  );
}
