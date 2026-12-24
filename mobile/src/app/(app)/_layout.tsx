import { Stack } from 'expo-router';

import { LESSON_BG } from '@/components/lesson/lessonHtml';
import { StudyTimer } from '@/components/StudyTimer';
import { palette } from '@/constants/theme';

export default function AppLayout() {
  return (
    <StudyTimer>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.paper } }}>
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
        {/* Settings and the pages inside it */}
        <Stack.Screen name="settings/index" />
        <Stack.Screen name="settings/profile" />
        <Stack.Screen name="settings/career" />
        <Stack.Screen name="settings/notifications" />
        <Stack.Screen name="settings/privacy" />
        <Stack.Screen name="settings/parents" />
        <Stack.Screen name="settings/security" />
        {/* a lesson slides up over the course, dark like the website's course viewer */}
        <Stack.Screen name="lesson/[id]/[module]" options={{ contentStyle: { backgroundColor: LESSON_BG }, animation: 'slide_from_bottom' }} />
      </Stack>
    </StudyTimer>
  );
}
