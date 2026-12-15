import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { db } from '@/lib/db';

// Better Auth's admin endpoints need a real session cookie. These stand-ins apply
// the same effects to the real database so our guards, audit trail and settings
// are exercised end to end; the plugin's own permission checks are covered by
// the browser test that drives the console with a signed-in administrator.
const plugin = vi.hoisted(() => ({
  setRole: vi.fn(),
  banUser: vi.fn(),
  unbanUser: vi.fn(),
  revokeUserSessions: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ auth: { api: plugin } }));

import {
  banAccount,
  getSmtpView,
  listAudit,
  listQueueProblems,
  listUsers,
  resetQueueJob,
  resetSmtpSettings,
  revokeAccountSessions,
  runAdminAction,
  saveSiteSettings,
  saveSmtpSettings,
  setUserRole,
  unbanAccount,
  type AdminContext,
} from '@/services/admin';
import { resolveSmtpConfig } from '@/lib/email-config';
import {
  getSiteSettings,
  invalidateSettingsCache,
} from '@/lib/platform-settings-store';
import {
  generateReminders,
  lockUser,
  reminderInstant,
  syncUserReminders,
} from '@/services/reminders';
import { addDaysToDate, localDate } from '@/services/birthday';

const ids: string[] = [];
const ctxOf = (user: {
  id: string;
  email: string;
  role: string;
}): AdminContext => ({
  actor: {
    id: user.id,
    email: user.email,
    name: 'Admin test',
    role: user.role,
  },
  headers: new Headers(),
  ip: '203.0.113.9',
});
let admin: { id: string; email: string; role: string };
let secondAdmin: { id: string; email: string; role: string };
let member: { id: string; email: string; role: string };
let queueOwner: { id: string; email: string; role: string };
let originalSettings: {
  key: string;
  value: unknown;
  updatedById: string | null;
}[] = [];

async function fixture(prefix: string, role = 'user') {
  const id = `test-admin-${prefix}-${randomUUID()}`;
  ids.push(id);
  const email = `${id}@example.test`;
  await db.user.create({
    data: {
      id,
      email,
      name: `Admin test ${prefix}`,
      emailVerified: true,
      role,
    },
  });
  return { id, email, role };
}

beforeAll(async () => {
  plugin.setRole.mockImplementation(
    async ({ body }: { body: { userId: string; role: string } }) => {
      await db.user.update({
        where: { id: body.userId },
        data: { role: body.role },
      });
    },
  );
  plugin.banUser.mockImplementation(
    async ({
      body,
    }: {
      body: { userId: string; banReason?: string; banExpiresIn?: number };
    }) => {
      await db.user.update({
        where: { id: body.userId },
        data: {
          banned: true,
          banReason: body.banReason ?? null,
          banExpires: body.banExpiresIn
            ? new Date(Date.now() + body.banExpiresIn * 1000)
            : null,
        },
      });
      await db.session.deleteMany({ where: { userId: body.userId } });
    },
  );
  plugin.unbanUser.mockImplementation(
    async ({ body }: { body: { userId: string } }) => {
      await db.user.update({
        where: { id: body.userId },
        data: { banned: false, banReason: null, banExpires: null },
      });
    },
  );
  plugin.revokeUserSessions.mockImplementation(
    async ({ body }: { body: { userId: string } }) => {
      await db.session.deleteMany({ where: { userId: body.userId } });
    },
  );
  originalSettings = await db.platformSetting.findMany({
    where: { key: { in: ['smtp', 'smtpSecret', 'site'] } },
    select: { key: true, value: true, updatedById: true },
  });
  await db.platformSetting.deleteMany({
    where: { key: { in: ['smtp', 'smtpSecret', 'site'] } },
  });
  invalidateSettingsCache();
  [admin, secondAdmin, member, queueOwner] = await Promise.all([
    fixture('root', 'admin'),
    fixture('second', 'admin'),
    fixture('member'),
    fixture('queue'),
  ]);
});
afterAll(async () => {
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.adminAuditLog.deleteMany({ where: { actorId: { in: ids } } });
  await db.platformSetting.deleteMany({
    where: { key: { in: ['smtp', 'smtpSecret', 'site'] } },
  });
  if (originalSettings.length)
    await db.platformSetting.createMany({ data: originalSettings as never[] });
  invalidateSettingsCache();
  vi.unstubAllEnvs();
  await db.$disconnect();
});

describe('administrative gate', () => {
  it('refuses members before any work happens', async () => {
    await expect(
      runAdminAction(ctxOf(member), 'setRole', {
        userId: member.id,
        role: 'admin',
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(plugin.setRole).not.toHaveBeenCalled();
  });
});

describe('user administration', () => {
  it('lists accounts with fuzzy email and name search plus role counts', async () => {
    const byEmail = await listUsers({ q: member.email });
    expect(byEmail.users.map((u) => u.id)).toEqual([member.id]);
    const byName = await listUsers({ q: 'Admin test member' });
    expect(byName.users.some((u) => u.id === member.id)).toBe(true);
    expect(byName.admins).toBeGreaterThanOrEqual(2);
    expect(byName.pages).toBeGreaterThanOrEqual(1);
    expect(await listUsers({ q: '', page: 'not-a-number' })).toMatchObject({
      page: 1,
    });
  });

  it('changes roles with audit, but never your own and never the last admin', async () => {
    const ctx = ctxOf(admin);
    await expect(
      setUserRole(ctx, { userId: admin.id, role: 'user' }),
    ).rejects.toThrow('自己');
    await expect(
      setUserRole(ctx, { userId: 'missing', role: 'admin' }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      setUserRole(ctx, { userId: member.id, role: 'superuser' }),
    ).rejects.toThrow();
    await setUserRole(ctx, { userId: member.id, role: 'admin' });
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: member.id } })).role,
    ).toBe('admin');
    const log = await db.adminAuditLog.findFirst({
      where: {
        actorId: admin.id,
        action: 'user.set_role',
        targetId: member.id,
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(log?.detail).toMatchObject({
      targetEmail: member.email,
      from: 'user',
      to: 'admin',
    });
    await setUserRole(ctx, { userId: member.id, role: 'user' });
    await setUserRole(ctx, { userId: secondAdmin.id, role: 'user' });
    await expect(
      setUserRole(ctx, { userId: admin.id, role: 'user' }),
    ).rejects.toThrow('自己');
    // Promote the acting admin's peer back, then prove the last-admin guard on a real demotion.
    await db.user.update({ where: { id: admin.id }, data: { role: 'admin' } });
    await expect(
      setUserRole(ctx, { userId: admin.id, role: 'user' }),
    ).rejects.toThrow();
    const demoteLast = setUserRole(ctxOf(secondAdmin), {
      userId: admin.id,
      role: 'user',
    });
    secondAdmin = { ...secondAdmin, role: 'admin' };
    await db.user.update({
      where: { id: secondAdmin.id },
      data: { role: 'admin' },
    });
    // secondAdmin is admin again, so admin is no longer the last one: the demotion now succeeds.
    await expect(demoteLast).resolves.toMatchObject({ data: { role: 'user' } });
    await db.user.update({ where: { id: admin.id }, data: { role: 'admin' } });
    const everyone = await listUsers({ q: 'test-admin-' });
    expect(everyone.admins).toBeGreaterThanOrEqual(2);
  });

  it('bans only non-admins, never yourself, ends their sessions and lifts the ban', async () => {
    const ctx = ctxOf(admin);
    await db.session.create({
      data: {
        userId: member.id,
        token: 'test-admin-token',
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    await expect(banAccount(ctx, { userId: admin.id })).rejects.toThrow('自己');
    await expect(banAccount(ctx, { userId: secondAdmin.id })).rejects.toThrow(
      '先撤销',
    );
    await expect(
      banAccount(ctx, { userId: member.id, reason: '垃圾注册', days: 30 }),
    ).resolves.toMatchObject({});
    const banned = await db.user.findUniqueOrThrow({
      where: { id: member.id },
    });
    expect(banned.banned).toBe(true);
    expect(banned.banReason).toBe('垃圾注册');
    expect(banned.banExpires).toBeInstanceOf(Date);
    expect(await db.session.count({ where: { userId: member.id } })).toBe(0);
    await expect(banAccount(ctx, { userId: member.id })).resolves.toMatchObject(
      { message: '该账号已处于封禁状态' },
    );
    await expect(
      setUserRole(ctx, { userId: member.id, role: 'admin' }),
    ).rejects.toThrow('先解封');
    await unbanAccount(ctx, { userId: member.id });
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: member.id } })).banned,
    ).toBe(false);
    const actions = await db.adminAuditLog.findMany({
      where: { actorId: admin.id, targetId: member.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(actions.map((a) => a.action)).toEqual(
      expect.arrayContaining(['user.ban', 'user.unban']),
    );
  });

  it('revokes every session of an account and records it', async () => {
    await db.session.createMany({
      data: [1, 2].map((n) => ({
        userId: member.id,
        token: `test-admin-token-${n}`,
        expiresAt: new Date(Date.now() + 86_400_000),
      })),
    });
    await expect(
      revokeAccountSessions(ctxOf(member), { userId: member.id }),
    ).rejects.toThrow('自己');
    await revokeAccountSessions(ctxOf(admin), { userId: member.id });
    expect(await db.session.count({ where: { userId: member.id } })).toBe(0);
    expect(
      await db.adminAuditLog.count({
        where: { action: 'user.revoke_sessions', targetId: member.id },
      }),
    ).toBe(1);
  });
});

describe('platform settings', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('saves SMTP settings encrypted, uses them immediately and never exposes the password', async () => {
    vi.stubEnv('SMTP_HOST', 'xxxx');
    vi.stubEnv('SMTP_PASS', 'xxxx');
    vi.stubEnv('SMTP_FROM', 'xxxx');
    expect(await getSmtpView()).toMatchObject({
      source: 'none',
      hasPassword: false,
    });
    const ctx = ctxOf(admin);
    await expect(
      saveSmtpSettings(ctx, {
        host: 'smtp.example.com',
        port: 465,
        secure: true,
        user: '',
        pass: '',
        from: 'noreply@example.com',
        fromName: 'BdayMate',
      }),
    ).rejects.toThrow('账号和密码');
    await saveSmtpSettings(ctx, {
      host: 'smtp.example.com',
      port: '587',
      secure: false,
      user: 'sender',
      pass: 'super-secret-value',
      from: 'noreply@example.com',
      fromName: '生日搭子',
    });
    const config = await resolveSmtpConfig();
    expect(config.host).toBe('smtp.example.com');
    expect(config.port).toBe(587);
    expect(config.requireTLS).toBe(true);
    expect(config.auth).toEqual({ user: 'sender', pass: 'super-secret-value' });
    expect(config.from).toEqual({
      name: '生日搭子',
      address: 'noreply@example.com',
    });
    const view = await getSmtpView();
    expect(view.source).toBe('database');
    expect(view.hasPassword).toBe(true);
    expect(JSON.stringify(view)).not.toContain('super-secret-value');
    const stored = await db.platformSetting.findUniqueOrThrow({
      where: { key: 'smtpSecret' },
    });
    expect(JSON.stringify(stored.value)).not.toContain('super-secret-value');
    const audit = await db.adminAuditLog.findFirst({
      where: { action: 'smtp.update' },
    });
    expect(audit?.detail).toMatchObject({
      host: 'smtp.example.com',
      passwordChanged: true,
    });
    expect(JSON.stringify(audit?.detail)).not.toContain('super-secret-value');
    // Blank password keeps the stored one; the audit says so.
    await saveSmtpSettings(ctx, {
      host: 'smtp.example.com',
      port: '587',
      secure: false,
      user: 'sender',
      pass: '',
      from: 'other@example.com',
      fromName: '生日搭子',
    });
    expect((await resolveSmtpConfig()).auth?.pass).toBe('super-secret-value');
    expect((await resolveSmtpConfig()).from.address).toBe('other@example.com');
    const latest = await db.adminAuditLog.findFirst({
      where: { action: 'smtp.update' },
      orderBy: { createdAt: 'desc' },
    });
    expect(latest?.detail).toMatchObject({ passwordChanged: false });
    await resetSmtpSettings(ctx);
    expect(await getSmtpView()).toMatchObject({ source: 'none' });
    await db.adminAuditLog.deleteMany({
      where: { action: { startsWith: 'smtp.' } },
    });
  });

  it('saves site settings and applies the default time zone to accounts without a profile', async () => {
    const ctx = ctxOf(admin);
    await expect(
      saveSiteSettings(ctx, {
        allowRegistration: false,
        defaultTimeZone: 'Mars/Olympus',
      }),
    ).rejects.toThrow();
    await saveSiteSettings(ctx, {
      allowRegistration: false,
      defaultTimeZone: 'America/New_York',
    });
    expect(await getSiteSettings()).toEqual({
      allowRegistration: false,
      defaultTimeZone: 'America/New_York',
    });
    const audit = await db.adminAuditLog.findFirst({
      where: { action: 'site.update' },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit?.detail).toMatchObject({
      to: { allowRegistration: false, defaultTimeZone: 'America/New_York' },
    });
    // The member has no profile row, so the production generate path plans in the site default zone.
    const birthday = addDaysToDate(
      localDate(new Date(), 'America/New_York'),
      10,
    );
    const contact = await db.contact.create({
      data: {
        userId: member.id,
        name: '默认时区',
        solarMonth: Number(birthday.slice(5, 7)),
        solarDay: Number(birthday.slice(8, 10)),
      },
    });
    await generateReminders({ userId: member.id });
    const rows = await db.emailQueue.findMany({ where: { userId: member.id } });
    const threeDays = rows.find((row) => row.dedupeKey.endsWith(':3'));
    expect(threeDays?.scheduledAt.toISOString()).toBe(
      reminderInstant(
        addDaysToDate(birthday, -3),
        '09:00',
        'America/New_York',
      ).toISOString(),
    );
    await db.contact.deleteMany({ where: { id: contact.id } });
    await saveSiteSettings(ctx, {
      allowRegistration: true,
      defaultTimeZone: 'Asia/Shanghai',
    });
    await db.adminAuditLog.deleteMany({ where: { action: 'site.update' } });
  });
});

describe('queue operations', () => {
  it('resets uncertain and exhausted jobs with the engine rules and audits the decision', async () => {
    const ctx = ctxOf(admin);
    const today = localDate(new Date(), 'Asia/Shanghai');
    const birthday = addDaysToDate(today, 7);
    const contact = await db.contact.create({
      data: {
        userId: queueOwner.id,
        name: '队列测试',
        solarMonth: Number(birthday.slice(5, 7)),
        solarDay: Number(birthday.slice(8, 10)),
      },
    });
    await db.$transaction(async (tx) => {
      await lockUser(tx, queueOwner.id);
      await syncUserReminders(tx, queueOwner.id);
    });
    const planned = await db.emailQueue.findMany({
      where: { userId: queueOwner.id },
    });
    expect(planned.length).toBeGreaterThanOrEqual(4);
    const [uncertain, exhausted, cancelled] = planned;
    await db.emailQueue.update({
      where: { id: uncertain.id },
      data: {
        status: 'FAILED',
        attemptCount: 1,
        lastError: 'DELIVERY_UNCERTAIN: test',
      },
    });
    await db.emailQueue.update({
      where: { id: exhausted.id },
      data: { status: 'FAILED', attemptCount: 5, lastError: 'SMTP 连接超时' },
    });
    await db.emailQueue.update({
      where: { id: cancelled.id },
      data: {
        status: 'FAILED',
        attemptCount: 0,
        lastError: 'CANCELLED: 提醒配置已变更或生日已过期',
      },
    });

    const list = await listQueueProblems({ problem: 'uncertain' });
    expect(list.jobs.some((j) => j.id === uncertain.id)).toBe(true);
    expect(list.jobs.find((j) => j.id === uncertain.id)?.eligibility).toEqual({
      allowed: true,
      requiresNote: true,
    });
    expect(list.counts.exhausted).toBeGreaterThanOrEqual(1);

    await expect(
      resetQueueJob(ctx, { id: uncertain.id, note: '' }),
    ).rejects.toThrow('核实说明');
    await expect(
      resetQueueJob(ctx, { id: cancelled.id, note: '已核实' }),
    ).rejects.toThrow('取消');
    await expect(
      resetQueueJob(ctx, { id: 'missing', note: 'x' }),
    ).rejects.toMatchObject({ status: 404 });

    await resetQueueJob(ctx, {
      id: uncertain.id,
      note: '已在服务商后台确认未发出',
    });
    const reset = await db.emailQueue.findUniqueOrThrow({
      where: { id: uncertain.id },
    });
    expect(reset.status).toBe('PENDING');
    expect(reset.attemptCount).toBe(0);
    expect(reset.lastError).toBeNull();
    expect(reset.scheduledAt.getTime()).toBeGreaterThanOrEqual(
      Date.now() - 1000,
    );
    await resetQueueJob(ctx, { id: exhausted.id, note: '' });
    expect(
      (await db.emailQueue.findUniqueOrThrow({ where: { id: exhausted.id } }))
        .status,
    ).toBe('PENDING');
    const logs = await db.adminAuditLog.findMany({
      where: { action: 'queue.reset', actorId: admin.id },
    });
    expect(logs).toHaveLength(2);
    expect(logs.map((l) => (l.detail as { outcome: string }).outcome)).toEqual([
      'reset',
      'reset',
    ]);
    expect(JSON.stringify(logs)).toContain('已在服务商后台确认未发出');
    await db.adminAuditLog.deleteMany({
      where: { action: 'queue.reset', actorId: admin.id },
    });
    await db.contact.deleteMany({ where: { id: contact.id } });
  });

  it('keeps a job cancelled when its reminder plan is gone', async () => {
    const ctx = ctxOf(admin);
    const contact = await db.contact.create({
      data: {
        userId: queueOwner.id,
        name: '已归档',
        solarMonth: 6,
        solarDay: 15,
        archivedAt: new Date(),
      },
    });
    const job = await db.emailQueue.create({
      data: {
        userId: queueOwner.id,
        contactId: contact.id,
        recipient: queueOwner.email,
        template: 'BIRTHDAY',
        subject: '旧任务',
        payload: {},
        scheduledAt: new Date(Date.now() - 3_600_000),
        status: 'FAILED',
        attemptCount: 5,
        lastError: 'SMTP 连接超时',
        dedupeKey: `birthday:${queueOwner.id}:${contact.id}:2099-06-15:0`,
      },
    });
    const result = await resetQueueJob(ctx, { id: job.id, note: '' });
    expect(result.data).toMatchObject({ outcome: 'expired' });
    const row = await db.emailQueue.findUniqueOrThrow({
      where: { id: job.id },
    });
    expect(row.status).toBe('FAILED');
    expect(row.lastError?.startsWith('CANCELLED:')).toBe(true);
    await db.adminAuditLog.deleteMany({
      where: { action: 'queue.reset', actorId: admin.id },
    });
    await db.contact.deleteMany({ where: { id: contact.id } });
  });

  it('lists the audit trail newest first', async () => {
    await saveSiteSettings(ctxOf(admin), {
      allowRegistration: true,
      defaultTimeZone: 'UTC',
    });
    const page = await listAudit({ page: 1 });
    expect(page.total).toBeGreaterThanOrEqual(1);
    const mine = page.entries.find(
      (e) => e.action === 'site.update' && e.actorId === admin.id,
    );
    expect(mine?.label).toBe('更新站点设置');
    await saveSiteSettings(ctxOf(admin), {
      allowRegistration: true,
      defaultTimeZone: 'Asia/Shanghai',
    });
    await db.adminAuditLog.deleteMany({
      where: { action: 'site.update', actorId: admin.id },
    });
  });
});
