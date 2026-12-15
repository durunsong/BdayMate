import { beforeEach, expect, test, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import Home from '../../src/app/page';
import RootLayout from '../../src/app/layout';

const { currentUser, getSiteSettings } = vi.hoisted(() => ({
  currentUser: vi.fn(),
  getSiteSettings: vi.fn(),
}));
vi.mock('@/lib/session', () => ({ currentUser }));
vi.mock('@/lib/platform-settings-store', () => ({ getSiteSettings }));
// Brand shares a module with authenticated navigation; isolate its server action.
vi.mock('@/app/actions', () => ({ performAction: vi.fn() }));

beforeEach(() => {
  currentUser.mockResolvedValue(null);
  getSiteSettings.mockResolvedValue({
    allowRegistration: true,
    defaultTimeZone: 'Asia/Shanghai',
  });
});

test('public homepage renders a useful introduction and registration path without redirecting', async () => {
  const html = renderToStaticMarkup(await Home());
  expect(html).toContain('<main');
  expect(html).toContain('href="/register"');
  expect(html).toContain('href="/login"');
  expect(html).toContain('aria-label="生日历法演示"');
  expect(html).toContain('aria-pressed="true"');
});

test('signed-in members can read the homepage and return directly to their dashboard', async () => {
  currentUser.mockResolvedValue({
    id: 'verified-user',
    emailVerified: true,
    role: 'user',
  });
  const html = renderToStaticMarkup(await Home());
  expect(html).toContain('<main');
  expect(html).toContain('href="/dashboard"');
  expect(html).not.toContain('href="/register"');
  expect(html).not.toContain('href="/login"');
});

test('signed-in administrators are offered the admin console instead of the dashboard', async () => {
  currentUser.mockResolvedValue({
    id: 'verified-admin',
    emailVerified: true,
    role: 'admin',
  });
  const html = renderToStaticMarkup(await Home());
  expect(html).toContain('href="/admin"');
  expect(html).toContain('管理后台');
  expect(html).not.toContain('href="/dashboard"');
  expect(html).not.toContain('href="/register"');
});

test('a closed registration replaces sign-up calls to action with the login entry', async () => {
  getSiteSettings.mockResolvedValue({
    allowRegistration: false,
    defaultTimeZone: 'Asia/Shanghai',
  });
  const html = renderToStaticMarkup(await Home());
  expect(html).not.toContain('href="/register"');
  expect(html).toContain('href="/login"');
});

test('the document tells the router about smooth scrolling so route changes land at the top', () => {
  const html = renderToStaticMarkup(
    createElement(RootLayout, {} as Parameters<typeof RootLayout>[0], null),
  );
  expect(html).toMatch(/<html[^>]*data-scroll-behavior="smooth"/);
});
