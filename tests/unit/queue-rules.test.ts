import { expect, test } from 'vitest';
import {
  MAX_DELIVERY_ATTEMPTS,
  classifyQueueJob,
  queueProblemLabels,
  queueResetEligibility,
} from '../../src/lib/queue-rules';

function job(patch: Record<string, unknown> = {}) {
  return {
    id: 'job-1',
    status: 'FAILED',
    attemptCount: 0,
    lastError: null as string | null,
    ...patch,
  };
}

test('the shared attempt ceiling matches the delivery engine', () => {
  expect(MAX_DELIVERY_ATTEMPTS).toBe(5);
});

test('queue jobs are classified by the engine status and error markers', () => {
  expect(classifyQueueJob(job({ status: 'PROCESSING', lastError: null }))).toBe(
    'processing',
  );
  expect(
    classifyQueueJob(
      job({ lastError: 'DELIVERY_UNCERTAIN: SMTP 可能已接受邮件' }),
    ),
  ).toBe('uncertain');
  expect(
    classifyQueueJob(
      job({ lastError: 'CANCELLED: 提醒配置已变更或生日已过期' }),
    ),
  ).toBe('cancelled');
  expect(
    classifyQueueJob(job({ attemptCount: 5, lastError: 'SMTP 连接超时' })),
  ).toBe('exhausted');
  expect(
    classifyQueueJob(job({ attemptCount: 2, lastError: 'SMTP 拒绝收件地址' })),
  ).toBe('failed');
  expect(classifyQueueJob(job({ status: 'PENDING', lastError: null }))).toBe(
    'pending',
  );
  expect(classifyQueueJob(job({ status: 'SENT', lastError: null }))).toBe(
    'sent',
  );
});

test('only uncertain or exhausted jobs may be reset, and uncertainty requires a note', () => {
  expect(
    queueResetEligibility(job({ lastError: 'DELIVERY_UNCERTAIN: x' })),
  ).toEqual({ allowed: true, requiresNote: true });
  expect(
    queueResetEligibility(job({ attemptCount: 5, lastError: 'SMTP 连接超时' })),
  ).toEqual({ allowed: true, requiresNote: false });
});

test('jobs the engine still owns cannot be reset', () => {
  const blocked: [Record<string, unknown>, RegExp][] = [
    [{ lastError: 'CANCELLED: 提醒配置已变更或生日已过期' }, /取消|失效/],
    [{ status: 'PROCESSING', lastError: null }, /处理/],
    [{ attemptCount: 2, lastError: 'SMTP 拒绝收件地址' }, /自动重试/],
    [{ status: 'PENDING', lastError: null }, /自动重试|等待/],
    [{ status: 'SENT', lastError: null }, /发送/],
  ];
  for (const [patch, reason] of blocked) {
    const result = queueResetEligibility(job(patch));
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(reason);
  }
});

test('every classification has a readable Chinese label', () => {
  for (const kind of [
    'processing',
    'uncertain',
    'cancelled',
    'exhausted',
    'failed',
    'pending',
    'sent',
  ] as const)
    expect(queueProblemLabels[kind]).toBeTruthy();
});
