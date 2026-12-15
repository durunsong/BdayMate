import type { Metadata } from 'next';
import { getSmtpView } from '@/services/admin';
import { EmailSettingsPage } from '@/features/admin/email';
export const metadata: Metadata = { title: '邮件配置' };
export default async function AdminEmailPage() {
  return <EmailSettingsPage data={await getSmtpView()} />;
}
