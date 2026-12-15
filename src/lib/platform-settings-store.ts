import 'server-only';
import type { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { db } from './db';
import {
  cronRunSchema,
  defaultSiteSettings,
  settingKeys,
  siteSettingsSchema,
  smtpSettingsSchema,
  smtpSecretSchema,
  type CronRun,
  type SiteSettings,
  type SmtpSettings,
} from './platform-settings';

// Settings are read on hot paths (every sign-up, every send), so they are
// cached briefly per process. A save clears the local copy at once; other
// instances pick the change up within the window.
const CACHE_TTL_MS = 15_000;
let cache: { at: number; rows: Map<string, unknown> } | undefined;

export function invalidateSettingsCache() {
  cache = undefined;
}

async function rows(): Promise<Map<string, unknown>> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.rows;
  const stored = await db.platformSetting.findMany({
    select: { key: true, value: true },
  });
  cache = {
    at: Date.now(),
    rows: new Map(stored.map((row) => [row.key, row.value])),
  };
  return cache.rows;
}

export async function readSetting<S extends z.ZodType>(
  key: string,
  schema: S,
): Promise<z.infer<S> | null> {
  const raw = (await rows()).get(key);
  if (raw === undefined) return null;
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export async function writeSetting(
  key: string,
  value: Prisma.InputJsonValue,
  actorId?: string,
): Promise<void> {
  const record = { value, updatedById: actorId ?? null };
  await db.platformSetting.upsert({
    where: { key },
    create: { key, ...record },
    update: record,
  });
  invalidateSettingsCache();
}

export async function getSiteSettings(): Promise<SiteSettings> {
  return (
    (await readSetting(settingKeys.site, siteSettingsSchema)) ??
    defaultSiteSettings
  );
}

export async function getSmtpSettings(): Promise<SmtpSettings | null> {
  return readSetting(settingKeys.smtp, smtpSettingsSchema);
}

export async function getSmtpSecret(): Promise<string | null> {
  const secret = await readSetting(settingKeys.smtpSecret, smtpSecretSchema);
  return secret?.encrypted ?? null;
}

export type CronTask = 'generate' | 'process';
/** Scheduler endpoints report their last run here; failures never fail the run itself. */
export async function recordCronRun(
  task: CronTask,
  run: CronRun,
): Promise<void> {
  try {
    await db.platformSetting.upsert({
      where: {
        key:
          task === 'generate'
            ? settingKeys.cronGenerate
            : settingKeys.cronProcess,
      },
      create: {
        key:
          task === 'generate'
            ? settingKeys.cronGenerate
            : settingKeys.cronProcess,
        value: run,
        updatedById: null,
      },
      update: { value: run, updatedById: null },
    });
  } catch {
    // Observability only: a lost status row must not mask the actual scheduler result.
  }
  invalidateSettingsCache();
}

export async function getCronRuns(): Promise<{
  generate: CronState;
  process: CronState;
}> {
  const read = async (key: string): Promise<CronState> => {
    const row = await db.platformSetting.findUnique({ where: { key } });
    if (!row) return { run: null, at: null };
    const parsed = cronRunSchema.safeParse(row.value);
    return { run: parsed.success ? parsed.data : null, at: row.updatedAt };
  };
  const [generate, process] = await Promise.all([
    read(settingKeys.cronGenerate),
    read(settingKeys.cronProcess),
  ]);
  return { generate, process };
}
export type CronState = { run: CronRun | null; at: Date | null };
