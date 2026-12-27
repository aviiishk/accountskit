'use client';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { CUSTOMER_ROLES } from '@accountskit/contracts';
import { api, useForm } from '@accountskit/auth/client';
import {
  Alert,
  Badge,
  Button,
  Card,
  Confirm,
  Dialog,
  Initials,
  Input,
  PageHeader,
  Status,
  useToast,
} from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

export default function Workspaces() {
  const { me, ws, can, selectWorkspace, refresh } = useWorkspace();
  const [dialog, setDialog] = useState<'create' | 'rename' | null>(null);
  const [leaving, setLeaving] = useState(false);
  const toast = useToast();
  const f = useForm(async (d) => {
    const name = d.get('name');
    if (dialog === 'rename') await api('PATCH', `/workspaces/${ws.id}`, { name });
    const made = dialog === 'create' ? await api<{ id: string }>('POST', '/workspaces', { name }) : null;
    await refresh();
    setDialog(null);
    toast(made ? 'Workspace created' : 'Workspace renamed');
    if (made) selectWorkspace(made.id);
  });
  return (
    <>
      <PageHeader
        title="Workspaces"
        description="Each workspace keeps its own companies, members, documents and plan."
        actions={
          <Button size="sm" onClick={() => setDialog('create')}>
            <Plus size={16} aria-hidden />
            New workspace
          </Button>
        }
      />
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 min-[1500px]:grid-cols-3">
        {me.workspaces.map((w) => (
          <li key={w.id}>
            <Card className="flex h-full flex-col">
              <div className="flex items-start gap-3">
                <Initials name={w.name} />
                <div className="min-w-0 flex-1">
                  <h2 className="text-[15px] leading-6 font-semibold break-words">{w.name}</h2>
                  <p className="text-[13px] text-muted">
                    {CUSTOMER_ROLES[w.role].name} · {w.companies.length}{' '}
                    {w.companies.length === 1 ? 'company' : 'companies'}
                  </p>
                </div>
                {w.id === ws.id ? <Badge tone="info">Current</Badge> : <Status value={w.status} />}
              </div>
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
                {w.id === ws.id ? (
                  <>
                    {can('workspace.update') && (
                      <Button size="sm" variant="secondary" onClick={() => setDialog('rename')}>
                        Rename
                      </Button>
                    )}
                    <Button size="sm" variant="tertiary" onClick={() => setLeaving(true)}>
                      Leave
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => selectWorkspace(w.id)}>
                    Switch to this
                  </Button>
                )}
              </div>
            </Card>
          </li>
        ))}
      </ul>
      <Dialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={dialog === 'rename' ? 'Rename workspace' : 'New workspace'}
      >
        <form method="post" onSubmit={f.onSubmit} className="space-y-5">
          {f.message && <Alert tone="danger">{f.message}</Alert>}
          <Input
            label="Workspace name"
            name="name"
            required
            minLength={2}
            maxLength={80}
            defaultValue={dialog === 'rename' ? ws.name : ''}
            error={f.fields.name}
          />
          <div className="flex justify-end">
            <Button type="submit" busy={f.busy}>
              {dialog === 'rename' ? 'Save' : 'Create workspace'}
            </Button>
          </div>
        </form>
      </Dialog>
      <Confirm
        open={leaving}
        onClose={() => setLeaving(false)}
        danger
        title={`Leave ${ws.name}?`}
        body="You lose access at once. What you added stays there, and only a new invitation lets you back in."
        action="Leave workspace"
        onConfirm={async () => {
          await api('POST', `/workspaces/${ws.id}/leave`);
          await refresh();
          toast('You left the workspace');
        }}
      />
    </>
  );
}
