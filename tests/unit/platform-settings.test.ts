import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// In-memory stand-in for the platform_setting table; only the two calls the store makes exist.
const store = vi.hoisted(() => ({
  rows: new Map<string, unknown>(),
  findMany: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock('../../src/lib/db', () => ({
  db: {
    platformSetting: {
      async findMany() {
        store.findMany();
        return [...store.rows.entries()].map(([key, value]) => ({
          key,
          value,
        }));
      },
      async upsert(args: {
        where: { key: string };
        create: { value: unknown };
        update: { value: unknown };
      }) {
        store.upsert(args);
        const exists = store.rows.has(args.where.key);
        store.rows.set(
          args.where.key,
          exists ? args.update.value : args.create.value,
        );
        return { key: args.where.key };
      },
    },
  },
}));

beforeEach(() => {
  store.rows.clear();
  store.findMany.mockClear();
  store.upsert.mockClear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-15T00:00:00Z'));
  vi.resetModules();
});
afterEach(() => vi.useRealTimers());

async function load() {
  const [storeModule, pure] = await Promise.all([
    import('../../src/lib/platform-settings-store'),
    import('../../src/lib/platform-settings'),
  ]);
  return { ...storeModule, ...pure };
}

test('site settings fall back to open registration and the Shanghai default', async () => {
  const mod = await load();
  expect(await mod.getSiteSettings()).toEqual({
    allowRegistration: true,
    defaultTimeZone: 'Asia/Shanghai',
  });
});

test('writes are persisted, attributed to the actor and visible immediately in the same process', async () => {
  const mod = await load();
  await mod.writeSetting(
    'site',
    { allowRegistration: false, defaultTimeZone: 'UTC' },
    'admin-1',
  );
  expect(store.upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      create: expect.objectContaining({
        value: { allowRegistration: false, defaultTimeZone: 'UTC' },
        updatedById: 'admin-1',
      }),
    }),
  );
  expect(await mod.getSiteSettings()).toEqual({
    allowRegistration: false,
    defaultTimeZone: 'UTC',
  });
  expect(store.findMany).toHaveBeenCalledTimes(1);
});

test('reads inside the cache window do not hit the database; invalidation forces a fresh read', async () => {
  const mod = await load();
  await mod.getSiteSettings();
  await mod.getSiteSettings();
  expect(store.findMany).toHaveBeenCalledTimes(1);
  mod.invalidateSettingsCache();
  await mod.getSiteSettings();
  expect(store.findMany).toHaveBeenCalledTimes(2);
});

test('the cache expires after fifteen seconds', async () => {
  const mod = await load();
  await mod.getSiteSettings();
  vi.setSystemTime(new Date('2026-12-15T00:00:14Z'));
  await mod.getSiteSettings();
  expect(store.findMany).toHaveBeenCalledTimes(1);
  vi.setSystemTime(new Date('2026-12-15T00:00:16Z'));
  await mod.getSiteSettings();
  expect(store.findMany).toHaveBeenCalledTimes(2);
});

test('a stored value that no longer matches its schema is treated as absent', async () => {
  const mod = await load();
  store.rows.set('site', {
    allowRegistration: 'yes',
    defaultTimeZone: 'Mars/Olympus',
  });
  expect(await mod.getSiteSettings()).toEqual({
    allowRegistration: true,
    defaultTimeZone: 'Asia/Shanghai',
  });
});

test('SMTP settings stored in the database are returned without their secret', async () => {
  const mod = await load();
  store.rows.set('smtp', {
    host: 'smtp.example.com',
    port: 465,
    secure: true,
    user: 'sender',
    from: 'sender@example.com',
    fromName: 'BdayMate',
  });
  store.rows.set('smtpSecret', { encrypted: 'v1.a.b.c' });
  const settings = await mod.getSmtpSettings();
  expect(settings?.from).toBe('sender@example.com');
  expect(JSON.stringify(settings)).not.toContain('v1.a.b.c');
  expect(await mod.readSetting('smtpSecret', mod.smtpSecretSchema)).toEqual({
    encrypted: 'v1.a.b.c',
  });
});

test('SMTP setting schema rejects placeholders, bad hosts, ports and addresses', async () => {
  const mod = await load();
  const valid = {
    host: 'smtp.example.com',
    port: 465,
    secure: true,
    user: 'sender',
    from: 'sender@example.com',
    fromName: 'BdayMate',
  };
  expect(mod.smtpSettingsSchema.safeParse(valid).success).toBe(true);
  for (const patch of [
    { host: 'xxxx' },
    { host: 'smtp example.com' },
    { host: '' },
    { port: 0 },
    { port: 70000 },
    { port: 4.5 },
    { from: 'not-an-email' },
    { fromName: '' },
    { secure: 'true' },
  ])
    expect(
      mod.smtpSettingsSchema.safeParse({ ...valid, ...patch }).success,
    ).toBe(false);
  expect(
    mod.smtpSettingsSchema.safeParse({ ...valid, user: null }).success,
  ).toBe(true);
});

test('site settings require an IANA time zone', async () => {
  const mod = await load();
  expect(
    mod.siteSettingsSchema.safeParse({
      allowRegistration: false,
      defaultTimeZone: 'Europe/Berlin',
    }).success,
  ).toBe(true);
  expect(
    mod.siteSettingsSchema.safeParse({
      allowRegistration: false,
      defaultTimeZone: 'Mars/Olympus',
    }).success,
  ).toBe(false);
  expect(
    mod.siteSettingsSchema.safeParse({
      allowRegistration: 'no',
      defaultTimeZone: 'UTC',
    }).success,
  ).toBe(false);
});
