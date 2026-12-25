import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { Icon } from '@/components/Icon';
import { MenuButton } from '@/components/shell/MenuDrawer';
import { useSession } from '@/lib/session';
import { palette, type } from '@/constants/theme';

/** Back button (not on the tab screens, which may put their own button there), a serif title and an optional action, on paper. */
export function ScreenHeader({ title, right, back = true, left }: { title: string; right?: ReactNode; back?: boolean; left?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  // a learner's tab screens (no Back) get the side menu's button there
  const lead = left ?? (!back && user?.role === 'student' ? <MenuButton testID={`open-menu-${title.toLowerCase()}`} /> : undefined);
  return (
    <View style={[styles.wrap, { paddingTop: insets.top + 8 }]}>
      <View style={[styles.row, !back && !right && !lead && { minHeight: 0 }]}>
        {back ? (
        <Pressable
          onPress={() => {
            tap('light');
            router.back();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.back, pressed && { backgroundColor: palette.blueSoft }]}
        >
          <Icon name="chevronLeft" size={22} color={palette.ink} stroke={2.2} />
        </Pressable>
        ) : lead ?? <View />}
        {right}
      </View>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingBottom: 12, backgroundColor: palette.paper },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  back: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
  },
  title: { ...type.hero, fontSize: 34, lineHeight: 40, marginTop: 14 },
});
