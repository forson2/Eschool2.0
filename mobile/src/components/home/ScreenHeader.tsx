import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { Icon } from '@/components/Icon';
import { MenuButton } from '@/components/shell/MenuDrawer';
import { useSession } from '@/lib/session';
import { palette, type } from '@/constants/theme';

/**
 * The design kit's top bar: 64 high, the Back chevron (or, on a learner's tab screens, the menu button), the page name
 * in Gabarito and an optional action on the right. On paper, with nothing boxed in.
 */
export function ScreenHeader({ title, right, back = true, left }: { title: string; right?: ReactNode; back?: boolean; left?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  // a learner's tab screens (no Back) get the side menu's button there
  const lead = left ?? (!back && ['student', 'parent', 'teacher', 'admin'].includes(user?.role ?? '') ? <MenuButton testID={`open-menu-${title.toLowerCase()}`} bare /> : undefined);
  return (
    <View style={[styles.wrap, { paddingTop: insets.top }]}>
      {back ? (
        <Pressable
          onPress={() => {
            tap('light');
            router.back();
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.back, pressed && { backgroundColor: palette.blueSoft }]}
        >
          <Icon name="chevronLeft" size={24} color={palette.ink} stroke={2} />
        </Pressable>
      ) : (lead ?? null)}
      <Text style={[styles.title, !back && !lead && { marginLeft: 4 }]} accessibilityRole="header" numberOfLines={1}>
        {title}
      </Text>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, minHeight: 64, backgroundColor: palette.paper },
  back: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { ...type.h3, flex: 1, marginLeft: 2 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
