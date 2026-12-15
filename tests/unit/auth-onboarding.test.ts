import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { AuthForm, authErrorMessage } from '../../src/features/auth';
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/components/app-shell', () => ({ Brand: () => null }));

test('HTTP rate limits without an error code explain when to retry', () => {
  expect(
    authErrorMessage({
      status: 429,
      message: 'Too many requests. Please try again later.',
    }),
  ).toBe('操作太频繁，请稍等一分钟后重试。');
});

test('closed registration and suspended accounts get specific, actionable messages', () => {
  expect(authErrorMessage({ code: 'REGISTRATION_CLOSED', status: 403 })).toBe(
    '暂未开放注册，请稍后再来。',
  );
  expect(authErrorMessage({ code: 'BANNED_USER', status: 403 })).toBe(
    '该账户已被暂停使用，如有疑问请联系支持。',
  );
});

test('verification names the destination and links only to a known inbox provider', () => {
  const html = renderToStaticMarkup(
    createElement(AuthForm, { mode: 'verify', email: 'person@gmail.com' }),
  );
  expect(html).toContain('href="https://mail.google.com/"');
  expect(html).toContain('person@gmail.com');
  expect(html).toContain('我已点击验证，检查状态');
});

test('unknown email domains do not become untrusted inbox links', () => {
  const html = renderToStaticMarkup(
    createElement(AuthForm, {
      mode: 'verify',
      email: 'person@gmail.com.attacker.test',
    }),
  );
  expect(html).not.toMatch(/href="https?:\/\/[^" ]*attacker/);
  expect(html).toContain('打开你的邮箱应用');
});

test('the login form offers sign-up only while registration is open', () => {
  const open = renderToStaticMarkup(createElement(AuthForm, { mode: 'login' }));
  expect(open).toContain('href="/register"');
  const closed = renderToStaticMarkup(
    createElement(AuthForm, { mode: 'login', registrationOpen: false }),
  );
  expect(closed).not.toContain('href="/register"');
});
