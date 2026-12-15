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
import * as AdminLayout from '../../src/app/admin/layout';
import * as AdminOverviewPage from '../../src/app/admin/page';
import * as AdminUsersPage from '../../src/app/admin/users/page';
import * as AdminEmailPage from '../../src/app/admin/email/page';
import * as AdminSitePage from '../../src/app/admin/site/page';
import * as AdminQueuePage from '../../src/app/admin/queue/page';
import * as AdminAuditPage from '../../src/app/admin/audit/page';

// Page modules import the authenticated workspace; only static metadata is read here.
vi.mock('@/lib/session', () => ({
  requireUser: vi.fn(),
  requireAdmin: vi.fn(),
  currentUser: vi.fn(),
  signedInHome: vi.fn(),
}));
vi.mock('@/services/domain', () => ({ getWorkspace: vi.fn() }));
vi.mock('@/services/admin', () => ({
  adminOverview: vi.fn(),
  listUsers: vi.fn(),
  getSmtpView: vi.fn(),
  getSiteView: vi.fn(),
  listQueueProblems: vi.fn(),
  listAudit: vi.fn(),
}));
vi.mock('@/lib/platform-settings-store', () => ({
  getSiteSettings: vi.fn(),
}));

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
    [AdminOverviewPage, '管理概览'],
    [AdminUsersPage, '用户管理'],
    [AdminEmailPage, '邮件配置'],
    [AdminSitePage, '站点设置'],
    [AdminQueuePage, '邮件队列'],
    [AdminAuditPage, '审计日志'],
  ] as const;
  for (const [page, title] of titles) expect(page.metadata.title).toBe(title);
});

test('private and account pages stay out of search results while the homepage stays indexable', () => {
  for (const layout of [ProtectedLayout, AuthLayout, AdminLayout])
    expect(layout.metadata.robots).toMatchObject({
      index: false,
      follow: false,
    });
  // A layout title would drop the root template for every page below it.
  expect(AuthLayout.metadata.title).toBeUndefined();
  expect(ProtectedLayout.metadata.title).toBeUndefined();
  expect(AdminLayout.metadata.title).toBeUndefined();
  // Account data is always rendered from the live session, never from a cached shell.
  expect(AdminLayout.dynamic).toBe('force-dynamic');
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
    '/admin',
  ])
    expect(disallow).toContain(path);
});
