import { z } from 'zod';
import { timeZoneSchema } from './validation';

// Keys of the platform_setting table. Values are validated on read; a stored
// value that fails its schema is treated as absent instead of breaking the app.
export const settingKeys = {
  smtp: 'smtp',
  smtpSecret: 'smtpSecret',
  site: 'site',
  cronGenerate: 'cron.generate',
  cronProcess: 'cron.process',
} as const;
export type SettingKey = (typeof settingKeys)[keyof typeof settingKeys];

const hostname = z
  .string()
  .trim()
  .min(1, '请输入 SMTP 主机')
  .max(253)
  .regex(
    /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/,
    '主机名格式不正确',
  )
  .refine((v) => !/^x+$/i.test(v), 'SMTP 主机不能是占位值');

const emailAddress = (message: string) =>
  z
    .string()
    .trim()
    .max(254)
    .refine((v) => z.email().safeParse(v).success, message);

/** Non-secret SMTP fields. The password lives separately, encrypted. */
export const smtpSettingsSchema = z.object({
  host: hostname,
  port: z
    .number('port')
    .int('端口必须是整数')
    .min(1, '端口范围 1–65535')
    .max(65535, '端口范围 1–65535'),
  secure: z.boolean(),
  user: z.string().max(254, '账号过长').nullable(),
  from: emailAddress('请输入有效的发件邮箱'),
  fromName: z
    .string()
    .trim()
    .min(1, '请输入发件人名称')
    .max(80, '发件人名称最多 80 字'),
});
export type SmtpSettings = z.infer<typeof smtpSettingsSchema>;

export const smtpSecretSchema = z.object({ encrypted: z.string().min(1) });
export type SmtpSecret = z.infer<typeof smtpSecretSchema>;

export const siteSettingsSchema = z.object({
  allowRegistration: z.boolean(),
  defaultTimeZone: timeZoneSchema,
});
export type SiteSettings = z.infer<typeof siteSettingsSchema>;
export const defaultSiteSettings: SiteSettings = {
  allowRegistration: true,
  defaultTimeZone: 'Asia/Shanghai',
};

/** Last result of one scheduler endpoint; the row's updatedAt is the run time. */
export const cronRunSchema = z.object({
  ok: z.boolean(),
  summary: z.string().max(500),
  durationMs: z.number().int().min(0),
});
export type CronRun = z.infer<typeof cronRunSchema>;
