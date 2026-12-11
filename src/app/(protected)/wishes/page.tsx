import type { Metadata } from 'next';
import { requireUser } from '@/lib/session';
import { getWorkspace } from '@/services/domain';
import { Wishes } from '@/features/wishes';
export const metadata: Metadata = { title: '祝福语' };
export default async function WishesPage() {
  const user = await requireUser();
  return <Wishes workspace={await getWorkspace(user.id)} />;
}
