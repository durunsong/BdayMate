import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The resolver only needs the setting reader; nothing here touches a database.
vi.mock('../../src/lib/db', () => ({ db: {} }));
const store = vi.hoisted(() => ({
  readSetting: vi.fn<(key: string, schema: unknown) => Promise<unknown>>(
    async () => null,
  ),
}));
vi.mock('../../src/lib/platform-settings-store', () => ({
  readSetting: store.readSetting,
  writeSetting: vi.fn(),
  invalidateSettingsCache: vi.fn(),
}));

beforeEach(() => {
  store.readSetting.mockReset();
  store.readSetting.mockResolvedValue(null);
});
afterEach(() => vi.unstubAllEnvs());

function storedSmtp(patch: Record<string, unknown> = {}) {
  return {
    host: 'db.smtp.example.com',
    port: 465,
    secure: true,
    user: 'db-sender',
    from: 'db-sender@example.com',
    fromName: '数据库发件人',
    ...patch,
  };
}
function stubSettings(entries: [string, unknown][]) {
  const rows = new Map<string, unknown>(entries);
  store.readSetting.mockImplementation(
    async (key: string) => rows.get(key) ?? null,
  );
}

describe('environment SMTP boundary', () => {
  it('rejects placeholder credentials instead of claiming delivery', async () => {
    const { smtpConfig } = await import('../../src/lib/email-config');
    vi.stubEnv('SMTP_HOST', 'xxxx');
    expect(() => smtpConfig()).toThrow('SMTP');
  });
  it('requires TLS and certificate validation for nonlocal delivery', async () => {
    const { smtpConfig } = await import('../../src/lib/email-config');
    vi.stubEnv('SMTP_HOST', 'smtp.example.com');
    vi.stubEnv('SMTP_PORT', '587');
    vi.stubEnv('SMTP_SECURE', 'false');
    vi.stubEnv('SMTP_USER', 'sender');
    vi.stubEnv('SMTP_PASS', 'password');
    vi.stubEnv('SMTP_FROM', 'sender@example.com');
    const c = smtpConfig();
    expect(c.requireTLS).toBe(true);
    expect(c.tls.rejectUnauthorized).toBe(true);
    expect(c.secure).toBe(false);
  });
});

describe('SMTP configuration precedence', () => {
  it('uses the database record whenever one exists, decrypting its secret', async () => {
    const secret = await import('../../src/lib/secret-box');
    vi.stubEnv(
      'BETTER_AUTH_SECRET',
      'unit-test-secret-material-long-enough-32',
    );
    const { resolveSmtpConfig } = await import('../../src/lib/email-config');
    stubSettings([
      ['smtp', storedSmtp()],
      ['smtpSecret', { encrypted: secret.encryptSecret('db-password') }],
    ]);
    const config = await resolveSmtpConfig();
    expect(config.from.address).toBe('db-sender@example.com');
    expect(config.from.name).toBe('数据库发件人');
    expect(config.auth).toEqual({ user: 'db-sender', pass: 'db-password' });
  });

  it('falls back to environment variables when no record is stored', async () => {
    const { resolveSmtpConfig } = await import('../../src/lib/email-config');
    vi.stubEnv('SMTP_HOST', 'env.smtp.example.com');
    vi.stubEnv('SMTP_PORT', '587');
    vi.stubEnv('SMTP_SECURE', 'false');
    vi.stubEnv('SMTP_USER', 'env-sender');
    vi.stubEnv('SMTP_PASS', 'env-password');
    vi.stubEnv('SMTP_FROM', 'env-sender@example.com');
    const config = await resolveSmtpConfig();
    expect(config.from.address).toBe('env-sender@example.com');
    expect(config.auth).toEqual({ user: 'env-sender', pass: 'env-password' });
  });

  it('reports the effective source and stays honest when nothing is configured', async () => {
    const { smtpSource, smtpConfigured } =
      await import('../../src/lib/email-config');
    vi.stubEnv('SMTP_HOST', 'xxxx');
    expect(await smtpSource()).toBe('none');
    expect(await smtpConfigured()).toBe(false);
    stubSettings([['smtp', storedSmtp({ host: '127.0.0.1' })]]);
    expect(await smtpSource()).toBe('database');
    expect(await smtpConfigured()).toBe(true);
  });

  it('treats a database record whose secret cannot be decrypted as a configuration error, not a silent fallback', async () => {
    vi.stubEnv('SMTP_HOST', 'env.smtp.example.com');
    vi.stubEnv('SMTP_PORT', '587');
    vi.stubEnv('SMTP_SECURE', 'false');
    vi.stubEnv('SMTP_USER', 'env-sender');
    vi.stubEnv('SMTP_PASS', 'env-password');
    vi.stubEnv('SMTP_FROM', 'env-sender@example.com');
    const { resolveSmtpConfig } = await import('../../src/lib/email-config');
    stubSettings([
      ['smtp', storedSmtp()],
      ['smtpSecret', { encrypted: 'not-a-valid-payload' }],
    ]);
    await expect(resolveSmtpConfig()).rejects.toThrow('重新填写');
  });

  it('builds configuration with the same TLS rules for stored and environment values', async () => {
    const { buildSmtpConfig } = await import('../../src/lib/email-config');
    const base = {
      host: 'smtp.example.com',
      port: 465,
      secure: true,
      from: 'sender@example.com',
    };
    expect(() => buildSmtpConfig(base)).toThrow('身份凭据');
    expect(() => buildSmtpConfig({ ...base, host: 'xxxx' })).toThrow('SMTP');
    expect(() =>
      buildSmtpConfig({ ...base, host: 'smtp.example.com', port: 0 }),
    ).toThrow('SMTP');
    const local = buildSmtpConfig({
      host: '127.0.0.1',
      port: 2525,
      secure: false,
      from: 'sender@example.com',
    });
    expect(local.auth).toBeUndefined();
    expect(local.requireTLS).toBe(false);
    const startTls = buildSmtpConfig({
      ...base,
      port: 587,
      secure: false,
      user: 'u',
      pass: 'p',
    });
    expect(startTls.requireTLS).toBe(true);
    expect(startTls.tls.minVersion).toBe('TLSv1.2');
  });
});
