import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/session';
import { listUsers } from '@/services/admin';
import { UsersPage } from '@/features/admin/users';
export const metadata: Metadata = { title: '用户管理' };
export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const search = await searchParams;
  const admin = await requireAdmin();
  return (
    <UsersPage
      data={await listUsers({ q: search.q, page: search.page })}
      selfId={admin.id}
    />
  );
}
