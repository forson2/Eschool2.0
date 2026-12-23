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
