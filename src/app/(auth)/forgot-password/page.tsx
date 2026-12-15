import type { Metadata } from 'next';
import { AuthForm } from '@/features/auth';
import { signedInHome } from '@/lib/session';
import { redirect } from 'next/navigation';
export const metadata: Metadata = { title: '找回密码' };
export default async function ForgotPasswordPage() {
  const home = await signedInHome();
  if (home) redirect(home);
  return <AuthForm mode="forgot" />;
}
