import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

const { run } = vi.hoisted(() => ({
  run: vi.fn(async () => ({ ok: true, message: '' })),
}));
vi.mock('@/features/use-action', () => ({
  useAction: () => ({ pending: false, run }),
}));
vi.mock('@/app/admin/actions', () => ({ performAdminAction: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/queue',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/admin-shell', () => ({ AdminShell: () => null }));

import type { AdminQueueList } from '@/services/admin';
import { AuditPage, describeAudit } from '@/features/admin/audit';
import { QueuePage } from '@/features/admin/queue';
import { OverviewPage } from '@/features/admin/overview';
import { UsersPage } from '@/features/admin/users';
import { EmailSettingsPage } from '@/features/admin/email';

type QueueJob = AdminQueueList['jobs'][number];
const job = (patch: Partial<QueueJob> = {}): QueueJob => ({
  id: 'job',
  owner: 'owner@example.test',
  contact: '小林',
  recipient: 'lin@example.test',
  subject: '小林 的生日还有 3 天',
  template: 'BIRTHDAY',
  status: 'FAILED',
  problem: 'exhausted',
  eligibility: { allowed: true, requiresNote: false },
  scheduledAt: '2026-12-15T01:00:00.000Z',
  attemptCount: 5,
  lastError: 'SMTP 连接超时',
  ...patch,
});
const queueData = (jobs: QueueJob[]): AdminQueueList => ({
  problem: 'all',
  page: 1,
  pages: 1,
  total: jobs.length,
  counts: {
    uncertain: 0,
    exhausted: 1,
    cancelled: 1,
    failed: 0,
    processing: 0,
  },
  jobs,
});

test('audit details become readable sentences without leaking secrets', () => {
  expect(
    describeAudit('user.set_role', {
      targetEmail: 'a@b.test',
      from: 'user',
      to: 'admin',
    }),
  ).toBe('a@b.test：任命为管理员');
  expect(
    describeAudit('smtp.update', {
      host: 'smtp.x.test',
      port: 465,
      secure: true,
      user: 'u',
      from: 'f@x.test',
      fromName: 'B',
      passwordChanged: true,
      encrypted: 'v1.secret',
    }),
  ).toBe('smtp.x.test:465，发件 f@x.test（B），密码已更新');
  expect(
    describeAudit('site.update', {
      from: { allowRegistration: true, defaultTimeZone: 'UTC' },
      to: { allowRegistration: false, defaultTimeZone: 'UTC' },
    }),
  ).toBe('注册 关闭');
  expect(
    describeAudit('queue.reset', {
      recipient: 'r@x.test',
      subject: 'S',
      outcome: 'expired',
      note: '已核实',
    }),
  ).toBe('r@x.test「S」：计划已失效，保持取消；备注：已核实');
  expect(
    describeAudit('cron.run', {
      task: 'process',
      result: { processed: 3, sent: 2, failed: 1 },
    }),
  ).toBe('处理队列：3 个，发送 2，失败 1');
  expect(describeAudit('future.action', { a: 1, b: true })).toBe(
    'a：1，b：true',
  );
});

test('the audit page renders entries with Beijing-time labels', () => {
  const html = renderToStaticMarkup(
    createElement(AuditPage, {
      data: {
        page: 1,
        pages: 1,
        total: 1,
        entries: [
          {
            id: 'log-1',
            actorId: 'admin',
            actorEmail: 'admin@example.test',
            action: 'smtp.update',
            label: '更新邮件配置',
            targetType: 'setting',
            targetId: 'smtp',
            detail: {
              host: 'smtp.example.com',
              port: 465,
              secure: true,
              user: 'u',
              from: 'f@example.com',
              fromName: 'B',
              passwordChanged: true,
            },
            ipAddress: '203.0.113.9',
            createdAt: '2026-12-15T01:00:00.000Z',
          },
        ],
      },
    }),
  );
  expect(html).toContain('时间（北京时间）');
  expect(html).toContain('admin@example.test');
  expect(html).toContain('密码已更新');
  expect(html).toContain('203.0.113.9');
  expect(html).not.toContain('v1.');
});

test('queue rows offer a reset only where the engine allows one and explain the rest', () => {
  const html = renderToStaticMarkup(
    createElement(QueuePage, {
      data: queueData([
        job(),
        job({
          id: 'uncertain',
          problem: 'uncertain',
          lastError: 'DELIVERY_UNCERTAIN: x',
          eligibility: { allowed: true, requiresNote: true },
        }),
        job({
          id: 'cancelled',
          problem: 'cancelled',
          lastError: 'CANCELLED: 提醒配置已变更或生日已过期',
          eligibility: {
            allowed: false,
            requiresNote: false,
            reason: '提醒计划已变更，任务已失效；重置后会再次被取消',
          },
        }),
        job({
          id: 'processing',
          status: 'PROCESSING',
          problem: 'processing',
          lastError: null,
          eligibility: {
            allowed: false,
            requiresNote: false,
            reason: '任务正在处理中；超过 15 分钟未完成会自动标记为投递不确定',
          },
        }),
      ]),
    }),
  );
  expect(html.match(/>重置</g)?.length).toBe(2);
  expect(html).toContain('重置后会再次被取消');
  expect(html).toContain('超过 15 分钟未完成');
  expect(html).toContain('投递不确定');
  expect(html).toContain('重试耗尽');
});

test('the overview page summarises users, queue, scheduler and the mail channel', () => {
  const html = renderToStaticMarkup(
    createElement(OverviewPage, {
      data: {
        users: { total: 12, verified: 10, admins: 1, banned: 0 },
        contacts: 40,
        queue: {
          pending: 3,
          processing: 0,
          failed: 2,
          uncertain: 1,
          exhausted: 1,
        },
        smtp: {
          source: 'environment',
          host: 'smtp.example.com',
          from: 'noreply@example.com',
          hasPassword: true,
        },
        site: { allowRegistration: true, defaultTimeZone: 'Asia/Shanghai' },
        cron: {
          generate: { run: null, at: null },
          process: {
            run: { ok: true, summary: '已处理 1 个任务', durationMs: 120 },
            at: '2026-12-15T01:00:00.000Z',
          },
        },
        recentAudit: [],
      },
    }),
  );
  expect(html).toContain('需要处理');
  expect(html).toContain('环境变量');
  expect(html).toContain('立即生成提醒');
  expect(html).toContain('立即处理队列');
  expect(html).toContain('从未运行');
  expect(html).toContain('href="/admin/queue?problem=uncertain"');
});

test('the users page blocks actions on the acting administrator and labels roles', () => {
  const row = (id: string, role: string) => ({
    id,
    email: `${id}@example.test`,
    name: id,
    image: null,
    emailVerified: true,
    role,
    banned: false,
    banReason: null,
    banExpires: null,
    createdAt: '2026-12-01T00:00:00.000Z',
  });
  const html = renderToStaticMarkup(
    createElement(UsersPage, {
      selfId: 'me',
      data: {
        q: '',
        page: 1,
        pages: 1,
        total: 2,
        admins: 1,
        users: [row('me', 'admin'), row('other', 'user')],
      },
    }),
  );
  expect(html).toContain('管理员');
  expect(html).toContain('普通用户');
  expect(html).toContain('设为管理员');
  expect(html).toContain('撤销管理员');
  expect(html).toContain('不能修改自己的角色');
  expect(html.match(/disabled=""/g)?.length).toBeGreaterThanOrEqual(3);
});

test('the email page explains the effective source and never prints a password', () => {
  const html = renderToStaticMarkup(
    createElement(EmailSettingsPage, {
      data: {
        source: 'database',
        hasPassword: true,
        host: 'smtp.example.com',
        port: 465,
        secure: true,
        user: 'sender',
        from: 'sender@example.com',
        fromName: 'BdayMate',
        updatedAt: '2026-12-15T01:00:00.000Z',
        updatedById: 'admin',
      },
    }),
  );
  expect(html).toContain('数据库配置');
  expect(html).toContain('已保存密码。留空表示保留原密码');
  expect(html).toContain('恢复为环境变量');
  expect(html).toContain('测试连接');
  expect(html).toMatch(/type="password"/);
  const passwordInput =
    html.match(/<input[^>]*type="password"[^>]*>/)?.[0] ?? '';
  expect(passwordInput).not.toContain('value=');
  // Non-secret fields are prefilled so the administrator can edit them in place.
  expect(html).toContain('value="smtp.example.com"');
  expect(html).toContain('value="sender@example.com"');
});
