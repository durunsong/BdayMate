// Shared vocabulary for the email queue so the admin console and the delivery
// engine agree on status markers and the retry ceiling.
export const MAX_DELIVERY_ATTEMPTS = 5;
export const uncertainMarker = 'DELIVERY_UNCERTAIN:';
export const cancelledMarker = 'CANCELLED:';

export type QueueProblem =
  | 'pending'
  | 'processing'
  | 'uncertain'
  | 'cancelled'
  | 'exhausted'
  | 'failed'
  | 'sent';

export const queueProblemLabels: Record<QueueProblem, string> = {
  pending: '等待发送',
  processing: '处理中',
  uncertain: '投递不确定',
  cancelled: '已取消',
  exhausted: '重试耗尽',
  failed: '等待自动重试',
  sent: '已发送',
};

export type QueueJobLike = {
  status: string;
  attemptCount: number;
  lastError: string | null;
};

export function classifyQueueJob(job: QueueJobLike): QueueProblem {
  if (job.status === 'PROCESSING') return 'processing';
  if (job.lastError?.startsWith(uncertainMarker)) return 'uncertain';
  if (job.lastError?.startsWith(cancelledMarker)) return 'cancelled';
  if (job.status === 'FAILED')
    return job.attemptCount >= MAX_DELIVERY_ATTEMPTS ? 'exhausted' : 'failed';
  if (job.status === 'SENT') return 'sent';
  return 'pending';
}

export type ResetEligibility = {
  allowed: boolean;
  requiresNote: boolean;
  reason?: string;
};

/**
 * Only jobs the engine has given up on may be reset. Uncertain deliveries
 * need a note proving the admin checked the provider, because a blind resend
 * can duplicate mail; cancelled jobs have no plan to deliver any more.
 */
export function queueResetEligibility(job: QueueJobLike): ResetEligibility {
  switch (classifyQueueJob(job)) {
    case 'uncertain':
      return { allowed: true, requiresNote: true };
    case 'exhausted':
      return { allowed: true, requiresNote: false };
    case 'cancelled':
      return {
        allowed: false,
        requiresNote: false,
        reason: '提醒计划已变更，任务已失效；重置后会再次被取消',
      };
    case 'processing':
      return {
        allowed: false,
        requiresNote: false,
        reason: '任务正在处理中；超过 15 分钟未完成会自动标记为投递不确定',
      };
    case 'failed':
      return {
        allowed: false,
        requiresNote: false,
        reason: '系统仍会自动重试，达到上限后才能手动重置',
      };
    case 'sent':
      return {
        allowed: false,
        requiresNote: false,
        reason: '任务已发送，不能重置',
      };
    default:
      return {
        allowed: false,
        requiresNote: false,
        reason: '任务在等待发送时间，系统会自动处理',
      };
  }
}
