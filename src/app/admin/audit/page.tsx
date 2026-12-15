import type { Metadata } from 'next';
import { listAudit } from '@/services/admin';
import { AuditPage } from '@/features/admin/audit';
export const metadata: Metadata = { title: '审计日志' };
export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const search = await searchParams;
  return <AuditPage data={await listAudit({ page: search.page })} />;
}
