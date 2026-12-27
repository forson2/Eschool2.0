import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { font, palette } from '@/constants/theme';
import type { Badges } from '@/lib/admin';
import { sidebarFor, type Page } from '@/lib/pages';
import { bgc } from '@/lib/appearance';

const TINTS = [palette.sky, palette.mint, palette.butter, palette.lilac, palette.peach, palette.rose];
const INKS = ['#2F6FC2', '#1E8E74', '#B7791F', '#6550C4', '#C8602D', '#C24A6E'];

/**
 * The old website's sidebar for a role, every item in its order (an admin's in the old sidebar's groups, with its
 * numbers), and Log Out at the end. Used by the Menu tab and by the learner's side menu.
 */
export function MenuList({ role, badges, onOpen, onLogout, skip = [] }: {
  role?: string | null;
  badges?: Badges | null;
  onOpen: (to: string) => void;
  onLogout: () => void;
  /** item keys to leave out (e.g. the page that is already a tab) */
  skip?: string[];
}) {
  const items = sidebarFor(role).filter((p) => !skip.includes(p.key));
  const groups: { title?: string; pages: Page[] }[] =
    role === 'admin'
      ? items.reduce<{ title?: string; pages: Page[] }[]>((acc, p) => {
          const last = acc[acc.length - 1];
          if (last && last.title === p.group) last.pages.push(p);
          else acc.push({ title: p.group, pages: [p] });
          return acc;
        }, [])
      : [{ pages: items }];

  return (
    <>
      {groups.map((g, gi) => (
        <View key={g.title ?? gi}>
          {g.title ? <Text style={styles.group} accessibilityRole="header">{g.title}</Text> : null}
          <View style={[styles.list, g.title ? { marginTop: 8 } : null]}>
            {g.pages.map((p, i) => {
              const n = p.badge && badges ? Number(badges[p.badge]) || 0 : 0;
              const tint = items.indexOf(p);
              return (
                <Pressable
                  key={p.key}
                  testID={`menu-${p.key}`}
                  onPress={() => onOpen(p.to)}
                  accessibilityRole="button"
                  accessibilityLabel={p.soon ? `${p.label}, coming soon` : n ? `${p.label}, ${n} waiting` : p.label}
                  style={({ pressed }) => [styles.row, i > 0 && styles.rule, pressed && { backgroundColor: bgc('#F3F5FA') }]}
                >
                  <View style={[styles.icon, { backgroundColor: TINTS[tint % TINTS.length] }]}>
                    <Icon name={p.icon} size={19} color={INKS[tint % INKS.length]} />
                  </View>
                  <Text style={styles.label}>{p.label}</Text>
                  {n ? (
                    <View style={styles.count}>
                      <Text style={styles.countText}>{n > 99 ? '99+' : n}</Text>
                    </View>
                  ) : null}
                  {p.soon ? (
                    <View style={styles.soon}>
                      <Text style={styles.soonText}>Soon</Text>
                    </View>
                  ) : null}
                  <Icon name="chevronRight" size={17} color={palette.inkFaint} stroke={2.2} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}

      <Pressable
        testID="menu-logout"
        onPress={onLogout}
        accessibilityRole="button"
        style={({ pressed }) => [styles.logout, pressed && { backgroundColor: palette.dangerSoft }]}
      >
        <Icon name="logout" size={19} color={palette.danger} />
        <Text style={styles.logoutText}>Log Out</Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: 16, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 14, paddingVertical: 12, minHeight: 58 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.lineStrong },
  icon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, fontFamily: font.textSemi, fontSize: 15.5, color: palette.ink },
  group: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkMuted, marginTop: 22, marginLeft: 6 },
  count: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: palette.dangerSoft, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: font.textHeavy, fontSize: 11.5, color: palette.danger },
  soon: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: palette.paper },
  soonText: { fontFamily: font.textBold, fontSize: 11.5, color: palette.inkMuted },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 16, height: 54, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'rgba(217,83,74,0.25)' },
  logoutText: { fontFamily: font.textBold, fontSize: 15.5, color: palette.danger },
});
