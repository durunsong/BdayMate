import type { Metadata } from 'next';
import { AuthForm } from '@/features/auth';
import { currentUser } from '@/lib/session';
import { redirect } from 'next/navigation';
export const metadata: Metadata = { title: '注册' };
export default async function RegisterPage() {
  if (await currentUser()) redirect('/dashboard');
  return <AuthForm mode="register" />;
}
