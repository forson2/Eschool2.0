import { Tabs } from 'expo-router';

import { TabBar } from '@/components/TabBar';
import { palette } from '@/constants/theme';

/** The main screens, with the tab bar along the bottom. Lessons, course pages, Settings and the rest open over it. */
export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: palette.paper } }}>
      {/* the old website's sidebar: its first items as tabs, all of it in Menu */}
      <Tabs.Screen name="index" options={{ title: 'Dashboard' }} />
      <Tabs.Screen name="courses" options={{ title: 'Courses' }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress' }} />
      {/* a parent's tabs (the tab bar shows each role its own) */}
      <Tabs.Screen name="children" options={{ title: 'Children' }} />
      <Tabs.Screen name="goals" options={{ title: 'Goals' }} />
      {/* a teacher's */}
      <Tabs.Screen name="requests" options={{ title: 'Requests' }} />
      {/* an admin's (Users; Messages is the help-desk inbox for them) */}
      <Tabs.Screen name="people" options={{ title: 'Users' }} />
      <Tabs.Screen name="library" options={{ title: 'Resources' }} />
      <Tabs.Screen name="messages" options={{ title: 'Messages' }} />
      <Tabs.Screen name="menu" options={{ title: 'Menu' }} />
    </Tabs>
  );
}
