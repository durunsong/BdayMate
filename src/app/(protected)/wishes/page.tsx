import type { Metadata } from 'next';
import { requireUser } from '@/lib/session';
import { getWorkspace } from '@/services/domain';
import { Wishes } from '@/features/wishes';
export const metadata: Metadata = { title: '祝福语' };
export default async function WishesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await requireUser();
  const search = await searchParams;
  return (
    <Wishes
      // A new search link must not keep the previous keyword in place.
      key={search.q ?? ''}
      workspace={await getWorkspace(user.id)}
      initialQuery={search.q}
    />
  );
}
