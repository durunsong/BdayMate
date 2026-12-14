import type { Metadata } from 'next';
import { requireUser } from '@/lib/session';
import { getWorkspace } from '@/services/domain';
import { Groups } from '@/features/groups';
export const metadata: Metadata = { title: '标签与分组' };
export default async function GroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await requireUser();
  const search = await searchParams;
  return (
    <Groups
      // A new search link must not keep the previous keyword in place.
      key={search.q ?? ''}
      workspace={await getWorkspace(user.id)}
      initialQuery={search.q}
    />
  );
}
