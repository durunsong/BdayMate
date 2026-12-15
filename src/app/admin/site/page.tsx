import type { Metadata } from 'next';
import { getSiteView } from '@/services/admin';
import { SiteSettingsPage } from '@/features/admin/site';
export const metadata: Metadata = { title: '站点设置' };
export default async function AdminSitePage() {
  return <SiteSettingsPage site={await getSiteView()} />;
}
