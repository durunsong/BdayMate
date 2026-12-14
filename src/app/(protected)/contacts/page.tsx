import type { Metadata } from 'next';
import { requireUser } from '@/lib/session';
import { getWorkspace } from '@/services/domain';
import { Contacts } from '@/features/contacts';
export const metadata: Metadata = { title: '联系人' };
export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string; relationship?: string; q?: string }>;
}) {
  const user = await requireUser();
  const search = await searchParams;
  return (
    // Filters start from the URL; a new link target must not keep stale state.
    <Contacts
      key={`${search.tag ?? ''}:${search.relationship ?? ''}:${search.q ?? ''}`}
      workspace={await getWorkspace(user.id)}
      initialTag={search.tag}
      initialRelationship={search.relationship}
      initialQuery={search.q}
    />
  );
}
