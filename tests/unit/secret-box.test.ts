import { expect, test } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  type SecretBoxError,
} from '../../src/lib/secret-box';

const key = 'a-test-only-secret-with-at-least-32-chars!';

test('encrypted secrets round-trip and never contain the plaintext', () => {
  const payload = encryptSecret('smtp-password-123', key);
  expect(payload).not.toContain('smtp-password-123');
  expect(payload.startsWith('v1.')).toBe(true);
  expect(decryptSecret(payload, key)).toBe('smtp-password-123');
});

test('every encryption uses a fresh IV so identical inputs differ', () => {
  expect(encryptSecret('same', key)).not.toBe(encryptSecret('same', key));
});

test('a different key or a tampered payload cannot be decrypted', () => {
  const payload = encryptSecret('smtp-password-123', key);
  expect(() =>
    decryptSecret(payload, 'another-test-secret-with-at-least-32-chars!'),
  ).toThrow();
  const parts = payload.split('.');
  const tampered = [parts[0], parts[1], parts[2], 'bm90LXRoZS1zYW1l'].join('.');
  expect(() => decryptSecret(tampered, key)).toThrow();
});

test('malformed payloads and missing key material are rejected', () => {
  for (const bad of ['', 'v1', 'v1.a', 'v2.a.b.c', 'v1.....'])
    expect(() => decryptSecret(bad, key)).toThrow();
  expect(() => encryptSecret('x', '')).toThrow();
  expect(() => encryptSecret('x', 'too-short')).toThrow();
});

test('errors expose a stable type without echoing the plaintext', () => {
  let caught: unknown;
  try {
    decryptSecret('v1.a.b.c', key);
  } catch (error) {
    caught = error;
  }
  expect((caught as SecretBoxError).name).toBe('SecretBoxError');
  expect(String((caught as Error).message)).not.toMatch(/a\.b\.c/);
});
