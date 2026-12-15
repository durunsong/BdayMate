import 'server-only';
import { db } from '@/lib/db';

/**
 * Whether an account with this address has completed email verification.
 * Callers must rate limit: the answer confirms that an address belongs to a
 * verified account, so it is only exposed through a throttled endpoint.
 */
export async function isEmailVerified(email: string): Promise<boolean> {
  const user = await db.user.findFirst({
    where: { email: { equals: email.trim(), mode: 'insensitive' } },
    select: { emailVerified: true },
  });
  return user?.emailVerified === true;
}
