'use client';
import { CloudOff, UserX } from 'lucide-react';
import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Company, CustomerPermission, Me, WorkspaceSummary } from '@accountskit/contracts';
import { authAction, useApi } from '@accountskit/auth/client';
import { AuthHeader, AuthLayout, Button, Late, ShellWaiting } from '@accountskit/ui';

/** Seen once by each person, so the other pages do not load it. */
const Onboarding = lazy(() => import('./onboarding').then((m) => ({ default: m.Onboarding })));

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

/** Instead of the app: the account is suspended, or its data did not arrive. */
function Stopped({
  suspended = false,
  text,
  again,
}: {
  suspended?: boolean;
  text: string;
  again: () => void;
}) {
  return (
    <AuthLayout>
      <div className="space-y-6" role="alert">
        <AuthHeader
          icon={suspended ? UserX : CloudOff}
          tone="danger"
          title={suspended ? 'Account suspended' : 'AccountsKit did not load'}
        >
          {text}
        </AuthHeader>
        <div className="space-y-3">
          <Button className="w-full" onClick={again}>
            Try again
          </Button>
          <Button className="w-full" variant="secondary" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </div>
    </AuthLayout>
  );
}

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
      <Stopped
        suspended={error.code === 'ACCOUNT_SUSPENDED'}
        text={error.message}
        again={() => void mutate()}
      />
    );
  if (!me) return <ShellWaiting />;
  if (!value)
    return (
      <Late failed={<Stopped text="Check your connection." again={() => window.location.reload()} />}>
        <Suspense fallback={<ShellWaiting />}>
          <Onboarding
            me={me}
            done={(id) => {
              setWs(id);
              return mutate();
            }}
          />
        </Suspense>
      </Late>
    );
  return <WorkspaceContext value={value}>{children}</WorkspaceContext>;
}
