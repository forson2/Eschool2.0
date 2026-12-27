import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { Icon } from '@/components/Icon';
import { FromEschool, LikeButton, SaveButton } from '@/components/resources/ResourceCard';
import { ResourceViewer, type ViewerMessage } from '@/components/resources/Viewer';
import { PageState, useToast } from '@/components/settings/kit';
import { font, palette, radii, type } from '@/constants/theme';
import {
  KIND, type Resource, absolute, countView, courseLabel, fileExt, formatCount, formatSize, kindOf, levelLabel, onResourceChange,
  signedUrl, timeAgo, toggleLike, toggleSave,
} from '@/lib/resources';
import { useQueryLike } from '@/lib/use-query-like';
import { useSession } from '@/lib/session';
import { useFabRoom } from '@/components/shell/Notes';
import { bgc } from '@/lib/appearance';

/** One resource, full screen: the video, sound, picture or document, then what it is about. */
export default function ResourceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const { width, height } = useWindowDimensions();
  const toast = useToast();
  const load = useCallback(() => api.old<{ resource: Resource }>(`/api/resources/${encodeURIComponent(id)}`).then((r) => r.resource), [api, id]);
  const q = useQueryLike(load);
  const [patch, setPatch] = useState<Partial<Resource>>({});
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [pages, setPages] = useState<number | null>(null);
  const r = q.data ? { ...q.data, ...patch } : null;
  const kind = r ? kindOf(r) : 'other';

  // count the view once it is open, and get a link the player can use
  useEffect(() => {
    if (!q.data) return;
    let alive = true;
    void countView(api, q.data.id);
    if (kindOf(q.data) !== 'image')
      signedUrl(api, q.data.file_url)
        .then((u) => alive && setUrl(u))
        .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [api, q.data]);

  useEffect(() => onResourceChange((rid, p) => rid === Number(id) && setPatch((old) => ({ ...old, ...p }))), [id]);

  const onMessage = useCallback((m: ViewerMessage) => {
    if (m.type === 'error') setFailed(true);
    else if (m.type === 'pages') setPages(m.value);
  }, []);

  const viewerHeight = kind === 'video' ? Math.round((width * 9) / 16) : kind === 'audio' ? 300 : Math.round(height * 0.62);
  const views = r ? r.views_count ?? r.views ?? 0 : 0;
  const meta = r ? [courseLabel(r.category), levelLabel(r.difficulty)].filter(Boolean) : [];

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style="light" />
      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <Pressable
          onPress={() => {
            tap('light');
            router.back();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.back, pressed && { backgroundColor: bgc('rgba(255,255,255,0.18)') }]}
        >
          <Icon name="chevronLeft" size={22} color="#fff" stroke={2.2} />
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>{r?.title ?? ''}</Text>
        {pages ? <Text style={styles.topSub}>{pages} {pages === 1 ? 'page' : 'pages'}</Text> : null}
      </View>

      {!r ? (
        <PageState loading={q.loading} error={q.error} onRetry={q.reload} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 + fabRoom }} showsVerticalScrollIndicator={false}>
          <View style={[styles.stage, { height: kind === 'image' ? Math.round(height * 0.5) : viewerHeight }]} testID="resource-viewer">
            {kind === 'image' ? (
              <Image source={{ uri: absolute(r.file_url) }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={r.title} onError={() => setFailed(true)} />
            ) : failed ? (
              <View style={styles.stageMsg}>
                <Icon name="alert" size={26} color="#AEB7CC" />
                <Text style={styles.stageText}>This file couldn’t be opened. Check your connection and try again.</Text>
              </View>
            ) : url ? (
              <ResourceViewer kind={kind} ext={fileExt(r)} url={url} title={r.title} onMessage={onMessage} />
            ) : (
              <ActivityIndicator color="#8FB0FF" style={{ flex: 1 }} />
            )}
          </View>

          <View style={styles.info}>
            <View style={styles.kindRow}>
              <View style={[styles.kind, { backgroundColor: KIND[kind].tint }]}>
                <Icon name={KIND[kind].icon} size={13} color={KIND[kind].ink} stroke={2.2} />
                <Text style={[styles.kindText, { color: KIND[kind].ink }]}>{KIND[kind].label}</Text>
              </View>
              {meta.map((m) => (
                <View key={m} style={styles.chip}>
                  <Text style={styles.chipText}>{m}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.title} accessibilityRole="header">{r.title}</Text>
            <Text style={type.small}>
              {[timeAgo(r.upload_date), `${formatCount(views)} views`, formatSize(r.file_size), r.duration, r.pages ? `${r.pages} pages` : null].filter(Boolean).join('  ·  ')}
            </Text>
            <View style={styles.actions}>
              <LikeButton
                r={r}
                onPress={() => toggleLike(api, r).catch((e) => toast.show(e instanceof Error ? e.message : 'Please try again.', true))}
              />
              <SaveButton
                r={r}
                label
                onPress={() =>
                  toggleSave(api, r)
                    .then((s) => toast.show(s ? 'Saved. Find it under Saved.' : 'Removed from Saved'))
                    .catch((e) => toast.show(e instanceof Error ? e.message : 'Please try again.', true))
                }
              />
            </View>
            <View style={styles.card}>
              <FromEschool />
              {r.description ? <Text style={styles.desc}>{r.description}</Text> : null}
            </View>
            <View style={styles.note}>
              <Icon name="lock" size={15} color={palette.inkMuted} />
              <Text style={styles.noteText}>Eschool resources can be watched and read on Eschool, but not downloaded.</Text>
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { backgroundColor: '#0F1626', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingBottom: 10 },
  back: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, fontFamily: font.textBold, fontSize: 16, color: '#fff' },
  topSub: { fontFamily: font.textSemi, fontSize: 12.5, color: '#AEB7CC', marginRight: 6 },
  stage: { backgroundColor: '#0F1626', overflow: 'hidden' },
  stageMsg: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  stageText: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: '#AEB7CC', textAlign: 'center', maxWidth: 300 },
  info: { padding: 20, gap: 10 },
  kindRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4 },
  kindText: { fontFamily: font.textBold, fontSize: 12 },
  chip: { backgroundColor: palette.surface, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: 'transparent' },
  chipText: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkSoft },
  title: { fontFamily: font.display, fontSize: 24, lineHeight: 30, color: palette.ink },
  actions: { flexDirection: 'row', gap: 8, marginTop: 2 },
  card: { backgroundColor: palette.surface, borderRadius: 16, padding: 16, gap: 12, borderWidth: 1, borderColor: 'transparent', marginTop: 4 },
  desc: { ...type.body, fontSize: 15, lineHeight: 23 },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingHorizontal: 4 },
  noteText: { ...type.small, flex: 1 },
});
