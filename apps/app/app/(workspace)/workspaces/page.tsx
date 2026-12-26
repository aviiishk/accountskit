'use client';
import { useState } from 'react';
import { CUSTOMER_ROLES } from '@accountskit/contracts';
import { api, useForm } from '@accountskit/auth/client';
import { Alert, Button, Card, Confirm, Dialog, Input, PageHeader, Status, useToast } from '@accountskit/ui';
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
            New workspace
          </Button>
        }
      />
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {me.workspaces.map((w) => (
          <li key={w.id}>
            <Card className={w.id === ws.id ? 'border-primary!' : ''}>
              <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 text-md font-semibold break-words">{w.name}</h2>
                <Status value={w.status} />
              </div>
              <p className="mt-1.5 text-sm text-muted">
                {CUSTOMER_ROLES[w.role].name} · {w.companies.length}{' '}
                {w.companies.length === 1 ? 'company' : 'companies'}
              </p>
              <div className="mt-4 flex min-h-11 flex-wrap items-center gap-2">
                {w.id === ws.id ? (
                  <>
                    <span className="text-sm font-semibold text-primary-pressed">Current workspace</span>
                    {can('workspace.update') && (
                      <Button size="sm" variant="tertiary" onClick={() => setDialog('rename')}>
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
