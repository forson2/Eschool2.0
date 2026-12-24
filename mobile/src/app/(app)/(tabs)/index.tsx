import { AdminHome } from '@/components/admin/AdminHome';
import { LearnerHome } from '@/components/home/LearnerHome';
import { ParentHome } from '@/components/parent/ParentHome';
import { TeacherHome } from '@/components/teacher/TeacherHome';
import { Welcome } from '@/components/Welcome';
import { useSession } from '@/lib/session';

/** Signed-in home: the welcome screen right after a learner signs up, then each role's home. */
export default function Home() {
  const { user, firstStep } = useSession();
  if (firstStep === 'welcome') return <Welcome />;
  if (!user) return null;
  if (user.role === 'parent') return <ParentHome />;
  if (user.role === 'teacher') return <TeacherHome />;
  if (user.role === 'admin') return <AdminHome />;
  return <LearnerHome />;
}
