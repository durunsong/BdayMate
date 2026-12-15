import { beforeEach, expect, test, vi } from 'vitest';

const { isEmailVerified } = vi.hoisted(() => ({ isEmailVerified: vi.fn() }));
vi.mock('@/services/verification', () => ({ isEmailVerified }));

import { POST } from '../../src/app/api/verification-status/route';

const request = (body: unknown, ip: string, init: RequestInit = {}) =>
  new Request('http://localhost/api/verification-status', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
    ...init,
  });

beforeEach(() => {
  isEmailVerified.mockReset();
  isEmailVerified.mockResolvedValue(false);
});

test('a verified address answers true and the response is never cached', async () => {
  isEmailVerified.mockResolvedValue(true);
  const response = await POST(
    request({ email: 'person@example.test' }, '198.18.0.1'),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(await response.json()).toEqual({ verified: true });
  expect(isEmailVerified).toHaveBeenCalledWith('person@example.test');
});

test('an unknown address and an unverified one answer alike', async () => {
  const unknown = await POST(
    request({ email: 'nobody@example.test' }, '198.18.0.2'),
  );
  const unverified = await POST(
    request({ email: 'pending@example.test' }, '198.18.0.3'),
  );
  expect(await unknown.json()).toEqual({ verified: false });
  expect(await unverified.json()).toEqual({ verified: false });
});

test('malformed input is rejected before any lookup', async () => {
  for (const body of [{}, { email: 'not-an-email' }, { email: 42 }, null]) {
    const response = await POST(request(body, '198.18.0.4'));
    expect(response.status).toBe(400);
  }
  expect(isEmailVerified).not.toHaveBeenCalled();
});

test('an oversized body is refused', async () => {
  const response = await POST(
    request({ email: 'person@example.test' }, '198.18.0.5', {
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '198.18.0.5',
        'content-length': '2048',
      },
    }),
  );
  expect(response.status).toBe(400);
  expect(isEmailVerified).not.toHaveBeenCalled();
});

test('one client address cannot probe the list repeatedly', async () => {
  const ip = '198.18.9.9';
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const allowed = await POST(request({ email: 'a@example.test' }, ip));
    expect(allowed.status).toBe(200);
  }
  const limited = await POST(request({ email: 'a@example.test' }, ip));
  expect(limited.status).toBe(429);
  // A different caller keeps its own budget.
  const other = await POST(request({ email: 'a@example.test' }, '198.18.9.10'));
  expect(other.status).toBe(200);
});

test('a lookup failure reports a retryable error without leaking details', async () => {
  isEmailVerified.mockRejectedValue(new Error('connection string secret'));
  const response = await POST(
    request({ email: 'person@example.test' }, '198.18.0.6'),
  );
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain('secret');
});

test('rotating the address header still meets a process-wide ceiling', async () => {
  // A fresh module instance, so the counters of the tests above do not count.
  vi.resetModules();
  const { POST: fresh } =
    await import('../../src/app/api/verification-status/route');
  let refused = 0;
  for (let attempt = 0; attempt < 70; attempt += 1) {
    const response = await fresh(
      request({ email: 'a@example.test' }, `198.18.10.${attempt}`),
    );
    if (response.status === 429) refused += 1;
  }
  expect(refused).toBe(10);
  expect(isEmailVerified).toHaveBeenCalledTimes(60);
});
