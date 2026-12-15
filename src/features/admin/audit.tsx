'use client';
import type { AdminAuditList } from '@/services/admin';
import { ScrollText } from 'lucide-react';
import { EmptyState, PageHeading, Panel } from '@/components/ui';
import { formatTime, Pagination } from './shared';

type Entry = AdminAuditList['entries'][number];
type Detail = Record<string, unknown>;

function text(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
}

/** Turns the structured detail into one readable line per known action. */
export function describeAudit(action: string, detail: unknown): string {
  const d = (detail ?? {}) as Detail;
  switch (action) {
    case 'user.set_role':
      return `${text(d.targetEmail)}：${d.to === 'admin' ? '任命为管理员' : '撤销管理员'}`;
    case 'user.ban':
      return `${text(d.targetEmail)}，原因：${text(d.reason)}${d.days ? `，${text(d.days)} 天` : '，永久'}`;
    case 'user.unban':
      return `${text(d.targetEmail)}`;
    case 'user.revoke_sessions':
      return `${text(d.targetEmail)} 全部设备下线`;
    case 'smtp.update':
      return `${text(d.host)}:${text(d.port)}，发件 ${text(d.from)}（${text(d.fromName)}）${d.passwordChanged ? '，密码已更新' : ''}`;
    case 'smtp.reset':
      return '删除后台配置，改用环境变量';
    case 'site.update': {
      const from = (d.from ?? {}) as Detail;
      const to = (d.to ?? {}) as Detail;
      const parts: string[] = [];
      if (from.allowRegistration !== to.allowRegistration)
        parts.push(`注册 ${to.allowRegistration ? '开放' : '关闭'}`);
      if (from.defaultTimeZone !== to.defaultTimeZone)
        parts.push(
          `默认时区 ${text(from.defaultTimeZone)} → ${text(to.defaultTimeZone)}`,
        );
      return parts.join('；') || '无变化';
    }
    case 'queue.reset':
      return `${text(d.recipient)}「${text(d.subject)}」：${d.outcome === 'reset' ? '已重置' : '计划已失效，保持取消'}；备注：${text(d.note)}`;
    case 'cron.run': {
      const result = (d.result ?? {}) as Detail;
      return d.task === 'generate'
        ? `生成提醒：${text(result.generated)} 个任务`
        : `处理队列：${text(result.processed)} 个，发送 ${text(result.sent)}，失败 ${text(result.failed)}`;
    }
    default: {
      const entries = Object.entries(d).filter(
        ([, value]) => typeof value !== 'object',
      );
      return (
        entries.map(([key, value]) => `${key}：${text(value)}`).join('，') ||
        '—'
      );
    }
  }
}

export function AuditPage({ data }: { data: AdminAuditList }) {
  return (
    <>
      <PageHeading
        title="审计日志"
        description={`共 ${data.total} 条记录。配置、权限与队列的每一次管理变更都在这里，操作者注销后记录仍保留。`}
      />
      <Panel>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>时间（北京时间）</th>
                <th>操作者</th>
                <th>操作</th>
                <th>摘要</th>
                <th>来源 IP</th>
              </tr>
            </thead>
            <tbody>
              {data.entries.map((entry: Entry) => (
                <tr key={entry.id}>
                  <td
                    className="admin-cell-sub"
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    <time dateTime={entry.createdAt}>
                      {formatTime(entry.createdAt)}
                    </time>
                  </td>
                  <td className="admin-cell-sub">{entry.actorEmail}</td>
                  <td>
                    <span className="admin-cell-main">{entry.label}</span>
                    <div className="admin-cell-sub">
                      {entry.targetType ?? ''}
                      {entry.targetId ? ` · ${entry.targetId}` : ''}
                    </div>
                  </td>
                  <td className="admin-cell-sub" style={{ maxWidth: 420 }}>
                    {describeAudit(entry.action, entry.detail)}
                  </td>
                  <td className="admin-cell-sub">{entry.ipAddress ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.entries.length === 0 && (
            <EmptyState
              icon={<ScrollText size={26} />}
              title="还没有记录"
              description="管理操作发生后会出现在这里。"
            />
          )}
        </div>
        {data.total > 0 && (
          <Pagination page={data.page} pages={data.pages} total={data.total} />
        )}
      </Panel>
    </>
  );
}
