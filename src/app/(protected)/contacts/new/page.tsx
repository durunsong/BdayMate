import type { Metadata } from 'next';
import { requireUser } from '@/lib/session';
import { getWorkspace } from '@/services/domain';
import { addDaysToDate } from '@/services/birthday';
import { ContactForm } from '@/features/contact-form';
export const metadata: Metadata = { title: '添加联系人' };
export default async function NewContactPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const user = await requireUser();
  const { date } = await searchParams;
  let initialDate: string | undefined;
  // A calendar day may preselect the solar date; anything else is ignored.
  try {
    if (date && addDaysToDate(date, 0)) initialDate = date;
  } catch {
    /* Not a real calendar date. */
  }
  return (
    <ContactForm
      workspace={await getWorkspace(user.id)}
      initialDate={initialDate}
    />
  );
}
