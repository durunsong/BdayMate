import type { Metadata } from 'next';
import { requireUser } from '@/lib/session';
import { getWorkspace } from '@/services/domain';
import { isCivilDate } from '@/services/birthday';
import { ContactForm } from '@/features/contact-form';
export const metadata: Metadata = { title: '添加联系人' };
export default async function NewContactPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const user = await requireUser();
  const { date } = await searchParams;
  // A calendar day may preselect the solar date; anything else is ignored.
  const initialDate = date && isCivilDate(date) ? date : undefined;
  return (
    <ContactForm
      workspace={await getWorkspace(user.id)}
      initialDate={initialDate}
    />
  );
}
