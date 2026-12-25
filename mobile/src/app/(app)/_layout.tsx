import { Stack } from 'expo-router';

import { LESSON_BG } from '@/components/lesson/lessonHtml';
import { MenuDrawerProvider } from '@/components/shell/MenuDrawer';
import { NotesButton } from '@/components/shell/Notes';
import { RewardPopups } from '@/components/shell/Rewards';
import { StudyTimer } from '@/components/StudyTimer';
import { palette } from '@/constants/theme';
import { CallsProvider } from '@/lib/calls';
import { useSession } from '@/lib/session';

export default function AppLayout() {
  const { user } = useSession();
  return (
    <StudyTimer>
      {/* calls reach you on any screen, as on the old site */}
      <CallsProvider>
      {/* the learner's side menu, opened from the Dashboard's badge picture and the Profile tab */}
      <MenuDrawerProvider key={`m${user?.id ?? 0}`}>
      {/* a new account (Switch account) starts every screen afresh */}
      <Stack key={user?.id ?? 0} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.paper } }}>
        {/* Dashboard, Courses, Progress, Messages and Menu, with the tab bar */}
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="course/[id]" />
        <Stack.Screen name="quiz/[id]" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="activity/[id]" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="friends" />
      <Stack.Screen name="soon/[page]" />
      <Stack.Screen name="leaderboard" />
      <Stack.Screen name="achievements" />
      <Stack.Screen name="points" />
      <Stack.Screen name="schedule" />
      <Stack.Screen name="career" />
      <Stack.Screen name="resources" />
      <Stack.Screen name="resource/[id]" />
      <Stack.Screen name="live/index" />
      <Stack.Screen name="live/[id]" />
      <Stack.Screen name="strategies/index" />
      <Stack.Screen name="strategies/[id]" />
      <Stack.Screen name="help" />
      <Stack.Screen name="teachers" />
      <Stack.Screen name="plans" />
      {/* a parent's pages that open over the tabs */}
      <Stack.Screen name="parent/link" />
      <Stack.Screen name="parent/progress" />
      <Stack.Screen name="parent/teachers" />
      <Stack.Screen name="parent/controls" />
      <Stack.Screen name="parent/support" />
      <Stack.Screen name="parent/settings" />
      <Stack.Screen name="parent/profile" />
      <Stack.Screen name="parent/family" />
      <Stack.Screen name="parent/policies" />
      <Stack.Screen name="teacher/settings" />
      <Stack.Screen name="teacher/teaching" />
      <Stack.Screen name="teacher/earnings" />
      <Stack.Screen name="teacher/rankings" />
      <Stack.Screen name="teacher/profile" />
      <Stack.Screen name="teacher/progress" />
      <Stack.Screen name="teacher/live" />
      <Stack.Screen name="teacher/studio/[id]" />
      {/* an admin's pages (the old admin sidebar) that open over the tabs */}
      <Stack.Screen name="admin/person/[id]" />
      <Stack.Screen name="admin/payments" />
      <Stack.Screen name="admin/resources" />
      <Stack.Screen name="admin/live" />
      <Stack.Screen name="admin/report/[id]" />
      <Stack.Screen name="admin/planner" />
      <Stack.Screen name="admin/reviews" />
      <Stack.Screen name="admin/support" />
      <Stack.Screen name="admin/ticket/[id]" />
      <Stack.Screen name="admin/announcements" />
      <Stack.Screen name="admin/activity" />
      <Stack.Screen name="admin/settings" />
        {/* Settings and the pages inside it */}
        <Stack.Screen name="settings/index" />
        <Stack.Screen name="settings/profile" />
        <Stack.Screen name="settings/career" />
        <Stack.Screen name="settings/notifications" />
        <Stack.Screen name="settings/privacy" />
        <Stack.Screen name="settings/parents" />
        <Stack.Screen name="settings/security" />
        <Stack.Screen name="settings/appearance" />
        {/* a lesson slides up over the course, dark like the website's course viewer */}
        <Stack.Screen name="lesson/[id]/[module]" options={{ contentStyle: { backgroundColor: LESSON_BG }, animation: 'slide_from_bottom' }} />
      </Stack>
      {/* what every old learner page had: the Notes button and the reward pop-ups */}
      <NotesButton key={`n${user?.id ?? 0}`} />
      <RewardPopups key={`r${user?.id ?? 0}`} />
      </MenuDrawerProvider>
      </CallsProvider>
    </StudyTimer>
  );
}
