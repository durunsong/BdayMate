import { expect, test, vi } from 'vitest';
import * as RootLayout from '../../src/app/layout';
import * as robots from '../../src/app/robots';
import * as ProtectedLayout from '../../src/app/(protected)/layout';
import * as AuthLayout from '../../src/app/(auth)/layout';
import * as DashboardPage from '../../src/app/(protected)/dashboard/page';
import * as ContactsPage from '../../src/app/(protected)/contacts/page';
import * as NewContactPage from '../../src/app/(protected)/contacts/new/page';
import * as CalendarPage from '../../src/app/(protected)/calendar/page';
import * as RemindersPage from '../../src/app/(protected)/reminders/page';
import * as GroupsPage from '../../src/app/(protected)/groups/page';
import * as WishesPage from '../../src/app/(protected)/wishes/page';
import * as SettingsPage from '../../src/app/(protected)/settings/page';
import * as LoginPage from '../../src/app/(auth)/login/page';
import * as RegisterPage from '../../src/app/(auth)/register/page';
import * as VerifyEmailPage from '../../src/app/(auth)/verify-email/page';
import * as ForgotPasswordPage from '../../src/app/(auth)/forgot-password/page';
import * as ResetPasswordPage from '../../src/app/(auth)/reset-password/page';

// Page modules import the authenticated workspace; only static metadata is read here.
vi.mock('@/lib/session', () => ({
  requireUser: vi.fn(),
  currentUser: vi.fn(),
}));
vi.mock('@/services/domain', () => ({ getWorkspace: vi.fn() }));

test('every route names itself in the browser title instead of repeating the site name', () => {
  expect(RootLayout.metadata.title).toMatchObject({
    template: '%s · BdayMate',
  });
  const titles = [
    [DashboardPage, '生日概览'],
    [ContactsPage, '联系人'],
    [NewContactPage, '添加联系人'],
    [CalendarPage, '生日日历'],
    [RemindersPage, '生日提醒'],
    [GroupsPage, '标签与分组'],
    [WishesPage, '祝福语'],
    [SettingsPage, '个人设置'],
    [LoginPage, '登录'],
    [RegisterPage, '注册'],
    [VerifyEmailPage, '验证邮箱'],
    [ForgotPasswordPage, '找回密码'],
    [ResetPasswordPage, '重置密码'],
  ] as const;
  for (const [page, title] of titles) expect(page.metadata.title).toBe(title);
});

test('private and account pages stay out of search results while the homepage stays indexable', () => {
  for (const layout of [ProtectedLayout, AuthLayout])
    expect(layout.metadata.robots).toMatchObject({
      index: false,
      follow: false,
    });
  // A layout title would drop the root template for every page below it.
  expect(AuthLayout.metadata.title).toBeUndefined();
  expect(ProtectedLayout.metadata.title).toBeUndefined();
  const disallow = [robots.default().rules]
    .flat()
    .flatMap((rule) => rule.disallow ?? []);
  for (const path of [
    '/dashboard',
    '/contacts',
    '/calendar',
    '/reminders',
    '/groups',
    '/wishes',
    '/settings',
    '/api/',
  ])
    expect(disallow).toContain(path);
});
