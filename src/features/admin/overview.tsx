'use client';
import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import type { AdminOverview } from '@/services/admin';
import { Button, PageHeading, Panel } from '@/components/ui';
import { useAction } from '@/features/use-action';
import { performAdminAction } from '@/app/admin/actions';
import {
  formatTime,
  relativeTime,
  SourceBadge,
  Stat,
  pageHref,
} from './shared';

export function OverviewPage({ data }: { data: AdminOverview }) {
  const { run, pending } = useAction(performAdminAction);
  const [busy, setBusy] = useState<'generate' | 'process' | null>(null);
  async function trigger(task: 'generate' | 'process') {
    setBusy(task);
    try {
      await run('runScheduler', { task });
    } finally {
      setBusy(null);
    }
  }
  return (
    <>
      <PageHeading
        title="平台运行情况"
        description="用户、邮件通道与调度的一次完整查看；所有配置都可以在左侧完成。"
      />
      <div className="admin-stats">
        <Stat
          label="用户"
          value={data.users.total}
          hint={`${data.users.verified} 位已验证邮箱`}
        />
        <Stat label="管理员" value={data.users.admins} hint="至少保留一名" />
        <Stat
          label="封禁账号"
          value={data.users.banned}
          tone={data.users.banned ? 'danger' : undefined}
        />
        <Stat label="联系人" value={data.contacts} hint="全部用户合计" />
        <Stat label="待发送" value={data.queue.pending} />
        <Stat
          label="需要处理"
          value={data.queue.uncertain + data.queue.exhausted}
          tone={
            data.queue.uncertain + data.queue.exhausted ? 'danger' : undefined
          }
          hint={`投递不确定 ${data.queue.uncertain} · 重试耗尽 ${data.queue.exhausted}`}
        />
      </div>
      <div className="admin-grid">
        <Panel>
          <div className="panel-heading">
            <div>
              <h2>邮件通道</h2>
              <p>验证邮件、密码重置、提醒与祝福都经由这里发出。</p>
            </div>
            <SourceBadge source={data.smtp.source} />
          </div>
          <div className="settings-section" style={{ paddingTop: 0 }}>
            <dl className="admin-kv">
              <dt>发件地址</dt>
              <dd>{data.smtp.from || '尚未配置'}</dd>
              <dt>SMTP 主机</dt>
              <dd>{data.smtp.host || '尚未配置'}</dd>
              <dt>密码</dt>
              <dd>{data.smtp.hasPassword ? '已设置（不显示）' : '未设置'}</dd>
            </dl>
            <div className="admin-actions">
              <Button variant="secondary" asChild>
                <Link href="/admin/email">配置邮件服务</Link>
              </Button>
            </div>
          </div>
        </Panel>
        <Panel>
          <div className="panel-heading">
            <div>
              <h2>提醒调度</h2>
              <p>定时器不可靠时，可以在这里手动执行一次。</p>
            </div>
          </div>
          <div className="settings-section" style={{ paddingTop: 0 }}>
            <dl className="admin-kv">
              <dt>最近生成</dt>
              <dd
                title={
                  data.cron.generate.at
                    ? formatTime(data.cron.generate.at)
                    : undefined
                }
              >
                {relativeTime(data.cron.generate.at)}
                {data.cron.generate.run
                  ? ` · ${data.cron.generate.run.summary}`
                  : ''}
              </dd>
              <dt>最近处理</dt>
              <dd
                title={
                  data.cron.process.at
                    ? formatTime(data.cron.process.at)
                    : undefined
                }
              >
                {relativeTime(data.cron.process.at)}
                {data.cron.process.run
                  ? ` · ${data.cron.process.run.summary}`
                  : ''}
              </dd>
              <dt>队列</dt>
              <dd>
                待发送 {data.queue.pending} · 处理中 {data.queue.processing} ·
                失败 {data.queue.failed}
              </dd>
            </dl>
            <div className="admin-actions">
              <Button
                variant="secondary"
                loading={busy === 'generate'}
                disabled={pending}
                onClick={() => void trigger('generate')}
              >
                <RefreshCw size={15} />
                立即生成提醒
              </Button>
              <Button
                variant="secondary"
                loading={busy === 'process'}
                disabled={pending}
                onClick={() => void trigger('process')}
              >
                <Send size={15} />
                立即处理队列
              </Button>
              {data.queue.uncertain + data.queue.exhausted > 0 && (
                <Button variant="ghost" asChild>
                  <Link
                    href={pageHref('/admin/queue', { problem: 'uncertain' })}
                  >
                    <AlertTriangle size={15} />
                    查看需要处理的任务
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </Panel>
        <Panel>
          <div className="panel-heading">
            <div>
              <h2>站点</h2>
              <p>注册入口与新账户的默认设置。</p>
            </div>
            <Link href="/admin/site" className="text-link">
              修改
            </Link>
          </div>
          <div className="settings-section" style={{ paddingTop: 0 }}>
            <dl className="admin-kv">
              <dt>新用户注册</dt>
              <dd>{data.site.allowRegistration ? '开放中' : '已关闭'}</dd>
              <dt>默认时区</dt>
              <dd>{data.site.defaultTimeZone}</dd>
            </dl>
          </div>
        </Panel>
        <Panel>
          <div className="panel-heading">
            <div>
              <h2>最近的管理操作</h2>
              <p>配置、权限与队列的每一次变更都留痕。</p>
            </div>
            <Link href="/admin/audit" className="text-link">
              全部记录
            </Link>
          </div>
          {data.recentAudit.length === 0 ? (
            <div className="settings-section" style={{ paddingTop: 0 }}>
              <p
                className="small muted"
                style={{ display: 'flex', gap: 8, alignItems: 'center' }}
              >
                <ShieldCheck size={16} />
                还没有管理操作记录。
              </p>
            </div>
          ) : (
            <div className="admin-audit-list">
              {data.recentAudit.map((entry) => (
                <div className="admin-audit-row" key={entry.id}>
                  <span>
                    <strong>{entry.label}</strong>
                    <span className="muted"> · {entry.actorEmail}</span>
                  </span>
                  <time dateTime={entry.createdAt}>
                    {relativeTime(entry.createdAt)}
                  </time>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
