'use client';
import { ArrowRight, Ellipsis, Power } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import type { Tool } from '@accountskit/contracts';
import { api } from '@accountskit/auth/client';
import { Button, buttonClass, Confirm, cx, Skeleton, Status, ToolIcon, useToast } from '@accountskit/ui';
import { useSWRConfig } from 'swr';
import { TOOL_FACTS } from '@/lib/tools';
import { useWorkspace } from './workspace';

const FRAME = 'relative flex gap-3.5 rounded-md border border-hairline p-4 md:gap-4 md:p-5';

/** One tool: what it does, what goes in and comes out, what is still open in it, and the way in. */
export function ToolCard({
  tool,
  work,
  explained = false,
}: {
  tool: Tool;
  work: string | null;
  /** The page already says why no tool can be opened. */
  explained?: boolean;
}) {
  const { ws, company, can } = useWorkspace();
  const { mutate } = useSWRConfig();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const { state, name } = tool;
  const facts = TOOL_FACTS[tool.slug];
  const needsCompany = state === 'available' && tool.companyScoped && !company;
  const usable = state === 'available' && !needsCompany;
  const manages = can('tools.manage') && state !== 'not_entitled'; // the API refuses it as well
  const set = async (enabled: boolean) => {
    await api('PUT', `/workspaces/${ws.id}/tools/${tool.slug}/installation`, { enabled });
    await mutate(`/workspaces/${ws.id}/tools`);
    toast(`${name} is turned ${enabled ? 'on' : 'off'}`);
  };
  const turnOn = async () => {
    setBusy(true);
    setError('');
    try {
      await set(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li
      className={cx(
        FRAME,
        'group h-full transition-colors duration-150',
        usable ? 'bg-canvas shadow-card hover:border-muted-soft' : 'bg-surface',
      )}
    >
      <span
        className={cx(
          'grid size-10 shrink-0 place-items-center rounded-sm',
          usable ? 'bg-primary-light text-primary' : 'bg-surface-sunken text-muted',
        )}
      >
        <ToolIcon name={tool.iconKey} size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start">
        <div className={cx('flex flex-wrap items-center gap-x-2.5 gap-y-1', manages && 'pr-9')}>
          <h3 className="text-md font-bold text-pretty">{name}</h3>
          <Status
            value={
              state === 'not_installed'
                ? 'disabled'
                : state === 'available' && tool.lifecycle !== 'active'
                  ? tool.lifecycle
                  : state
            }
          />
        </div>
        <p className="mt-1 text-sm text-pretty text-body">{facts?.about ?? tool.description}</p>
        {facts && (
          <p className="mt-1.5 text-[13px] leading-5 text-pretty text-muted">
            <span className="sr-only">Reads: </span>
            {facts.reads}
            <ArrowRight size={13} className="mx-1.5 inline align-[-2px]" aria-hidden />
            <span className="sr-only">. Gives: </span>
            {facts.gives}
          </p>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-3.5">
          {usable ? (
            // The whole card leads to the tool. Its menu lies above this link.
            <Link
              href={`/tools/${tool.slug}`}
              className="inline-flex h-(--control-sm) items-center gap-2 rounded-(--control-radius) bg-primary-light px-(--control-sm-pad) text-[13px] font-semibold text-primary-pressed transition-colors duration-150 group-hover:bg-primary group-hover:text-white after:absolute after:inset-0 after:rounded-md"
            >
              Open tool<span className="sr-only"> {name}</span>
              <ArrowRight size={16} aria-hidden />
            </Link>
          ) : needsCompany ? (
            <>
              <Link href="/companies" className={buttonClass('secondary', 'sm')}>
                Add a company
              </Link>
              <p className="text-[13px] text-muted">It works on the books of one.</p>
            </>
          ) : state === 'not_installed' ? (
            manages ? (
              <Button size="sm" variant="secondary" busy={busy} onClick={() => void turnOn()}>
                Turn on<span className="sr-only"> {name}</span>
              </Button>
            ) : (
              <p className="text-[13px] text-muted">An owner or admin can turn it on.</p>
            )
          ) : state === 'not_entitled' ? (
            can('billing.read') ? (
              <Link href="/billing" className={buttonClass('secondary', 'sm')}>
                See your plan
              </Link>
            ) : (
              <p className="text-[13px] text-muted">The plan of this workspace does not include it.</p>
            )
          ) : explained ? null : (
            <p className="text-[13px] text-muted">
              {state === 'maintenance'
                ? 'It is being worked on. Try again later.'
                : 'Your role does not allow you to open it.'}
            </p>
          )}
          {usable && work && (
            <p className="inline-flex min-h-6 items-center gap-2 text-[13px] font-semibold text-warning-deep">
              <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden />
              {work}
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm text-[#b91c1c]">
            {error}
          </p>
        )}
      </div>
      {manages && (
        <CardMenu
          name={name}
          on={tool.installed}
          place={ws.name}
          choose={() => (tool.installed ? setAsking(true) : void turnOn())}
        />
      )}
      <Confirm
        open={asking}
        onClose={() => setAsking(false)}
        title={`Turn off ${name}?`}
        body={
          <>
            Nobody in {ws.name} can open it until it is turned on again. Saved results are kept.
            {work && (
              <span className="mt-2 block font-semibold text-warning-deep">
                Still open for {company?.name}: {work}.
              </span>
            )}
          </>
        }
        action="Turn off"
        onConfirm={() => set(false)}
      />
    </li>
  );
}

/** What a person who manages tools can change about one. It stays out of the way of the work. */
function CardMenu({
  name,
  on,
  place,
  choose,
}: {
  name: string;
  on: boolean;
  place: string;
  choose: () => void;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => box.current?.hidePopover(); // it stands still while the page moves
    window.addEventListener('scroll', close, { passive: true });
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close);
      window.removeEventListener('resize', close);
    };
  }, [open]);
  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-label={`Settings of ${name}`}
        className="absolute top-2 right-2 z-1 grid size-11 place-items-center rounded-sm text-muted transition-colors duration-150 hover:bg-surface-sunken hover:text-ink aria-expanded:bg-surface-sunken aria-expanded:text-ink md:top-3 md:right-3 md:size-9"
      >
        <Ellipsis size={18} aria-hidden />
      </button>
      <div
        ref={box}
        id={id}
        popover="auto"
        onBeforeToggle={(e) => {
          if (e.newState !== 'open') return;
          const at = button.current!.getBoundingClientRect();
          Object.assign(box.current!.style, {
            right: `${document.documentElement.clientWidth - at.right}px`,
            ...(at.bottom + 120 > innerHeight
              ? { top: 'auto', bottom: `${innerHeight - at.top + 4}px` }
              : { top: `${at.bottom + 4}px`, bottom: 'auto' }),
          });
        }}
        onToggle={(e) => setOpen(e.newState === 'open')}
        className="ak-popover fixed w-64 max-w-[calc(100vw-32px)] origin-top-right rounded-md bg-canvas p-1.5 text-body shadow-pop"
      >
        <button
          type="button"
          onClick={() => {
            box.current?.hidePopover();
            choose();
          }}
          className="flex min-h-11 w-full items-start gap-3 rounded-sm px-2.5 py-2 text-left text-sm hover:bg-surface"
        >
          <Power size={17} className="mt-0.5 shrink-0 text-muted" aria-hidden />
          <span className="min-w-0">
            <span className="block font-semibold text-ink">{on ? 'Turn off…' : 'Turn on'}</span>
            <span className="block text-[13px] break-words text-muted">For everyone in {place}</span>
          </span>
        </button>
      </div>
    </>
  );
}

export const CardSkeleton = () => (
  <div className={cx(FRAME, 'bg-canvas')} aria-hidden>
    <Skeleton className="size-10 shrink-0" />
    <div className="flex-1">
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="mt-2.5 h-4 w-full" />
      <Skeleton className="mt-2 h-4 w-3/4" />
      <Skeleton className="mt-4 h-9 w-28" />
    </div>
  </div>
);
