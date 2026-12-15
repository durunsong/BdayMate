import { z } from 'zod';
import { DomainError } from './errors';
import { decryptSecret, SecretBoxError } from './secret-box';
import {
  settingKeys,
  smtpSecretSchema,
  smtpSettingsSchema,
} from './platform-settings';
import { readSetting } from './platform-settings-store';

export type SmtpInput = {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
  fromName?: string;
};

/** Applies the delivery rules to explicit values; shared by the admin console and the environment fallback. */
export function buildSmtpConfig(input: SmtpInput) {
  const host = input.host.trim();
  const from = input.from.trim();
  const port = input.port;
  const secure = input.secure;
  const local = ['localhost', '127.0.0.1', '::1'].includes(host);
  const user = input.user || undefined;
  const pass = input.pass || undefined;
  if (
    !host ||
    host === 'xxxx' ||
    !z.email().safeParse(from).success ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw new DomainError('SMTP 尚未配置，请管理员填写邮件服务参数', 503);
  if (!local && (!user || !pass || user === 'xxxx' || pass === 'xxxx'))
    throw new DomainError('SMTP 身份凭据尚未配置', 503);
  return {
    host,
    port,
    secure,
    requireTLS: !local && !secure,
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' as const },
    auth: user && pass && user !== 'xxxx' ? { user, pass } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    pool: true as const,
    maxConnections: 3,
    from: { name: input.fromName?.trim() || 'BdayMate', address: from },
  };
}
export type SmtpTransportConfig = ReturnType<typeof buildSmtpConfig>;

export function envSmtpInput(): SmtpInput {
  return {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE !== 'false',
    user: process.env.SMTP_USER || undefined,
    pass: process.env.SMTP_PASS || undefined,
    from: process.env.SMTP_FROM || '',
    fromName: process.env.SMTP_FROM_NAME || undefined,
  };
}

/** Environment-only configuration; the fallback when the admin console has no record. */
export function smtpConfig(): SmtpTransportConfig {
  return buildSmtpConfig(envSmtpInput());
}

/** The record saved in the admin console, or null when none exists. */
export async function smtpConfigFromSettings(): Promise<SmtpTransportConfig | null> {
  const [smtp, secret] = await Promise.all([
    readSetting(settingKeys.smtp, smtpSettingsSchema),
    readSetting(settingKeys.smtpSecret, smtpSecretSchema),
  ]);
  if (!smtp) return null;
  let pass: string | undefined;
  if (secret) {
    try {
      pass = decryptSecret(secret.encrypted);
    } catch (error) {
      if (error instanceof SecretBoxError)
        throw new DomainError('邮件密码无法解密，请在管理后台重新填写', 503);
      throw error;
    }
  }
  return buildSmtpConfig({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    user: smtp.user ?? undefined,
    pass,
    from: smtp.from,
    fromName: smtp.fromName,
  });
}

/** Database record first, environment variables second. */
export async function resolveSmtpConfig(): Promise<SmtpTransportConfig> {
  return (await smtpConfigFromSettings()) ?? smtpConfig();
}

export async function smtpConfigured(): Promise<boolean> {
  try {
    await resolveSmtpConfig();
    return true;
  } catch {
    return false;
  }
}

export type SmtpSource = 'database' | 'environment' | 'none';
export async function smtpSource(): Promise<SmtpSource> {
  if (await readSetting(settingKeys.smtp, smtpSettingsSchema))
    return 'database';
  try {
    smtpConfig();
    return 'environment';
  } catch {
    return 'none';
  }
}
