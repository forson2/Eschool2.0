import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { CapMark } from '@/components/brand/Logo';
import { Icon } from '@/components/Icon';
import { font, palette, radii } from '@/constants/theme';
import { KIND, type Resource, absolute, courseLabel, formatCount, formatSize, kindOf, levelLabel, timeAgo } from '@/lib/resources';
import { Tap } from '@/components/motion';
import { fgc } from '@/lib/appearance';

/** The cover: the resource's own picture if it has one, otherwise a soft tile for its kind. */
export function Cover({ r, height = 150, big }: { r: Resource; height?: number; big?: boolean }) {
  const kind = kindOf(r);
  const k = KIND[kind];
  const pic = absolute(r.thumbnail_url) || (kind === 'image' ? absolute(r.file_url) : '');
  const [broken, setBroken] = useState(false);
  const size = formatSize(r.file_size);
  return (
    <View style={[styles.cover, { height, backgroundColor: k.tint }]}>
      {pic && !broken ? (
        <Image source={{ uri: pic }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} onError={() => setBroken(true)} />
      ) : (
        <View style={[styles.coverIcon, big && { width: 76, height: 76, borderRadius: 16 }]}>
          <Icon name={k.icon} size={big ? 34 : 28} color={k.ink} stroke={1.8} />
        </View>
      )}
      <View style={styles.badge}>
        <Icon name={k.icon} size={12} color={k.ink} stroke={2.2} />
        <Text style={[styles.badgeText, { color: k.ink }]}>{k.label}</Text>
      </View>
      {size ? (
        <View style={styles.size}>
          <Text style={styles.sizeText}>{size}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function LikeButton({ r, onPress }: { r: Resource; onPress: () => void }) {
  const liked = !!r.liked_by_current_user;
  const n = r.likes_count ?? r.likes ?? 0;
  return (
    <Tap
      onPress={() => {
        tap(liked ? 'light' : 'success');
        onPress();
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityState={{ selected: liked }}
      accessibilityLabel={liked ? `Unlike ${r.title}` : `Like ${r.title}`}
      style={({ pressed }) => [styles.iconBtn, liked && { backgroundColor: palette.rose }]}
    >
      <Icon name={liked ? 'heartFill' : 'heart'} size={17} color={liked ? '#D6456B' : palette.inkMuted} />
      <Text style={[styles.iconBtnText, liked && { color: fgc('#D6456B') }]}>{formatCount(n)}</Text>
    </Tap>
  );
}

export function SaveButton({ r, onPress, label }: { r: Resource; onPress: () => void; label?: boolean }) {
  const saved = !!r.saved_by_current_user;
  return (
    <Tap
      onPress={() => {
        tap(saved ? 'light' : 'success');
        onPress();
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityState={{ selected: saved }}
      accessibilityLabel={saved ? `Remove ${r.title} from saved` : `Save ${r.title}`}
      style={({ pressed }) => [styles.iconBtn, saved && { backgroundColor: palette.blueSoft }]}
    >
      <Icon name={saved ? 'bookmarkFill' : 'bookmark'} size={17} color={saved ? palette.blue : palette.inkMuted} />
      {label ? <Text style={[styles.iconBtnText, saved && { color: palette.blue }]}>{saved ? 'Saved' : 'Save'}</Text> : null}
    </Tap>
  );
}

/** Eschool's mark: every resource comes from Eschool, so no person's name or photo is shown. */
export function FromEschool() {
  return (
    <View style={styles.who}>
      <View style={styles.mark}>
        <CapMark size={16} color="#fff" />
      </View>
      <View>
        <Text style={styles.whoName}>Eschool</Text>
        <Text style={styles.whoSub}>Official learning resource</Text>
      </View>
    </View>
  );
}

/** A resource in the list: a small picture or a soft tile for its kind, the title, where it fits, and Like / Save. */
export function ResourceCard({ r, onLike, onSave }: { r: Resource; onLike: () => void; onSave: () => void }) {
  const views = r.views_count ?? r.views ?? 0;
  const kind = kindOf(r);
  const k = KIND[kind];
  const pic = absolute(r.thumbnail_url) || (kind === 'image' ? absolute(r.file_url) : '');
  const [broken, setBroken] = useState(false);
  const size = formatSize(r.file_size);
  const meta = [courseLabel(r.category), levelLabel(r.difficulty), timeAgo(r.upload_date)].filter(Boolean).join(' · ');
  return (
    <View style={styles.row} testID="resource-card">
      <Pressable
        onPress={() => {
          tap('light');
          router.push({ pathname: '/resource/[id]', params: { id: String(r.id) } });
        }}
        accessibilityRole="button"
        accessibilityLabel={`Open ${r.title}. ${k.label}`}
        style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.75 }]}
      >
        <View style={[styles.thumb, { backgroundColor: k.tint }]}>
          {pic && !broken ? (
            <Image source={{ uri: pic }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} onError={() => setBroken(true)} />
          ) : (
            <Icon name={k.icon} size={24} color={k.ink} stroke={1.9} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={styles.rowTitle} numberOfLines={2}>{r.title}</Text>
          <Text style={styles.rowMeta} numberOfLines={1}>{meta}</Text>
          <View style={styles.rowFacts}>
            <View style={[styles.kind, { backgroundColor: k.tint }]}>
              <Text style={[styles.kindText, { color: k.ink }]}>{k.label}</Text>
            </View>
            <Text style={styles.rowMeta}>{[size, `${formatCount(views)} ${views === 1 ? 'view' : 'views'}`].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
      </Pressable>
      <View style={styles.rowActions}>
        <SaveButton r={r} onPress={onSave} />
        <LikeButton r={r} onPress={onLike} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 64, height: 64, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  rowTitle: { fontFamily: font.textBold, fontSize: 15, lineHeight: 20, color: palette.ink },
  rowMeta: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted },
  rowFacts: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  kind: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  kindText: { fontFamily: font.textBold, fontSize: 11 },
  rowActions: { gap: 6, alignItems: 'center' },
  card: { backgroundColor: palette.surface, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: 'transparent' },
  cover: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  coverIcon: { width: 60, height: 60, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.75)', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontFamily: font.textBold, fontSize: 12 },
  size: { position: 'absolute', bottom: 10, right: 12, backgroundColor: 'rgba(31,42,68,0.55)', borderRadius: radii.pill, paddingHorizontal: 9, paddingVertical: 3 },
  sizeText: { fontFamily: font.textSemi, fontSize: 11.5, color: '#fff' },
  body: { paddingHorizontal: 16, paddingTop: 14 },
  title: { fontFamily: font.textBold, fontSize: 17, lineHeight: 23, color: palette.ink },
  sub: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 8 },
  chip: { backgroundColor: palette.paper, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkSoft },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mark: { width: 30, height: 30, borderRadius: 10, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  whoName: { fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  whoSub: { fontFamily: font.textMedium, fontSize: 11, color: palette.inkMuted },
  views: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkMuted, marginRight: 2 },
  iconBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 34, minWidth: 34, justifyContent: 'center', paddingHorizontal: 8, borderRadius: radii.pill, backgroundColor: palette.paper },
  iconBtnText: { fontFamily: font.textBold, fontSize: 12.5, color: palette.inkMuted },
});
