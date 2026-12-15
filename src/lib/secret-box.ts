import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'node:crypto';

// AES-256-GCM for secrets stored in the database (SMTP password). The key is
// derived from BETTER_AUTH_SECRET with a fixed HKDF info so no extra
// environment variable is needed; rotating that secret requires re-entering
// stored passwords in the admin console.
const VERSION = 'v1';
const INFO = 'bdaymate:platform-settings:secret-box:v1';
const MIN_KEY_LENGTH = 32;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export class SecretBoxError extends Error {
  constructor(message = '密钥操作失败') {
    super(message);
    this.name = 'SecretBoxError';
  }
}

function keyMaterialConfigured(): string {
  const material = process.env.BETTER_AUTH_SECRET;
  if (!material || material.length < MIN_KEY_LENGTH)
    throw new SecretBoxError('加密密钥未配置');
  return material;
}

function deriveKey(material: string): Buffer {
  if (typeof material !== 'string' || material.length < MIN_KEY_LENGTH)
    throw new SecretBoxError('加密密钥未配置');
  return Buffer.from(hkdfSync('sha256', material, Buffer.alloc(0), INFO, 32));
}

export function encryptSecret(
  plain: string,
  keyMaterial: string = keyMaterialConfigured(),
): string {
  const key = deriveKey(keyMaterial);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [
    VERSION,
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    data.toString('base64url'),
  ].join('.');
}

export function decryptSecret(
  payload: string,
  keyMaterial: string = keyMaterialConfigured(),
): string {
  const parts = typeof payload === 'string' ? payload.split('.') : [];
  if (parts.length !== 4 || parts[0] !== VERSION)
    throw new SecretBoxError('密文格式无效');
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const data = Buffer.from(parts[3], 'base64url');
  if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH)
    throw new SecretBoxError('密文格式无效');
  const key = deriveKey(keyMaterial);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      'utf8',
    );
  } catch {
    throw new SecretBoxError('无法解密，密钥可能已轮换');
  }
}
