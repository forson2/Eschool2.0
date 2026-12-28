import LearnerProgress from '@/app/(app)/parent/progress';
import TeacherProgress from '@/app/(app)/teacher/progress';
import { ProgressScreen } from '@/components/progress/ProgressScreen';
import { useSession } from '@/lib/session';

/** The Progress tab (the old sidebar's "Progress"). */
export default function ProgressTab() {
  const { user } = useSession();
  // a parent's Progress tab is Learner progress: each child's full report
  if (user?.role === 'parent') return <LearnerProgress tab />;
  // a teacher's is their own Progress & earnings
  if (user?.role === 'teacher') return <TeacherProgress tab />;
  return <ProgressScreen tab />;
}
