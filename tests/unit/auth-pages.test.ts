import { beforeEach, expect, test, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import LoginPage from '../../src/app/(auth)/login/page';
import RegisterPage from '../../src/app/(auth)/register/page';
import ForgotPasswordPage from '../../src/app/(auth)/forgot-password/page';
import ResetPasswordPage from '../../src/app/(auth)/reset-password/page';
import VerifyEmailPage from '../../src/app/(auth)/verify-email/page';

const { currentUser, signedInHome, getSiteSettings } = vi.hoisted(() => ({
  currentUser: vi.fn(),
  signedInHome: vi.fn(),
  getSiteSettings: vi.fn(),
}));
vi.mock('@/lib/session', () => ({ currentUser, signedInHome }));
vi.mock('@/features/auth', () => ({ AuthForm: () => null }));
vi.mock('@/lib/platform-settings-store', () => ({ getSiteSettings }));
beforeEach(() => {
  currentUser.mockResolvedValue(null);
  signedInHome.mockResolvedValue(null);
  getSiteSettings.mockResolvedValue({
    allowRegistration: true,
    defaultTimeZone: 'Asia/Shanghai',
  });
});

test.each([
  ['login', LoginPage],
  ['register', RegisterPage],
  ['forgot-password', ForgotPasswordPage],
] as const)(
  '%s sends a verified account to the home its role resolves to',
  async (_route, Page) => {
    signedInHome.mockResolvedValue('/dashboard');
    await expect(Promise.resolve().then(() => Page())).rejects.toMatchObject({
      digest: 'NEXT_REDIRECT;replace;/dashboard;307;',
    });
    signedInHome.mockResolvedValue('/admin');
    await expect(Promise.resolve().then(() => Page())).rejects.toMatchObject({
      digest: 'NEXT_REDIRECT;replace;/admin;307;',
    });
  },
);

test.each([
  ['login', LoginPage],
  ['register', RegisterPage],
  ['forgot-password', ForgotPasswordPage],
] as const)(
  '%s keeps the form available without a verified session',
  async (_route, Page) => {
    expect(await Page()).toBeTruthy();
  },
);

test('registration stays reachable only while the site accepts new accounts', async () => {
  expect(await RegisterPage()).toMatchObject({ props: { mode: 'register' } });
  getSiteSettings.mockResolvedValue({
    allowRegistration: false,
    defaultTimeZone: 'Asia/Shanghai',
  });
  const closed = renderToStaticMarkup(await RegisterPage());
  expect(closed).toContain('暂未开放注册');
  expect(closed).toContain('href="/login"');
});

test('the login page hides the registration link while sign-up is closed', async () => {
  getSiteSettings.mockResolvedValue({
    allowRegistration: false,
    defaultTimeZone: 'Asia/Shanghai',
  });
  const page = await LoginPage();
  expect(page.props.registrationOpen).toBe(false);
});

test('verification reads confirmed session state without a success query parameter', async () => {
  currentUser.mockResolvedValue({
    id: 'verified-account',
    emailVerified: true,
  });
  const page = await VerifyEmailPage({ searchParams: Promise.resolve({}) });
  expect(page.props.verified).toBe(true);
});

test('a success query parameter cannot verify an unauthenticated visitor', async () => {
  const page = await VerifyEmailPage({
    searchParams: Promise.resolve({ verified: '1' }),
  });
  expect(page.props.verified).toBe(false);
});

test('a signed-in visitor can still use a password reset token', async () => {
  currentUser.mockResolvedValue({
    id: 'verified-account',
    emailVerified: true,
  });
  const page = await ResetPasswordPage({
    searchParams: Promise.resolve({ token: 'reset-token' }),
  });
  expect(page.props.token).toBe('reset-token');
});
