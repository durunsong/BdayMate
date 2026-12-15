import type { Metadata } from 'next';
import { adminOverview } from '@/services/admin';
import { OverviewPage } from '@/features/admin/overview';
export const metadata: Metadata = { title: '管理概览' };
export default async function AdminOverviewPage() {
  return <OverviewPage data={await adminOverview()} />;
}
