import { Redirect } from 'expo-router';

import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { useSession } from '@/lib/session';

/**
 * Your own profile (the old /profile). As on the old site: learners get their learner profile, teachers their
 * teacher profile, and parents have none (their details live in Settings); admins keep their details in Settings.
 */
export default function MyProfile() {
  const { user } = useSession();
  if (user?.role === 'parent') return <Redirect href="/parent/settings" />;
  if (user?.role === 'teacher') return <Redirect href="/teacher/profile" />;
  if (user?.role === 'admin') return <Redirect href="/admin/settings" />;
  return <ProfileScreen />;
}
