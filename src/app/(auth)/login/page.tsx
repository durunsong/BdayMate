import type { Metadata } from 'next';
import { AuthForm } from '@/features/auth';
import { signedInHome } from '@/lib/session';
import { getSiteSettings } from '@/lib/platform-settings-store';
import { redirect } from 'next/navigation';
export const metadata: Metadata = { title: '登录' };
export default async function LoginPage() {
  const home = await signedInHome();
  if (home) redirect(home);
  const site = await getSiteSettings();
  return <AuthForm mode="login" registrationOpen={site.allowRegistration} />;
}
