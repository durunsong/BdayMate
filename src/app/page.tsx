import { currentUser } from '@/lib/session';
import { getSiteSettings } from '@/lib/platform-settings-store';
import { homePathFor } from '@/lib/roles';
import { Landing } from '@/features/landing';

export default async function Home() {
  const user = await currentUser();
  const site = await getSiteSettings();
  return (
    <Landing
      home={user ? homePathFor(user.role) : null}
      registrationOpen={site.allowRegistration}
    />
  );
}
