'use client';
import { useState } from 'react';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { useProgressRouter as useRouter } from '@/lib/navigation';
import { useAction } from '@/features/use-action';
import type { Workspace } from '@/lib/types';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 15;
export function NotificationsPanel({ workspace }: { workspace: Workspace }) {
  const { notifications, timeZone } = workspace;
  const { run, pending } = useAction();
  const router = useRouter();
  const [visible, setVisible] = useState(PAGE_SIZE);
  const unread = notifications.filter((n) => !n.readAt).length;
  return (
    <>
      <div className="dropdown-heading">
        <strong>通知</strong>
        <div className="dropdown-heading-side">
          <span>{unread} 条未读</span>
          {unread > 0 && (
            <Dropdown.Item
              className="dropdown-action"
              disabled={pending}
              onSelect={() => void run('markAllNotificationsRead', {})}
            >
              全部已读
            </Dropdown.Item>
          )}
        </div>
      </div>
      {notifications.length === 0 ? (
        <p className="dropdown-empty">
          暂无通知。记录送出的祝福后，动态会出现在这里。
        </p>
      ) : (
        <>
          {notifications.slice(0, visible).map((n) => (
            <Dropdown.Item
              key={n.id}
              className={cn('notification-item', !n.readAt && 'unread')}
              disabled={pending}
              onSelect={async (event) => {
                event.preventDefault();
                const result = await run('markNotification', { id: n.id });
                if (result.ok && n.href) router.push(n.href);
              }}
            >
              <strong>{n.title}</strong>
              <span>{n.body}</span>
              <small>
                {new Intl.DateTimeFormat('zh-CN', {
                  timeZone,
                  month: 'short',
                  day: 'numeric',
                }).format(new Date(n.createdAt))}
              </small>
            </Dropdown.Item>
          ))}
          {notifications.length > visible && (
            <Dropdown.Item
              className="dropdown-item"
              onSelect={(event) => {
                event.preventDefault();
                setVisible((count) => count + PAGE_SIZE);
              }}
            >
              查看更多通知（还有 {notifications.length - visible} 条）
            </Dropdown.Item>
          )}
        </>
      )}
    </>
  );
}
