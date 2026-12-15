import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from './auth';
import { DomainError } from './errors';
import { homePathFor, isAdmin } from './roles';
// Layout and page both ask for the session; read it once per request.
export const currentUser = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user.emailVerified ? session.user : null;
});
/** Where a signed-in account belongs, or null for visitors; drives every post-sign-in redirect. */
export async function signedInHome(): Promise<string | null> {
  const user = await currentUser();
  return user ? homePathFor(user.role) : null;
}
export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect('/login');
  return user;
}
/**
 * Gate for the admin console and every administrative action. Visitors go to
 * the single sign-in entry; signed-in members are sent back to their own space
 * so the console's existence is not confirmed to them.
 */
export async function requireAdmin() {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (!isAdmin(user.role)) redirect('/dashboard');
  return user;
}
/** Same rule for Server Actions, which cannot redirect meaningfully. */
export async function requireAdminActor() {
  const user = await currentUser();
  if (!user) throw new DomainError('请先登录并验证邮箱', 401);
  if (!isAdmin(user.role)) throw new DomainError('无权执行管理操作', 403);
  return user;
}
export async function authenticatedUser() {
  const user = await currentUser();
  if (!user) throw new DomainError('请先登录并验证邮箱', 401);
  return user;
}
