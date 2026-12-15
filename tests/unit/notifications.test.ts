import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { NotificationsPanel } from '@/features/notifications';
import type { Workspace } from '@/lib/types';

const { run } = vi.hoisted(() => ({
  run: vi.fn(async () => ({ ok: true, message: '' })),
}));
vi.mock('@/features/use-action', () => ({
  useAction: () => ({ pending: false, run }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
// Radix items need an open menu; only the rendered content matters here.
vi.mock('@radix-ui/react-dropdown-menu', () => ({
  Item: ({
    children,
    className,
  }: {
    children?: ReactNode;
    className?: string;
  }) => createElement('div', { className }, children),
}));

function workspaceWith(count: number, read = false): Workspace {
  return {
    user: {
      id: 'owner',
      name: '阿明',
      email: 'owner@example.test',
      image: null,
      role: 'user',
    },
    timeZone: 'Asia/Shanghai',
    preference: { emailEnabled: true, daysBefore: [0], sendTime: '09:00' },
    contacts: [],
    tags: [],
    wishes: [],
    gifts: [],
    wishRecords: [],
    notifications: Array.from({ length: count }, (_, index) => ({
      id: 'notice-' + index,
      title: '祝福动态 ' + index,
      body: '内容',
      href: '/contacts/1',
      readAt: read ? '2026-12-01T00:00:00.000Z' : null,
      createdAt: '2026-12-01T00:00:00.000Z',
    })),
    queue: [],
    emailLogs: [],
    smtpConfigured: false,
  };
}
const render = (workspace: Workspace) =>
  renderToStaticMarkup(createElement(NotificationsPanel, { workspace }));

test('an empty notification list describes the only thing that creates notifications', () => {
  const html = render(workspaceWith(0));
  expect(html).toContain('暂无通知');
  expect(html).not.toContain('新的提醒会出现在这里');
  expect(html).not.toContain('全部已读');
});

test('long histories stay reachable instead of being cut off after fifteen items', () => {
  const html = render(workspaceWith(20));
  expect(html.match(/class="notification-item/g)).toHaveLength(15);
  expect(html).toContain('祝福动态 14');
  expect(html).not.toContain('祝福动态 15');
  expect(html).toContain('查看更多通知');
  expect(html).toContain('20 条未读');
  // A menu item stays reachable with the arrow keys inside the open menu.
  expect(html).toMatch(/<div class="dropdown-action"[^>]*>全部已读<\/div>/);
  expect(html).not.toMatch(/<button[^>]*>全部已读/);
});

test('fully read histories offer no bulk action', () => {
  const html = render(workspaceWith(3, true));
  expect(html.match(/class="notification-item/g)).toHaveLength(3);
  expect(html).toContain('0 条未读');
  expect(html).not.toContain('全部已读');
  expect(html).not.toContain('查看更多通知');
});
