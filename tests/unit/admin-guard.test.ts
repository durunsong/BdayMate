import { beforeEach, expect, test, vi } from 'vitest';

// The session helpers only need Better Auth's session reader and request headers.
const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/auth', () => ({ auth: { api: { getSession } } }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

import { DomainError } from '@/lib/errors';
import { requireAdmin, requireAdminActor, signedInHome } from '@/lib/session';

const account = (role?: string) => ({
  id: 'account-1',
  email: 'person@example.test',
  name: 'Person',
  emailVerified: true,
  ...(role ? { role } : {}),
});

beforeEach(() => getSession.mockReset());

async function redirectTarget(call: () => Promise<unknown>) {
  try {
    await call();
  } catch (error) {
    return String((error as { digest?: string }).digest);
  }
  return 'no redirect';
}

test('visitors of the admin console are sent to the single sign-in entry', async () => {
  getSession.mockResolvedValue(null);
  expect(await redirectTarget(() => requireAdmin())).toBe(
    'NEXT_REDIRECT;replace;/login;307;',
  );
  await expect(requireAdminActor()).rejects.toMatchObject({ status: 401 });
});

test('signed-in members are sent back to their own space without learning more', async () => {
  getSession.mockResolvedValue({ user: account('user'), session: { id: 's' } });
  expect(await redirectTarget(() => requireAdmin())).toBe(
    'NEXT_REDIRECT;replace;/dashboard;307;',
  );
  await expect(requireAdminActor()).rejects.toMatchObject({ status: 403 });
});

test('administrators pass both the page and the action gate', async () => {
  getSession.mockResolvedValue({
    user: account('admin'),
    session: { id: 's' },
  });
  await expect(requireAdmin()).resolves.toMatchObject({ role: 'admin' });
  await expect(requireAdminActor()).resolves.toMatchObject({ role: 'admin' });
});

test('unverified accounts never count as signed in', async () => {
  getSession.mockResolvedValue({
    user: { ...account('admin'), emailVerified: false },
    session: { id: 's' },
  });
  expect(await signedInHome()).toBeNull();
  expect(await redirectTarget(() => requireAdmin())).toBe(
    'NEXT_REDIRECT;replace;/login;307;',
  );
});

test('the post-sign-in home follows the role', async () => {
  getSession.mockResolvedValue(null);
  expect(await signedInHome()).toBeNull();
  getSession.mockResolvedValue({ user: account('user'), session: { id: 's' } });
  expect(await signedInHome()).toBe('/dashboard');
  getSession.mockResolvedValue({
    user: account('admin'),
    session: { id: 's' },
  });
  expect(await signedInHome()).toBe('/admin');
  await expect(authenticatedError()).resolves.toBeInstanceOf(DomainError);
});
function authenticatedError() {
  getSession.mockResolvedValue(null);
  return import('@/lib/session').then((mod) =>
    mod.authenticatedUser().catch((error: unknown) => error),
  );
}
