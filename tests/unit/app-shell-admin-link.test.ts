import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { AppShell } from '@/components/app-shell';
import { workspace } from '../helpers/workspace';

// The shell's interactive panels need an open portal; only the navigation markup matters here.
vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/features/search', () => ({ GlobalSearch: () => null }));
vi.mock('@/features/notifications', () => ({
  NotificationsPanel: () => null,
}));
vi.mock('@/components/theme-provider', () => ({ ThemeToggle: () => null }));
vi.mock('@/lib/auth-client', () => ({ authClient: { signOut: vi.fn() } }));

function render(role: 'user' | 'admin') {
  const data = workspace({
    user: {
      id: 'owner',
      name: '阿明',
      email: 'owner@example.test',
      image: null,
      role,
    },
  });
  return renderToStaticMarkup(
    createElement(
      AppShell,
      { workspace: data } as Parameters<typeof AppShell>[0],
      null,
    ),
  );
}

test('administrators get a visible link to the admin console in the navigation', () => {
  const html = render('admin');
  expect(html).toContain('href="/admin"');
  expect(html).toContain('管理后台');
});

test('regular members never see the admin console entry', () => {
  const html = render('user');
  expect(html).not.toContain('href="/admin"');
  expect(html).not.toContain('管理后台');
});
