import type { Metadata } from 'next';
import { listQueueProblems } from '@/services/admin';
import { QueuePage } from '@/features/admin/queue';
export const metadata: Metadata = { title: '邮件队列' };
export default async function AdminQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ problem?: string; page?: string }>;
}) {
  const search = await searchParams;
  return (
    <QueuePage
      data={await listQueueProblems({
        problem: search.problem,
        page: search.page,
      })}
    />
  );
}
