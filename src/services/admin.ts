import 'server-only';
import { APIError } from 'better-auth/api';
import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { DomainError } from '@/lib/errors';
import {
  buildSmtpConfig,
  envSmtpInput,
  smtpSource,
  type SmtpSource,
} from '@/lib/email-config';
import { classifyQueueJob, queueResetEligibility } from '@/lib/queue-rules';
import { settingKeys, smtpSettingsSchema } from '@/lib/platform-settings';
import {
  getCronRuns,
  getSiteSettings,
  getSmtpSecret,
  getSmtpSettings,
  invalidateSettingsCache,
  recordCronRun,
} from '@/lib/platform-settings-store';
import { encryptSecret } from '@/lib/secret-box';
import { isAdmin } from '@/lib/roles';
import { idSchema, timeZoneSchema } from '@/lib/validation';
import { verifySMTPConnection } from './email';
import {
  generateReminders,
  lockUser,
  processEmailQueue,
  resetEmailJob,
  sendRateLimitedTestEmail,
} from './reminders';

export type AdminActor = {
  id: string;
  email: string;
  name: string;
  role: string;
};
export type AdminContext = {
  actor: AdminActor;
  /** Original request headers so Better Auth re-checks the admin session on its own endpoints. */
  headers: Headers;
  ip: string | null;
};
export type AdminResult = { message: string; data?: unknown };

const authMessages: Record<string, string> = {
  USER_NOT_FOUND: '账号不存在',
  YOU_CANNOT_BAN_YOURSELF: '不能封禁自己',
  YOU_ARE_NOT_ALLOWED_TO_CHANGE_USERS_ROLE: '没有修改角色的权限',
  YOU_ARE_NOT_ALLOWED_TO_BAN_USERS: '没有封禁的权限',
  YOU_ARE_NOT_ALLOWED_TO_REVOKE_USERS_SESSIONS: '没有强制下线的权限',
};
async function viaAuth<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof APIError) {
      const code = String(
        (error.body as { code?: string } | undefined)?.code ?? '',
      );
      throw new DomainError(
        authMessages[code] ?? '认证服务拒绝了该操作，请确认权限后重试',
        error.statusCode,
      );
    }
    throw error;
  }
}

async function audit(
  tx: Prisma.TransactionClient,
  ctx: AdminContext,
  entry: {
    action: string;
    targetType?: string;
    targetId?: string;
    detail: Prisma.InputJsonValue;
  },
) {
  await tx.adminAuditLog.create({
    data: {
      actorId: ctx.actor.id,
      actorEmail: ctx.actor.email,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      detail: entry.detail,
      ipAddress: ctx.ip,
    },
  });
}

async function targetAccount(ctx: AdminContext, userId: string) {
  if (userId === ctx.actor.id)
    throw new DomainError('不能对自己的账号执行该操作');
  const target = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      role: true,
      banned: true,
      banExpires: true,
    },
  });
  if (!target) throw new DomainError('账号不存在', 404);
  return target;
}

/* ---------------------------------- users --------------------------------- */

const USER_PAGE = 20;
// Query strings come from links; malformed values fall back instead of failing the page.
const pageNumber = z.coerce
  .number()
  .int()
  .min(1)
  .max(100000)
  .catch(1)
  .default(1);
const userQuery = z.object({
  q: z.string().trim().max(100).catch('').default(''),
  page: pageNumber,
});
export async function listUsers(query: unknown) {
  const { q, page } = userQuery.parse(query);
  const where: Prisma.UserWhereInput = q
    ? {
        OR: [
          { email: { contains: q, mode: 'insensitive' } },
          { name: { contains: q, mode: 'insensitive' } },
        ],
      }
    : {};
  const [total, admins, rows] = await Promise.all([
    db.user.count({ where }),
    db.user.count({ where: { role: 'admin' } }),
    db.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * USER_PAGE,
      take: USER_PAGE,
    }),
  ]);
  return {
    q,
    page,
    pages: Math.max(1, Math.ceil(total / USER_PAGE)),
    total,
    admins,
    users: rows.map((row) => ({
      id: row.id,
      email: row.email,
      name: row.name,
      image: row.image,
      emailVerified: row.emailVerified,
      role: row.role,
      banned: row.banned ?? false,
      banReason: row.banReason,
      banExpires: row.banExpires?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}
export type AdminUserList = Awaited<ReturnType<typeof listUsers>>;

const roleInput = z.object({
  userId: idSchema,
  role: z.enum(['user', 'admin']),
});
export async function setUserRole(
  ctx: AdminContext,
  input: unknown,
): Promise<AdminResult> {
  const { userId, role } = roleInput.parse(input);
  const target = await targetAccount(ctx, userId);
  if (role === 'admin' && target.banned)
    throw new DomainError('该账号已被封禁，请先解封再授权');
  if (target.role === role) return { message: '角色没有变化', data: { role } };
  if (target.role === 'admin' && role === 'user') {
    // The last administrator cannot be demoted, or nobody could reach the console.
    if ((await db.user.count({ where: { role: 'admin' } })) <= 1)
      throw new DomainError('至少保留一名管理员');
  }
  await viaAuth(() =>
    auth.api.setRole({ body: { userId, role }, headers: ctx.headers }),
  );
  await db.adminAuditLog.create({
    data: {
      actorId: ctx.actor.id,
      actorEmail: ctx.actor.email,
      action: 'user.set_role',
      targetType: 'user',
      targetId: userId,
      detail: { targetEmail: target.email, from: target.role, to: role },
      ipAddress: ctx.ip,
    },
  });
  return {
    message:
      role === 'admin'
        ? `已将 ${target.email} 设为管理员`
        : `已撤销 ${target.email} 的管理员角色`,
    data: { role },
  };
}

const banInput = z.object({
  userId: idSchema,
  reason: z.string().trim().max(200).default(''),
  days: z.coerce.number().int().min(1).max(3650).optional(),
});
export async function banAccount(
  ctx: AdminContext,
  input: unknown,
): Promise<AdminResult> {
  const { userId, reason, days } = banInput.parse(input);
  const target = await targetAccount(ctx, userId);
  if (target.role === 'admin')
    throw new DomainError('管理员不能被封禁，请先撤销其管理员角色');
  if (target.banned) return { message: '该账号已处于封禁状态' };
  await viaAuth(() =>
    auth.api.banUser({
      body: {
        userId,
        ...(reason ? { banReason: reason } : {}),
        ...(days ? { banExpiresIn: days * 86400 } : {}),
      },
      headers: ctx.headers,
    }),
  );
  await db.adminAuditLog.create({
    data: {
      actorId: ctx.actor.id,
      actorEmail: ctx.actor.email,
      action: 'user.ban',
      targetType: 'user',
      targetId: userId,
      detail: {
        targetEmail: target.email,
        reason: reason || '未填写原因',
        days: days ?? null,
      },
      ipAddress: ctx.ip,
    },
  });
  return {
    message: days
      ? `已封禁 ${target.email}，${days} 天后自动解封`
      : `已封禁 ${target.email}`,
  };
}

const unbanInput = z.object({ userId: idSchema });
export async function unbanAccount(
  ctx: AdminContext,
  input: unknown,
): Promise<AdminResult> {
  const { userId } = unbanInput.parse(input);
  const target = await targetAccount(ctx, userId);
  if (!target.banned) return { message: '该账号未被封禁' };
  await viaAuth(() =>
    auth.api.unbanUser({ body: { userId }, headers: ctx.headers }),
  );
  await db.adminAuditLog.create({
    data: {
      actorId: ctx.actor.id,
      actorEmail: ctx.actor.email,
      action: 'user.unban',
      targetType: 'user',
      targetId: userId,
      detail: { targetEmail: target.email },
      ipAddress: ctx.ip,
    },
  });
  return { message: `已解封 ${target.email}` };
}

const revokeInput = z.object({ userId: idSchema });
export async function revokeAccountSessions(
  ctx: AdminContext,
  input: unknown,
): Promise<AdminResult> {
  const { userId } = revokeInput.parse(input);
  const target = await targetAccount(ctx, userId);
  await viaAuth(() =>
    auth.api.revokeUserSessions({ body: { userId }, headers: ctx.headers }),
  );
  await db.adminAuditLog.create({
    data: {
      actorId: ctx.actor.id,
      actorEmail: ctx.actor.email,
      action: 'user.revoke_sessions',
      targetType: 'user',
      targetId: userId,
      detail: { targetEmail: target.email },
      ipAddress: ctx.ip,
    },
  });
  return { message: `已让 ${target.email} 的全部设备下线` };
}

/* ---------------------------------- SMTP ---------------------------------- */

const localHosts = ['localhost', '127.0.0.1', '::1'];
export const smtpFormInput = z
  .object({
    host: z.string().trim().min(1, '请输入 SMTP 主机').max(253),
    port: z.coerce
      .number()
      .refine(
        (v) => Number.isInteger(v) && v >= 1 && v <= 65535,
        '端口必须是 1–65535 的整数',
      ),
    secure: z.boolean(),
    user: z.string().trim().max(254, '账号过长'),
    pass: z.string().max(512, '密码过长').default(''),
    from: z
      .string()
      .trim()
      .min(1, '请输入发件邮箱')
      .max(254)
      .refine((v) => z.email().safeParse(v).success, '请输入有效的发件邮箱'),
    fromName: z
      .string()
      .trim()
      .min(1, '请输入发件人名称')
      .max(80, '发件人名称最多 80 字'),
  })
  .strict();

export async function getSmtpView() {
  const [stored, source, env, row] = await Promise.all([
    getSmtpSettings(),
    smtpSource(),
    Promise.resolve(envSmtpInput()),
    db.platformSetting.findUnique({
      where: { key: settingKeys.smtp },
      select: { updatedAt: true, updatedById: true },
    }),
  ]);
  const placeholderFree = (value: string | undefined) =>
    value && value !== 'xxxx' ? value : '';
  const base = stored
    ? {
        host: stored.host,
        port: stored.port,
        secure: stored.secure,
        user: stored.user,
        from: stored.from,
        fromName: stored.fromName,
      }
    : source === 'environment'
      ? {
          host: env.host,
          port: env.port,
          secure: env.secure,
          user: placeholderFree(env.user) || null,
          from: env.from,
          fromName: env.fromName || 'BdayMate',
        }
      : {
          host: '',
          port: 465,
          secure: true,
          user: null,
          from: '',
          fromName: 'BdayMate',
        };
  const hasPassword =
    source === 'database'
      ? Boolean(await getSmtpSecret())
      : Boolean(placeholderFree(env.pass));
  return {
    source,
    hasPassword,
    ...base,
    updatedAt: stored ? (row?.updatedAt.toISOString() ?? null) : null,
    updatedById: stored ? (row?.updatedById ?? null) : null,
  };
}
export type SmtpView = Awaited<ReturnType<typeof getSmtpView>> & {
  source: SmtpSource;
};

export async function saveSmtpSettings(
  ctx: AdminContext,
  input: unknown,
): Promise<AdminResult> {
  const form = smtpFormInput.parse(input);
  const settings = smtpSettingsSchema.parse({
    host: form.host,
    port: form.port,
    secure: form.secure,
    user: form.user || null,
    from: form.from,
    fromName: form.fromName,
  });
  const existing = await getSmtpSecret();
  // Apply the delivery rules before anything is stored. A blank password keeps the saved one.
  if (
    !localHosts.includes(settings.host) &&
    (!settings.user || (!form.pass && !existing))
  )
    throw new DomainError(
      '外部 SMTP 需要填写账号和密码；密码留空只会保留已保存的密码',
    );
  buildSmtpConfig({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    user: settings.user ?? undefined,
    pass: form.pass || existing || 'validation-only',
    from: settings.from,
    fromName: settings.fromName,
  });
  const encrypted = form.pass ? encryptSecret(form.pass) : null;
  await db.$transaction(async (tx) => {
    const record = { value: settings, updatedById: ctx.actor.id };
    await tx.platformSetting.upsert({
      where: { key: settingKeys.smtp },
      create: { key: settingKeys.smtp, ...record },
      update: record,
    });
    if (encrypted) {
      const secret = { value: { encrypted }, updatedById: ctx.actor.id };
      await tx.platformSetting.upsert({
        where: { key: settingKeys.smtpSecret },
        create: { key: settingKeys.smtpSecret, ...secret },
        update: secret,
      });
    }
    // Never include the password itself; only the fact that it changed.
    await audit(tx, ctx, {
      action: 'smtp.update',
      targetType: 'setting',
      targetId: settingKeys.smtp,
      detail: {
        host: settings.host,
        port: settings.port,
        secure: settings.secure,
        user: settings.user,
        from: settings.from,
        fromName: settings.fromName,
        passwordChanged: Boolean(form.pass),
      },
    });
  });
  invalidateSettingsCache();
  return { message: '邮件服务配置已保存并立即生效' };
}

export async function resetSmtpSettings(
  ctx: AdminContext,
): Promise<AdminResult> {
  await db.$transaction(async (tx) => {
    await tx.platformSetting.deleteMany({
      where: { key: { in: [settingKeys.smtp, settingKeys.smtpSecret] } },
    });
    await audit(tx, ctx, {
      action: 'smtp.reset',
      targetType: 'setting',
      targetId: settingKeys.smtp,
      detail: { note: '删除后台配置，恢复为环境变量' },
    });
  });
  invalidateSettingsCache();
  return { message: '已删除后台配置，恢复为环境变量中的邮件配置' };
}

export async function testSmtpConnection(): Promise<AdminResult> {
  await verifySMTPConnection();
  return { message: '连接成功，SMTP 服务已接受登录' };
}

const testMailInput = z.object({
  recipient: z.email('请输入有效的收件邮箱').max(254),
});
export async function sendTestMail(
  ctx: AdminContext,
  input: unknown,
): Promise<AdminResult> {
  const { recipient } = testMailInput.parse(input);
  const result = await sendRateLimitedTestEmail(ctx.actor, { recipient });
  return { message: `测试邮件已发往 ${recipient}，请检查收件箱`, data: result };
}

/* ---------------------------------- site ---------------------------------- */

export const siteFormInput = z.object({
  allowRegistration: z.boolean(),
  defaultTimeZone: timeZoneSchema,
});
export async function getSiteView() {
  return getSiteSettings();
}
export async function saveSiteSettings(
  ctx: AdminContext,
  input: unknown,
): Promise<AdminResult> {
  const next = siteFormInput.parse(input);
  const previous = await getSiteSettings();
  await db.$transaction(async (tx) => {
    const record = { value: next, updatedById: ctx.actor.id };
    await tx.platformSetting.upsert({
      where: { key: settingKeys.site },
      create: { key: settingKeys.site, ...record },
      update: record,
    });
    await audit(tx, ctx, {
      action: 'site.update',
      targetType: 'setting',
      targetId: settingKeys.site,
      detail: { from: previous, to: next },
    });
  });
  invalidateSettingsCache();
  return { message: '站点设置已保存' };
}

/* ---------------------------------- queue --------------------------------- */

export const queueProblems = [
  'all',
  'uncertain',
  'exhausted',
  'cancelled',
  'failed',
  'processing',
] as const;
export type QueueProblemFilter = (typeof queueProblems)[number];
export type ProblemCount = Exclude<QueueProblemFilter, 'all'>;
const QUEUE_PAGE = 50;
const queueQuery = z.object({
  page: pageNumber,
  problem: z.enum(queueProblems).catch('all').default('all'),
});
function problemWhere(
  problem: QueueProblemFilter,
): Prisma.EmailQueueWhereInput {
  const failedNotFlagged: Prisma.EmailQueueWhereInput[] = [
    { NOT: { lastError: { startsWith: 'DELIVERY_UNCERTAIN:' } } },
    { NOT: { lastError: { startsWith: 'CANCELLED:' } } },
  ];
  switch (problem) {
    case 'uncertain':
      return {
        status: 'FAILED',
        lastError: { startsWith: 'DELIVERY_UNCERTAIN:' },
      };
    case 'exhausted':
      return {
        status: 'FAILED',
        attemptCount: { gte: 5 },
        AND: failedNotFlagged,
      };
    case 'cancelled':
      return { status: 'FAILED', lastError: { startsWith: 'CANCELLED:' } };
    case 'failed':
      return {
        status: 'FAILED',
        attemptCount: { lt: 5 },
        AND: failedNotFlagged,
      };
    case 'processing':
      return { status: 'PROCESSING' };
    default:
      return { status: { in: ['FAILED', 'PROCESSING'] } };
  }
}
export async function listQueueProblems(query: unknown) {
  const { page, problem } = queueQuery.parse(query);
  const where = problemWhere(problem);
  const [total, rows, counts] = await Promise.all([
    db.emailQueue.count({ where }),
    db.emailQueue.findMany({
      where,
      orderBy: [{ scheduledAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * QUEUE_PAGE,
      take: QUEUE_PAGE,
      include: {
        user: { select: { email: true } },
        contact: { select: { name: true } },
      },
    }),
    Promise.all(
      (
        ['uncertain', 'exhausted', 'cancelled', 'failed', 'processing'] as const
      ).map(
        async (kind) =>
          [
            kind,
            await db.emailQueue.count({ where: problemWhere(kind) }),
          ] as const,
      ),
    ),
  ]);
  return {
    problem,
    page,
    pages: Math.max(1, Math.ceil(total / QUEUE_PAGE)),
    total,
    counts: Object.fromEntries(counts) as Record<ProblemCount, number>,
    jobs: rows.map((row) => ({
      id: row.id,
      owner: row.user.email,
      contact: row.contact?.name ?? null,
      recipient: row.recipient,
      subject: row.subject,
      template: row.template,
      status: row.status,
      problem: classifyQueueJob(row),
      eligibility: queueResetEligibility(row),
      scheduledAt: row.scheduledAt.toISOString(),
      attemptCount: row.attemptCount,
      lastError: row.lastError,
    })),
  };
}
export type AdminQueueList = Awaited<ReturnType<typeof listQueueProblems>>;

const queueResetInput = z.object({
  id: idSchema,
  note: z.string().trim().max(300).default(''),
});
export async function resetQueueJob(
  ctx: AdminContext,
  input: unknown,
): Promise<AdminResult> {
  const { id, note } = queueResetInput.parse(input);
  const job = await db.emailQueue.findUnique({
    where: { id },
    include: { user: { select: { email: true } } },
  });
  if (!job) throw new DomainError('任务不存在', 404);
  const eligibility = queueResetEligibility(job);
  if (!eligibility.allowed)
    throw new DomainError(eligibility.reason || '该任务不能重置');
  if (eligibility.requiresNote && note.length < 2)
    throw new DomainError('请填写核实说明，例如已向邮件服务商确认该邮件未发出');
  const fallbackTimeZone = (await getSiteSettings()).defaultTimeZone;
  const result = await db.$transaction(
    async (tx) => {
      await lockUser(tx, job.userId);
      const outcome = await resetEmailJob(tx, id, new Date(), fallbackTimeZone);
      await audit(tx, ctx, {
        action: 'queue.reset',
        targetType: 'queue',
        targetId: id,
        detail: {
          owner: job.user.email,
          recipient: job.recipient,
          subject: job.subject,
          note: note || '未填写',
          outcome: outcome.outcome,
          previousError: outcome.previousError,
        },
      });
      return outcome;
    },
    { maxWait: 10_000, timeout: 30_000 },
  );
  return {
    message:
      result.outcome === 'reset'
        ? '任务已重置为待发送，下次调度会按规则处理'
        : '对应的提醒计划已失效，任务保持取消状态（已过提醒日不补发）',
    data: result,
  };
}

/* -------------------------------- scheduler ------------------------------- */

const schedulerInput = z.object({ task: z.enum(['generate', 'process']) });
export async function runSchedulerNow(
  ctx: AdminContext,
  input: unknown,
): Promise<AdminResult> {
  const { task } = schedulerInput.parse(input);
  const started = Date.now();
  let summary: string;
  let data: Prisma.InputJsonValue;
  if (task === 'generate') {
    const result = await generateReminders({});
    summary = `已生成 ${result.generated} 个提醒任务，覆盖 ${result.users} 位用户`;
    data = result;
  } else {
    const result = await processEmailQueue({ limit: 25 });
    summary = `已处理 ${result.processed} 个任务：发送 ${result.sent} 封，失败 ${result.failed} 封`;
    data = result;
  }
  const durationMs = Date.now() - started;
  await recordCronRun(task, { ok: true, summary, durationMs });
  await db.adminAuditLog.create({
    data: {
      actorId: ctx.actor.id,
      actorEmail: ctx.actor.email,
      action: 'cron.run',
      targetType: 'scheduler',
      targetId: task,
      detail: { task, result: data, durationMs },
      ipAddress: ctx.ip,
    },
  });
  return { message: summary, data };
}

/* ---------------------------------- audit --------------------------------- */

const AUDIT_PAGE = 50;
const auditQuery = z.object({ page: pageNumber });
const auditActionLabels: Record<string, string> = {
  'user.set_role': '调整角色',
  'user.ban': '封禁账号',
  'user.unban': '解封账号',
  'user.revoke_sessions': '强制下线',
  'smtp.update': '更新邮件配置',
  'smtp.reset': '重置邮件配置',
  'site.update': '更新站点设置',
  'queue.reset': '重置队列任务',
  'cron.run': '手动调度',
};
export function auditActionLabel(action: string) {
  return auditActionLabels[action] ?? action;
}
export async function listAudit(query: unknown) {
  const { page } = auditQuery.parse(query);
  const [total, rows] = await Promise.all([
    db.adminAuditLog.count(),
    db.adminAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * AUDIT_PAGE,
      take: AUDIT_PAGE,
    }),
  ]);
  return {
    page,
    pages: Math.max(1, Math.ceil(total / AUDIT_PAGE)),
    total,
    entries: rows.map((row) => ({
      id: row.id,
      actorId: row.actorId,
      actorEmail: row.actorEmail,
      action: row.action,
      label: auditActionLabel(row.action),
      targetType: row.targetType,
      targetId: row.targetId,
      detail: row.detail,
      ipAddress: row.ipAddress,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}
export type AdminAuditList = Awaited<ReturnType<typeof listAudit>>;

/* -------------------------------- overview -------------------------------- */

export async function adminOverview() {
  const [
    users,
    verified,
    admins,
    banned,
    contacts,
    pending,
    processing,
    failed,
    uncertain,
    exhausted,
    smtp,
    site,
    cron,
    recentAudit,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { emailVerified: true } }),
    db.user.count({ where: { role: 'admin' } }),
    db.user.count({ where: { banned: true } }),
    db.contact.count(),
    db.emailQueue.count({ where: { status: 'PENDING' } }),
    db.emailQueue.count({ where: problemWhere('processing') }),
    db.emailQueue.count({ where: { status: 'FAILED' } }),
    db.emailQueue.count({ where: problemWhere('uncertain') }),
    db.emailQueue.count({ where: problemWhere('exhausted') }),
    getSmtpView(),
    getSiteSettings(),
    getCronRuns(),
    db.adminAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: {
        id: true,
        actorEmail: true,
        action: true,
        targetType: true,
        targetId: true,
        detail: true,
        createdAt: true,
      },
    }),
  ]);
  return {
    users: { total: users, verified, admins, banned },
    contacts,
    queue: { pending, processing, failed, uncertain, exhausted },
    smtp: {
      source: smtp.source,
      host: smtp.host,
      from: smtp.from,
      hasPassword: smtp.hasPassword,
    },
    site,
    cron: {
      generate: {
        run: cron.generate.run,
        at: cron.generate.at?.toISOString() ?? null,
      },
      process: {
        run: cron.process.run,
        at: cron.process.at?.toISOString() ?? null,
      },
    },
    recentAudit: recentAudit.map((row) => ({
      id: row.id,
      actorEmail: row.actorEmail,
      label: auditActionLabel(row.action),
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      detail: row.detail,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}
export type AdminOverview = Awaited<ReturnType<typeof adminOverview>>;

/* -------------------------------- dispatch -------------------------------- */

/** Every administrative mutation funnels through here after the actor gate. */
export async function runAdminAction(
  ctx: AdminContext,
  name: string,
  input: unknown,
): Promise<AdminResult> {
  if (!isAdmin(ctx.actor.role)) throw new DomainError('无权执行管理操作', 403);
  switch (name) {
    case 'setRole':
      return setUserRole(ctx, input);
    case 'banUser':
      return banAccount(ctx, input);
    case 'unbanUser':
      return unbanAccount(ctx, input);
    case 'revokeSessions':
      return revokeAccountSessions(ctx, input);
    case 'saveSmtp':
      return saveSmtpSettings(ctx, input);
    case 'resetSmtp':
      return resetSmtpSettings(ctx);
    case 'testSmtpConnection':
      return testSmtpConnection();
    case 'sendTestMail':
      return sendTestMail(ctx, input);
    case 'saveSite':
      return saveSiteSettings(ctx, input);
    case 'resetQueueJob':
      return resetQueueJob(ctx, input);
    case 'runScheduler':
      return runSchedulerNow(ctx, input);
    default:
      throw new DomainError('不支持的管理操作', 400);
  }
}
