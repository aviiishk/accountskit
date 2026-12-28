'use client';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import type { NotificationItem } from '@accountskit/contracts';
import { api, usePages } from '@accountskit/auth/client';
import { Button, Card, cx, Empty, PageHeader, useToast, Loaded, More, when } from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

export default function Notifications() {
  const { me, refresh } = useWorkspace();
  const list = usePages<NotificationItem>('/notifications');
  const toast = useToast();
  const read = async (ids: string[] | 'all') => {
    try {
      await api('POST', '/notifications/read', { ids });
      await Promise.all([list.refresh(), refresh()]);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <>
      <PageHeader
        title="Notifications"
        description={
          <>
            Choose what you hear about in{' '}
            <Link className="font-semibold text-primary underline" href="/settings">
              Settings
            </Link>
            .
          </>
        }
        actions={
          me.unreadNotifications > 0 && (
            <Button size="sm" variant="secondary" onClick={() => void read('all')}>
              Mark all as read
            </Button>
          )
        }
      />
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={Bell} title="You are all caught up">
              Invitations, sync problems and security notices appear here.
            </Empty>
          ) : (
            <>
              <Card className="p-0! md:p-0!">
                <ul>
                  {items.map((n) => (
                    <li
                      key={n.id}
                      className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-hairline-soft px-4 py-3.5 last:border-0 md:px-5"
                    >
                      <span
                        aria-hidden
                        className={cx('mt-1.5 size-2 rounded-full', n.readAt ? 'bg-hairline' : 'bg-primary')}
                      />
                      <div className="min-w-0 flex-1 basis-60">
                        <p className={cx('text-sm text-ink', n.readAt ? 'font-medium' : 'font-semibold')}>
                          {n.title}
                          {!n.readAt && <span className="sr-only"> (new)</span>}
                        </p>
                        <p className="mt-0.5 text-sm break-words">{n.body}</p>
                        <time dateTime={n.createdAt} className="mt-1 block text-caption text-muted">
                          {when(n.createdAt)}
                        </time>
                      </div>
                      <div className="flex">
                        {n.link && (
                          <Link
                            href={n.link}
                            onClick={() => !n.readAt && void read([n.id])}
                            className="inline-flex min-h-9 items-center px-3 max-md:min-h-11 text-sm font-semibold text-primary hover:underline"
                          >
                            Open
                          </Link>
                        )}
                        {!n.readAt && (
                          <Button size="sm" variant="tertiary" onClick={() => void read([n.id])}>
                            Mark as read
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
              <More more={list.more} busy={list.loadingMore} />
            </>
          )
        }
      </Loaded>
    </>
  );
}
