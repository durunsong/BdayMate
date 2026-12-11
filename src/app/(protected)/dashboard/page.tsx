import type { Metadata } from 'next';
import { requireUser } from '@/lib/session';
import { getWorkspace } from '@/services/domain';
import { Dashboard } from '@/features/dashboard';
export const metadata: Metadata = { title: '生日概览' };
export default async function DashboardPage() {
  const user = await requireUser();
  return <Dashboard workspace={await getWorkspace(user.id)} />;
}
