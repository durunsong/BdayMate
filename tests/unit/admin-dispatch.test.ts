import { beforeEach, expect, test, vi } from 'vitest';

// Only the dispatcher's own rules are exercised here; every dependency is a stub.
const stubs = vi.hoisted(() => ({
  findUnique: vi.fn(async (): Promise<unknown> => null),
  getSmtpSettings: vi.fn(async (): Promise<unknown> => null),
  getSmtpSecret: vi.fn(async (): Promise<unknown> => null),
  smtpSource: vi.fn(async (): Promise<string> => 'none'),
  generateReminders: vi.fn(),
  processEmailQueue: vi.fn(),
  verifySMTPConnection: vi.fn(),
}));
vi.mock('@/lib/db', () => ({
  db: {
    platformSetting: { findUnique: stubs.findUnique },
    adminAuditLog: { create: vi.fn() },
  },
}));
vi.mock('@/lib/auth', () => ({ auth: { api: {} } }));
vi.mock('@/services/email', () => ({
  verifySMTPConnection: stubs.verifySMTPConnection,
}));
// Keep the real configuration builder; only the source probe is stubbed.
vi.mock('@/lib/email-config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/email-config')>()),
  smtpSource: stubs.smtpSource,
}));
vi.mock('@/services/reminders', () => ({
  generateReminders: stubs.generateReminders,
  processEmailQueue: stubs.processEmailQueue,
  lockUser: vi.fn(),
  resetEmailJob: vi.fn(),
  sendRateLimitedTestEmail: vi.fn(),
}));
vi.mock('@/lib/platform-settings-store', () => ({
  getSmtpSettings: stubs.getSmtpSettings,
  getSmtpSecret: stubs.getSmtpSecret,
  smtpSource: stubs.smtpSource,
  getSiteSettings: vi.fn(),
  getCronRuns: vi.fn(),
  invalidateSettingsCache: vi.fn(),
  recordCronRun: vi.fn(),
}));

import {
  auditActionLabel,
  getSmtpView,
  runAdminAction,
  smtpFormInput,
  type AdminContext,
} from '@/services/admin';

const context = (role: string): AdminContext => ({
  actor: { id: 'actor', email: 'actor@example.test', name: 'Actor', role },
  headers: new Headers(),
  ip: null,
});

beforeEach(() => {
  for (const stub of Object.values(stubs)) stub.mockReset();
  stubs.findUnique.mockResolvedValue(null);
  stubs.getSmtpSettings.mockResolvedValue(null);
  stubs.getSmtpSecret.mockResolvedValue(null);
  stubs.smtpSource.mockResolvedValue('none');
});

test('non-administrators are refused before any action runs', async () => {
  await expect(
    runAdminAction(context('user'), 'runScheduler', { task: 'generate' }),
  ).rejects.toMatchObject({ status: 403 });
  expect(stubs.generateReminders).not.toHaveBeenCalled();
});

test('unknown administrative actions are rejected', async () => {
  await expect(
    runAdminAction(context('admin'), 'deleteEverything', {}),
  ).rejects.toMatchObject({
    status: 400,
  });
});

test('manual scheduler runs record their result and report a readable summary', async () => {
  stubs.generateReminders.mockResolvedValue({ generated: 4, users: 2 });
  const result = await runAdminAction(context('admin'), 'runScheduler', {
    task: 'generate',
  });
  expect(result.message).toBe('已生成 4 个提醒任务，覆盖 2 位用户');
  await expect(
    runAdminAction(context('admin'), 'runScheduler', { task: 'explode' }),
  ).rejects.toThrow();
});

test('the SMTP form validates fields before anything touches the database', () => {
  const valid = {
    host: 'smtp.example.com',
    port: 465,
    secure: true,
    user: 'sender',
    pass: 'secret',
    from: 'sender@example.com',
    fromName: 'BdayMate',
  };
  expect(smtpFormInput.safeParse(valid).success).toBe(true);
  expect(smtpFormInput.safeParse({ ...valid, port: '587' }).success).toBe(true);
  for (const patch of [
    { host: '' },
    { port: 0 },
    { port: 4.5 },
    { secure: 'yes' },
    { from: 'nope' },
    { fromName: '' },
    { pass: 'x'.repeat(513) },
  ])
    expect(smtpFormInput.safeParse({ ...valid, ...patch }).success).toBe(false);
  expect(smtpFormInput.safeParse({ ...valid, extra: 1 }).success).toBe(false);
});

test('the SMTP view reports the effective source and never exposes the secret', async () => {
  stubs.smtpSource.mockResolvedValue('database');
  stubs.getSmtpSettings.mockResolvedValue({
    host: 'smtp.example.com',
    port: 465,
    secure: true,
    user: 'sender',
    from: 'sender@example.com',
    fromName: 'BdayMate',
  });
  stubs.getSmtpSecret.mockResolvedValue('v1.iv.tag.data');
  stubs.findUnique.mockResolvedValue({
    updatedAt: new Date('2026-12-15T00:00:00Z'),
    updatedById: 'admin-1',
  });
  const view = await getSmtpView();
  expect(view.source).toBe('database');
  expect(view.hasPassword).toBe(true);
  expect(view.from).toBe('sender@example.com');
  expect(view.updatedById).toBe('admin-1');
  expect(JSON.stringify(view)).not.toContain('v1.iv.tag.data');

  stubs.smtpSource.mockResolvedValue('environment');
  stubs.getSmtpSettings.mockResolvedValue(null);
  stubs.getSmtpSecret.mockResolvedValue(null);
  vi.stubEnv('SMTP_HOST', 'env.smtp.example.com');
  vi.stubEnv('SMTP_PORT', '587');
  vi.stubEnv('SMTP_SECURE', 'false');
  vi.stubEnv('SMTP_USER', 'env-sender');
  vi.stubEnv('SMTP_PASS', 'env-secret');
  vi.stubEnv('SMTP_FROM', 'env-sender@example.com');
  vi.stubEnv('SMTP_FROM_NAME', '环境发件人');
  try {
    const fromEnv = await getSmtpView();
    expect(fromEnv.source).toBe('environment');
    expect(fromEnv.hasPassword).toBe(true);
    expect(fromEnv.host).toBe('env.smtp.example.com');
    expect(fromEnv.fromName).toBe('环境发件人');
    expect(JSON.stringify(fromEnv)).not.toContain('env-secret');
  } finally {
    vi.unstubAllEnvs();
  }
});

test('audit actions have readable labels and unknown ones fall back to the raw code', () => {
  expect(auditActionLabel('smtp.update')).toBe('更新邮件配置');
  expect(auditActionLabel('something.new')).toBe('something.new');
});
