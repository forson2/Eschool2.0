import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgUri, SvgXml } from 'react-native-svg';

import { tap } from '@/components/auth/Buttons';
import { Icon, type IconName } from '@/components/Icon';
import { font, palette, radii, type } from '@/constants/theme';
import { API_URL } from '@/lib/config';
import { useSession } from '@/lib/session';
import { Tap } from '@/components/motion';
import { fgc } from '@/lib/appearance';

const AVATAR_COLORS = ['#4361ee', '#f72585', '#10b981', '#f59e0b', '#4cc9f0'];

/** A person's badge picture from the API (the same picture as on the website), or their initials. */
/**
 * Gives a picture's ids (gradients, filters) a name of its own. Several pictures on one screen share one page on the
 * web, where the same id in two of them makes every crown take the first one's colours (all gold instead of gold,
 * silver and bronze).
 */
function scopeIds(svg: string, key: string) {
  const tag = 'b' + Array.from(key).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
  return svg
    .replace(/\bid="([^"]+)"/g, (_, id) => `id="${tag}-${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${tag}-${id})`)
    .replace(/(xlink:href|href)="#([^"]+)"/g, (_, a, id) => `${a}="#${tag}-${id}"`);
}

// badge pictures fetched signed in, kept for a minute so lists don't ask again for each row
const badgeCache = new Map<string, { at: number; svg: Promise<string | null> }>();

/**
 * A learner's badge picture, fetched signed in: the server draws the top-3 crown (gold, silver, bronze) and the
 * learner's Legendary badge only for a signed-in request, exactly as the website shows them.
 */
function BadgePicture({ path }: { path: string }) {
  const { api } = useSession();
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let hit = badgeCache.get(path);
    if (!hit || Date.now() - hit.at > 60_000) {
      hit = { at: Date.now(), svg: api.oldText(path).catch(() => null) };
      badgeCache.set(path, hit);
    }
    hit.svg.then((x) => {
      if (!alive) return;
      if (x && x.trim().startsWith('<svg')) setSvg(scopeIds(x, path));
      else setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [api, path]);
  if (svg) return <SvgXml xml={svg} width="100%" height="100%" onError={() => setFailed(true)} />;
  // not signed in, or the picture couldn't be drawn here: the plain picture
  if (failed) return <SvgUri uri={API_URL + path} width="100%" height="100%" />;
  return null;
}

export function Avatar({ url, initials, id, size = 44, ring }: { url?: string | null; initials?: string; id?: number; size?: number; ring?: string }) {
  const safe = url && /^\/(?!\/)/.test(url) ? API_URL + url : null;
  // A learner's badge picture stands on its own, with no circle, colour or ring behind it (like on My profile).
  if (safe && url!.startsWith('/badge-dp/')) {
    return (
      <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <BadgePicture path={url!} />
      </View>
    );
  }
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: AVATAR_COLORS[Math.abs(id ?? 0) % AVATAR_COLORS.length] },
        ring ? { borderWidth: 2, borderColor: ring } : null,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {safe ? (
        <SvgUri uri={safe} width="100%" height="100%" />
      ) : (
        <Text style={[styles.initials, { fontSize: size * 0.38 }]}>{initials || '?'}</Text>
      )}
    </View>
  );
}

/** A section title with an optional action on the right. */
export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button" style={({ pressed }) => [styles.sectionAction, pressed && { opacity: 0.6 }]}>
          <Text style={styles.sectionActionText}>{action}</Text>
          <Icon name="chevronRight" size={16} color={palette.blue} stroke={2.2} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A soft round badge holding an icon. */
export function IconBadge({ name, color = palette.blue, bg = palette.blueSoft, size = 40 }: { name: IconName; color?: string; bg?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={size * 0.5} color={color} />
    </View>
  );
}

/** A thin progress bar. */
export function Bar({ value, color = palette.blue, track = palette.line, height = 6 }: { value: number; color?: string; track?: string; height?: number }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }}>
      <View style={{ width: `${pct}%`, height, borderRadius: height / 2, backgroundColor: color }} />
    </View>
  );
}

/** A white surface for a group of rows. */
export function Surface({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.surface, style]}>{children}</View>;
}

/** A small pill button (Add friend, Accept, ...). */
export function PillButton({
  label,
  onPress,
  tone = 'blue',
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  tone?: 'blue' | 'soft' | 'quiet' | 'danger';
  disabled?: boolean;
  testID?: string;
}) {
  const t = {
    blue: { bg: palette.blue, fg: fgc('#fff'), border: palette.blue },
    soft: { bg: palette.blueSoft, fg: palette.blue, border: palette.blueSoft },
    quiet: { bg: palette.surface, fg: palette.inkSoft, border: palette.lineStrong },
    danger: { bg: palette.dangerSoft, fg: palette.danger, border: palette.dangerSoft },
  }[tone];
  return (
    <Tap scaleTo={0.96}
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      hitSlop={6}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: t.bg, borderColor: t.border },
        disabled && { opacity: 0.55 },
      ]}
    >
      <Text style={[styles.pillText, { color: t.fg }]}>{label}</Text>
    </Tap>
  );
}

/** "3 min ago", "Yesterday", "12 Dec". */
export function timeAgo(iso: string, now = new Date()): string {
  const t = new Date(iso);
  const s = Math.max(0, (now.getTime() - t.getTime()) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return 'Yesterday';
  return t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const styles = StyleSheet.create({
  avatar: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  initials: { fontFamily: font.textBold, color: '#fff' },
  // sections: clearly smaller than the page title, with the same room above every one
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, marginTop: 32 },
  sectionTitle: { ...type.title, fontSize: 20, lineHeight: 26, letterSpacing: -0.2 },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  sectionActionText: { fontFamily: font.textSemi, fontSize: 14, color: palette.blue },
  surface: {
    backgroundColor: palette.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: palette.line,
    boxShadow: '0px 1px 2px rgba(13, 23, 48, 0.04), 0px 8px 24px -16px rgba(13, 23, 48, 0.18)',
  },
  pill: { paddingHorizontal: 14, height: 34, borderRadius: radii.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pillText: { fontFamily: font.textBold, fontSize: 13 },
});
