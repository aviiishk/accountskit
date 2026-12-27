'use client';
import { useState } from 'react';
import { PLATFORM_ROLES, type PlatformRole } from '@accountskit/contracts';
import { api, useApi, useForm } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  Confirm,
  Dialog,
  Input,
  Loaded,
  onDay,
  PageHeader,
  Select,
  Table,
  Td,
  Textarea,
  useToast,
} from '@accountskit/ui';
import { useAdmin } from '@/components/admin-shell';
import { RoleMatrix } from '@/components/role-matrix';

interface Assignment {
  id: string;
  userId: string;
  email: string;
  role: PlatformRole;
  reason: string;
  grantedAt: string;
  grantedBy: string | null;
}
export default function Access() {
  const { me } = useAdmin();
  const { data, error, mutate } = useApi<Assignment[]>('/admin/access');
  const [adding, setAdding] = useState(false);
  const [revoke, setRevoke] = useState<Assignment | null>(null);
  const toast = useToast();
  const f = useForm(async (d) => {
    await api('POST', '/admin/access', {
      email: d.get('email'),
      role: d.get('role'),
      reason: d.get('reason'),
    });
    await mutate();
    setAdding(false);
    toast('Role granted');
  });
  return (
    <>
      <PageHeader
        title="Access and roles"
        description="Staff roles are separate from the roles in a workspace. Nobody can change their own."
        actions={
          <Button size="sm" onClick={() => setAdding(true)}>
            Grant a role
          </Button>
        }
      />
      <Loaded {...{ data, error }} retry={mutate}>
        {(list) => (
          <Table label="Platform roles" head={['Person', 'Role', 'Reason', 'Granted', '']}>
            {list.map((a) => (
              <tr key={a.id}>
                <Td className="font-semibold break-words text-ink">{a.email}</Td>
                <Td className="whitespace-nowrap">{PLATFORM_ROLES[a.role].name}</Td>
                <Td className="max-w-sm break-words">{a.reason}</Td>
                <Td>
                  {onDay(a.grantedAt)}
                  <span className="block text-caption text-muted">by {a.grantedBy ?? 'command line'}</span>
                </Td>
                <Td className="text-right">
                  {a.userId === me.user.id ? (
                    <span className="text-caption text-muted">You</span>
                  ) : (
                    <Button
                      size="sm"
                      variant="tertiary"
                      aria-label={`Revoke ${PLATFORM_ROLES[a.role].name} from ${a.email}`}
                      onClick={() => setRevoke(a)}
                    >
                      Revoke
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Loaded>
      <section className="mt-8">
        <h2 className="text-md font-semibold">What each role can do</h2>
        <p className="mt-1 mb-3 max-w-3xl text-sm text-muted">
          No role opens a customer&apos;s documents, statements or working papers.
        </p>
        <RoleMatrix />
      </section>
      <Dialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Grant a role"
        description="The person must already have an AccountsKit account with two-step verification turned on."
      >
        <form method="post" onSubmit={f.onSubmit} className="space-y-5">
          {f.message && (
            <Alert tone="danger">{f.code === 'CONFLICT' ? 'They already have this role.' : f.message}</Alert>
          )}
          <Input label="Email" name="email" type="email" required error={f.fields.email} />
          <Select label="Role" name="role" defaultValue="support_admin">
            {Object.entries(PLATFORM_ROLES).map(([k, r]) => (
              <option key={k} value={k}>
                {r.name}
              </option>
            ))}
          </Select>
          <Textarea
            label="Reason"
            name="reason"
            required
            minLength={5}
            maxLength={500}
            hint="Saved in the audit log."
            error={f.fields.reason}
          />
          <div className="flex justify-end">
            <Button type="submit" busy={f.busy}>
              Grant role
            </Button>
          </div>
        </form>
      </Dialog>
      <Confirm
        open={revoke !== null}
        onClose={() => setRevoke(null)}
        danger
        askReason
        title={`Revoke ${revoke ? PLATFORM_ROLES[revoke.role].name : ''}?`}
        body={`${revoke?.email} loses these permissions on their next request.`}
        action="Revoke"
        onConfirm={async (reason) => {
          await api('POST', `/admin/access/${revoke!.id}/revoke`, { reason });
          await mutate();
          toast('Role revoked');
        }}
      />
    </>
  );
}
