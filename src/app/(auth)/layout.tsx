import type { Metadata } from 'next';
import { AuthLayout } from '@/features/auth';
// No title here: a string would drop the root title template for these pages.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <AuthLayout>{children}</AuthLayout>;
}
