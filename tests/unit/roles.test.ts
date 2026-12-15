import { expect, test } from 'vitest';
import { homePathFor, isAdmin, roleLabel } from '../../src/lib/roles';

test('administrators land in the admin console and everyone else in the birthday workspace', () => {
  expect(homePathFor('admin')).toBe('/admin');
  expect(homePathFor('user')).toBe('/dashboard');
  expect(homePathFor(undefined)).toBe('/dashboard');
  expect(homePathFor('unknown-role')).toBe('/dashboard');
});

test('only the exact admin role grants administrative access', () => {
  expect(isAdmin('admin')).toBe(true);
  for (const value of ['user', 'Admin', 'admin ', '', undefined, null, 1])
    expect(isAdmin(value)).toBe(false);
});

test('role labels are readable and never leak raw unknown values as if known', () => {
  expect(roleLabel('admin')).toBe('管理员');
  expect(roleLabel('user')).toBe('普通用户');
  expect(roleLabel('something-else')).toBe('普通用户');
});
