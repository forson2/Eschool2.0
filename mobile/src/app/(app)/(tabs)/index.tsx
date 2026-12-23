import { LearnerHome } from '@/components/home/LearnerHome';
import { RoleHome } from '@/components/home/RoleHome';
import { Welcome } from '@/components/Welcome';
import { useSession } from '@/lib/session';

/** Signed-in home: the welcome screen right after a learner signs up, then each role's home. */
export default function Home() {
  const { user, firstStep } = useSession();
  if (firstStep === 'welcome') return <Welcome />;
  if (!user) return null;
  return user.role === 'student' ? <LearnerHome /> : <RoleHome />;
}
