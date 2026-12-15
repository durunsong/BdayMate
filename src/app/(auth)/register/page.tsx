import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { AuthForm } from '@/features/auth';
import { signedInHome } from '@/lib/session';
import { getSiteSettings } from '@/lib/platform-settings-store';
import { redirect } from 'next/navigation';
import { Button } from '@/components/ui';
export const metadata: Metadata = { title: '注册' };
export default async function RegisterPage() {
  const home = await signedInHome();
  if (home) redirect(home);
  const site = await getSiteSettings();
  if (!site.allowRegistration)
    return (
      <div className="auth-form">
        <h1>暂未开放注册</h1>
        <p className="auth-subtitle">
          生日搭子暂时没有开放新账户注册，稍后再来看看。
        </p>
        <Button asChild>
          <Link href="/login">
            <ArrowLeft size={16} />
            返回登录
          </Link>
        </Button>
      </div>
    );
  return <AuthForm mode="register" />;
}
