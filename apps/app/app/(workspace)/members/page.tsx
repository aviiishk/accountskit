'use client';
import { Check, Copy, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { CUSTOMER_ROLES, type CustomerRole, type Invitation, type Member } from '@accountskit/contracts';
import { api, useApi, useForm } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  Confirm,
  Dialog,
  Empty,
  Initials,
  Input,
  PageHeader,
  SearchBar,
  Select,
  Status,
  Table,
  Td,
  useSearch,
  useToast,
  Loaded,
  onDay,
} from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

const WHOLE: CustomerRole[] = ['workspace_owner', 'workspace_admin'];

/** A shorter list is read faster than it is searched. */
const SEARCH_FROM = 8;

export default function Members() {
  const { me, ws, can } = useWorkspace();
  const base = `/workspaces/${ws.id}`;
  const members = useApi<Member[]>(`${base}/members`);
  const invites = useApi<Invitation[]>(`${base}/invitations`);
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState<{ email: string; url: string; emailed: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [edit, setEdit] = useState<Member | null>(null);
  const [remove, setRemove] = useState<Member | null>(null);
  const toast = useToast();
  const [q, setQ] = useSearch();
  const wanted = q.trim().toLowerCase();
  const found = (...of: (string | null)[]) => of.some((v) => v?.toLowerCase().includes(wanted));
  const [sending, setSending] = useState<string | null>(null);
  const resend = async (i: Invitation) => {
    if (sending) return;
    setSending(i.id);
    try {
      const r = await api<{ url: string; emailed: boolean }>('POST', `${base}/invitations/${i.id}/resend`);
      setLink({ email: i.email, url: r.url, emailed: r.emailed });
      setCopied(false);
      setInviting(true);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setSending(null);
      await invites.mutate();
    }
  };
  const companyNames = (ids: string[] | null) =>
    ids === null
      ? 'All companies'
      : ws.companies
          .filter((c) => ids.includes(c.id))
          .map((c) => c.name)
          .join(', ') || 'None';
  const roles = (Object.keys(CUSTOMER_ROLES) as CustomerRole[]).filter(
    (r) => r !== 'workspace_owner' || ws.role === 'workspace_owner',
  );
  const [role, setRole] = useState<CustomerRole>('accountant');
  const [companies, setCompanies] = useState<string[] | null>(null);
  const invite = useForm(async (d) => {
    const r = await api<{ url: string; emailed: boolean }>('POST', `${base}/invitations`, {
      email: d.get('email'),
      role: d.get('role'),
      companyIds: WHOLE.includes(role) ? null : companies,
    });
    setLink({ email: String(d.get('email')), url: r.url, emailed: r.emailed });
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
                setCompanies(null);
                setInviting(true);
              }}
            >
              <UserPlus size={16} aria-hidden />
              Invite someone
            </Button>
          )
        }
      />
      <Loaded data={members.data} error={members.error} retry={members.mutate}>
        {(all) => {
          const list = all.filter((m) => found(m.fullName, m.email, CUSTOMER_ROLES[m.role].name));
          return (
            <>
              {(all.length > SEARCH_FROM || q) && (
                <div className="mb-4 flex md:max-w-sm">
                  <SearchBar label="Search by name, email or role" value={q} onChange={setQ} />
                </div>
              )}
              {list.length === 0 && (
                <Empty icon={Users} title="No member matches">
                  Try part of the name or of the email address.
                </Empty>
              )}
              {list.length > 0 && (
                <Table label="Members" head={['Person', 'Role', 'Companies', '']}>
                  {list.map((m) => (
                    <tr key={m.id}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <Initials name={m.fullName ?? m.email} />
                          <div className="min-w-0">
                            <b className="font-semibold text-ink">{m.fullName ?? m.email}</b>
                            {m.userId === me.user.id && <span className="text-muted"> (you)</span>}
                            {m.fullName && <span className="block text-caption text-muted">{m.email}</span>}
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <span className="font-semibold text-ink">{CUSTOMER_ROLES[m.role].name}</span>
                        <span className="block max-w-64 text-caption text-muted md:@max-[900px]:hidden">
                          {CUSTOMER_ROLES[m.role].description}
                        </span>
                      </Td>
                      <Td>
                        {companyNames(m.companyIds)}
                        <span className="block text-caption whitespace-nowrap text-muted">
                          Joined {onDay(m.createdAt)}
                        </span>
                      </Td>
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
            </>
          );
        }}
      </Loaded>
      {invites.data && invites.data.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2.5 text-[15px] font-semibold">Open invitations</h2>
          <Table label="Open invitations" head={['Email', 'Role', 'Companies', 'Expires', '']}>
            {invites.data.map((i) => (
              <tr key={i.id}>
                <Td className="font-semibold break-words text-ink">{i.email}</Td>
                <Td>{CUSTOMER_ROLES[i.role].name}</Td>
                <Td>{companyNames(i.companyIds)}</Td>
                <Td className="whitespace-nowrap text-muted">
                  {new Date(i.expiresAt) > new Date() ? (
                    onDay(i.expiresAt)
                  ) : (
                    <>
                      <Status value="expired" />
                      <span className="mt-1 block text-caption">{onDay(i.expiresAt)}</span>
                    </>
                  )}
                </Td>
                <Td className="text-right whitespace-nowrap">
                  {can('workspace.members.invite') &&
                    (i.role !== 'workspace_owner' || ws.role === i.role) && (
                      <Button
                        size="sm"
                        variant="tertiary"
                        busy={sending === i.id}
                        aria-label={`Send the invitation for ${i.email} again`}
                        onClick={() => void resend(i)}
                      >
                        Send again
                      </Button>
                    )}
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
        title={link ? (link.emailed ? 'Invitation sent' : 'Share this link') : 'Invite someone'}
        description={
          !link ? undefined : link.emailed ? (
            <>
              We emailed <b className="text-ink">{link.email}</b>. If it does not arrive, share this link. It
              works once, for that address, for 7 days.
            </>
          ) : (
            <>
              No email was sent. Send this link to <b className="text-ink">{link.email}</b> yourself. It works
              once, for that address, for 7 days.
            </>
          )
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
            <Select
              label="Role"
              name="role"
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
            {!WHOLE.includes(role) && <Companies value={companies} onChange={setCompanies} />}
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

/** Which companies a person can see. Null means every company. */
function Companies({
  value,
  onChange,
}: {
  value: string[] | null;
  onChange: (ids: string[] | null) => void;
}) {
  const { ws } = useWorkspace();
  const box = 'flex min-h-11 items-center gap-3 text-sm';
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-ink">Companies</legend>
      <label className={box}>
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={value === null}
          onChange={(e) => onChange(e.target.checked ? null : [])}
        />
        All companies, including new ones
      </label>
      {value !== null &&
        ws.companies.map((c) => (
          <label key={c.id} className={box}>
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={value.includes(c.id)}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, c.id] : value.filter((x) => x !== c.id))
              }
            />
            {c.name}
          </label>
        ))}
    </fieldset>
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
  const [companies, setCompanies] = useState(member.companyIds);
  const whole = WHOLE.includes(role);
  const f = useForm(async () => {
    await api('PATCH', `/workspaces/${ws.id}/members/${member.id}`, {
      role,
      ...(whole ? {} : { companyIds: companies }),
    });
    await done();
  });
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
      {!whole && <Companies value={companies} onChange={setCompanies} />}
      <div className="flex justify-end">
        <Button type="submit" busy={f.busy}>
          Save
        </Button>
      </div>
    </form>
  );
}
