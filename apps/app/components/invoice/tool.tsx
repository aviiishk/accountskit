'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { useApi } from '@accountskit/auth/client';
import type { LedgerSettings } from '@accountskit/accounting';
import type { Company } from '@accountskit/contracts';
import { Loading } from '@accountskit/ui';
import { useLaunch } from '@/components/launch';
import { ToolProblem } from '@/components/tool-problem';
import { useWorkspace } from '@/components/workspace';

export const HOME = '/tools/invoice-to-accounting';
interface Tool {
  company: Company;
  /** The API path of this company's invoices. */
  base: string;
  /** Address of the reader's frame. Null for people who may read invoices but not work on them. */
  reader: string | null;
  settings: LedgerSettings;
  reloadSettings: () => Promise<unknown>;
}
const ToolContext = createContext<Tool | null>(null);
export const useInvoiceTool = () => useContext(ToolContext)!;

export function InvoiceTool({ children }: { children: ReactNode }) {
  const { ws, company } = useWorkspace();
  const { works, src, error } = useLaunch('invoice-to-accounting');
  const books = company && `/workspaces/${ws.id}/companies/${company.id}`;
  const settings = useApi<LedgerSettings>(books && `${books}/invoice-settings`);
  const problem = !company
    ? 'Add a company first. Invoices belong to the books of one company.'
    : (error ?? (settings.data ? null : settings.error?.message));
  if (problem) return <ToolProblem company={company}>{problem}</ToolProblem>;
  if (!settings.data || (works && !src)) return <Loading />;
  return (
    <ToolContext
      value={{
        company: company!,
        base: `${books}/invoices`,
        reader: src,
        settings: settings.data,
        reloadSettings: () => settings.mutate(),
      }}
    >
      {/* Another company is another set of books: nothing of the last one may stay on the page. */}
      <div key={company!.id}>{children}</div>
    </ToolContext>
  );
}
