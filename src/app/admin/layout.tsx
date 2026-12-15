import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/session';
import { AdminShell } from '@/components/admin-shell';
export const dynamic = 'force-dynamic';
// Administrative pages must never be indexed, even where a link leaks publicly.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // One gate for every page below: visitors to /login, members to /dashboard.
  const user = await requireAdmin();
  return (
    <AdminShell
      actor={{ name: user.name, email: user.email, image: user.image ?? null }}
    >
      {children}
    </AdminShell>
  );
}
