'use client';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import type { NotificationItem } from '@accountskit/contracts';
import { api, useApi } from '@accountskit/auth/client';
import { cx, ICON_BUTTON, Loaded, useToast, when } from '@accountskit/ui';
import { useWorkspace } from './workspace';

/** The newest notifications. The full list, with everything older, has its own page. */
export function NotificationBell() {
  const { me, refresh } = useWorkspace();
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  const list = useApi<{ items: NotificationItem[] }>(open ? '/notifications?limit=6' : null);
  const unread = me.unreadNotifications;
  const close = () => box.current?.hidePopover();
  const read = async (ids: string[] | 'all') => {
    try {
      await api('POST', '/notifications/read', { ids });
      await Promise.all([list.mutate(), refresh()]);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <>
      <button
        type="button"
        popoverTarget="notifications"
        className={ICON_BUTTON}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      >
        <Bell size={20} strokeWidth={1.75} aria-hidden />
        {unread > 0 && (
          <span
            key={unread}
            aria-hidden
            className="ak-pop tnum absolute top-1 right-1 min-w-4.5 rounded-full border-2 border-canvas bg-primary px-1 text-center text-[11px] leading-[15px] font-bold text-white"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      <div
        ref={box}
        id="notifications"
        popover="auto"
        role="dialog"
        aria-label="Notifications"
        onToggle={(e) => setOpen(e.newState === 'open')}
        className="ak-popover fixed top-[52px] right-4 w-[min(400px,calc(100vw-32px))] origin-top-right rounded-md bg-canvas text-body shadow-pop md:right-6 lg:right-6"
      >
        <div className="flex min-h-14 items-center justify-between border-b border-hairline px-5">
          <p className="font-semibold text-ink">Notifications</p>
          {unread > 0 && (
            <button
              type="button"
              onClick={() => void read('all')}
              className="min-h-11 text-sm font-semibold text-primary hover:underline"
            >
              Mark all as read
            </button>
          )}
        </div>
        <div className="max-h-[min(420px,60dvh)] overflow-y-auto">
          {open && (
            <Loaded data={list.data} error={list.error} retry={list.mutate}>
              {({ items }) =>
                items.length ? (
                  <ul>
                    {items.map((n) => {
                      const inside = (
                        <>
                          <span
                            className={cx(
                              'mt-1.5 size-2 shrink-0 rounded-full',
                              n.readAt ? 'bg-hairline' : 'bg-primary',
                            )}
                            aria-hidden
                          />
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold break-words text-ink">
                              {n.title}
                              {!n.readAt && <span className="sr-only"> (unread)</span>}
                            </span>
                            <span className="line-clamp-2 text-sm">{n.body}</span>
                            <time dateTime={n.createdAt} className="mt-0.5 block text-caption text-muted">
                              {when(n.createdAt)}
                            </time>
                          </span>
                        </>
                      );
                      return (
                        <li key={n.id} className="border-b border-hairline-soft last:border-0">
                          {n.link ? (
                            <Link
                              href={n.link}
                              onClick={() => {
                                close();
                                if (!n.readAt) void read([n.id]);
                              }}
                              className="flex gap-3 px-5 py-3.5 -outline-offset-2 hover:bg-surface"
                            >
                              {inside}
                            </Link>
                          ) : (
                            <div className="flex gap-3 px-5 py-3.5">{inside}</div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="px-5 py-10 text-center text-sm text-muted">You are all caught up.</p>
                )
              }
            </Loaded>
          )}
        </div>
        <Link
          href="/notifications"
          onClick={close}
          className="flex min-h-12 items-center justify-center border-t border-hairline text-sm font-semibold text-primary -outline-offset-2 hover:underline"
        >
          See all
        </Link>
      </div>
    </>
  );
}
