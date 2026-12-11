import type { Metadata } from 'next';
import { AuthForm } from '@/features/auth';
import { currentUser } from '@/lib/session';
import { redirect } from 'next/navigation';
export const metadata: Metadata = { title: '找回密码' };
export default async function ForgotPasswordPage() {
  if (await currentUser()) redirect('/dashboard');
  return <AuthForm mode="forgot" />;
}
