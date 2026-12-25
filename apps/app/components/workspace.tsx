'use client';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Company, CustomerPermission, Me, WorkspaceSummary } from '@accountskit/contracts';
import { authAction, useApi } from '@accountskit/auth/client';
import { Alert, Button, Loading } from '@accountskit/ui';
import { Onboarding } from './onboarding';

interface Context {
  me: Me;
  ws: WorkspaceSummary;
  company: Company | null;
  /** For showing or hiding controls only. The API decides again on every request. */
  can: (p: CustomerPermission) => boolean;
  selectWorkspace: (id: string) => void;
  selectCompany: (id: string) => void;
  refresh: () => Promise<unknown>;
}
const WorkspaceContext = createContext<Context | null>(null);
export const useWorkspace = () => useContext(WorkspaceContext)!;
export async function signOut() {
  await authAction('sign-out').catch(() => {});
  window.location.assign('/sign-in');
}

const recall = (key: string) => (typeof window === 'undefined' ? null : localStorage.getItem(key));
const recallCompanies = (): Record<string, string> => {
  try {
    return JSON.parse(recall('ak.companies') ?? '{}') ?? {};
  } catch {
    return {};
  }
};

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { data: me, error, mutate } = useApi<Me>('/me');
  const [wsId, setWs] = useState<string | null>(() => recall('ak.workspace'));
  const [companies, setCompanies] = useState(recallCompanies);
  const ws = me?.workspaces.find((w) => w.id === wsId) ?? me?.workspaces[0];
  useEffect(() => {
    if (ws) localStorage.setItem('ak.workspace', ws.id);
  }, [ws]);

  const value = useMemo<Context | null>(() => {
    if (!me || !ws) return null;
    const active = ws.companies.filter((c) => c.status === 'active');
    return {
      me,
      ws,
      company: active.find((c) => c.id === companies[ws.id]) ?? active[0] ?? null,
      can: (p) => ws.status === 'active' && ws.permissions.includes(p),
      selectWorkspace: setWs,
      selectCompany: (id) => {
        const next = { ...companies, [ws.id]: id };
        setCompanies(next);
        localStorage.setItem('ak.companies', JSON.stringify(next));
      },
      refresh: () => mutate(),
    };
  }, [me, ws, companies, mutate]);

  if (error && !me)
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 pt-[15vh]">
        <Alert
          tone="danger"
          title={error.code === 'ACCOUNT_SUSPENDED' ? 'Account suspended' : 'AccountsKit did not load'}
        >
          {error.message}
        </Alert>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => void mutate()}>
            Try again
          </Button>
          <Button size="sm" variant="tertiary" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </div>
    );
  if (!me)
    return (
      <div className="mx-auto max-w-3xl px-4 pt-24">
        <Loading rows={4} />
      </div>
    );
  if (!value)
    return (
      <Onboarding
        me={me}
        done={(id) => {
          setWs(id);
          return mutate();
        }}
      />
    );
  return <WorkspaceContext value={value}>{children}</WorkspaceContext>;
}
