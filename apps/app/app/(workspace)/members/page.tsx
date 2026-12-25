'use client';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { CUSTOMER_ROLES, type CustomerRole, type Invitation, type Member } from '@accountskit/contracts';
import { api, useApi, useForm } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  Confirm,
  Dialog,
  Input,
  PageHeader,
  Select,
  Table,
  Td,
  useToast,
  Loaded,
  when,
} from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

const WHOLE: CustomerRole[] = ['workspace_owner', 'workspace_admin'];

export default function Members() {
  const { me, ws, can } = useWorkspace();
  const base = `/workspaces/${ws.id}`;
  const members = useApi<Member[]>(`${base}/members`);
  const invites = useApi<Invitation[]>(`${base}/invitations`);
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [edit, setEdit] = useState<Member | null>(null);
  const [remove, setRemove] = useState<Member | null>(null);
  const toast = useToast();
  const roles = (Object.keys(CUSTOMER_ROLES) as CustomerRole[]).filter(
    (r) => r !== 'workspace_owner' || ws.role === 'workspace_owner',
  );
  const invite = useForm(async (d) => {
    const r = await api<{ url: string }>('POST', `${base}/invitations`, {
      email: d.get('email'),
      role: d.get('role'),
    });
    setLink({ email: String(d.get('email')), url: r.url });
    setCopied(false);
    await invites.mutate();
  });
  return (
    <>
      <PageHeader
        title="Members"
        description="Who can use this workspace, and what they can do."
        actions={
          can('workspace.members.invite') && (
            <Button
              size="sm"
              onClick={() => {
                setLink(null);
                setInviting(true);
              }}
            >
              Invite someone
            </Button>
          )
        }
      />
      <Loaded data={members.data} error={members.error} retry={members.mutate}>
        {(list) => (
          <Table label="Members" head={['Person', 'Role', 'Companies', 'Joined', '']}>
            {list.map((m) => (
              <tr key={m.id}>
                <Td>
                  <b className="font-semibold text-ink">{m.fullName ?? m.email}</b>
                  {m.userId === me.user.id && <span className="text-muted"> (you)</span>}
                  {m.fullName && <span className="block text-caption text-muted">{m.email}</span>}
                </Td>
                <Td>{CUSTOMER_ROLES[m.role].name}</Td>
                <Td>
                  {m.companyIds === null
                    ? 'All'
                    : ws.companies
                        .filter((c) => m.companyIds!.includes(c.id))
                        .map((c) => c.name)
                        .join(', ') || 'None'}
                </Td>
                <Td className="whitespace-nowrap">{when(m.createdAt)}</Td>
                <Td className="text-right whitespace-nowrap">
                  {can('workspace.members.manage') &&
                    m.userId !== me.user.id &&
                    (m.role !== 'workspace_owner' || ws.role === 'workspace_owner') && (
                      <>
                        <Button
                          size="sm"
                          variant="tertiary"
                          onClick={() => setEdit(m)}
                          aria-label={`Change access for ${m.email}`}
                        >
                          Change
                        </Button>
                        <Button
                          size="sm"
                          variant="tertiary"
                          onClick={() => setRemove(m)}
                          aria-label={`Remove ${m.email}`}
                        >
                          Remove
                        </Button>
                      </>
                    )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Loaded>
      {invites.data && invites.data.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-md font-semibold">Open invitations</h2>
          <Table label="Open invitations" head={['Email', 'Role', 'Expires', '']}>
            {invites.data.map((i) => (
              <tr key={i.id}>
                <Td>{i.email}</Td>
                <Td>{CUSTOMER_ROLES[i.role].name}</Td>
                <Td>{when(i.expiresAt)}</Td>
                <Td className="text-right">
                  {can('workspace.members.invite') && (
                    <Button
                      size="sm"
                      variant="tertiary"
                      aria-label={`Withdraw invitation for ${i.email}`}
                      onClick={async () => {
                        await api('DELETE', `${base}/invitations/${i.id}`).catch((e: Error) =>
                          toast(e.message),
                        );
                        await invites.mutate();
                      }}
                    >
                      Withdraw
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        </section>
      )}

      <Dialog
        open={inviting}
        onClose={() => setInviting(false)}
        title={link ? 'Share this link' : 'Invite someone'}
        description={
          link ? (
            <>
              AccountsKit does not email invitations yet. Send this link to{' '}
              <b className="text-ink">{link.email}</b>. It works once, for that address, for 7 days.
            </>
          ) : undefined
        }
      >
        {link ? (
          <div className="space-y-5">
            <Input
              label="Invitation link"
              readOnly
              value={link.url}
              onFocus={(e) => e.currentTarget.select()}
            />
            <div className="flex justify-end">
              <Button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link.url);
                    setCopied(true);
                  } catch {
                    toast('Select the link and copy it');
                  }
                }}
              >
                {copied ? (
                  <Check size={18} className="ak-draw" aria-hidden />
                ) : (
                  <Copy size={18} aria-hidden />
                )}
                {copied ? 'Copied' : 'Copy link'}
              </Button>
            </div>
          </div>
        ) : (
          <form method="post" onSubmit={invite.onSubmit} className="space-y-5">
            {invite.message && <Alert tone="danger">{invite.message}</Alert>}
            <Input label="Email" name="email" type="email" required error={invite.fields.email} />
            <Select label="Role" name="role" defaultValue="accountant">
              {roles.map((r) => (
                <option key={r} value={r}>
                  {CUSTOMER_ROLES[r].name}: {CUSTOMER_ROLES[r].description}
                </option>
              ))}
            </Select>
            <div className="flex justify-end">
              <Button type="submit" busy={invite.busy}>
                Create invitation
              </Button>
            </div>
          </form>
        )}
      </Dialog>
      <Dialog
        open={edit !== null}
        onClose={() => setEdit(null)}
        title="Change access"
        description={edit?.email}
      >
        {edit && (
          <Access
            member={edit}
            roles={roles}
            done={async () => {
              await members.mutate();
              setEdit(null);
              toast('Access updated');
            }}
          />
        )}
      </Dialog>
      <Confirm
        open={remove !== null}
        onClose={() => setRemove(null)}
        danger
        title={`Remove ${remove?.fullName ?? remove?.email}?`}
        body="They lose access to this workspace at once. Their past activity stays in the log."
        action="Remove"
        onConfirm={async () => {
          await api('PATCH', `${base}/members/${remove!.id}`, { status: 'revoked' });
          await members.mutate();
          toast('Member removed');
        }}
      />
    </>
  );
}

function Access({
  member,
  roles,
  done,
}: {
  member: Member;
  roles: CustomerRole[];
  done: () => Promise<void>;
}) {
  const { ws } = useWorkspace();
  const [role, setRole] = useState(member.role);
  const [all, setAll] = useState(member.companyIds === null);
  const [ids, setIds] = useState(new Set(member.companyIds ?? []));
  const whole = WHOLE.includes(role);
  const f = useForm(async () => {
    await api('PATCH', `/workspaces/${ws.id}/members/${member.id}`, {
      role,
      ...(whole ? {} : { companyIds: all ? null : [...ids] }),
    });
    await done();
  });
  const box = 'flex min-h-11 items-center gap-3 text-sm';
  return (
    <form method="post" onSubmit={f.onSubmit} className="space-y-5">
      {f.message && <Alert tone="danger">{f.message}</Alert>}
      <Select
        label="Role"
        value={role}
        onChange={(e) => setRole(e.target.value as CustomerRole)}
        hint={CUSTOMER_ROLES[role].description}
      >
        {roles.map((r) => (
          <option key={r} value={r}>
            {CUSTOMER_ROLES[r].name}
          </option>
        ))}
      </Select>
      {!whole && (
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Companies</legend>
          <label className={box}>
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={all}
              onChange={(e) => setAll(e.target.checked)}
            />
            All companies, including new ones
          </label>
          {!all &&
            ws.companies.map((c) => (
              <label key={c.id} className={box}>
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={ids.has(c.id)}
                  onChange={(e) => {
                    const n = new Set(ids);
                    if (e.target.checked) n.add(c.id);
                    else n.delete(c.id);
                    setIds(n);
                  }}
                />
                {c.name}
              </label>
            ))}
        </fieldset>
      )}
      <div className="flex justify-end">
        <Button type="submit" busy={f.busy}>
          Save
        </Button>
      </div>
    </form>
  );
}
