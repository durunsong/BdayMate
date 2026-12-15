'use client';
import { useState, type FormEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import type { AdminQueueList } from '@/services/admin';
import { queueProblemLabels, type QueueProblem } from '@/lib/queue-rules';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  Modal,
  PageHeading,
  Panel,
  Textarea,
} from '@/components/ui';
import { useAction } from '@/features/use-action';
import { useProgressRouter as useRouter } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { performAdminAction } from '@/app/admin/actions';
import { formatTime, pageHref, Pagination } from './shared';

type Job = AdminQueueList['jobs'][number];
const filters = [
  'all',
  'uncertain',
  'exhausted',
  'cancelled',
  'failed',
  'processing',
] as const;
const filterLabels: Record<(typeof filters)[number], string> = {
  all: '全部',
  ...queueProblemLabels,
};
const problemTone: Record<
  QueueProblem,
  'danger' | 'warm' | 'neutral' | 'success' | 'primary'
> = {
  uncertain: 'danger',
  exhausted: 'danger',
  cancelled: 'neutral',
  failed: 'warm',
  processing: 'primary',
  pending: 'neutral',
  sent: 'success',
};

export function QueuePage({ data }: { data: AdminQueueList }) {
  const { run, pending } = useAction(performAdminAction);
  const router = useRouter();
  const [job, setJob] = useState<Job | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  async function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!job) return;
    const result = await run('resetQueueJob', { id: job.id, note });
    if (result.ok) {
      setJob(null);
      setNote('');
      setError('');
    } else setError(result.message);
  }
  return (
    <>
      <PageHeading
        title="邮件队列"
        description="全站失败与处理中的提醒任务。只有投递不确定或重试耗尽的任务可以手动重置。"
      />
      <Panel>
        <div className="panel-heading" style={{ flexWrap: 'wrap' }}>
          <h2>任务列表</h2>
          <div className="filter-status" role="group" aria-label="按问题筛选">
            {filters.map((filter) => (
              <button
                key={filter}
                className={cn(data.problem === filter && 'active')}
                aria-pressed={data.problem === filter}
                onClick={() =>
                  router.push(pageHref('/admin/queue', { problem: filter }))
                }
              >
                {filterLabels[filter]}
                {filter === 'all' ? '' : ` ${data.counts[filter]}`}
              </button>
            ))}
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>任务</th>
                <th>状态</th>
                <th>计划时间</th>
                <th>错误</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data.jobs.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div className="admin-cell-main">{row.subject}</div>
                    <div className="admin-cell-sub">
                      收件人 {row.recipient} · 账号 {row.owner}
                      {row.contact ? ` · 联系人 ${row.contact}` : ''}
                    </div>
                  </td>
                  <td>
                    <Badge tone={problemTone[row.problem]}>
                      {queueProblemLabels[row.problem]}
                    </Badge>
                    <div className="admin-cell-sub" style={{ marginTop: 4 }}>
                      已尝试 {row.attemptCount} 次
                    </div>
                  </td>
                  <td className="admin-cell-sub">
                    {formatTime(row.scheduledAt)}
                  </td>
                  <td className="admin-cell-sub" style={{ maxWidth: 280 }}>
                    {row.lastError ?? '—'}
                  </td>
                  <td>
                    {row.eligibility.allowed ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={pending}
                        onClick={() => {
                          setError('');
                          setNote('');
                          setJob(row);
                        }}
                      >
                        <RotateCcw size={14} />
                        重置
                      </Button>
                    ) : (
                      <span
                        className="admin-cell-sub"
                        title={row.eligibility.reason}
                      >
                        {row.eligibility.reason}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.jobs.length === 0 && (
            <EmptyState
              title="没有符合条件的任务"
              description="队列里现在没有这类问题。"
            />
          )}
        </div>
        {data.total > 0 && (
          <Pagination page={data.page} pages={data.pages} total={data.total} />
        )}
      </Panel>
      <Modal
        open={job !== null}
        onOpenChange={(open) => !open && setJob(null)}
        title="重置队列任务"
        description={
          job?.eligibility.requiresNote
            ? '这封邮件可能已经被服务商接受。重置前请先向邮件服务商核实它没有发出，否则收件人可能收到两封。'
            : '任务会回到待发送状态，并按当前的提醒设置重新计算发送时间。'
        }
      >
        <form className="stack" onSubmit={reset}>
          <p className="small muted">
            {job?.subject} → {job?.recipient}
          </p>
          <p className="small muted">
            已过提醒日的任务不会被补发，重置后会保持取消状态。
          </p>
          <Field
            id="queue-reset-note"
            label={
              job?.eligibility.requiresNote ? '核实说明 *' : '备注（可选）'
            }
            hint={
              job?.eligibility.requiresNote
                ? '例如：已在服务商后台确认该邮件未发出'
                : undefined
            }
          >
            <Textarea
              id="queue-reset-note"
              value={note}
              maxLength={300}
              rows={3}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          {error && (
            <p className="danger-text" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setJob(null)}
            >
              取消
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={pending}
              disabled={job?.eligibility.requiresNote && note.trim().length < 2}
            >
              确认重置
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
