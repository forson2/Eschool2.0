import { Redirect, useLocalSearchParams } from 'expo-router';

import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { useSession } from '@/lib/session';

/** Someone's profile (the old /profile/<id>), from a notification, the leaderboard, a chat or the friends list. */
export default function PersonProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const n = Number(id);
  if (!Number.isFinite(n) || n <= 0) return <Redirect href="/" />;
  // your own id opens your own profile, as the old route did
  if (n === user?.id) return <Redirect href="/profile" />;
  return <ProfileScreen id={n} />;
}
