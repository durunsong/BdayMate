import type { Metadata } from 'next';
import { AuthForm } from '@/features/auth';
import { currentUser } from '@/lib/session';
import { redirect } from 'next/navigation';
export const metadata: Metadata = { title: '登录' };
export default async function LoginPage() {
  if (await currentUser()) redirect('/dashboard');
  return <AuthForm mode="login" />;
}
