import type { CronTask } from '@/lib/platform-settings-store';
import { DomainError } from './errors';

// The route handlers report every run to the admin overview; the response shape is unchanged.
export function cronSummary(
  task: CronTask,
  result: Record<string, number>,
): string {
  return task === 'generate'
    ? `生成 ${result.generated} 个提醒任务，覆盖 ${result.users} 位用户`
    : `处理 ${result.processed} 个任务：发送 ${result.sent} 封，失败 ${result.failed} 封`;
}
export function cronFailureSummary(error: unknown): string {
  return error instanceof DomainError
    ? error.message
    : '执行失败，请检查服务状态';
}
